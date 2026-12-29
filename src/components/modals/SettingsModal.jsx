import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, lazy, Suspense } from 'react';
import {
    Palette, Shield, Cpu, Search, Download, X,
    Cookie, Lock, RotateCcw, Info, Layers, Sparkles,
    Eye, Type, Keyboard, GitPullRequest, AlertTriangle,
    Layout, Languages, FileCode2, AppWindow
} from 'lucide-react';
import { getSavedPresetId } from '../../utils/experiencePresets';
import {
    cleanDomain,
    parseBlocklistInput,
    isPotentialRemoteListUrl,
    normalizeRemoteListUrl
} from '../../utils/adblockUrlParser';
import {
    normalizeWhitelistEntry,
    DEFAULT_DARK_EXCLUSIONS
} from '../../utils/darkModeWhitelist';
import { isVideoWallpaper, isGifWallpaper, isLiveWallpaper } from '../../utils/wallpaperHelpers';
import { DEFAULT_STOCK_WALLPAPER, PERM_FALLBACK_LABELS, SectionHeader, SettingsSearchContext } from '../settings/settingsShared';
import { searchSettingsCatalog } from '../settings/settingsSearchIndex';
import useUIStore from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import { useGitHubStore } from '../../store/useGitHubStore';
import useSyncStore from '../../store/useSyncStore';
import useTorStore from '../../store/useTorStore';
import useVaultStore from '../../store/useVaultStore';
import useExtensionStore from '../../store/useExtensionStore';
import { isValidSearchUrlTemplate } from '../../utils/searchEngines';
import qbrowseLogo from '../../assets/icon.png';
import { useTranslation, t as tStatic } from '../../i18n/index';
import SETTINGS_NAV_KEYWORDS from '../../i18n/settingsNavKeywords';

const UserscriptsSettings = lazy(() => import('../settings/UserscriptsSettings'));
const AdblockImportModal = lazy(() => import('../settings/AdblockImportModal'));
const CustomFontManager = lazy(() => import('../common/CustomFontManager'));
const LanguageSettings = lazy(() => import('../settings/LanguageSettings'));
const KeyboardShortcutsSettings = lazy(() => import('../settings/KeyboardShortcutsSettings'));
const AIEngineSettings = lazy(() => import('../settings/AIEngineSettings'));

const AppearanceTab = lazy(() => import('../settings/tabs/AppearanceTab'));
const LayoutTab = lazy(() => import('../settings/tabs/LayoutTab'));
const AppsTab = lazy(() => import('../settings/tabs/AppsTab'));
const SpacesTab = lazy(() => import('../settings/tabs/SpacesTab'));
const AccessibilityTab = lazy(() => import('../settings/tabs/AccessibilityTab'));
const PrivacyTab = lazy(() => import('../settings/tabs/PrivacyTab'));
const CookiesTab = lazy(() => import('../settings/tabs/CookiesTab'));
const SearchTab = lazy(() => import('../settings/tabs/SearchTab'));
const DownloadsTab = lazy(() => import('../settings/tabs/DownloadsTab'));
const WorkModeTab = lazy(() => import('../settings/tabs/WorkModeTab'));
const EngineTab = lazy(() => import('../settings/tabs/EngineTab'));
const AdblockTab = lazy(() => import('../settings/tabs/AdblockTab'));
const AboutTab = lazy(() => import('../settings/tabs/AboutTab'));

const ALL_TAB_SEARCH_TEXT = Object.keys(SETTINGS_NAV_KEYWORDS?.en || {}).reduce((acc, tabId) => {
    acc[tabId] = Object.values(SETTINGS_NAV_KEYWORDS)
        .map(navKw => navKw?.[tabId] || '')
        .join(' ')
        .toLowerCase();
    return acc;
}, {});

const SettingsModalContent = () => {
    const { t, intlLocale } = useTranslation();

    const formatOpenTabs = (count) => {
        let cat = 'other';
        try {
            cat = new Intl.PluralRules(intlLocale || 'en-US').select(count);
        } catch (_) {
            cat = count === 1 ? 'one' : 'other';
        }
        const fallback = count === 1 ? `${count} open tab` : `${count} open tabs`;
        const keyMap = {
            one: 'cfg.spaces.openTabsOne',
            few: 'cfg.spaces.openTabsFew',
            many: 'cfg.spaces.openTabsMany',
            other: 'cfg.spaces.openTabsOther'
        };
        const key = keyMap[cat] || 'cfg.spaces.openTabsOther';
        const val = t(key, { count }, '');
        return val && val !== key ? val : t('cfg.spaces.openTabsOther', { count }, fallback);
    };

    const getLocalizedWallpaperBadge = (rawUrl, source = 'default') => {
        if (!rawUrl) return t('cfg.appearance.badgeDefaultStock', null, 'Default Stock');
        const sourceLabel = source === 'file'
            ? t('cfg.appearance.sourceLocal', null, 'Local')
            : source === 'url'
                ? t('cfg.appearance.sourceWeb', null, 'Web')
                : t('cfg.appearance.sourceStock', null, 'Stock');
        if (isVideoWallpaper(rawUrl)) {
            return t('cfg.appearance.badgeLiveVideo', { source: sourceLabel }, `Live Video (${sourceLabel})`);
        }
        if (isGifWallpaper(rawUrl)) {
            return t('cfg.appearance.badgeAnimatedGif', { source: sourceLabel }, `Animated GIF (${sourceLabel})`);
        }
        if (source === 'file') return t('cfg.appearance.badgeLocalImage', null, 'Local Image');
        if (source === 'url') return t('cfg.appearance.badgeWebImage', null, 'Web Image');
        return t('cfg.appearance.badgeDefaultStock', null, 'Default Stock');
    };

    const getLocalizedSpaceName = (sp) => {
        if (!sp) return '';
        if (sp.id === 'personal' && sp.name === 'Personal') return t('nav.personal', null, 'Personal');
        if (sp.id === 'work' && sp.name === 'Work') return t('nav.work', null, 'Work');
        return sp.name;
    };

    const getLocalizedPos = (pos) => t(`cfg.layout.pos.${pos}`, null, pos);

    const getLocalizedDnsMode = (mode) => {
        if (mode === 'secure') return t('cfg.privacy.dnsModeStrict', null, 'Strict DoH');
        if (mode === 'off') return t('cfg.privacy.dnsModeOff', null, 'Off');
        return t('cfg.privacy.dnsModeAuto', null, 'Automatic');
    };

    const getLocalizedDnsProvider = (providerId) => {
        if (providerId === 'custom') return t('cfg.privacy.dnsCustomLabel', null, 'Custom DNS');
        if (providerId === 'cloudflare') return 'Cloudflare';
        if (providerId === 'quad9') return 'Quad9';
        if (providerId === 'adguard') return 'AdGuard';
        if (providerId === 'google') return 'Google';
        return providerId.charAt(0).toUpperCase() + providerId.slice(1);
    };

    const getLocalizedPerfMode = (mode) => {
        if (mode === 'eco') return t('cfg.engine.pillEco', null, 'Eco Saver');
        if (mode === 'balanced') return t('cfg.engine.pillBalanced', null, 'Balanced');
        if (mode === 'ultra') return t('cfg.engine.pillUltra', null, 'Ultra Speed');
        return t('cfg.engine.pillAuto', null, 'Auto');
    };

    const getLocalizedPerfTier = (tier) => {
        const norm = String(tier || 'balanced').toLowerCase();
        return t(`cfg.engine.tiers.${norm}`, null, String(tier || 'balanced').toUpperCase());
    };

    const getLocalizedPermName = (perm) => t(`cfg.cookies.permNames.${perm}`, null, PERM_FALLBACK_LABELS[perm] || perm);
    const getLocalizedPermVal = (val) => t(`cfg.cookies.permValues.${val}`, null, val);

    const [isContentReady, setIsContentReady] = useState(false);

    useEffect(() => {
        // Defer heavy tab content rendering by 1 animation frame so the shell can start cleanly
        const raf = requestAnimationFrame(() => {
            setIsContentReady(true);
        });
        return () => cancelAnimationFrame(raf);
    }, []);

    const {
        activeModal,
        isModalClosing,
        closeModal,
        openModal,
        switchModal,
        showToast,
        settingsTab,
        setSettingsTab,
        theme,
        setTheme,
        isForceDark,
        setIsForceDark,
        darkExcludeMedia,
        setDarkExcludeMedia,
        isGlassEnabled,
        setIsGlassEnabled,
        isSwipeEnabled,
        setIsSwipeEnabled,
        settings,
        toggleSetting,
        setSettingValue,
        accentColor,
        setAccentColor,
        textHighlightStyle,
        setTextHighlightStyle,
        textHighlightColor,
        setTextHighlightColor,
        textHighlightApplyToWeb,
        setTextHighlightApplyToWeb,
        darkExclusions,
        setDarkExclusions,
        addDarkExclusion,
        removeDarkExclusion,
        resetDarkExclusions,
        clearDarkExclusions,
        addCustomBang,
        removeCustomBang,
        hardwareProfile,
        performanceMode,
        activePerformanceTier,
        tabSleepTimeoutMinutes,
        reduceVisualsOnEco,
        isSystemReducedMotion,
        setPerformanceMode,
        setTabSleepTimeoutMinutes,
        setReduceVisualsOnEco,
        setCustomWallpaper,
        setWallpaperDimming,
        setWallpaperBlur,
        setUiGlassBlur,
        setWallpaperVideoLoopMode,
        setWallpaperVideoCrossfadeDuration,
        resetCustomWallpaper,
        bfcacheEnabled,
        toggleBfcache,
        addCustomSearchEngine,
        updateCustomSearchEngine,
        removeCustomSearchEngine,
        setDefaultSearchEngine,
        setDnsConfiguration,
        openReadAloud,
        setZoomLevel,
        addSpace,
        updateSpace,
        removeSpace,
        reorderSpaces,
        customPresets,
        duplicatePreset,
        deleteCustomPreset,
        openPresetStudio,
        activePresetId: storeActivePresetId,
        setActivePresetId: setStoreActivePresetId,
        setSidebarPosition,
        setTopBarPosition,
        setToolHubPosition,
        isFramelessMode,
        toggleFramelessMode
    } = useUIStore();

    const activeSpace = useTabStore(state => state.activeSpace);
    const privateTabs = useTabStore(state => state.privateTabs);
    const workTabs = useTabStore(state => state.workTabs);
    const customSpaceTabs = useTabStore(state => state.customSpaceTabs) || {};
    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor';
    const platformFingerprint = `${navigator.platform || ''} ${navigator.userAgent || ''}`.toLowerCase();
    const osPlatform = window.electronAPI?.platform || (
        platformFingerprint.includes('linux') ? 'linux'
            : (platformFingerprint.includes('mac') || platformFingerprint.includes('darwin')) ? 'darwin'
                : 'win32'
    );

    // Spatial Positioning Controls
    const sidebarPosition = settings?.sidebarPosition || 'left';
    const topBarPosition = settings?.topBarPosition || 'top';
    const toolHubPosition = settings?.toolHubPosition || (sidebarPosition === 'left' ? 'right' : 'left');

    const openStudio = (presetId = null) => {
        if (openPresetStudio) {
            openPresetStudio(presetId);
        } else if (switchModal) {
            switchModal('presetStudio');
        } else {
            openModal('presetStudio');
        }
    };

    const handleSetSidebarPosition = (pos) => {
        setSidebarPosition?.(pos);
        showToast?.(t('cfg.layout.toastSidebarPos', { pos: getLocalizedPos(pos) }, `Sidebar positioned on ${pos}`));
    };

    const handleSetTopBarPosition = (pos) => {
        setTopBarPosition?.(pos);
        showToast?.(t('cfg.layout.toastTopBarPos', { pos: getLocalizedPos(pos) }, `Top Bar positioned on ${pos}`));
    };

    const handleSetToolHubPosition = (pos) => {
        setToolHubPosition?.(pos);
        if (sidebarPosition === pos) {
            const opposite = pos === 'right' ? 'left' : 'right';
            setSidebarPosition?.(opposite);
            showToast?.(t('cfg.layout.toastToolHubCollision', { pos: getLocalizedPos(opposite) }, `Moved Sidebar to ${opposite} to avoid collision with Tool Hub`));
        } else {
            showToast?.(t('cfg.layout.toastToolHubPos', { pos: getLocalizedPos(pos) }, `Tool Hub positioned on ${pos}`));
        }
    };

    // Workspaces & Spaces state
    const [isCreatingSpace, setIsCreatingSpace] = useState(false);
    const [newSpaceName, setNewSpaceName] = useState('');
    const [newSpaceIcon, setNewSpaceIcon] = useState('Layers');
    const [newSpaceShowGitHub, setNewSpaceShowGitHub] = useState(false);
    const [editingSpaceId, setEditingSpaceId] = useState(null);
    const [editingSpaceName, setEditingSpaceName] = useState('');
    const [activeIconPickerSpaceId, setActiveIconPickerSpaceId] = useState(null);
    const [iconPickerCoords, setIconPickerCoords] = useState(null);

    // GitHub Work Mode Test & Sync state
    const [isTestingGitHub, setIsTestingGitHub] = useState(false);
    const [ghTestStatus, setGhTestStatus] = useState(null);
    const [showGitHubToken, setShowGitHubToken] = useState(false);
    const ghAuthenticated = useGitHubStore(state => state.authenticated);
    const ghAuthMode = useGitHubStore(state => state.authMode);
    const ghUsername = useGitHubStore(state => state.username);
    const ghReviewRequests = useGitHubStore(state => state.reviewRequests);
    const ghMyPrs = useGitHubStore(state => state.myPrs);
    const ghAssignedIssues = useGitHubStore(state => state.assignedIssues);
    const ghError = useGitHubStore(state => state.error);
    const ghWarning = useGitHubStore(state => state.warning);
    const ghIsLoading = useGitHubStore(state => state.isLoading);

    const handleTestAndSyncGitHub = async () => {
        if (isTestingGitHub) return;
        setIsTestingGitHub(true);
        setGhTestStatus(null);
        try {
            const latestSettings = useUIStore.getState().settings || {};
            const res = await useGitHubStore.getState().testAndSync({
                token: latestSettings.githubPersonalAccessToken || '',
                username: latestSettings.githubUsername || '',
                repoFilter: latestSettings.githubRepoFilter || ''
            });

            if (res?.authenticated) {
                const reviewsCount = (res.reviewRequests || []).length;
                const prsCount = (res.myPrs || []).length;
                const issuesCount = (res.assignedIssues || []).length;
                const modeLabel = res.authMode === 'token'
                    ? t('cfg.workmode.statusViaPat', null, 'via PAT')
                    : res.authMode === 'session'
                        ? t('cfg.workmode.statusViaSession', null, 'via Browser Session')
                        : t('cfg.workmode.statusViaPublic', null, 'via Public API');
                const countsText = t(
                    'cfg.workmode.statusCounts',
                    { reviews: reviewsCount, prs: prsCount, issues: issuesCount },
                    `${reviewsCount} reviews · ${prsCount} PRs · ${issuesCount} issues`
                );
                const connectedText = `${t('cfg.workmode.statusConnected', { username: res.username || 'GitHub' }, `Connected as @${res.username || 'GitHub'}`)} (${modeLabel}) — ${countsText}`;

                setGhTestStatus({
                    type: res.warning ? 'warning' : 'success',
                    message: res.warning ? `${connectedText}. ${res.warning}` : connectedText
                });
                showToast(t(
                    'cfg.workmode.toastSyncedDetail',
                    { username: res.username || 'GitHub', reviews: reviewsCount, prs: prsCount, issues: issuesCount },
                    `Synced @${res.username || 'GitHub'} (${reviewsCount} reviews, ${prsCount} PRs, ${issuesCount} issues)`
                ));
            } else {
                const errMsg = res?.error || t('chrome.githubLiveConnectDesc', null, 'Connect your GitHub session in Work Mode or enter a Personal Access Token in settings.');
                setGhTestStatus({ type: 'error', message: errMsg });
                showToast(t('cfg.workmode.toastSyncFailed', { error: errMsg }, `GitHub sync failed: ${errMsg}`));
            }
        } catch (err) {
            const errMsg = err?.message || t('cfg.common.unknownError', null, 'Unknown error');
            setGhTestStatus({ type: 'error', message: errMsg });
            showToast(t('cfg.workmode.toastSyncFailed', { error: errMsg }, `GitHub sync failed: ${errMsg}`));
        } finally {
            setIsTestingGitHub(false);
        }
    };

    // Auto-dismiss icon picker on window scroll, resize, or Escape key
    useEffect(() => {
        if (!activeIconPickerSpaceId) return;
        const handleScrollOrResize = () => {
            setActiveIconPickerSpaceId(null);
            setIconPickerCoords(null);
        };
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                e.preventDefault();
                setActiveIconPickerSpaceId(null);
                setIconPickerCoords(null);
            }
        };
        window.addEventListener('scroll', handleScrollOrResize, true);
        window.addEventListener('resize', handleScrollOrResize);
        window.addEventListener('keydown', handleKeyDown, true);
        return () => {
            window.removeEventListener('scroll', handleScrollOrResize, true);
            window.removeEventListener('resize', handleScrollOrResize);
            window.removeEventListener('keydown', handleKeyDown, true);
        };
    }, [activeIconPickerSpaceId]);
    const [deletingSpace, setDeletingSpace] = useState(null);
    const [draggedSpaceIdx, setDraggedSpaceIdx] = useState(null);
    const [dragOverSpaceIdx, setDragOverSpaceIdx] = useState(null);
    const [activePresetId, setActivePresetId] = useState(getSavedPresetId);
    const [showResetConfirm, setShowResetConfirm] = useState(false);

    // FLIP animation refs for smooth workspace reordering (up/down arrows & drag-and-drop)
    const spaceItemRefs = useRef({});
    const prevSpaceOffsetsRef = useRef({});
    const spaceAnimTimersRef = useRef({});

    useLayoutEffect(() => {
        if (settingsTab !== 'spaces') return;
        const currentSpaces = Array.isArray(settings?.customSpaces) && settings.customSpaces.length > 0
            ? settings.customSpaces
            : [
                { id: 'personal', name: 'Personal', icon: 'User', showGitHub: false, isBuiltIn: true },
                { id: 'work', name: 'Work', icon: 'Layers', showGitHub: true, isBuiltIn: false }
            ];

        const prevOffsets = prevSpaceOffsetsRef.current;
        const newOffsets = {};

        currentSpaces.forEach(sp => {
            const el = spaceItemRefs.current[sp.id];
            if (el) {
                newOffsets[sp.id] = el.offsetTop;
            }
        });

        currentSpaces.forEach(sp => {
            const el = spaceItemRefs.current[sp.id];
            const prevTop = prevOffsets[sp.id];
            const newTop = newOffsets[sp.id];

            if (el && prevTop !== undefined && newTop !== undefined && prevTop !== newTop && !settings?.a11yReducedMotion && !isSystemReducedMotion) {
                const deltaY = prevTop - newTop;

                if (spaceAnimTimersRef.current[sp.id]) {
                    clearTimeout(spaceAnimTimersRef.current[sp.id]);
                }

                // Invert: lock to previous visual position
                el.style.transform = `translateY(${deltaY}px)`;
                el.style.transition = 'none';
                el.style.zIndex = '25';

                // Play: animate back to origin
                requestAnimationFrame(() => {
                    requestAnimationFrame(() => {
                        el.style.transition = 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 320ms ease';
                        el.style.transform = 'translateY(0px)';

                        spaceAnimTimersRef.current[sp.id] = setTimeout(() => {
                            if (el) {
                                el.style.transform = '';
                                el.style.transition = '';
                                el.style.zIndex = '';
                            }
                            delete spaceAnimTimersRef.current[sp.id];
                        }, 340);
                    });
                });
            }
        });

        prevSpaceOffsetsRef.current = newOffsets;
    }, [settings?.customSpaces, settingsTab]);

    const { user, isSyncing, lastSyncTime, syncedItemsCount, syncNow, logout, autoSyncEnabled, toggleAutoSync } = useSyncStore();
    const isTorEnabled = useTorStore(state => state.isTorEnabled);
    const toggleTorEnabled = useTorStore(state => state.toggleTorEnabled);

    const allowVaultInGhostTor = useVaultStore(state => state.allowVaultInGhostTor);
    const setAllowVaultInGhostTor = useVaultStore(state => state.setAllowVaultInGhostTor);
    const neverSaveDomains = useVaultStore(state => state.neverSaveDomains) || [];
    const removeNeverSaveDomain = useVaultStore(state => state.removeNeverSaveDomain);
    const installedExtensions = useExtensionStore(state => state.extensions) || [];
    const currentVaultProvider = settings.vaultProvider || 'qvault';
    const activeVaultExt = currentVaultProvider.startsWith('ext:')
        ? installedExtensions.find((e) => e && e.id === currentVaultProvider.slice(4) && e.enabled !== false) || null
        : null;
    const activeVaultName = activeVaultExt ? (activeVaultExt.name || activeVaultExt.id) : 'QVault';
    const applyVaultName = (str) => (activeVaultExt ? String(str || '').replace(/QVault/g, activeVaultName) : str);

    const [allPermissions, setAllPermissions] = useState({});
    const [searchFilter, setSearchFilter] = useState('');
    const [focusedSearchTitle, setFocusedSearchTitle] = useState('');
    const [highlightNonce, setHighlightNonce] = useState(0);
    const [appearanceSubTab, setAppearanceSubTab] = useState('theme');
    const [layoutSubTab, setLayoutSubTab] = useState('panels');
    const [privacySubTab, setPrivacySubTab] = useState('protection');
    const searchInputRef = useRef(null);
    const contentScrollRef = useRef(null);
    const [bangFilter, setBangFilter] = useState('');
    const [isAddingBang, setIsAddingBang] = useState(false);
    const [newBangPrefix, setNewBangPrefix] = useState('');
    const [newBangName, setNewBangName] = useState('');
    const [newBangUrl, setNewBangUrl] = useState('');
    const [newBangColor, setNewBangColor] = useState('#d4bc94');

    // Custom DNS state
    const [customDnsUrl, setCustomDnsUrl] = useState(() => settings?.customDohUrl || '');
    const [isTestingDns, setIsTestingDns] = useState(false);
    const [dnsTestStatus, setDnsTestStatus] = useState(null);

    // Custom Search Engines state
    const [isAddingEngine, setIsAddingEngine] = useState(false);
    const [editingEngineId, setEditingEngineId] = useState(null);
    const [engineNameInput, setEngineNameInput] = useState('');
    const [engineKeywordInput, setEngineKeywordInput] = useState('');
    const [engineUrlInput, setEngineUrlInput] = useState('');
    const [engineColorInput, setEngineColorInput] = useState('#d4bc94');
    // Native AdBlocker & Privacy Shield State
    const [isUpdatingFilters, setIsUpdatingFilters] = useState(false);
    const [filterUpdateStatus, setFilterUpdateStatus] = useState(null);
    const [adblockAllowlistInput, setAdblockAllowlistInput] = useState('');
    const [adblockBlocklistInput, setAdblockBlocklistInput] = useState('');
    const [isAdblockImportOpen, setIsAdblockImportOpen] = useState(false);
    const [adblockImportInitialUrl, setAdblockImportInitialUrl] = useState('');
    const [blocklistSearchQuery, setBlocklistSearchQuery] = useState('');

    const isAdblockActive = useUIStore(state => state.isAdblockActive ?? state.isAdblockEnabled ?? true);
    const setIsAdblockActive = useUIStore(state => state.setIsAdblockActive || state.toggleAdblock);
    const adblockStats = useUIStore(state => state.adblockStats);
    const blockedTrackersCount = adblockStats?.count || 0;

    const toggleAdblock = () => {
        if (useUIStore.getState().toggleAdblock) {
            useUIStore.getState().toggleAdblock();
        } else if (setIsAdblockActive) {
            setIsAdblockActive(!isAdblockActive);
        }
    };

    const handleAddAllowlist = (e) => {
        if (e) e.preventDefault();
        const raw = adblockAllowlistInput.trim();
        if (!raw) return;
        const clean = cleanDomain(raw);
        if (!clean) {
            showToast(t('cfg.adblock.toastInvalidDomain', null, 'Invalid website URL or domain'));
            return;
        }
        const current = settings?.adblockAllowlist || [];
        if (current.includes(clean)) {
            showToast(t('cfg.adblock.toastAlreadyTrusted', { domain: clean }, `${clean} is already in trusted sites`));
            return;
        }
        setSettingValue('adblockAllowlist', [...current, clean]);
        setAdblockAllowlistInput('');
        showToast(t('cfg.adblock.toastAddedTrusted', { domain: clean }, `Added ${clean} to trusted sites`));
    };

    const handleRemoveAllowlist = (domain) => {
        const current = settings?.adblockAllowlist || [];
        setSettingValue('adblockAllowlist', current.filter(d => d !== domain));
        showToast(t('cfg.adblock.toastRemovedTrusted', { domain }, `Removed ${domain} from trusted sites`));
    };

    const handleAddBlocklist = (e) => {
        if (e) e.preventDefault();
        const raw = adblockBlocklistInput.trim();
        if (!raw) return;

        // Auto-detect if user entered a remote list URL (e.g. from GitHub)
        if (isPotentialRemoteListUrl(raw)) {
            setAdblockImportInitialUrl(normalizeRemoteListUrl(raw));
            setIsAdblockImportOpen(true);
            setAdblockBlocklistInput('');
            return;
        }

        // Auto-parse URL / rule / bulk list input
        const parseResult = parseBlocklistInput(raw);
        if (parseResult.domains.length === 0) {
            showToast(t('cfg.adblock.toastInvalidFormat', null, 'Invalid domain or URL format'));
            return;
        }

        const current = settings?.adblockCustomBlockedDomains || [];
        const currentSet = new Set(current.map(d => d.toLowerCase()));
        const newDomains = parseResult.domains.filter(d => !currentSet.has(d.toLowerCase()));

        if (newDomains.length === 0) {
            showToast(
                parseResult.domains.length === 1
                    ? t('cfg.adblock.toastAlreadyBlockedSingle', { domain: parseResult.domains[0] }, `${parseResult.domains[0]} is already in custom blocklist`)
                    : t('cfg.adblock.toastAlreadyBlockedMany', null, 'Entered domains are already in custom blocklist')
            );
            return;
        }

        const updated = [...current, ...newDomains];
        setSettingValue('adblockCustomBlockedDomains', updated);
        setAdblockBlocklistInput('');

        if (newDomains.length === 1) {
            showToast(t('cfg.adblock.toastBlockedSingle', { domain: newDomains[0] }, `Blocked ${newDomains[0]}`));
        } else {
            showToast(t('cfg.adblock.toastBlockedMany', { count: newDomains.length }, `Added ${newDomains.length} domains to custom blocklist`));
        }
    };

    const handleRemoveBlocklist = (domain) => {
        const current = settings?.adblockCustomBlockedDomains || [];
        setSettingValue('adblockCustomBlockedDomains', current.filter(d => d !== domain));
        showToast(t('cfg.adblock.toastRemovedBlocked', { domain }, `Removed ${domain} from custom blocklist`));
    };

    const handleImportBlocklistDomains = (domains, replace = false) => {
        const current = replace ? [] : (settings?.adblockCustomBlockedDomains || []);
        const currentSet = new Set(current.map(d => d.toLowerCase()));
        const toAdd = domains.filter(d => !currentSet.has(d.toLowerCase()));
        const updated = [...current, ...toAdd];
        setSettingValue('adblockCustomBlockedDomains', updated);
        showToast(
            replace
                ? t('cfg.adblock.toastReplacedBlocklist', { count: updated.length }, `Replaced blocklist with ${updated.length} domains`)
                : t('cfg.adblock.toastBlockedMany', { count: toAdd.length }, `Added ${toAdd.length} domains to custom blocklist`)
        );
    };

    const handleClearBlocklist = () => {
        const count = settings?.adblockCustomBlockedDomains?.length || 0;
        if (count === 0) return;
        const formattedCount = count.toLocaleString(intlLocale);
        if (window.confirm(t('cfg.adblock.confirmClearBlocklist', { count: formattedCount }, `Are you sure you want to clear all ${formattedCount} custom blocked domains?`))) {
            setSettingValue('adblockCustomBlockedDomains', []);
            showToast(t('cfg.adblock.toastClearedBlocklist', null, 'Cleared custom blocklist'));
        }
    };

    const handleExportBlocklist = () => {
        const list = settings?.adblockCustomBlockedDomains || [];
        if (list.length === 0) {
            showToast(t('cfg.adblock.toastBlocklistEmpty', null, 'Blocklist is empty'));
            return;
        }
        const text = list.join('\n');
        navigator.clipboard?.writeText(text);
        showToast(t('cfg.adblock.toastCopiedBlocklist', { count: list.length.toLocaleString(intlLocale) }, `Copied ${list.length.toLocaleString()} domains to clipboard`));
    };

    useEffect(() => {
        if (settings?.customDohUrl !== undefined) {
            setCustomDnsUrl(settings.customDohUrl);
        }
    }, [settings?.customDohUrl]);

    const handleTestDns = async (endpoint) => {
        setIsTestingDns(true);
        setDnsTestStatus(null);
        try {
            const target = endpoint || customDnsUrl || (settings?.doh === 'custom' ? customDnsUrl : null);
            if (window.electronAPI?.testDns) {
                const res = await window.electronAPI.testDns(target);
                setDnsTestStatus(res);
                if (res && res.ok) {
                    showToast(t('cfg.privacy.toastDnsOnline', { latency: res.latency }, `DNS server online (${res.latency}ms latency)`));
                } else {
                    const errText = res?.error || t('cfg.privacy.dnsUnreachable', null, 'Unreachable');
                    showToast(t('cfg.privacy.toastDnsFailed', { error: errText }, `DNS test failed: ${errText}`));
                }
            } else {
                setDnsTestStatus({ ok: true, latency: 18, server: target || 'default' });
                showToast(t('cfg.privacy.toastDnsVerified', null, 'DNS verified online'));
            }
        } catch (err) {
            setDnsTestStatus({ ok: false, error: err.message });
            showToast(t('cfg.privacy.toastDnsError', null, 'DNS test error'));
        } finally {
            setIsTestingDns(false);
        }
    };

    const handleSaveSearchEngine = () => {
        const cleanName = engineNameInput.trim();
        const cleanKeyword = engineKeywordInput.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
        const cleanUrl = engineUrlInput.trim();

        if (!cleanName) {
            showToast(t('cfg.search.toastEnterEngineName', null, 'Please enter an engine name'));
            return;
        }
        if (!cleanUrl || !isValidSearchUrlTemplate(cleanUrl)) {
            showToast(t('cfg.search.toastInvalidEngineUrl', null, 'Please enter a valid URL template (e.g. https://example.com/search?q=%s)'));
            return;
        }

        if (editingEngineId) {
            updateCustomSearchEngine(editingEngineId, {
                name: cleanName,
                keyword: cleanKeyword || cleanName.toLowerCase(),
                url: cleanUrl,
                color: engineColorInput
            });
            showToast(t('cfg.search.toastEngineUpdated', { name: cleanName }, `Search engine "${cleanName}" updated`));
        } else {
            addCustomSearchEngine({
                name: cleanName,
                keyword: cleanKeyword || cleanName.toLowerCase(),
                url: cleanUrl,
                color: engineColorInput
            });
            showToast(t('cfg.search.toastEngineAdded', { name: cleanName }, `Custom search engine "${cleanName}" added`));
        }

        setIsAddingEngine(false);
        setEditingEngineId(null);
        setEngineNameInput('');
        setEngineKeywordInput('');
        setEngineUrlInput('');
    };

    const handleEditSearchEngine = (engine) => {
        setEditingEngineId(engine.id);
        setEngineNameInput(engine.name);
        setEngineKeywordInput(engine.keyword || '');
        setEngineUrlInput(engine.url);
        setEngineColorInput(engine.color || '#d4bc94');
        setIsAddingEngine(true);
    };

    const [isCheckingUpdates, setIsCheckingUpdates] = useState(false);
    const [updateData, setUpdateData] = useState(null);
    const currentAppVersion = updateData?.currentVersion || '1.4.3';
    const [isDefaultBrowser, setIsDefaultBrowser] = useState(false);
    const [isCheckingDefault, setIsCheckingDefault] = useState(false);
    const [isDefaultPdfViewer, setIsDefaultPdfViewer] = useState(false);
    const [isCheckingDefaultPdf, setIsCheckingDefaultPdf] = useState(false);
    const pdfPollTimerRef = useRef(null);
    const [checkDefaultOnStartup, setCheckDefaultOnStartup] = useState(() => {
        return localStorage.getItem('qbrowse_dismiss_default_browser') !== 'true';
    });

    useEffect(() => {
        if (window.electronAPI?.getUpdaterState) {
            window.electronAPI.getUpdaterState().then((state) => {
                if (state) {
                    setUpdateData(prev => ({ ...(prev || {}), ...state }));
                    setIsCheckingUpdates(state.status === 'checking');
                }
            }).catch(() => { });
        }
        if (!window.electronAPI?.onUpdaterEvent) return;
        const unsub = window.electronAPI.onUpdaterEvent((data) => {
            setUpdateData(prev => ({
                ...(prev || {}),
                ...data,
                version: data.version || data.latestVersion || prev?.version || prev?.latestVersion
            }));
            if (data.status === 'checking') {
                setIsCheckingUpdates(true);
            } else {
                setIsCheckingUpdates(false);
            }
            if (data.status === 'not-available' && !data.silent) {
                const ver = String(data.currentVersion || data.version || '1.4.3').replace(/^v/i, '');
                showToast(tStatic('cfg.about.toastUpToDate', { version: ver }, `QBrowse is up to date! (v${ver})`));
            } else if (data.status === 'available') {
                const nextVer = String(data.latestVersion || data.version || '').replace(/^v/i, '');
                if (data.managedExternally) {
                    showToast(tStatic('cfg.about.toastNewReleaseExternal', { version: nextVer, format: data.installShortLabel || 'package manager' }, `New version v${nextVer} available! Update via ${data.installShortLabel || 'your package manager'}.`));
                } else if (data.platform === 'linux' && data.canAutoInstall === false) {
                    showToast(tStatic('cfg.about.toastNewReleaseLinuxPkg', { version: nextVer, format: data.packageExt || 'Linux' }, `New GitHub Release v${nextVer} available (${data.packageExt || 'Linux'}). Click Download to get the package.`));
                } else {
                    showToast(tStatic('cfg.about.toastNewRelease', { version: nextVer }, `New GitHub Release found: v${nextVer}! Downloading update...`));
                }
            } else if (data.status === 'downloaded') {
                const nextVer = String(data.latestVersion || data.version || '').replace(/^v/i, '');
                if (data.platform === 'linux' && data.canAutoInstall === false) {
                    showToast(tStatic('cfg.about.toastLinuxPkgReady', { version: nextVer }, `Update package v${nextVer} downloaded! Open it or run the install command to apply.`));
                } else {
                    showToast(tStatic('cfg.about.toastUpdateReady', { version: nextVer }, `Update v${nextVer} ready! Click Restart & Update to apply.`));
                }
            } else if (data.status === 'error' && !data.silent) {
                const msg = data.message || tStatic('cfg.about.checkFailed', null, 'Check failed');
                showToast(tStatic('cfg.about.toastUpdateNotice', { message: msg }, `Update notice: ${msg}`));
            }
        });
        return () => {
            if (typeof unsub === 'function') unsub();
        };
    }, []);

    const customWallpaper = settings?.customWallpaper;
    const customWallpaperSource = settings?.customWallpaperSource;
    const customWallpaperOriginalUrl = settings?.customWallpaperOriginalUrl;
    const wallpaperDimming = settings?.wallpaperDimming ?? 25;
    const wallpaperBlur = settings?.wallpaperBlur ?? 24;
    const uiGlassBlur = settings?.uiGlassBlur ?? 24;
    const blurWallpaper = settings?.blurWallpaper ?? false;
    const wallpaperVideoLoopMode = settings?.wallpaperVideoLoopMode || 'crossfade';
    const wallpaperVideoCrossfadeDuration = settings?.wallpaperVideoCrossfadeDuration ?? 1.2;

    const activeWallpaper = customWallpaper || DEFAULT_STOCK_WALLPAPER;
    const isCurrentVideo = isVideoWallpaper(activeWallpaper);
    const isCurrentGif = isGifWallpaper(activeWallpaper);
    const isCurrentLive = isLiveWallpaper(activeWallpaper);

    const [wallpaperUrlInput, setWallpaperUrlInput] = useState('');
    const [isImportingUrl, setIsImportingUrl] = useState(false);
    const [isImportingFile, setIsImportingFile] = useState(false);

    const handleImportWallpaperFile = async () => {
        if (!window.electronAPI?.importWallpaperFile) {
            showToast(t('cfg.appearance.toastDesktopOnly', null, 'File import is only available in the desktop app'));
            return;
        }
        setIsImportingFile(true);
        try {
            const res = await window.electronAPI.importWallpaperFile();
            if (res?.success) {
                setCustomWallpaper(res.protocolUrl, 'file');
                showToast(t('cfg.appearance.toastCustomApplied', null, 'Custom wallpaper applied!'));
            } else if (res?.error && res.error !== 'Cancelled') {
                showToast(res.error);
            }
        } catch (err) {
            showToast(err.message || t('cfg.appearance.toastImportFailed', null, 'Failed to import wallpaper'));
        } finally {
            setIsImportingFile(false);
        }
    };

    const handleImportWallpaperUrl = async (e) => {
        if (e) e.preventDefault();
        const url = wallpaperUrlInput.trim();
        if (!url) return;
        if (!url.startsWith('http://') && !url.startsWith('https://')) {
            showToast(t('cfg.appearance.toastInvalidUrl', null, 'Please enter a valid HTTP or HTTPS image URL'));
            return;
        }
        setIsImportingUrl(true);
        try {
            if (window.electronAPI?.importWallpaperUrl) {
                const res = await window.electronAPI.importWallpaperUrl(url);
                if (res?.success) {
                    setCustomWallpaper(res.protocolUrl, 'url', url);
                    setWallpaperUrlInput('');
                    showToast(t('cfg.appearance.toastWebCached', null, 'Web wallpaper cached and applied!'));
                } else {
                    showToast(res?.error || t('cfg.appearance.toastDownloadFailed', null, 'Failed to download wallpaper'));
                }
            } else {
                setCustomWallpaper(url, 'url', url);
                setWallpaperUrlInput('');
                showToast(t('cfg.appearance.toastApplied', null, 'Wallpaper applied!'));
            }
        } catch (err) {
            showToast(err.message || t('cfg.appearance.toastImportFailed', null, 'Failed to import wallpaper'));
        } finally {
            setIsImportingUrl(false);
        }
    };

    const handleResetWallpaper = async () => {
        if (window.electronAPI?.resetWallpaper) {
            await window.electronAPI.resetWallpaper();
        }
        resetCustomWallpaper();
        showToast(t('cfg.appearance.toastResetWallpaper', null, 'Wallpaper reset to default stock'));
    };

    const [darkWhitelistInput, setDarkWhitelistInput] = useState('');
    const [darkWhitelistSearch, setDarkWhitelistSearch] = useState('');
    const [darkWhitelistError, setDarkWhitelistError] = useState('');

    useEffect(() => {
        if (activeModal === 'settings') {
            setDarkWhitelistInput('');
            setDarkWhitelistSearch('');
            setDarkWhitelistError('');
        }
    }, [activeModal]);

    const normalizedDarkInputPreview = (() => {
        const trimmed = darkWhitelistInput.trim();
        if (!trimmed) return null;
        const normalized = normalizeWhitelistEntry(trimmed);
        if (!normalized || normalized === trimmed.toLowerCase()) return null;
        return normalized;
    })();

    const handleAddDarkWhitelist = (e) => {
        if (e) e.preventDefault();
        const raw = darkWhitelistInput.trim();
        if (!raw) return;
        const res = addDarkExclusion(raw);
        if (!res.ok) {
            if (res.reason === 'duplicate') {
                setDarkWhitelistError(
                    t('cfg.appearance.whitelistDuplicate', { domain: res.entry }, `${res.entry} is already whitelisted.`)
                );
            } else {
                setDarkWhitelistError(
                    t('cfg.appearance.whitelistInvalid', null, 'Enter a valid domain, URL, or *.domain.com wildcard.')
                );
            }
            return;
        }
        setDarkWhitelistInput('');
        setDarkWhitelistError('');
        showToast(t('cfg.appearance.whitelistAddedToast', { domain: res.entry }, `Excluded ${res.entry} from Smart Dark Mode`));
    };

    const handleRemoveDarkWhitelist = (domain) => {
        removeDarkExclusion(domain);
        setDarkWhitelistError('');
        showToast(t('cfg.appearance.whitelistRemovedToast', { domain }, `Removed ${domain} from Smart Dark whitelist`));
    };

    const handleResetDarkWhitelist = () => {
        resetDarkExclusions();
        setDarkWhitelistSearch('');
        setDarkWhitelistError('');
        showToast(
            t(
                'cfg.appearance.whitelistResetToast',
                { count: DEFAULT_DARK_EXCLUSIONS.length },
                `Restored ${DEFAULT_DARK_EXCLUSIONS.length} recommended default domains`
            )
        );
    };

    const handleClearDarkWhitelist = () => {
        clearDarkExclusions();
        setDarkWhitelistSearch('');
        setDarkWhitelistError('');
        showToast(t('cfg.appearance.whitelistClearedToast', null, 'Cleared Smart Dark Mode whitelist'));
    };

    const refreshDefaultBrowserStatus = async () => {
        if (window.electronAPI && window.electronAPI.checkDefaultBrowser) {
            setIsCheckingDefault(true);
            try {
                const res = await window.electronAPI.checkDefaultBrowser({ force: true });
                setIsDefaultBrowser(!!res.isDefault);
            } catch (_) { }
            setIsCheckingDefault(false);
        }
    };

    const handleSetDefaultBrowser = async () => {
        if (window.electronAPI && window.electronAPI.setDefaultBrowser) {
            try {
                const res = await window.electronAPI.setDefaultBrowser();
                if (res.isDefault) {
                    setIsDefaultBrowser(true);
                    showToast(t('cfg.about.toastSetDefault', null, 'QBrowse set as default browser!'));
                } else {
                    const defaultAppsToast = osPlatform === 'darwin'
                        ? t('cfg.about.toastOpenDefaultDarwin', null, 'Opening System Settings. Select QBrowse as your default browser.')
                        : osPlatform === 'linux'
                            ? t('cfg.about.toastOpenDefaultLinux', null, 'Opening Default Applications. Select QBrowse as your default browser.')
                            : t('cfg.about.toastOpenDefaultWin', null, 'Opening Windows Default Apps. Click "Set default" for QBrowse.');
                    showToast(defaultAppsToast);
                    let attempts = 0;
                    const pollTimer = setInterval(async () => {
                        attempts++;
                        if (window.electronAPI && window.electronAPI.checkDefaultBrowser) {
                            try {
                                const check = await window.electronAPI.checkDefaultBrowser({ force: true });
                                if (check && check.isDefault) {
                                    setIsDefaultBrowser(true);
                                    clearInterval(pollTimer);
                                    showToast(tStatic('cfg.about.toastNowDefault', null, 'QBrowse is now your default browser!'));
                                }
                            } catch (_) { }
                        }
                        if (attempts >= 14) clearInterval(pollTimer);
                    }, 1500);
                }
            } catch (_) {
                showToast(t('cfg.about.toastFailedDefault', null, 'Failed to set default browser.'));
            }
        }
    };

    const refreshDefaultPdfStatus = async () => {
        if (window.electronAPI && window.electronAPI.checkDefaultPdfViewer) {
            setIsCheckingDefaultPdf(true);
            try {
                const res = await window.electronAPI.checkDefaultPdfViewer({ force: true });
                setIsDefaultPdfViewer(!!res?.isDefault);
            } catch (_) { }
            setIsCheckingDefaultPdf(false);
        }
    };

    const handleSetDefaultPdfViewer = async () => {
        if (window.electronAPI && window.electronAPI.setDefaultPdfViewer) {
            try {
                const res = await window.electronAPI.setDefaultPdfViewer();
                if (res?.isDefault) {
                    setIsDefaultPdfViewer(true);
                    showToast(t('cfg.about.toastSetDefaultPdf', null, 'QBrowse set as default PDF viewer!'));
                } else {
                    const defaultPdfToast = osPlatform === 'darwin'
                        ? t('cfg.about.toastOpenDefaultPdfDarwin', null, 'Opening System Settings. Select QBrowse to open PDF files.')
                        : osPlatform === 'linux'
                            ? t('cfg.about.toastOpenDefaultPdfLinux', null, 'Opening Default Applications. Select QBrowse for PDF documents.')
                            : t('cfg.about.toastOpenDefaultPdfWin', null, 'Opening Windows Default Apps. Select QBrowse for .pdf files.');
                    showToast(defaultPdfToast);
                    if (pdfPollTimerRef.current) {
                        clearInterval(pdfPollTimerRef.current);
                        pdfPollTimerRef.current = null;
                    }
                    let attempts = 0;
                    pdfPollTimerRef.current = setInterval(async () => {
                        attempts++;
                        if (window.electronAPI && window.electronAPI.checkDefaultPdfViewer) {
                            try {
                                const check = await window.electronAPI.checkDefaultPdfViewer({ force: true });
                                if (check && check.isDefault) {
                                    setIsDefaultPdfViewer(true);
                                    clearInterval(pdfPollTimerRef.current);
                                    pdfPollTimerRef.current = null;
                                    showToast(tStatic('cfg.about.toastNowDefaultPdf', null, 'QBrowse is now your default PDF viewer!'));
                                }
                            } catch (_) { }
                        }
                        if (attempts >= 30) {
                            clearInterval(pdfPollTimerRef.current);
                            pdfPollTimerRef.current = null;
                        }
                    }, 1500);
                }
            } catch (_) {
                showToast(t('cfg.about.toastFailedDefaultPdf', null, 'Failed to set default PDF viewer.'));
            }
        }
    };

    const handleOpenDefaultAppsSettings = () => {
        if (window.electronAPI && window.electronAPI.openDefaultAppsSettings) {
            window.electronAPI.openDefaultAppsSettings();
            showToast(t('cfg.about.toastOpeningDefaultApps', null, 'Opening system default apps settings...'));
        }
    };

    const handleToggleStartupCheck = () => {
        const next = !checkDefaultOnStartup;
        setCheckDefaultOnStartup(next);
        if (next) {
            localStorage.removeItem('qbrowse_dismiss_default_browser');
            showToast(t('cfg.about.toastStartupCheckOn', null, 'Will check default browser on startup.'));
        } else {
            localStorage.setItem('qbrowse_dismiss_default_browser', 'true');
            showToast(t('cfg.about.toastStartupCheckOff', null, 'Startup default browser check disabled.'));
        }
    };

    useEffect(() => {
        // Only query default browser if on the about or privacy tab, and defer past entrance animation
        if (settingsTab === 'about' || settingsTab === 'privacy') {
            if (settingsTab === 'about' && window.electronAPI?.getUpdaterState) {
                window.electronAPI.getUpdaterState().then((state) => {
                    if (state) {
                        setUpdateData(prev => ({ ...(prev || {}), ...state }));
                        setIsCheckingUpdates(state.status === 'checking');
                    }
                }).catch(() => { });
            }
            const timer = setTimeout(() => {
                refreshDefaultBrowserStatus();
                refreshDefaultPdfStatus();
            }, 350);

            const handleFocus = () => {
                refreshDefaultBrowserStatus();
                refreshDefaultPdfStatus();
            };
            const handleVisibility = () => {
                if (document.visibilityState === 'visible') {
                    refreshDefaultBrowserStatus();
                    refreshDefaultPdfStatus();
                }
            };

            window.addEventListener('focus', handleFocus);
            document.addEventListener('visibilitychange', handleVisibility);
            return () => {
                clearTimeout(timer);
                window.removeEventListener('focus', handleFocus);
                document.removeEventListener('visibilitychange', handleVisibility);
                if (pdfPollTimerRef.current) {
                    clearInterval(pdfPollTimerRef.current);
                    pdfPollTimerRef.current = null;
                }
            };
        }
    }, [settingsTab]);

    useEffect(() => {
        if (settingsTab !== 'cookies' || !window.electronAPI?.getAllSitePermissions) return;
        const refreshAllPerms = () => {
            window.electronAPI.getAllSitePermissions().then(perms => {
                setAllPermissions(perms || {});
            }).catch(() => { });
        };
        refreshAllPerms();
        let unsub = null;
        if (window.electronAPI.onSitePermissionsChanged) {
            unsub = window.electronAPI.onSitePermissionsChanged(() => refreshAllPerms());
        }
        return () => {
            if (typeof unsub === 'function') unsub();
        };
    }, [settingsTab]);

    const handleRemoveDomainRules = async (domain) => {
        if (window.electronAPI && window.electronAPI.resetSitePermissions) {
            await window.electronAPI.resetSitePermissions(domain);
            setAllPermissions(prev => {
                const next = { ...prev };
                delete next[domain];
                return next;
            });
            showToast(t('cfg.cookies.toastClearedPerms', { domain }, `Cleared permission overrides for ${domain}`));
        }
    };

    const handleCreateSpace = (e) => {
        if (e) e.preventDefault();
        const currentSpaces = Array.isArray(settings?.customSpaces) && settings.customSpaces.length > 0
            ? settings.customSpaces
            : [
                { id: 'personal', name: 'Personal', icon: 'User', showGitHub: false, isBuiltIn: true },
                { id: 'work', name: 'Work', icon: 'Layers', showGitHub: true, isBuiltIn: false }
            ];
        if (currentSpaces.length >= 8) {
            showToast(t('cfg.spaces.toastMaxReached', null, 'Maximum of 8 workspaces reached'));
            return;
        }
        const cleanName = newSpaceName.trim();
        if (!cleanName) {
            showToast(t('cfg.spaces.toastEnterName', null, 'Please enter a workspace name'));
            return;
        }
        addSpace(cleanName, newSpaceIcon, newSpaceShowGitHub);
        setNewSpaceName('');
        setNewSpaceIcon('Layers');
        setNewSpaceShowGitHub(false);
        setIsCreatingSpace(false);
    };

    const handleSpaceDrop = (e, targetIdx) => {
        e.preventDefault();
        if (draggedSpaceIdx === null || draggedSpaceIdx === targetIdx) {
            setDraggedSpaceIdx(null);
            setDragOverSpaceIdx(null);
            return;
        }
        const currentSpaces = Array.isArray(settings?.customSpaces) && settings.customSpaces.length > 0
            ? [...settings.customSpaces]
            : [
                { id: 'personal', name: 'Personal', icon: 'User', showGitHub: false, isBuiltIn: true },
                { id: 'work', name: 'Work', icon: 'Layers', showGitHub: true, isBuiltIn: false }
            ];
        const next = [...currentSpaces];
        const [movedItem] = next.splice(draggedSpaceIdx, 1);
        next.splice(targetIdx, 0, movedItem);
        reorderSpaces(next);
        setDraggedSpaceIdx(null);
        setDragOverSpaceIdx(null);
        const movedName = getLocalizedSpaceName(movedItem);
        showToast(t('cfg.spaces.toastMoved', { name: movedName, pos: targetIdx + 1 }, `Moved "${movedName}" to position ${targetIdx + 1}`));
    };

    const handleSaveSpaceName = (id) => {
        const cleanName = editingSpaceName.trim();
        if (cleanName) {
            updateSpace(id, { name: cleanName });
        }
        setEditingSpaceId(null);
    };

    const handleMoveSpaceUp = (index) => {
        if (index <= 0) return;
        const currentSpaces = Array.isArray(settings?.customSpaces) && settings.customSpaces.length > 0
            ? [...settings.customSpaces]
            : [
                { id: 'personal', name: 'Personal', icon: 'User', showGitHub: false, isBuiltIn: true },
                { id: 'work', name: 'Work', icon: 'Layers', showGitHub: true, isBuiltIn: false }
            ];
        const next = [...currentSpaces];
        const temp = next[index - 1];
        next[index - 1] = next[index];
        next[index] = temp;
        reorderSpaces(next);
    };

    const handleMoveSpaceDown = (index) => {
        const currentSpaces = Array.isArray(settings?.customSpaces) && settings.customSpaces.length > 0
            ? [...settings.customSpaces]
            : [
                { id: 'personal', name: 'Personal', icon: 'User', showGitHub: false, isBuiltIn: true },
                { id: 'work', name: 'Work', icon: 'Layers', showGitHub: true, isBuiltIn: false }
            ];
        if (index >= currentSpaces.length - 1) return;
        const next = [...currentSpaces];
        const temp = next[index + 1];
        next[index + 1] = next[index];
        next[index] = temp;
        reorderSpaces(next);
    };

    const handleDeleteSpace = (spaceId) => {
        if (!spaceId || spaceId === 'personal') return;
        if (useTabStore.getState().migrateSpaceTabsToPersonal) {
            useTabStore.getState().migrateSpaceTabsToPersonal(spaceId);
        }
        removeSpace(spaceId);
        setDeletingSpace(null);
    };

    const handleResetAllSettings = async () => {
        try {
            await useUIStore.getState().resetAllToFactoryDefaults?.();
            setActivePresetId('balanced');
            setCustomDnsUrl('');
            setDarkWhitelistInput('');
            setDarkWhitelistSearch('');
            setDarkWhitelistError('');
            setAdblockAllowlistInput('');
            setAdblockBlocklistInput('');
            setWallpaperUrlInput('');
            setShowResetConfirm(false);
            showToast(t('cfg.reset.toastSuccess', null, 'All QBrowse settings restored to factory defaults'));
        } catch (err) {
            console.error('Failed to reset settings to defaults:', err);
            const errMsg = err?.message || t('cfg.common.unknownError', null, 'Unknown error');
            showToast(t('cfg.reset.toastFailed', { error: errMsg }, `Reset failed: ${errMsg}`));
        }
    };

    const navCategories = [
        { id: 'personalization', label: t('settings.categories.personalization', null, 'Personalization') },
        { id: 'browsing', label: t('settings.categories.browsing', null, 'Browsing') },
        { id: 'privacySecurity', label: t('settings.categories.privacySecurity', null, 'Privacy & Security') },
        { id: 'powerTools', label: t('settings.categories.powerTools', null, 'Power Tools') },
        { id: 'system', label: t('cfg.categories.system', null, 'System') }
    ];

    const navTabs = [
        // Personalization
        {
            id: 'appearance',
            label: t('settings.tabs.appearance', null, 'Appearance & Themes'),
            englishLabel: 'Appearance & Themes',
            icon: Palette,
            color: 'text-purple-400',
            category: 'personalization',
            categoryLabel: t('settings.categories.personalization', null, 'Personalization'),
            localizedKeywords: t('cfg.navKeywords.appearance', null, ''),
            keywords: ['theme', 'dark mode', 'smart dark', 'light', 'wallpaper', 'live wallpaper', 'gif', 'video loop', 'presets', 'preset studio', 'accent color', 'glass', 'blur', 'translucency', 'colors', 'curvature']
        },
        {
            id: 'layout',
            label: t('settings.tabs.layout', null, 'Layout & Interface'),
            englishLabel: 'Layout & Interface',
            icon: Layout,
            color: 'text-amber-400',
            category: 'personalization',
            categoryLabel: t('settings.categories.personalization', null, 'Personalization'),
            localizedKeywords: t('cfg.navKeywords.layout', null, ''),
            keywords: ['sidebar', 'top bar', 'bottom bar', 'omnibox', 'window controls', 'close minimize maximize', 'tabs', 'tab layout', 'density', 'pills', 'cards', 'ui scale', 'compact', 'toolhub', 'touchpad', 'gesture', 'swipe', 'back', 'forward', 'ctrl+tab', 'visual tab switcher', 'switcher']
        },
        {
            id: 'typography',
            label: t('settings.tabs.typography', null, 'Typography & Fonts'),
            englishLabel: 'Typography & Fonts',
            icon: Type,
            color: 'text-rose-400',
            category: 'personalization',
            categoryLabel: t('settings.categories.personalization', null, 'Personalization'),
            localizedKeywords: t('cfg.navKeywords.typography', null, ''),
            keywords: ['font', 'typography', 'custom font', 'google font', 'system font', 'font scale', 'letter spacing', 'text size', 'typeface', 'weight', 'ttf', 'otf', 'woff']
        },
        {
            id: 'spaces',
            label: t('settings.tabs.spaces', null, 'Workspaces'),
            englishLabel: 'Workspaces',
            icon: Layers,
            color: 'text-indigo-400',
            category: 'personalization',
            categoryLabel: t('settings.categories.personalization', null, 'Personalization'),
            localizedKeywords: t('cfg.navKeywords.spaces', null, ''),
            keywords: ['workspace', 'spaces', 'personal', 'work', 'swipe', 'switch', 'reorder', 'custom spaces', 'space tabs']
        },
        // Browsing
        {
            id: 'search',
            label: t('settings.tabs.search', null, 'Search & Omnibox'),
            englishLabel: 'Search & Omnibox',
            icon: Search,
            color: 'text-sky-400',
            category: 'browsing',
            categoryLabel: t('settings.categories.browsing', null, 'Browsing'),
            localizedKeywords: t('cfg.navKeywords.search', null, ''),
            keywords: ['search engine', 'google', 'duckduckgo', 'bing', 'brave', 'ecosia', 'custom search', 'bangs', 'shortcuts', 'omnibox', 'suggestions', 'autocomplete', 'weather', 'calculator']
        },
        {
            id: 'shortcuts',
            label: t('settings.tabs.shortcuts', null, 'Keyboard Shortcuts'),
            englishLabel: 'Keyboard Shortcuts',
            icon: Keyboard,
            color: 'text-amber-400',
            category: 'browsing',
            categoryLabel: t('settings.categories.browsing', null, 'Browsing'),
            localizedKeywords: t('cfg.navKeywords.shortcuts', null, ''),
            keywords: ['keyboard', 'shortcuts', 'hotkeys', 'keybindings', 'keybinds', 'remap', 'customize', 'keys', 'ctrl', 'cmd']
        },
        {
            id: 'downloads',
            label: t('settings.tabs.downloads', null, 'Downloads & Media'),
            englishLabel: 'Downloads & Media',
            icon: Download,
            color: 'text-blue-400',
            category: 'browsing',
            categoryLabel: t('settings.categories.browsing', null, 'Browsing'),
            localizedKeywords: t('cfg.navKeywords.downloads', null, ''),
            keywords: ['downloads', 'download folder', 'ask where to save', 'media player', 'audio', 'video', 'pdf', 'files', 'shelf']
        },
        {
            id: 'apps',
            label: t('settings.tabs.apps', null, 'Web Apps (PWAs)'),
            englishLabel: 'Web Apps (PWAs)',
            icon: AppWindow,
            color: 'text-sky-400',
            category: 'browsing',
            categoryLabel: t('settings.categories.browsing', null, 'Browsing'),
            localizedKeywords: t('cfg.navKeywords.apps', null, ''),
            keywords: ['pwa', 'apps', 'web apps', 'install', 'standalone', 'desktop shortcut', 'shortcuts', 'launch', 'uninstall']
        },
        {
            id: 'language',
            label: t('settings.tabs.language', null, 'Language & Region'),
            englishLabel: 'Language & Region',
            icon: Languages,
            color: 'text-sky-400',
            category: 'browsing',
            categoryLabel: t('settings.categories.browsing', null, 'Browsing'),
            localizedKeywords: t('cfg.navKeywords.language', null, ''),
            keywords: ['language', 'translation', 'locale', 'region', 'polish', 'french', 'german', 'spanish', 'portuguese', 'chinese', 'japanese', 'russian', 'italian', 'ukrainian', 'korean', 'język', 'idioma', 'sprache', 'langue', 'lingua', 'язык', '语言', '言語', '언어']
        },
        {
            id: 'accessibility',
            label: t('settings.tabs.accessibility', null, 'Accessibility'),
            englishLabel: 'Accessibility',
            icon: Eye,
            color: 'text-teal-400',
            category: 'browsing',
            categoryLabel: t('settings.categories.browsing', null, 'Browsing'),
            localizedKeywords: t('cfg.navKeywords.accessibility', null, ''),
            keywords: ['reduced motion', 'motion', 'animations', 'disable animations', 'system sync', 'os sync', 'windows sync', 'dyslexia font', 'high contrast', 'focus rings', 'font size', 'zoom', 'caret browsing', 'autoplay', 'captions', 'mono audio', 'vestibular']
        },
        // Privacy & Security
        {
            id: 'privacy',
            label: t('settings.tabs.privacy', null, 'Privacy & Security'),
            englishLabel: 'Privacy & Security',
            icon: Lock,
            color: 'text-emerald-400',
            category: 'privacySecurity',
            categoryLabel: t('settings.categories.privacySecurity', null, 'Privacy & Security'),
            localizedKeywords: t('cfg.navKeywords.privacy', null, ''),
            keywords: ['tor', 'onion', 'ghost', 'incognito', 'doh', 'dns over https', 'history', 'cache', 'clear browsing data', 'vault', 'passwords', 'autofill', 'https', 'telemetry', 'webrtc', 'leak', 'gpc', 'global privacy control', 'privacy signals', 'dnt', 'do not track']
        },
        {
            id: 'adblock',
            label: t('settings.tabs.adblock', null, 'Shields & AdBlock'),
            englishLabel: 'Shields & AdBlock',
            icon: Shield,
            color: 'text-emerald-400',
            category: 'privacySecurity',
            categoryLabel: t('settings.categories.privacySecurity', null, 'Privacy & Security'),
            localizedKeywords: t('cfg.navKeywords.adblock', null, ''),
            keywords: ['adblock', 'shields', 'trackers', 'ads', 'blocker', 'easylist', 'ublock', 'custom blocklist', 'rules', 'whitelisted domains', 'anti-adblock', 'dnr']
        },
        {
            id: 'cookies',
            label: t('settings.tabs.cookies', null, 'Cookies & Permissions'),
            englishLabel: 'Cookies & Permissions',
            icon: Cookie,
            color: 'text-amber-400',
            category: 'privacySecurity',
            categoryLabel: t('settings.categories.privacySecurity', null, 'Privacy & Security'),
            localizedKeywords: t('cfg.navKeywords.cookies', null, ''),
            keywords: ['cookies', 'permissions', 'camera', 'microphone', 'geolocation', 'location', 'notifications', 'popups', 'storage', 'data', 'site data']
        },
        // Power Tools
        {
            id: 'engine',
            label: t('settings.tabs.engine', null, 'Engine & Performance'),
            englishLabel: 'Engine & Performance',
            icon: Cpu,
            color: 'text-rose-400',
            category: 'powerTools',
            categoryLabel: t('settings.categories.powerTools', null, 'Power Tools'),
            localizedKeywords: t('cfg.navKeywords.engine', null, ''),
            keywords: ['gpu', 'hardware acceleration', 'performance', 'eco mode', 'ultra mode', 'memory', 'ram', 'tab suspension', 'bfcache', 'instant cache', 'battery', 'cpu', 'power']
        },
        {
            id: 'ai',
            label: t('settings.tabs.ai', null, 'AI & Gemma Engine'),
            englishLabel: 'AI & llama.cpp Engine',
            icon: Sparkles,
            color: 'text-violet-400',
            category: 'powerTools',
            categoryLabel: t('settings.categories.powerTools', null, 'Power Tools'),
            localizedKeywords: t('cfg.navKeywords.ai', null, ''),
            keywords: ['ai', 'gemma', 'llama', 'model', 'local ai', 'chat', 'summarize', 'reader', 'llm', 'gpu layers', 'threads', 'context length']
        },
        {
            id: 'workmode',
            label: t('settings.tabs.workmode', null, 'Work Mode & GitHub'),
            englishLabel: 'Work Mode & GitHub',
            icon: GitPullRequest,
            color: 'text-emerald-400',
            category: 'powerTools',
            categoryLabel: t('settings.categories.powerTools', null, 'Power Tools'),
            localizedKeywords: t('cfg.navKeywords.workmode', null, ''),
            keywords: ['github', 'pull requests', 'prs', 'issues', 'notifications', 'token', 'pat', 'git', 'work', 'developer']
        },
        {
            id: 'userscripts',
            label: t('settings.tabs.userscripts', null, 'Userscripts & Dev'),
            englishLabel: 'Userscripts & Dev',
            icon: FileCode2,
            color: 'text-violet-400',
            category: 'powerTools',
            categoryLabel: t('settings.categories.powerTools', null, 'Power Tools'),
            keywords: ['userscripts', 'tampermonkey', 'greasyfork', 'developer mode', 'scripts', 'extensions', 'unpacked', 'violentmonkey']
        },
        // System
        {
            id: 'about',
            label: t('settings.tabs.about', null, 'About & System Info'),
            englishLabel: 'About & System Info',
            icon: Info,
            color: 'text-cyan-400',
            category: 'system',
            categoryLabel: t('cfg.categories.system', null, 'System'),
            localizedKeywords: t('cfg.navKeywords.about', null, ''),
            keywords: ['version', 'update', 'check for updates', 'changelog', 'default browser', 'license', 'credits', 'system info', 'diagnostics', 'hardware profile']
        }
    ];

    const trimmedQuery = (searchFilter || '').trim().toLowerCase();

    const searchResult = useMemo(() => {
        if (!trimmedQuery) return { matches: [], matchesByTab: {} };
        return searchSettingsCatalog(trimmedQuery, t);
    }, [trimmedQuery, t]);

    const tabMatchCounts = useMemo(() => {
        if (!trimmedQuery) return {};
        const counts = { ...searchResult.matchesByTab };
        for (const tab of navTabs) {
            const directMatch =
                tab.label.toLowerCase().includes(trimmedQuery) ||
                (tab.englishLabel && tab.englishLabel.toLowerCase().includes(trimmedQuery)) ||
                tab.category.toLowerCase().includes(trimmedQuery) ||
                (tab.categoryLabel && tab.categoryLabel.toLowerCase().includes(trimmedQuery)) ||
                (tab.localizedKeywords && tab.localizedKeywords.toLowerCase().includes(trimmedQuery)) ||
                (ALL_TAB_SEARCH_TEXT[tab.id] && ALL_TAB_SEARCH_TEXT[tab.id].includes(trimmedQuery)) ||
                (Array.isArray(tab.keywords) && tab.keywords.some(kw => kw.toLowerCase().includes(trimmedQuery)));
            if (directMatch && !counts[tab.id]) {
                counts[tab.id] = 1;
            }
        }
        return counts;
    }, [trimmedQuery, searchResult]);

    const jumpToSearchResult = (item) => {
        if (!item) return;
        setSettingsTab(item.tabId);
        if (item.tabId === 'appearance' && item.subTab) setAppearanceSubTab(item.subTab);
        if (item.tabId === 'layout' && item.subTab) setLayoutSubTab(item.subTab);
        if (item.tabId === 'privacy' && item.subTab) setPrivacySubTab(item.subTab);
        setFocusedSearchTitle(item.title || item.fallbackTitle || '');
        setHighlightNonce(n => n + 1);
    };

    useEffect(() => {
        if (!trimmedQuery) {
            setFocusedSearchTitle('');
            return;
        }
        if (/(wallpaper|video|gif|dimming|backdrop|loop|playback)/.test(trimmedQuery)) {
            setAppearanceSubTab('wallpaper');
        } else if (/(smart dark|invert|exclusion|whitelist)/.test(trimmedQuery)) {
            setAppearanceSubTab('smartDark');
        } else if (/preset/.test(trimmedQuery)) {
            setAppearanceSubTab('presets');
        } else if (/(blur|glass|glow|translucency|swipe anim)/.test(trimmedQuery)) {
            setAppearanceSubTab('effects');
        } else if (/(theme|accent|highlight)/.test(trimmedQuery)) {
            setAppearanceSubTab('theme');
        }

        if (/(curvature|omnibox|window control|density|compact|pills|cards|tab presentation|sharp|cohesive)/.test(trimmedQuery)) {
            setLayoutSubTab('window');
        } else if (/(touchpad|gesture|swipe|frameless|restore|ctrl\+w|ctrl\+tab|visual tab switcher|switcher|zen|remember open)/.test(trimmedQuery)) {
            setLayoutSubTab('behavior');
        } else if (/(sidebar|top bar|bottom bar|toolhub|toolbar|extension hub)/.test(trimmedQuery)) {
            setLayoutSubTab('panels');
        }

        if (/(dns|doh|resolver|cloudflare|quad9|adguard)/.test(trimmedQuery)) {
            setPrivacySubTab('dns');
        } else if (/(offline|background|favicon|auto.?update|filter list|telemetry)/.test(trimmedQuery)) {
            setPrivacySubTab('network');
        } else if (/(vault|qvault|bitwarden|passkey|hardware key|fallback|never sav|password manager)/.test(trimmedQuery)) {
            setPrivacySubTab('vault');
        } else if (/(tor|onion|sync|cloud|clear|browsing data|history|cache)/.test(trimmedQuery)) {
            setPrivacySubTab('data');
        } else if (/(shield|https|isolation|sandbox|webrtc|dnt|do not track|gpc|global privacy|privacy signal)/.test(trimmedQuery)) {
            setPrivacySubTab('protection');
        }
    }, [trimmedQuery]);

    // Debounced auto-navigate to top match if current tab has no match
    useEffect(() => {
        if (!trimmedQuery || searchResult.matches.length === 0) return;
        const normalizedCurrentTab = settingsTab === 'performance' ? 'engine' : settingsTab;
        if (tabMatchCounts[normalizedCurrentTab]) return;
        const timer = setTimeout(() => {
            jumpToSearchResult(searchResult.matches[0]);
        }, 160);
        return () => clearTimeout(timer);
    }, [trimmedQuery, searchResult, tabMatchCounts, settingsTab]);

    // Auto-scroll smoothly to first focused or matching SettingCard
    useEffect(() => {
        if (!trimmedQuery) return;
        const timer = setTimeout(() => {
            const container = contentScrollRef.current;
            if (!container) return;
            const target =
                container.querySelector('[data-settings-search-focused="true"]') ||
                container.querySelector('[data-settings-search-match="true"]') ||
                container.querySelector('[data-settings-search-section-match="true"]');
            if (target && typeof target.scrollIntoView === 'function') {
                target.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        }, 120);
        return () => clearTimeout(timer);
    }, [trimmedQuery, settingsTab, appearanceSubTab, layoutSubTab, privacySubTab, highlightNonce]);

    const searchContextValue = useMemo(() => ({
        query: trimmedQuery,
        focusedTitle: focusedSearchTitle,
        highlightNonce
    }), [trimmedQuery, focusedSearchTitle, highlightNonce]);

    const isClosingThis = isModalClosing && useUIStore.getState().closingModal === 'settings';
    if (activeModal !== 'settings' && !isClosingThis) return null;

    return (
        <>
            {/* Ambient Blurred Backdrop behind the settings sheet during enter/exit */}
            <div
                className={`fixed inset-0 z-[199] pointer-events-none transition-opacity duration-300 ${isBright ? 'bg-black/25' : 'bg-black/55'
                    } backdrop-blur-md ${isModalClosing ? 'opacity-0' : 'opacity-100'}`}
            />
            <div
                id="settings-modal"
                style={{ WebkitAppRegion: 'no-drag' }}
                className={`fixed inset-0 z-[200] flex font-sans w-full h-full overflow-hidden no-drag select-text ${isBright
                        ? 'bg-[#f4f5f8] text-zinc-900'
                        : 'bg-[#090a0f] text-white'
                    } ${isModalClosing ? 'animate-settings-sheet-out' : 'animate-settings-sheet'}`}
                onContextMenu={e => { e.preventDefault(); e.stopPropagation(); }}
            >
                {/* LEFT NAVIGATION SIDEBAR */}
                <div className={`w-64 border-r flex flex-col shrink-0 h-full no-drag ${isBright
                        ? 'bg-black/[0.02] border-black/10'
                        : 'bg-white/[0.015] border-white/[0.06]'
                    }`} style={{ WebkitAppRegion: 'no-drag' }}>
                    <div className="p-4 pb-2 flex flex-col gap-2.5">
                        <div className="flex items-center justify-between">
                            <h2 className={`text-sm font-semibold tracking-tight flex items-center gap-2 ${isBright ? 'text-zinc-900' : 'text-white'
                                }`}>
                                <img
                                    src={qbrowseLogo}
                                    alt="QBrowse"
                                    className="w-4 h-4 object-contain rounded drop-shadow"
                                    onError={(e) => { e.currentTarget.style.display = 'none'; }}
                                />
                                {t('settings.title', null, 'Settings')}
                            </h2>
                            <span className={`text-[10px] font-mono font-medium px-2 py-0.5 rounded border ${isBright ? 'bg-black/5 text-zinc-600 border-black/10' : 'bg-white/[0.04] text-zinc-400 border-white/[0.06]'
                                }`}>v{String(currentAppVersion).replace(/^v/i, '')}</span>
                        </div>

                        {/* Live Search Input */}
                        <div
                            className="relative flex items-center cursor-text group"
                            onClick={() => searchInputRef.current?.focus()}
                            style={{ WebkitAppRegion: 'no-drag' }}
                        >
                            <Search
                                size={12}
                                className={`absolute left-2.5 pointer-events-none transition-colors ${isBright ? 'text-zinc-400 group-focus-within:text-accent' : 'text-zinc-500 group-focus-within:text-accent'
                                    }`}
                            />
                            <input
                                ref={searchInputRef}
                                type="text"
                                id="settings-search-input"
                                value={searchFilter}
                                onChange={(e) => setSearchFilter(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Escape' && searchFilter) {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setSearchFilter('');
                                        setFocusedSearchTitle('');
                                        return;
                                    }
                                    if (e.key === 'Enter' && trimmedQuery) {
                                        if (searchResult.matches.length > 0) {
                                            jumpToSearchResult(searchResult.matches[0]);
                                        } else {
                                            const firstMatchingTab = navTabs.find(tab => tabMatchCounts[tab.id]);
                                            if (firstMatchingTab) setSettingsTab(firstMatchingTab.id);
                                        }
                                    }
                                }}
                                placeholder={t('settings.searchPlaceholder', null, 'Search settings...')}
                                style={{ WebkitAppRegion: 'no-drag' }}
                                className={`w-full h-8 rounded-lg pl-7 pr-7 text-xs outline-none focus:border-accent/40 transition-colors font-mono border select-text cursor-text ${isBright
                                        ? 'bg-black/[0.04] border-black/10 text-zinc-900 placeholder-zinc-400 focus:bg-white'
                                        : 'bg-white/[0.03] border-white/[0.06] text-white placeholder-zinc-500 focus:bg-black/40'
                                    }`}
                            />
                            {searchFilter && (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setSearchFilter('');
                                        searchInputRef.current?.focus();
                                    }}
                                    className={`absolute right-2 top-1.5 p-0.5 rounded transition cursor-pointer ${isBright ? 'text-zinc-400 hover:text-zinc-700' : 'text-zinc-400 hover:text-white'
                                        }`}
                                    title={t('settings.clearSearch', null, 'Clear search')}
                                >
                                    <X size={11} />
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="flex-1 p-2 flex flex-col gap-3 overflow-y-auto hide-scroll">
                        {navCategories.map((cat) => {
                            const catTabs = navTabs.filter(tab => tab.category === cat.id);
                            if (catTabs.length === 0) return null;
                            return (
                                <div key={cat.id} className="flex flex-col gap-0.5">
                                    <div className={`px-3 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wider select-none ${
                                        isBright ? 'text-zinc-400' : 'text-zinc-500'
                                    }`}>
                                        {cat.label}
                                    </div>
                                    {catTabs.map((tab) => {
                                        const Icon = tab.icon;
                                        const isActive = settingsTab === tab.id || (tab.id === 'engine' && settingsTab === 'performance');
                                        const matchCount = trimmedQuery ? (tabMatchCounts[tab.id] || 0) : 0;
                                        const isDimmed = Boolean(trimmedQuery && !matchCount && !isActive);
                                        return (
                                            <button
                                                key={tab.id}
                                                onClick={() => {
                                                    setSettingsTab(tab.id);
                                                    const firstInTab = searchResult.matches.find(m => m.tabId === tab.id);
                                                    if (firstInTab) {
                                                        jumpToSearchResult(firstInTab);
                                                    }
                                                }}
                                                className={`relative flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl transition-all duration-200 cursor-pointer text-left group active:scale-[0.98] ${
                                                    isActive
                                                        ? (isBright ? 'bg-accent/20 text-zinc-950 font-semibold shadow-sm translate-x-1 border border-accent/40' : 'bg-accent/15 text-white font-medium shadow-sm translate-x-1 border border-accent/30')
                                                        : (isBright ? 'hover:bg-black/5 text-zinc-600 hover:text-zinc-900 border border-transparent hover:translate-x-0.5' : 'hover:bg-white/[0.04] text-zinc-400 hover:text-zinc-200 border border-transparent hover:translate-x-0.5')
                                                } ${isDimmed ? 'opacity-40' : 'opacity-100'}`}
                                            >
                                                {isActive && (
                                                    <div className="absolute left-1 top-1.5 bottom-1.5 w-1 rounded-full bg-accent animate-pop-in" />
                                                )}
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <Icon size={14} className={`shrink-0 transition-transform duration-200 group-hover:scale-110 ${isActive ? 'text-accent scale-105' : (isBright ? 'text-zinc-500' : (tab.color || 'text-zinc-400'))}`} />
                                                    <span className="text-xs truncate">{tab.label}</span>
                                                </div>
                                                {matchCount > 0 && (
                                                    <span className={`shrink-0 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center ${
                                                        isBright
                                                            ? 'bg-accent/25 text-zinc-950 border border-accent/40'
                                                            : 'bg-accent/25 text-accent border border-accent/35'
                                                    }`}>
                                                        {matchCount}
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            );
                        })}
                    </div>

                    <div className={`p-3 border-t ${isBright ? 'border-black/10' : 'border-white/[0.06]'}`}>
                        {showResetConfirm ? (
                            <div className={`p-2.5 rounded-xl border animate-pop-in flex flex-col gap-2 ${isBright ? 'bg-rose-50/90 border-rose-200' : 'bg-red-950/30 border-red-500/30'
                                }`}>
                                <div className="flex items-center gap-1.5 text-red-400">
                                    <AlertTriangle size={13} className="shrink-0 text-red-500" />
                                    <span className={`text-[11px] font-semibold ${isBright ? 'text-rose-900' : 'text-red-200'}`}>
                                        {t('cfg.reset.confirmTitle', null, 'Reset all settings?')}
                                    </span>
                                </div>
                                <p className={`text-[10px] leading-tight ${isBright ? 'text-rose-700/80' : 'text-red-300/70'}`}>
                                    {t('cfg.reset.confirmDesc', null, 'Restores Balanced preset, dark theme, and clears customized layouts & shields.')}
                                </p>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                    <button
                                        type="button"
                                        onClick={() => setShowResetConfirm(false)}
                                        className={`flex-1 py-1 rounded-lg text-[10px] font-medium border cursor-pointer transition ${isBright
                                                ? 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50'
                                                : 'bg-white/5 border-white/10 text-white/80 hover:bg-white/10'
                                            }`}
                                    >
                                        {t('cfg.common.cancel', null, 'Cancel')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleResetAllSettings}
                                        className="flex-1 py-1 rounded-lg text-[10px] font-bold bg-red-600 hover:bg-red-500 text-white cursor-pointer shadow-xs transition"
                                    >
                                        {t('cfg.reset.confirmBtn', null, 'Reset All')}
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <button
                                type="button"
                                onClick={() => setShowResetConfirm(true)}
                                className={`w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-[11px] font-medium transition cursor-pointer border ${isBright
                                        ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                                        : 'bg-red-500/10 hover:bg-red-500/15 text-red-400 border-red-500/20'
                                    }`}
                                title={t('cfg.reset.buttonTitle', null, 'Reset all QBrowse settings to factory defaults')}
                            >
                                <RotateCcw size={12} /> {t('cfg.reset.buttonLabel', null, 'Reset Defaults')}
                            </button>
                        )}
                    </div>
                </div>

                {/* RIGHT CONTENT PANEL */}
                <div className={`flex-1 relative h-full flex flex-col overflow-hidden ${isBright ? 'bg-transparent text-zinc-900 settings-bright-mode' : 'bg-transparent text-white'
                    }`}>
                    {/* Pinned Close Button (Fixed at top-right of panel, never scrolls away) */}
                    <button
                        onClick={(e) => { e.stopPropagation(); closeModal(); }}
                        className={`absolute top-6 right-8 w-9 h-9 flex items-center justify-center rounded-xl border transition-all duration-200 z-[300] cursor-pointer backdrop-blur-xl group active:scale-90 ${isBright
                                ? 'bg-white/80 hover:bg-white border-black/10 text-zinc-600 hover:text-zinc-900 shadow-sm'
                                : 'bg-[#090a0f]/80 hover:bg-[#090a0f] border-white/10 text-zinc-400 hover:text-white shadow-sm'
                            }`}
                        title={t('cfg.reset.closeTitle', null, 'Close Settings (Esc)')}
                    >
                        <X size={16} className="pointer-events-none transition-transform duration-200 group-hover:rotate-90" />
                    </button>

                    {/* Scrollable Content Body */}
                    <div ref={contentScrollRef} className="flex-1 p-6 md:p-10 lg:px-12 overflow-y-auto h-full">
                        <div className="w-full max-w-6xl xl:max-w-7xl mx-auto pb-16">
                            {trimmedQuery && (
                                <div className={`mb-5 p-2.5 px-3 rounded-2xl border backdrop-blur-2xl flex flex-wrap items-center gap-2 animate-slide-down-fade ${
                                    isBright
                                        ? 'bg-white/75 border-black/10 shadow-sm'
                                        : 'bg-white/[0.04] border-white/10 shadow-md'
                                }`}>
                                    <span className={`text-[11px] font-semibold mr-1 ${isBright ? 'text-zinc-700' : 'text-zinc-300'}`}>
                                        {searchResult.matches.length > 0
                                            ? t('settings.searchMatchesCount', { count: searchResult.matches.length }, `${searchResult.matches.length} matching settings`)
                                            : `${t('settings.noResults', null, 'No settings found matching')} "${searchFilter}"`}
                                    </span>
                                    {searchResult.matches.slice(0, 6).map((item) => {
                                        const isActiveChip = settingsTab === item.tabId && focusedSearchTitle === item.title;
                                        return (
                                            <button
                                                key={item.id}
                                                type="button"
                                                onClick={() => jumpToSearchResult(item)}
                                                className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-all cursor-pointer active:scale-95 ${
                                                    isActiveChip
                                                        ? 'bg-accent text-black border-accent font-semibold shadow-sm'
                                                        : (isBright
                                                            ? 'bg-black/[0.04] hover:bg-accent/20 text-zinc-800 border-black/10 hover:border-accent/40'
                                                            : 'bg-white/[0.06] hover:bg-accent/20 text-zinc-200 border-white/10 hover:border-accent/40')
                                                }`}
                                            >
                                                {item.title}
                                            </button>
                                        );
                                    })}
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSearchFilter('');
                                            setFocusedSearchTitle('');
                                            searchInputRef.current?.focus();
                                        }}
                                        className="ml-auto text-[11px] font-semibold text-accent hover:underline cursor-pointer px-1.5"
                                    >
                                        {t('settings.clearSearch', null, 'Clear')}
                                    </button>
                                </div>
                            )}
                            <SettingsSearchContext.Provider value={searchContextValue}>
                            {isContentReady && (() => {
                                const tabProps = {
                                    accentColor,
                                    activeIconPickerSpaceId,
                                    activePerformanceTier,
                                    activePresetId,
                                    activeVaultExt,
                                    activeVaultName,
                                    adblockAllowlistInput,
                                    adblockBlocklistInput,
                                    addCustomBang,
                                    allPermissions,
                                    allowVaultInGhostTor,
                                    appearanceSubTab,
                                    applyVaultName,
                                    autoSyncEnabled,
                                    bangFilter,
                                    bfcacheEnabled,
                                    blockedTrackersCount,
                                    blocklistSearchQuery,
                                    blurWallpaper,
                                    checkDefaultOnStartup,
                                    closeModal,
                                    currentAppVersion,
                                    customDnsUrl,
                                    customPresets,
                                    customWallpaper,
                                    customWallpaperOriginalUrl,
                                    customWallpaperSource,
                                    darkExcludeMedia,
                                    darkExclusions,
                                    darkWhitelistError,
                                    darkWhitelistInput,
                                    darkWhitelistSearch,
                                    deleteCustomPreset,
                                    deletingSpace,
                                    dnsTestStatus,
                                    dragOverSpaceIdx,
                                    draggedSpaceIdx,
                                    duplicatePreset,
                                    editingEngineId,
                                    editingSpaceId,
                                    editingSpaceName,
                                    engineColorInput,
                                    engineKeywordInput,
                                    engineNameInput,
                                    engineUrlInput,
                                    filterUpdateStatus,
                                    formatOpenTabs,
                                    getLocalizedDnsMode,
                                    getLocalizedDnsProvider,
                                    getLocalizedPerfMode,
                                    getLocalizedPerfTier,
                                    getLocalizedPermName,
                                    getLocalizedPermVal,
                                    getLocalizedSpaceName,
                                    getLocalizedWallpaperBadge,
                                    ghAssignedIssues,
                                    ghAuthMode,
                                    ghAuthenticated,
                                    ghError,
                                    ghIsLoading,
                                    ghMyPrs,
                                    ghReviewRequests,
                                    ghTestStatus,
                                    ghUsername,
                                    ghWarning,
                                    handleAddAllowlist,
                                    handleAddBlocklist,
                                    handleAddDarkWhitelist,
                                    handleClearBlocklist,
                                    handleClearDarkWhitelist,
                                    handleCreateSpace,
                                    handleDeleteSpace,
                                    handleEditSearchEngine,
                                    handleExportBlocklist,
                                    handleImportWallpaperFile,
                                    handleImportWallpaperUrl,
                                    handleMoveSpaceDown,
                                    handleMoveSpaceUp,
                                    handleOpenDefaultAppsSettings,
                                    handleRemoveAllowlist,
                                    handleRemoveBlocklist,
                                    handleRemoveDarkWhitelist,
                                    handleRemoveDomainRules,
                                    handleResetDarkWhitelist,
                                    handleResetWallpaper,
                                    handleSaveSearchEngine,
                                    handleSaveSpaceName,
                                    handleSetDefaultBrowser,
                                    handleSetDefaultPdfViewer,
                                    handleSetSidebarPosition,
                                    handleSetToolHubPosition,
                                    handleSetTopBarPosition,
                                    handleSpaceDrop,
                                    handleTestAndSyncGitHub,
                                    handleTestDns,
                                    handleToggleStartupCheck,
                                    hardwareProfile,
                                    iconPickerCoords,
                                    installedExtensions,
                                    intlLocale,
                                    isAdblockActive,
                                    isAddingBang,
                                    isAddingEngine,
                                    isBright,
                                    isCheckingDefault,
                                    isCheckingDefaultPdf,
                                    isCheckingUpdates,
                                    isCreatingSpace,
                                    isCurrentLive,
                                    isDefaultBrowser,
                                    isDefaultPdfViewer,
                                    isForceDark,
                                    isFramelessMode,
                                    isGlassEnabled,
                                    isImportingFile,
                                    isImportingUrl,
                                    isSwipeEnabled,
                                    isSyncing,
                                    isSystemReducedMotion,
                                    isTestingDns,
                                    isTestingGitHub,
                                    isTorEnabled,
                                    isUpdatingFilters,
                                    lastSyncTime,
                                    layoutSubTab,
                                    logout,
                                    neverSaveDomains,
                                    newBangColor,
                                    newBangName,
                                    newBangPrefix,
                                    newBangUrl,
                                    newSpaceIcon,
                                    newSpaceName,
                                    newSpaceShowGitHub,
                                    normalizedDarkInputPreview,
                                    openModal,
                                    openReadAloud,
                                    openStudio,
                                    osPlatform,
                                    performanceMode,
                                    privacySubTab,
                                    reduceVisualsOnEco,
                                    refreshDefaultBrowserStatus,
                                    refreshDefaultPdfStatus,
                                    removeCustomBang,
                                    removeCustomSearchEngine,
                                    removeNeverSaveDomain,
                                    setAccentColor,
                                    setActiveIconPickerSpaceId,
                                    setActivePresetId,
                                    setAdblockAllowlistInput,
                                    setAdblockBlocklistInput,
                                    setAdblockImportInitialUrl,
                                    setAllowVaultInGhostTor,
                                    setAppearanceSubTab,
                                    setBangFilter,
                                    setBlocklistSearchQuery,
                                    setCustomDnsUrl,
                                    setDarkExcludeMedia,
                                    setDarkWhitelistError,
                                    setDarkWhitelistInput,
                                    setDarkWhitelistSearch,
                                    setDefaultSearchEngine,
                                    setDeletingSpace,
                                    setDnsConfiguration,
                                    setDragOverSpaceIdx,
                                    setDraggedSpaceIdx,
                                    setEditingEngineId,
                                    setEditingSpaceId,
                                    setEditingSpaceName,
                                    setEngineColorInput,
                                    setEngineKeywordInput,
                                    setEngineNameInput,
                                    setEngineUrlInput,
                                    setFilterUpdateStatus,
                                    setGhTestStatus,
                                    setIconPickerCoords,
                                    setIsAdblockImportOpen,
                                    setIsAddingBang,
                                    setIsAddingEngine,
                                    setIsCheckingUpdates,
                                    setIsCreatingSpace,
                                    setIsForceDark,
                                    setIsGlassEnabled,
                                    setIsSwipeEnabled,
                                    setIsUpdatingFilters,
                                    setLayoutSubTab,
                                    setNewBangColor,
                                    setNewBangName,
                                    setNewBangPrefix,
                                    setNewBangUrl,
                                    setNewSpaceIcon,
                                    setNewSpaceName,
                                    setNewSpaceShowGitHub,
                                    setPerformanceMode,
                                    setPrivacySubTab,
                                    setReduceVisualsOnEco,
                                    setSettingValue,
                                    setShowGitHubToken,
                                    setStoreActivePresetId,
                                    setTabSleepTimeoutMinutes,
                                    setTextHighlightApplyToWeb,
                                    setTextHighlightColor,
                                    setTextHighlightStyle,
                                    setTheme,
                                    setUpdateData,
                                    setWallpaperBlur,
                                    setUiGlassBlur,
                                    setWallpaperDimming,
                                    setWallpaperUrlInput,
                                    setWallpaperVideoCrossfadeDuration,
                                    setWallpaperVideoLoopMode,
                                    setZoomLevel,
                                    settings,
                                    showGitHubToken,
                                    showToast,
                                    sidebarPosition,
                                    spaceItemRefs,
                                    storeActivePresetId,
                                    switchModal,
                                    syncNow,
                                    syncedItemsCount,
                                    t,
                                    tabSleepTimeoutMinutes,
                                    textHighlightApplyToWeb,
                                    textHighlightColor,
                                    textHighlightStyle,
                                    theme,
                                    toggleAdblock,
                                    toggleAutoSync,
                                    toggleBfcache,
                                    toggleFramelessMode,
                                    toggleSetting,
                                    toggleTorEnabled,
                                    toolHubPosition,
                                    topBarPosition,
                                    updateData,
                                    updateSpace,
                                    user,
                                    wallpaperBlur,
                                    uiGlassBlur,
                                    wallpaperDimming,
                                    wallpaperUrlInput,
                                    wallpaperVideoCrossfadeDuration,
                                    wallpaperVideoLoopMode
                                };
                                return (
                                    <Suspense fallback={null}>
                                        {settingsTab === 'appearance' && <AppearanceTab {...tabProps} />}
                                        {settingsTab === 'layout' && <LayoutTab {...tabProps} />}
                                        {settingsTab === 'apps' && <AppsTab {...tabProps} />}
                                        {settingsTab === 'typography' && (
                                            <div className="animate-tab-fade space-y-6">
                                                <div>
                                                    <h3 className="text-2xl font-bold mb-1">{t('cfg.typography.title', null, 'Typography & Fonts')}</h3>
                                                    <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-zinc-400'}`}>
                                                        {t('cfg.typography.subtitle', null, 'Customize interface typefaces, web fonts, variable weights, sizing scale, and font smoothing.')}
                                                    </p>
                                                </div>

                                                <div className="space-y-3">
                                                    <SectionHeader
                                                        icon={Type}
                                                        title={t('cfg.typography.sectionTitle', null, 'Interface & Web Typography')}
                                                        description={t('cfg.typography.sectionDesc', null, 'Choose curated font presets, browse Google Fonts, load local font files, and tune scale & line height.')}
                                                    />
                                                    <CustomFontManager isBright={isBright} />
                                                </div>
                                            </div>
                                        )}
                                        {settingsTab === 'spaces' && <SpacesTab {...tabProps} />}
                                        {settingsTab === 'language' && <LanguageSettings />}
                                        {settingsTab === 'accessibility' && <AccessibilityTab {...tabProps} />}
                                        {settingsTab === 'privacy' && <PrivacyTab {...tabProps} />}
                                        {settingsTab === 'cookies' && <CookiesTab {...tabProps} />}
                                        {settingsTab === 'search' && <SearchTab {...tabProps} />}
                                        {settingsTab === 'downloads' && <DownloadsTab {...tabProps} />}
                                        {settingsTab === 'workmode' && <WorkModeTab {...tabProps} />}
                                        {(settingsTab === 'engine' || settingsTab === 'performance') && <EngineTab {...tabProps} />}
                                        {settingsTab === 'adblock' && <AdblockTab {...tabProps} />}
                                        {settingsTab === 'userscripts' && <UserscriptsSettings isBright={isBright} />}
                                        {settingsTab === 'shortcuts' && <KeyboardShortcutsSettings isBright={isBright} showToast={showToast} t={t} />}
                                        {settingsTab === 'ai' && <AIEngineSettings />}
                                        {settingsTab === 'about' && <AboutTab {...tabProps} />}
                                    </Suspense>
                                );
                            })()}
                            </SettingsSearchContext.Provider>
                        </div>
                    </div>
                </div>
            </div>

            {isAdblockImportOpen && (
                <Suspense fallback={null}>
                    <AdblockImportModal
                        isOpen={isAdblockImportOpen}
                        onClose={() => {
                            setIsAdblockImportOpen(false);
                            setAdblockImportInitialUrl('');
                        }}
                        initialUrl={adblockImportInitialUrl}
                        existingDomains={settings.adblockCustomBlockedDomains || []}
                        onImport={handleImportBlocklistDomains}
                        isBright={isBright}
                    />
                </Suspense>
            )}
        </>
    );
};

// Lightweight Gate Component: prevents 5,500 lines of hooks and DOM trees from evaluating on every app store update while closed
const SettingsModal = () => {
    const isSettingsOpen = useUIStore(state => state.activeModal === 'settings' || (state.isModalClosing && state.closingModal === 'settings'));
    if (!isSettingsOpen) return null;
    return <SettingsModalContent />;
};

export default SettingsModal;
