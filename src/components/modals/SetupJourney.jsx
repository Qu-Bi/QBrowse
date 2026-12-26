import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
    Globe, Moon, Sun, ShieldCheck, ArrowRight, Check, X, 
    Download, Compass, Lock, User, Sparkles, Layers,
    CheckCircle2, FolderInput, FileCode, Sliders, ChevronRight,
    KeyRound, UploadCloud, Shield, RefreshCw, Mail, Eye, EyeOff,
    AlertCircle, UserCheck, Code, Feather, Languages, WifiOff
} from 'lucide-react';
import useUIStore from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import useSyncStore from '../../store/useSyncStore';
import useVaultStore from '../../store/useVaultStore';
import { parseVaultContent } from '../../utils/vaultImporter';
import { EXPERIENCE_PRESETS, applyExperiencePreset, getSavedPresetId, getPresetIcon } from '../../utils/experiencePresets';
import PresetLayoutWireframe, { PRESET_TAGLINES, getLocalizedPresetTagline } from '../common/PresetLayoutWireframe';
import qbrowseLogo from '../../assets/icon.png';
import { useTranslation, SUPPORTED_LANGUAGES, getSystemLanguage } from '../../i18n/index';
import LanguageFlag from '../common/LanguageFlag';
import ZeroGravityLanguageOrbit from '../common/ZeroGravityLanguageOrbit';
import HelpLegalContent from '../common/HelpLegalContent';
import { QBROWSE_META } from '../../utils/helpLegalContent';

// Apple/Tesla-style synthesized unlock chime using Web Audio API
const playUnlockChime = () => {
    try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        const ctx = new AudioContext();
        const now = ctx.currentTime;

        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();

        osc1.type = 'sine';
        osc2.type = 'triangle';

        // Crisp multi-tone harmonic chime (E5 -> A5 -> E6)
        osc1.frequency.setValueAtTime(659.25, now);
        osc1.frequency.exponentialRampToValueAtTime(880, now + 0.08);
        osc1.frequency.exponentialRampToValueAtTime(1318.51, now + 0.16);

        osc2.frequency.setValueAtTime(1318.51, now);
        osc2.frequency.exponentialRampToValueAtTime(1760, now + 0.12);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.12, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);

        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 0.36);
        osc2.stop(now + 0.36);
    } catch(e) {}
};

const ACCENT_PRESETS = [
    { key: 'amberGold', name: 'Amber Gold', hex: '#d4bc94', rgb: '212, 188, 148' },
    { key: 'cyberEmerald', name: 'Cyber Emerald', hex: '#10b981', rgb: '16, 185, 129' },
    { key: 'electricBlue', name: 'Electric Blue', hex: '#3b82f6', rgb: '59, 130, 246' },
    { key: 'royalViolet', name: 'Royal Violet', hex: '#8b5cf6', rgb: '139, 92, 246' },
    { key: 'roseGold', name: 'Rose Gold', hex: '#f43f5e', rgb: '244, 63, 94' }
];

const getLiquidGlassStyle = (isBright, opacityDark = 0.40, opacityLight = 0.70) => ({
    backgroundColor: isBright ? `rgba(255, 255, 255, ${opacityLight})` : `rgba(18, 22, 34, ${opacityDark})`,
    backdropFilter: isBright
        ? 'blur(var(--glass-blur, 24px)) saturate(180%) brightness(1.02)'
        : 'blur(var(--glass-blur, 24px)) saturate(190%) brightness(1.0)',
    WebkitBackdropFilter: isBright
        ? 'blur(var(--glass-blur, 24px)) saturate(180%) brightness(1.02)'
        : 'blur(var(--glass-blur, 24px)) saturate(190%) brightness(1.0)'
});

export default function SetupJourney({ onFinish, onStartTour }) {
    const { 
        t, 
        currentLanguage, 
        resolvedLanguage, 
        isAuto, 
        setLanguage 
    } = useTranslation();

    const { 
        theme, setTheme, setAccentColor, accentColor, 
        showToast, isAdblockActive, setIsAdblockActive,
        settings, toggleSetting
    } = useUIStore();

    const [currentStep, setCurrentStep] = useState(0);
    const [slideDirection, setSlideDirection] = useState('forward');
    const [legalAccepted, setLegalAccepted] = useState(() => {
        try {
            return Boolean(localStorage.getItem('qbrowse_legal_accepted_v1'));
        } catch (_) {
            return false;
        }
    });
    const [legalHighlight, setLegalHighlight] = useState(false);
    const [legalPreviewTab, setLegalPreviewTab] = useState(null);

    const goToStep = (nextStep) => {
        setSlideDirection(nextStep >= currentStep ? 'forward' : 'backward');
        setCurrentStep(nextStep);
    };

    const stepAnimClass = slideDirection === 'forward' ? 'animate-slide-in-right' : 'animate-slide-in-left';
    const [importTab, setImportTab] = useState('bookmarks'); // 'bookmarks' | 'passwords'
    const [hoveredImportTab, setHoveredImportTab] = useState(null);
    const [detectedBrowsers, setDetectedBrowsers] = useState([]);
    const [importingId, setImportingId] = useState(null);
    const [importedStats, setImportedStats] = useState({});
    const [isDefault, setIsDefault] = useState(false);
    const [isSettingDefault, setIsSettingDefault] = useState(false);
    const [defaultBrowserHint, setDefaultBrowserHint] = useState(false);
    const defaultPollRef = useRef(null);
    const isDefaultBrowser = isDefault;
    const setIsDefaultBrowser = setIsDefault;

    // Experience Presets State
    const [selectedPresetId, setSelectedPresetId] = useState(getSavedPresetId);
    const [hoveredTheme, setHoveredTheme] = useState(null);
    const [isCustomized, setIsCustomized] = useState(false);

    const handleSelectPreset = (preset) => {
        setSelectedPresetId(preset.id);
        setIsCustomized(false);
        applyExperiencePreset(preset, {
            uiStore: useUIStore.getState(),
            tabStore: useTabStore.getState(),
            showToast
        });
        playUnlockChime();
    };

    // Cloud Sync & Profile Setup State
    const { 
        user: syncUser, 
        signIn: syncSignIn, 
        signUp: syncSignUp, 
        logout: syncLogout, 
        isSyncing: isCloudSyncing, 
        authError: cloudAuthError 
    } = useSyncStore();

    const [profileMode, setProfileMode] = useState(syncUser ? 'sync' : 'local'); // 'local' | 'sync'
    const [syncAuthTab, setSyncAuthTab] = useState('login'); // 'login' | 'register'
    const [hoveredSyncAuthTab, setHoveredSyncAuthTab] = useState(null);
    const [syncEmail, setSyncEmail] = useState('');
    const [syncPassword, setSyncPassword] = useState('');
    const [syncConfirmPassword, setSyncConfirmPassword] = useState('');
    const [syncShowPass, setSyncShowPass] = useState(false);
    const [syncShowConfirmPass, setSyncShowConfirmPass] = useState(false);
    const [syncUseAccountPassAsMaster, setSyncUseAccountPassAsMaster] = useState(true);
    const [syncCustomMasterPass, setSyncCustomMasterPass] = useState('');
    const [syncShowCustomMasterPass, setSyncShowCustomMasterPass] = useState(false);
    const [syncLocalError, setSyncLocalError] = useState(null);
    const [syncSuccessJustHappened, setSyncSuccessJustHappened] = useState(false);

    const handleSyncSubmit = async (e) => {
        e?.preventDefault();
        setSyncLocalError(null);

        const emailTrimmed = syncEmail.trim();
        if (!emailTrimmed) {
            setSyncLocalError(t('tools.setup.toasts.enterEmail', null, 'Please enter an email address.'));
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
            setSyncLocalError(t('tools.setup.toasts.validEmail', null, 'Please enter a valid email address (e.g. name@domain.com).'));
            return;
        }
        if (!syncPassword || syncPassword.length < 6) {
            setSyncLocalError(t('tools.setup.toasts.passMin6', null, 'Password must be at least 6 characters.'));
            return;
        }
        if (syncAuthTab === 'register') {
            if (!syncConfirmPassword) {
                setSyncLocalError(t('tools.setup.toasts.confirmPassReq', null, 'Please confirm your password.'));
                return;
            }
            if (syncPassword !== syncConfirmPassword) {
                setSyncLocalError(t('tools.setup.toasts.passMismatch', null, 'Passwords do not match. Please re-enter.'));
                return;
            }
        }

        const masterPassToUse = syncUseAccountPassAsMaster 
            ? syncPassword 
            : (syncCustomMasterPass.trim() || syncPassword);

        let success = false;
        if (syncAuthTab === 'login') {
            success = await syncSignIn(emailTrimmed, syncPassword, masterPassToUse);
        } else {
            success = await syncSignUp(emailTrimmed, syncPassword, masterPassToUse);
        }

        if (success) {
            playUnlockChime();
            setSyncSuccessJustHappened(true);
            showToast(syncAuthTab === 'login'
                ? t('tools.setup.toasts.signedIn', null, 'Signed in to QBrowse Cloud Sync!')
                : t('tools.setup.toasts.registered', null, 'Account registered & Cloud Sync active!'));
        }
    };

    // Vault migration state
    const vaultFileInputRef = useRef(null);
    const [isImportingVault, setIsImportingVault] = useState(false);
    const [vaultImportStats, setVaultImportStats] = useState(null);
    const [isRescanningBrowsers, setIsRescanningBrowsers] = useState(false);
    const [showVaultPassModal, setShowVaultPassModal] = useState(false);
    const [vaultMasterPass, setVaultMasterPass] = useState('');
    const [vaultMasterPassConfirm, setVaultMasterPassConfirm] = useState('');
    const [pendingVaultData, setPendingVaultData] = useState(null);

    const isBright = theme === 'light';
    const isCompact = useUIStore(state => state.settings?.uiScale) === 'compact';

    // Scan for installed browsers on step 1 (Data Migration)
    useEffect(() => {
        if (window.electronAPI && window.electronAPI.detectBrowsersForImport) {
            window.electronAPI.detectBrowsersForImport().then(res => {
                if (Array.isArray(res)) setDetectedBrowsers(res);
            }).catch(() => {});
        }

        const checkInitialDefault = async () => {
            try {
                let res = null;
                if (window.electronAPI?.systemCheckDefaultBrowser) {
                    res = await window.electronAPI.systemCheckDefaultBrowser(true);
                } else if (window.electronAPI?.checkDefaultBrowser) {
                    res = await window.electronAPI.checkDefaultBrowser({ force: true });
                }
                if (res) setIsDefault(Boolean(res.isDefault));
            } catch (_) {}
        };
        checkInitialDefault();
    }, []);

    const handleApplyAccent = (preset) => {
        setAccentColor(preset.hex);
        document.documentElement.style.setProperty('--accent', preset.hex);
        document.documentElement.style.setProperty('--accent-rgb', preset.rgb);
        setIsCustomized(true);
    };

    const mergeImportedBookmarks = (bookmarks) => {
        if (!Array.isArray(bookmarks) || bookmarks.length === 0) return;
        const currentPins = useTabStore.getState().pinnedTabs || [];
        const existingPinKeys = new Set(
            currentPins.map((p) => String(p?.url || p?.domain || '').toLowerCase().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, ''))
        );
        const newPins = [];
        for (const b of bookmarks) {
            if (!b?.url || !/^https?:\/\//i.test(b.url)) continue;
            const normKey = b.url.toLowerCase().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
            if (existingPinKeys.has(normKey)) continue;
            existingPinKeys.add(normKey);
            const domain = normKey.split('/')[0];
            newPins.push({
                id: `imported-${Date.now()}-${newPins.length}`,
                title: b.title || t('tools.setup.bookmarkFallback', null, 'Bookmark'),
                url: b.url,
                domain
            });
            if (newPins.length >= 8) break;
        }
        if (newPins.length > 0) {
            useTabStore.getState().setPinnedTabs([...currentPins, ...newPins]);
        }
        // Also seed imported bookmarks into History so all of them are immediately searchable in Omnibox
        try {
            const histItems = bookmarks
                .filter((b) => b?.url && /^https?:\/\//i.test(b.url))
                .slice(0, 150)
                .map((b, idx) => ({
                    id: `bm_${Date.now()}_${idx}`,
                    url: b.url,
                    title: b.title || b.url,
                    lastVisit: Date.now() - idx * 1000,
                    visits: 1
                }));
            if (histItems.length > 0 && window.__historyStore?.getState()?.mergeRemoteHistory) {
                window.__historyStore.getState().mergeRemoteHistory(histItems);
            }
        } catch { /* ignore */ }
    };

    const rescanBrowsers = async () => {
        if (!window.electronAPI?.detectBrowsersForImport) return;
        setIsRescanningBrowsers(true);
        try {
            const res = await window.electronAPI.detectBrowsersForImport();
            if (Array.isArray(res)) setDetectedBrowsers(res);
        } catch { /* ignore */ } finally {
            setTimeout(() => setIsRescanningBrowsers(false), 300);
        }
    };

    const handleImportBrowser = async (browserId) => {
        if (!window.electronAPI || !window.electronAPI.importBrowserBookmarks) return;
        setImportingId(browserId);
        try {
            const res = await window.electronAPI.importBrowserBookmarks(browserId);
            if (res.success && Array.isArray(res.bookmarks)) {
                mergeImportedBookmarks(res.bookmarks);
                setImportedStats(prev => ({ ...prev, [browserId]: res.count }));
                showToast(t('tools.setup.toasts.bookmarksImported', { count: res.count }, `Successfully imported ${res.count} bookmarks!`));
            } else {
                showToast(res.error || t('tools.setup.toasts.importFailed', null, 'Import failed.'));
            }
        } catch (e) {
            showToast(t('tools.setup.toasts.couldNotImportBookmarks', null, 'Could not import bookmarks.'));
        } finally {
            setImportingId(null);
        }
    };

    const handleImportHtmlFile = async () => {
        if (!window.electronAPI || !window.electronAPI.pickAndParseHtmlBookmarks) return;
        try {
            const res = await window.electronAPI.pickAndParseHtmlBookmarks();
            if (res.success && Array.isArray(res.bookmarks)) {
                mergeImportedBookmarks(res.bookmarks);
                const filename = res.filename || t('tools.setup.htmlFileFallback', null, 'HTML file');
                showToast(t('tools.setup.toasts.htmlImported', { count: res.count, filename }, `Imported ${res.count} bookmarks from ${filename}!`));
                setImportedStats(prev => ({ ...prev, html: res.count }));
            }
        } catch (e) {
            showToast(t('tools.setup.toasts.htmlImportFailed', null, 'HTML Bookmarks import failed.'));
        }
    };

    const handleVaultFileSelected = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setIsImportingVault(true);
        try {
            const text = await file.text();
            const { parsed, sourceName } = parseVaultContent(text, file.name);

            if (!parsed || parsed.length === 0) {
                showToast(t('tools.setup.toasts.noCredentials', null, 'No credentials found in file'), 'error');
                setIsImportingVault(false);
                return;
            }

            const vaultStore = useVaultStore.getState();
            if (vaultStore.isUnlocked) {
                const res = await vaultStore.importBatchItems(parsed);
                setVaultImportStats({ count: res.total, source: sourceName });
                showToast(t('tools.setup.toasts.passwordsImported', { count: res.total, source: sourceName }, `Imported ${res.total} passwords from ${sourceName}!`));
                setIsImportingVault(false);
            } else {
                setPendingVaultData({ parsed, sourceName });
                setShowVaultPassModal(true);
                setIsImportingVault(false);
            }
        } catch (err) {
            console.error('Vault import error:', err);
            showToast(t('tools.setup.toasts.vaultImportFailed', { error: err.message }, `Import failed: ${err.message}`), 'error');
            setIsImportingVault(false);
        } finally {
            if (e.target) e.target.value = '';
        }
    };

    const handleConfirmVaultPass = async (e) => {
        e?.preventDefault();
        if (!vaultMasterPass || vaultMasterPass.length < 4) {
            showToast(t('tools.setup.toasts.passMin4', null, 'Password must be at least 4 characters'), 'error');
            return;
        }
        if (vaultMasterPassConfirm && vaultMasterPass !== vaultMasterPassConfirm) {
            showToast(t('tools.setup.toasts.vaultPassMismatch', null, 'Passwords do not match'), 'error');
            return;
        }

        setIsImportingVault(true);
        try {
            const vaultStore = useVaultStore.getState();
            const unlocked = await vaultStore.unlock(vaultMasterPass);
            if (!unlocked) {
                showToast(t('tools.setup.toasts.incorrectMasterPass', null, 'Incorrect master password for existing vault'), 'error');
                setIsImportingVault(false);
                return;
            }

            if (pendingVaultData && pendingVaultData.parsed) {
                const res = await vaultStore.importBatchItems(pendingVaultData.parsed);
                setVaultImportStats({ count: res.total, source: pendingVaultData.sourceName });
                showToast(t('tools.setup.toasts.passwordsImported', { count: res.total, source: pendingVaultData.sourceName }, `Imported ${res.total} passwords from ${pendingVaultData.sourceName}!`));
            }
            // Keep QVault locked after importing credentials during setup
            await vaultStore.lock?.();
            setShowVaultPassModal(false);
            setPendingVaultData(null);
            setVaultMasterPass('');
            setVaultMasterPassConfirm('');
        } catch (err) {
            console.error('Failed to unlock and import:', err);
            showToast(t('tools.setup.toasts.vaultImportError', { error: err.message }, `Import error: ${err.message}`), 'error');
        } finally {
            setIsImportingVault(false);
        }
    };

    const checkDefaultStatus = useCallback(async (force = true) => {
        try {
            let res = null;
            if (window.electronAPI && window.electronAPI.systemCheckDefaultBrowser) {
                res = await window.electronAPI.systemCheckDefaultBrowser(force);
            } else if (window.electronAPI && window.electronAPI.checkDefaultBrowser) {
                res = await window.electronAPI.checkDefaultBrowser({ force });
            }
            const isDef = Boolean(res?.isDefault);
            setIsDefault(isDef);
            if (isDef) {
                setDefaultBrowserHint('');
                if (defaultPollRef.current) {
                    clearInterval(defaultPollRef.current);
                    defaultPollRef.current = null;
                }
            }
            return isDef;
        } catch (_) {
            return false;
        }
    }, []);

    useEffect(() => {
        if (currentStep === 4) {
            checkDefaultStatus(true);

            const handleFocus = () => {
                checkDefaultStatus(true).then(isDef => {
                    if (isDef) {
                        showToast(t('tools.setup.toasts.nowDefault', null, 'QBrowse is now your default browser!'));
                    }
                });
            };

            window.addEventListener('focus', handleFocus);
            return () => {
                window.removeEventListener('focus', handleFocus);
                if (defaultPollRef.current) {
                    clearInterval(defaultPollRef.current);
                    defaultPollRef.current = null;
                }
            };
        }
    }, [currentStep, checkDefaultStatus, showToast, t]);

    const osPlatform = (typeof window !== 'undefined' && window.electronAPI?.platform) || (typeof navigator !== 'undefined' && navigator.platform?.toLowerCase().includes('linux') ? 'linux' : typeof navigator !== 'undefined' && navigator.platform?.toLowerCase().includes('mac') ? 'darwin' : 'win32');
    const osKey = osPlatform === 'darwin' ? 'darwin' : osPlatform === 'linux' ? 'linux' : 'win32';
    const defaultAppsLabel = t(
        `tools.setup.osLabels.${osKey}`,
        null,
        osKey === 'darwin' ? 'System Settings' : osKey === 'linux' ? 'Default Applications' : 'Windows Default Apps'
    );

    const handleSetDefault = async () => {
        setIsSettingDefault(true);
        try {
            let res = null;
            if (window.electronAPI && window.electronAPI.systemSetDefaultBrowser) {
                res = await window.electronAPI.systemSetDefaultBrowser();
            } else if (window.electronAPI && window.electronAPI.setDefaultBrowser) {
                res = await window.electronAPI.setDefaultBrowser();
            }

            if (res?.isDefault) {
                setIsDefault(true);
                setDefaultBrowserHint(false);
                showToast(t('tools.setup.toasts.nowDefault', null, 'QBrowse is now your default browser!'));
            } else {
                setDefaultBrowserHint(true);
                showToast(osPlatform === 'win32'
                    ? t('tools.setup.toasts.openingWinDefault', null, 'Opening Windows Default Apps. Click "Set default" for QBrowse.')
                    : t('tools.setup.toasts.openingOsDefault', { label: defaultAppsLabel }, `Opening ${defaultAppsLabel}. Select QBrowse as your default browser.`));

                if (defaultPollRef.current) clearInterval(defaultPollRef.current);
                let attempts = 0;
                defaultPollRef.current = setInterval(async () => {
                    attempts++;
                    const isDef = await checkDefaultStatus(true);
                    if (isDef) {
                        if (defaultPollRef.current) {
                            clearInterval(defaultPollRef.current);
                            defaultPollRef.current = null;
                        }
                        setDefaultBrowserHint(false);
                        showToast(t('tools.setup.toasts.nowDefault', null, 'QBrowse is now your default browser!'));
                    }
                    if (attempts >= 20) {
                        if (defaultPollRef.current) {
                            clearInterval(defaultPollRef.current);
                            defaultPollRef.current = null;
                        }
                    }
                }, 1500);
            }
        } catch (_) {
            showToast(t('tools.setup.toasts.couldNotOpenDefault', null, 'Could not open default browser settings.'));
        } finally {
            setIsSettingDefault(false);
        }
    };

    const handleFinishSetup = (startTour = false) => {
        if (!legalAccepted) {
            setLegalHighlight(true);
            setTimeout(() => setLegalHighlight(false), 1600);
            showToast('Please acknowledge the Terms of Service and Privacy Policy to continue.', 'error');
            return;
        }
        try {
            localStorage.setItem('qbrowse_legal_accepted_v1', JSON.stringify({
                acceptedAt: Date.now(),
                version: QBROWSE_META.version
            }));
        } catch (_) {}
        if (defaultPollRef.current) {
            clearInterval(defaultPollRef.current);
            defaultPollRef.current = null;
        }
        // Never leave QVault unlocked automatically after setup completes
        try {
            if (useVaultStore.getState().isUnlocked) {
                useVaultStore.getState().lock?.();
            }
        } catch (_) {}
        try {
            sessionStorage.setItem('qbrowse_dismiss_default_browser_session', 'true');
            sessionStorage.setItem('qbrowse_default_browser_prompted', 'true');
        } catch (_) {}
        localStorage.setItem('qbrowse_setup_complete', 'true');
        useUIStore.getState().setSetupComplete(true);
        if (startTour) {
            if (onStartTour) {
                onStartTour();
            } else {
                useUIStore.getState().openModal('tutorial');
            }
        } else {
            if (onFinish) {
                onFinish();
            } else {
                useUIStore.getState().closeModal();
            }
        }
    };

    const steps = [
        { label: t('tools.setup.steps.language.label', null, 'Language'), desc: t('tools.setup.steps.language.desc', null, 'Interface Locale') },
        { label: t('tools.setup.steps.presets.label', null, 'Presets & Style'), desc: t('tools.setup.steps.presets.desc', null, 'Experience & Style') },
        { label: t('tools.setup.steps.import.label', null, 'Import'), desc: t('tools.setup.steps.import.desc', null, 'Bookmarks & Passwords') },
        { label: t('tools.setup.steps.privacy.label', null, 'Privacy'), desc: t('tools.setup.steps.privacy.desc', null, 'Shields & Tor') },
        { label: t('tools.setup.steps.default.label', null, 'Default'), desc: t('tools.setup.steps.default.desc', null, 'System Integration') },
        { label: t('tools.setup.steps.sync.label', null, 'Sync & Account'), desc: t('tools.setup.steps.sync.desc', null, 'Cloud or Local') }
    ];

    return (
        <div className={`fixed inset-0 z-[500000] flex flex-col ${
            isBright ? 'bg-[#f7f8fa]/92 text-zinc-900' : 'bg-[#090a10]/88 text-white'
        } backdrop-blur-3xl select-none animate-fade-in font-sans transition-colors duration-300`}>
            {/* Ambient Radial Gradient Core */}
            <div 
                className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[700px] rounded-full blur-[140px] pointer-events-none opacity-30"
                style={{
                    background: 'radial-gradient(circle, var(--accent, #d4bc94) 0%, transparent 70%)'
                }}
            />

            {/* Top Navigation Bar */}
            <header 
                className={`relative z-10 flex items-center justify-between transition-all duration-300 border-b select-none ${
                    isCompact ? 'px-6 py-2.5 min-h-[50px]' : 'px-8 md:px-10 py-3.5 min-h-[58px]'
                } ${
                    isBright 
                        ? 'border-black/[0.07] shadow-[0_2px_12px_rgba(0,0,0,0.03)]' 
                        : 'border-white/[0.07] shadow-[0_2px_16px_rgba(0,0,0,0.25)]'
                }`}
                style={getLiquidGlassStyle(isBright, 0.28, 0.50)}
            >
                <div className="flex items-center gap-3">
                    <div className={`${isCompact ? 'w-7 h-7 p-1 rounded-lg' : 'w-8 h-8 p-1.5 rounded-xl'} border flex items-center justify-center shadow-md ${
                        isBright ? 'bg-white border-black/10' : 'bg-white/10 border-white/15'
                    }`}>
                        <img src={qbrowseLogo} alt="QBrowse" className="w-full h-full object-contain drop-shadow" />
                    </div>
                    <div>
                        <span className={`font-bold tracking-tight ${isCompact ? 'text-xs' : 'text-sm'} block leading-none ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                            {t('tools.setup.headerTitle', null, 'QBrowse Setup')}
                        </span>
                        <span className={`text-[10px] mt-0.5 block ${isBright ? 'text-zinc-500' : 'text-white/45'}`}>
                            {t('tools.setup.headerSubtitle', null, 'Personalization Assistant')}
                        </span>
                    </div>
                </div>

                {/* Step Indicators */}
                <div className="flex items-center gap-1.5 md:gap-2">
                    {steps.map((step, idx) => (
                        <div 
                            key={idx}
                            onClick={() => goToStep(idx)}
                            className={`flex items-center gap-1.5 md:gap-2 ${isCompact ? 'px-2.5 py-1 text-[11px] rounded-lg' : 'px-3 py-1.5 rounded-xl text-xs'} border font-semibold cursor-pointer transition-all duration-300 active:scale-95 ${
                                currentStep === idx 
                                    ? 'bg-accent/20 border-accent/40 text-accent shadow-sm shadow-accent/20' 
                                    : currentStep > idx 
                                        ? (isBright ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600 hover:bg-emerald-500/15' : 'bg-white/5 border-white/10 text-emerald-400 hover:bg-white/10') 
                                        : (isBright ? 'bg-transparent border-transparent text-zinc-400 hover:text-zinc-700' : 'bg-transparent border-transparent text-white/40 hover:text-white/60')
                            }`}
                        >
                            <span className={`${isCompact ? 'w-3.5 h-3.5 text-[9px]' : 'w-4 h-4 text-[10px]'} rounded-full flex items-center justify-center bg-white/10`}>
                                {currentStep > idx ? <Check size={isCompact ? 9 : 10} strokeWidth={3} /> : idx + 1}
                            </span>
                            <span className="hidden md:inline">{step.label}</span>
                        </div>
                    ))}
                </div>

                {/* Quick Skip Button */}
                <button 
                    onClick={() => handleFinishSetup(false)}
                    className={`text-xs transition ${isCompact ? 'px-3 py-1.5 rounded-lg' : 'px-3.5 py-1.5 rounded-xl'} border cursor-pointer active:scale-95 ${
                        isBright ? 'text-zinc-500 hover:text-zinc-900 border-black/5 hover:bg-black/5' : 'text-white/40 hover:text-white/80 border-white/5 hover:bg-white/5'
                    }`}
                >
                    {t('setup.skip', null, 'Skip Setup')}
                </button>
            </header>

            {/* Main Stage Content */}
            <main className="relative z-10 flex-1 flex items-center justify-center p-6 md:p-12 overflow-y-auto">
                <div className={`${(currentStep === 0 || currentStep === 1) ? 'max-w-4xl' : 'max-w-2xl'} w-full transition-[max-width] duration-300`}>
                    {/* SLIDE 0: ZERO-GRAVITY COSMIC LANGUAGE SELECTION */}
                    {currentStep === 0 && (
                        <div className={`${stepAnimClass} w-full`}>
                            <ZeroGravityLanguageOrbit 
                                variant="fullscreen" 
                                onSelect={() => {
                                    setTimeout(() => goToStep(1), 2200);
                                }} 
                            />
                        </div>
                    )}

                    {/* SLIDE 1: EXPERIENCE PRESETS & APPEARANCE */}
                    {currentStep === 1 && (
                        <div className={`${stepAnimClass} space-y-6 text-left`}>
                            <div className="flex items-end justify-between flex-wrap gap-4">
                                <div>
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-accent">
                                        {t('setup.welcomeTitle', null, 'Welcome to QBrowse')}
                                    </span>
                                    <h2 className={`text-3xl md:text-4xl font-extrabold tracking-tight mt-1 ${
                                        isBright ? 'text-zinc-900' : 'text-white'
                                    }`}>
                                        {t('tools.setup.chooseSetupTitle', null, 'Choose your setup')}
                                    </h2>
                                    <p className={`text-xs md:text-sm mt-1.5 leading-relaxed ${
                                        isBright ? 'text-zinc-500' : 'text-white/60'
                                    }`}>
                                        {t('tools.setup.chooseSetupDesc', null, 'Select a tailored layout to get started. You can customize every panel at any time.')}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => useUIStore.getState().openModal('presetStudio')}
                                    className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border transition-all cursor-pointer active:scale-95 ${
                                        isBright 
                                            ? 'text-zinc-600 hover:text-zinc-950 border-black/10 hover:border-black/20 hover:bg-black/5' 
                                            : 'text-zinc-400 hover:text-white border-white/10 hover:border-white/20 hover:bg-white/5'
                                    }`}
                                >
                                    <Sliders size={13} />
                                    <span>{t('tools.setup.customLayoutCta', null, 'Custom layout? Preset Studio →')}</span>
                                </button>
                            </div>

                            {/* Presets Grid */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                                {[...EXPERIENCE_PRESETS, ...(useUIStore.getState().customPresets || [])].map((p) => {
                                    const PresetIcon = getPresetIcon(p.icon);
                                    const isSelected = selectedPresetId === p.id;
                                    const isBuiltIn = Boolean(PRESET_TAGLINES[p.id]);
                                    const displayName = isBuiltIn ? t(`tools.presets.names.${p.id}`, null, p.name) : p.name;
                                    const tagline = getLocalizedPresetTagline(p, t);

                                    return (
                                        <button
                                            key={p.id}
                                            type="button"
                                            onClick={() => handleSelectPreset(p)}
                                            style={getLiquidGlassStyle(isBright, 0.42, 0.68)}
                                            className={`relative p-3.5 rounded-2xl border text-left cursor-pointer transition-all duration-200 group outline-none active:scale-[0.99] flex flex-col justify-between ${
                                                isSelected
                                                    ? (isBright 
                                                        ? 'border-accent ring-2 ring-accent/30 shadow-lg' 
                                                        : 'border-accent/80 shadow-[0_0_25px_rgba(var(--accent-rgb,212,188,148),0.18)] ring-1 ring-accent/40')
                                                    : (isBright 
                                                        ? 'border-black/[0.07] hover:border-black/20 shadow-xs hover:shadow-md' 
                                                        : 'border-white/[0.07] hover:border-white/20 shadow-xs hover:shadow-md')
                                            }`}
                                        >
                                            {/* Header: Icon + Title + Selection Checkmark */}
                                            <div className="flex items-center justify-between mb-2.5">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <div 
                                                        className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105"
                                                        style={{ 
                                                            backgroundColor: `${p.accentColor}18`,
                                                            color: p.accentColor
                                                        }}
                                                    >
                                                        <PresetIcon size={15} strokeWidth={2.2} />
                                                    </div>
                                                    <h3 className={`font-bold text-sm tracking-tight truncate transition-colors ${
                                                        isBright ? 'text-zinc-900 group-hover:text-zinc-950' : 'text-white group-hover:text-accent'
                                                    }`}>
                                                        {displayName}
                                                    </h3>
                                                </div>

                                                <div className={`w-5 h-5 rounded-full flex items-center justify-center border transition-all duration-200 shrink-0 ${
                                                    isSelected
                                                        ? 'bg-accent border-accent text-zinc-950 font-bold scale-100 shadow-xs'
                                                        : (isBright ? 'border-black/15 bg-transparent text-transparent opacity-0 group-hover:opacity-40' : 'border-white/15 bg-transparent text-transparent opacity-0 group-hover:opacity-40')
                                                }`}>
                                                    <Check size={11} strokeWidth={3} />
                                                </div>
                                            </div>

                                            {/* Visual Layout Wireframe */}
                                            <div className="mb-2.5">
                                                <PresetLayoutWireframe preset={p} isSelected={isSelected} isBright={isBright} />
                                            </div>

                                            {/* Intentional 1-line Tagline (No truncation) */}
                                            <p className={`text-[11.5px] leading-snug ${
                                                isBright ? 'text-zinc-600' : 'text-white/60'
                                            }`}>
                                                {tagline}
                                            </p>
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Integrated Appearance Bar (Theme + Accent) with Liquid Glass */}
                            <div 
                                className={`p-3 px-4.5 rounded-2xl border flex flex-col sm:flex-row items-center justify-between gap-4 select-none ${
                                    isBright 
                                        ? 'border-black/[0.08] shadow-[0_20px_60px_rgba(0,0,0,0.08)]' 
                                        : 'border-white/[0.10] shadow-[0_25px_70px_rgba(0,0,0,0.55)]'
                                }`}
                                style={getLiquidGlassStyle(isBright, 0.58, 0.72)}
                            >
                                {/* Theme Segmented Sliding Pill */}
                                <div className="flex items-center gap-3 w-full sm:w-auto">
                                    <span className={`text-xs font-semibold ${isBright ? 'text-zinc-600' : 'text-white/60'}`}>
                                        {t('tools.setup.themeLabel', null, 'Theme')}
                                    </span>
                                    <div 
                                        onMouseLeave={() => setHoveredTheme(null)}
                                        className={`relative flex p-1 rounded-full border shadow-xs select-none w-48 ${
                                            isBright ? 'bg-black/[0.04] border-black/10' : 'bg-black/40 border-white/10'
                                        }`}
                                    >
                                        {/* Inner sliding container */}
                                        <div className="absolute inset-1 pointer-events-none overflow-hidden">
                                            {/* Hover preview */}
                                            {hoveredTheme && hoveredTheme !== theme && (
                                                <div 
                                                    className={`absolute top-0 bottom-0 rounded-full transition-all duration-200 pointer-events-none ${
                                                        isBright ? 'bg-black/[0.04]' : 'bg-white/[0.05]'
                                                    }`}
                                                    style={{ 
                                                        left: hoveredTheme === 'light' ? 'calc(50% + 1px)' : '1px',
                                                        width: 'calc(50% - 2px)'
                                                    }}
                                                />
                                            )}

                                            {/* Signature Liquid Glass Sliding Pill */}
                                            <div 
                                                className="absolute top-0 bottom-0 rounded-full border pointer-events-none transition-[left,opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                                                style={{ 
                                                    left: theme === 'light' ? 'calc(50% + 1px)' : '1px',
                                                    width: 'calc(50% - 2px)',
                                                    borderColor: isBright ? 'rgba(0,0,0,0.12)' : 'var(--accent-30, rgba(212, 188, 148, 0.4))',
                                                    backgroundColor: isBright ? 'rgba(255, 255, 255, 0.95)' : 'var(--accent-15, rgba(212, 188, 148, 0.16))',
                                                    boxShadow: isBright 
                                                        ? '0 2px 8px rgba(0,0,0,0.08)' 
                                                        : '0 2px 10px rgba(212, 188, 148, 0.18), inset 0 1px 0 0 rgba(255, 255, 255, 0.18)'
                                                }}
                                            />
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => {
                                                setTheme('dark');
                                                setIsCustomized(true);
                                            }}
                                            onMouseEnter={() => setHoveredTheme('dark')}
                                            className={`relative z-10 flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-full transition-colors duration-200 cursor-pointer outline-none ${
                                                theme === 'dark'
                                                    ? (isBright ? 'text-zinc-950 font-bold' : 'text-accent font-bold')
                                                    : (isBright ? 'text-zinc-600 hover:text-zinc-900' : 'text-white/60 hover:text-white')
                                            }`}
                                        >
                                            <Moon size={13} />
                                            <span>{t('tools.setup.dark', null, 'Dark')}</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setTheme('light');
                                                setIsCustomized(true);
                                            }}
                                            onMouseEnter={() => setHoveredTheme('light')}
                                            className={`relative z-10 flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-full transition-colors duration-200 cursor-pointer outline-none ${
                                                theme === 'light'
                                                    ? (isBright ? 'text-zinc-950 font-bold' : 'text-accent font-bold')
                                                    : (isBright ? 'text-zinc-600 hover:text-zinc-900' : 'text-white/60 hover:text-white')
                                            }`}
                                        >
                                            <Sun size={13} />
                                            <span>{t('tools.setup.light', null, 'Light')}</span>
                                        </button>
                                    </div>
                                </div>

                                {/* Accent Color Dots */}
                                <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                                    <span className={`text-xs font-semibold ${isBright ? 'text-zinc-600' : 'text-white/60'}`}>
                                        {t('tools.setup.accentLabel', null, 'Accent')}
                                    </span>
                                    <div className="flex items-center gap-2">
                                        {ACCENT_PRESETS.map((preset) => {
                                            const isCur = accentColor?.toLowerCase() === preset.hex.toLowerCase();
                                            return (
                                                <button
                                                    key={preset.key}
                                                    type="button"
                                                    onClick={() => handleApplyAccent(preset)}
                                                    title={t(`tools.presets.accents.${preset.key}`, null, preset.name)}
                                                    className={`w-6 h-6 rounded-full flex items-center justify-center transition-all duration-150 cursor-pointer hover:scale-115 active:scale-95 ${
                                                        isCur ? 'ring-2 ring-offset-2 ring-white scale-110' : 'opacity-80 hover:opacity-100'
                                                    }`}
                                                    style={{
                                                        backgroundColor: preset.hex,
                                                        boxShadow: isCur ? `0 0 10px ${preset.hex}80` : undefined
                                                    }}
                                                >
                                                    {isCur && <Check size={11} strokeWidth={3} className="text-black" />}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* SLIDE 2: DATA MIGRATION */}
                    {currentStep === 2 && (
                        <div className={`${stepAnimClass} space-y-6`}>
                            <div>
                                <span className="text-[11px] font-bold uppercase tracking-widest text-accent">{t('tools.setup.step2Badge', null, 'Step 2 of 6')}</span>
                                <h2 className="text-3xl md:text-4xl font-black tracking-tight mt-1">{t('tools.setup.step2Title', null, 'Bring Your Data & Vault')}</h2>
                                <p className={`text-sm mt-2 leading-relaxed ${isBright ? 'text-zinc-600' : 'text-white/60'}`}>
                                    {t('tools.setup.step2Desc', null, 'Import your bookmarks and transition your passwords from Bitwarden, Proton Pass, Chrome, or Firefox.')}
                                </p>
                            </div>

                            {/* Sliding Pill Selector Switcher */}
                            <div onMouseLeave={() => setHoveredImportTab(null)} className={`relative flex p-1 rounded-full border ${isBright ? 'border-black/10 bg-black/[0.03]' : 'border-white/10 bg-white/[0.04]'} shadow-[0_2px_8px_rgba(0,0,0,0.15)] max-w-sm mx-auto select-none`}>
                                {/* Hover preview pill */}
                                {hoveredImportTab && hoveredImportTab !== importTab && (
                                    <div
                                        className="absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-full transition-all duration-200 pointer-events-none bg-white/[0.05]"
                                        style={{
                                            transform: hoveredImportTab === 'passwords' ? 'translateX(100%)' : 'translateX(0)'
                                        }}
                                    />
                                )}
                                <div 
                                    className="absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] border"
                                    style={{ 
                                        transform: importTab === 'passwords' ? 'translateX(100%)' : 'translateX(0)',
                                        borderColor: 'var(--accent-30, rgba(212, 188, 148, 0.4))',
                                        backgroundColor: 'var(--accent-15, rgba(212, 188, 148, 0.16))',
                                        boxShadow: '0 2px 10px rgba(212, 188, 148, 0.18), inset 0 1px 0 0 rgba(255, 255, 255, 0.18)'
                                    }}
                                />
                                <button 
                                    type="button" 
                                    onMouseEnter={() => setHoveredImportTab('bookmarks')}
                                    onClick={() => setImportTab('bookmarks')}
                                    className={`relative z-10 flex-1 py-1.5 text-center text-xs font-semibold rounded-full transition-all duration-300 active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 ${
                                        importTab === 'bookmarks' ? 'text-accent font-bold' : 'text-white/60 hover:text-white'
                                    }`}
                                >
                                    <Globe size={13} />
                                    <span>{t('tools.setup.tabBookmarks', null, 'Bookmarks')}</span>
                                    {Object.keys(importedStats).length > 0 && (
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                                    )}
                                </button>
                                <button 
                                    type="button" 
                                    onMouseEnter={() => setHoveredImportTab('passwords')}
                                    onClick={() => setImportTab('passwords')}
                                    className={`relative z-10 flex-1 py-1.5 text-center text-xs font-semibold rounded-full transition-all duration-300 active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 ${
                                        importTab === 'passwords' ? 'text-accent font-bold' : 'text-white/60 hover:text-white'
                                    }`}
                                >
                                    <KeyRound size={13} />
                                    <span>{t('tools.setup.tabVault', null, 'Password Vault')}</span>
                                    {vaultImportStats && (
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                                    )}
                                </button>
                            </div>

                            {/* TAB 1: BOOKMARKS */}
                            {importTab === 'bookmarks' && (
                                <div className="space-y-3 animate-tab-fade">
                                    <div className="flex items-center justify-between px-1">
                                        <span className={`text-[11px] font-medium ${isBright ? 'text-zinc-500' : 'text-white/45'}`}>
                                            {t('tools.setup.allProfilesScanned', null, 'Scans all browser profiles on Windows, macOS & Linux')}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={rescanBrowsers}
                                            disabled={isRescanningBrowsers}
                                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition cursor-pointer active:scale-95 ${
                                                isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] border-black/10 text-zinc-700' : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/10 text-white/75'
                                            }`}
                                        >
                                            <RefreshCw size={11} className={isRescanningBrowsers ? 'animate-spin' : ''} />
                                            <span>{t('chrome.refresh', null, 'Rescan')}</span>
                                        </button>
                                    </div>
                                    {detectedBrowsers.length > 0 ? (
                                        detectedBrowsers.map((b, idx) => (
                                            <div 
                                                key={b.id}
                                                style={{ animationDelay: `${Math.min(idx, 6) * 35}ms` }}
                                                className={`p-4 rounded-2xl border flex items-center justify-between transition animate-tile-in ${
                                                    isBright
                                                        ? 'bg-black/[0.03] border-black/[0.08] hover:bg-black/[0.05]'
                                                        : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.06]'
                                                }`}
                                            >
                                                <div className="flex items-center gap-3.5">
                                                    <div className={`w-10 h-10 rounded-xl border flex items-center justify-center text-accent ${isBright ? 'bg-black/[0.04] border-black/10' : 'bg-white/5 border-white/10'}`}>
                                                        <Globe size={20} />
                                                    </div>
                                                    <div>
                                                        <h4 className={`text-sm font-bold ${isBright ? 'text-zinc-900' : 'text-white'}`}>{b.name}</h4>
                                                        <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-white/40'}`}>
                                                            {b.found
                                                                ? `${t('tools.setup.bookmarksFound', { count: b.count }, `${b.count} bookmarks found`)}${b.profileCount > 1 ? ` • ${b.profileCount} profiles` : ''}`
                                                                : t('tools.setup.notDetected', null, 'Not detected on this machine')}
                                                        </p>
                                                    </div>
                                                </div>

                                                {b.found && (
                                                    <button
                                                        onClick={() => handleImportBrowser(b.id)}
                                                        disabled={importingId === b.id || importedStats[b.id]}
                                                        className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                                                            importedStats[b.id]
                                                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 animate-pop-in'
                                                                : 'bg-accent text-black hover:scale-105 active:scale-95 shadow-sm'
                                                        }`}
                                                    >
                                                        {importedStats[b.id] ? (
                                                            <>
                                                                <Check size={13} strokeWidth={3} />
                                                                <span>{t('tools.setup.imported', null, 'Imported')}</span>
                                                            </>
                                                        ) : importingId === b.id ? (
                                                            <span>{t('tools.setup.importing', null, 'Importing...')}</span>
                                                        ) : (
                                                            <span>{t('tools.setup.importBookmarks', null, 'Import Bookmarks')}</span>
                                                        )}
                                                    </button>
                                                )}
                                            </div>
                                        ))
                                    ) : (
                                        <div className={`p-6 rounded-2xl border text-center text-xs ${isBright ? 'bg-black/[0.03] border-black/10 text-zinc-500' : 'bg-white/5 border-white/10 text-white/50'}`}>
                                            {t('tools.setup.scanningBrowsers', null, 'Scanning for existing browsers...')}
                                        </div>
                                    )}

                                    {/* HTML Bookmarks Picker */}
                                    <div 
                                        onClick={handleImportHtmlFile}
                                        className={`p-4 rounded-2xl border border-dashed transition flex items-center justify-center gap-3 cursor-pointer ${
                                            isBright
                                                ? 'border-black/20 hover:border-accent/60 bg-black/[0.02] hover:bg-black/[0.04] text-zinc-700 hover:text-zinc-950'
                                                : 'border-white/20 hover:border-accent/40 bg-white/[0.02] hover:bg-white/[0.05] text-white/70 hover:text-white'
                                        }`}
                                    >
                                        <FolderInput size={18} className="text-accent" />
                                        <span className="text-xs font-semibold">
                                            {importedStats.html ? t('tools.setup.htmlImported', { count: importedStats.html }, `HTML file imported (${importedStats.html} items)`) : t('tools.setup.uploadHtml', null, 'Upload Bookmarks HTML File (.html)')}
                                        </span>
                                    </div>
                                </div>
                            )}

                            {/* TAB 2: PASSWORD VAULT */}
                            {importTab === 'passwords' && (
                                <div className="space-y-3 animate-tab-fade">
                                    <input 
                                        type="file"
                                        ref={vaultFileInputRef}
                                        onChange={handleVaultFileSelected}
                                        accept=".csv,.json,text/csv,application/json"
                                        className="hidden"
                                    />

                                    {vaultImportStats ? (
                                        <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between">
                                            <div className="flex items-center gap-3.5">
                                                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                                                    <Check size={20} strokeWidth={3} />
                                                </div>
                                                <div>
                                                    <h4 className="text-sm font-bold text-emerald-300">{t('tools.setup.vaultComplete', null, 'Vault Migration Complete')}</h4>
                                                    <p className="text-xs text-emerald-400/80">
                                                        {t('tools.setup.vaultImportedSummary', { count: vaultImportStats.count, source: vaultImportStats.source }, `Successfully imported ${vaultImportStats.count} items from ${vaultImportStats.source} into QVault!`)}
                                                    </p>
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => vaultFileInputRef.current?.click()}
                                                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/15 border border-white/10 text-white transition cursor-pointer"
                                            >
                                                {t('tools.setup.importAnother', null, 'Import Another')}
                                            </button>
                                        </div>
                                    ) : (
                                        <>
                                            {/* Quick Brand Presets */}
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                <div 
                                                    onClick={() => vaultFileInputRef.current?.click()}
                                                    className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 hover:border-accent/40 hover:bg-white/[0.07] transition cursor-pointer flex items-center justify-between group"
                                                >
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center font-bold text-xs">
                                                            BW
                                                        </div>
                                                        <div>
                                                            <h4 className="text-xs font-bold text-white group-hover:text-accent transition-colors">Bitwarden</h4>
                                                            <p className="text-[11px] text-white/40">{t('tools.setup.exportCsvJson', null, 'Export as .CSV or .JSON')}</p>
                                                        </div>
                                                    </div>
                                                    <UploadCloud size={15} className="text-white/40 group-hover:text-accent transition-colors" />
                                                </div>

                                                <div 
                                                    onClick={() => vaultFileInputRef.current?.click()}
                                                    className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 hover:border-accent/40 hover:bg-white/[0.07] transition cursor-pointer flex items-center justify-between group"
                                                >
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-8 h-8 rounded-xl bg-purple-500/15 border border-purple-500/30 text-purple-400 flex items-center justify-center font-bold text-xs">
                                                            PP
                                                        </div>
                                                        <div>
                                                            <h4 className="text-xs font-bold text-white group-hover:text-accent transition-colors">Proton Pass</h4>
                                                            <p className="text-[11px] text-white/40">{t('tools.setup.exportCsvJson', null, 'Export as .CSV or .JSON')}</p>
                                                        </div>
                                                    </div>
                                                    <UploadCloud size={15} className="text-white/40 group-hover:text-accent transition-colors" />
                                                </div>
                                            </div>

                                            {/* Primary Upload Area */}
                                            <div 
                                                onClick={() => vaultFileInputRef.current?.click()}
                                                className="p-5 rounded-2xl border border-dashed border-white/20 hover:border-accent/50 bg-white/[0.02] hover:bg-white/[0.05] transition flex flex-col items-center justify-center gap-2 cursor-pointer text-center group"
                                            >
                                                <div className="w-10 h-10 rounded-xl bg-accent/15 border border-accent/30 text-accent flex items-center justify-center group-hover:scale-110 transition-transform">
                                                    {isImportingVault ? <RefreshCw size={20} className="animate-spin" /> : <KeyRound size={20} />}
                                                </div>
                                                <div>
                                                    <span className="text-xs font-bold text-white group-hover:text-accent transition-colors block">
                                                        {isImportingVault ? t('tools.setup.parsingVault', null, 'Parsing Vault File...') : t('tools.setup.uploadVault', null, 'Upload Vault Export (.csv or .json)')}
                                                    </span>
                                                    <span className="text-[11px] text-white/40 mt-0.5 block">
                                                        {t('tools.setup.compatibleManagers', null, 'Compatible with Bitwarden, Proton Pass, Google Chrome, Edge, Brave, and 1Password')}
                                                    </span>
                                                </div>
                                            </div>
                                        </>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* SLIDE 3: PRIVACY & TOR SHIELD */}
                    {currentStep === 3 && (
                        <div className={`${stepAnimClass} space-y-8`}>
                            <div className="flex items-start justify-between gap-4 flex-wrap">
                                <div>
                                    <span className="text-[11px] font-bold uppercase tracking-widest text-accent">{t('tools.setup.step3Badge', null, 'Step 3 of 6')}</span>
                                    <h2 className="text-3xl md:text-4xl font-black tracking-tight mt-1">{t('tools.setup.step3Title', null, 'Armor Your Privacy')}</h2>
                                    <p className={`text-sm mt-2 leading-relaxed ${isBright ? 'text-zinc-600' : 'text-white/60'}`}>
                                        {t('tools.setup.step3Desc', null, 'QBrowse blocks tracking scripts, eliminates intrusive ads, and routes traffic through the Tor network.')}
                                    </p>
                                </div>
                                {selectedPresetId === 'privacy' && (
                                    <span className="shrink-0 text-[10.5px] font-bold text-emerald-400 bg-emerald-500/15 px-3 py-1.5 rounded-xl border border-emerald-500/30 flex items-center gap-1.5 shadow-sm">
                                        <ShieldCheck size={13} /> {t('tools.setup.privacyOptimizedBadge', null, 'Preset: Privacy Purist Optimized')}
                                    </span>
                                )}
                            </div>

                            <div className="space-y-4">
                                {/* Adblocker Feature */}
                                <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-between">
                                    <div className="flex items-start gap-3.5 pr-4">
                                        <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
                                            <ShieldCheck size={20} />
                                        </div>
                                        <div>
                                            <h4 className="text-sm font-bold text-white">{t('tools.setup.adblockTitle', null, 'Ghostery Native Tracker Shield')}</h4>
                                            <p className="text-xs text-white/50 mt-0.5 leading-relaxed">
                                                {t('tools.setup.adblockDesc', null, 'Blocks trackers, telemetry, analytics, and intrusive ads without slowing down page loads.')}
                                            </p>
                                        </div>
                                    </div>
                                    <button 
                                        onClick={() => setIsAdblockActive(!isAdblockActive)}
                                        className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                                            isAdblockActive ? 'bg-emerald-500' : 'bg-white/20'
                                        }`}
                                    >
                                        <div className={`w-5 h-5 rounded-full bg-white transition-transform ${isAdblockActive ? 'translate-x-5' : 'translate-x-0'}`} />
                                    </button>
                                </div>

                                {/* Tor Space Highlight */}
                                <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-between">
                                    <div className="flex items-start gap-3.5 pr-4">
                                        <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-500/30 text-purple-300 flex items-center justify-center shrink-0">
                                            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M12 2C8 2 4 6 4 11c0 5 4 11 8 11s8-6 8-11c0-5-4-9-8-9z"/>
                                                <path d="M12 6c-2.5 0-5 2.5-5 5.5s2.5 6.5 5 6.5 5-3.5 5-6.5S14.5 6 12 6z"/>
                                                <circle cx="12" cy="12" r="1.5"/>
                                            </svg>
                                        </div>
                                        <div>
                                            <h4 className="text-sm font-bold text-white">{t('tools.setup.torTitle', null, 'Tor Onion Routing Space')}</h4>
                                            <p className="text-xs text-white/50 mt-0.5 leading-relaxed">
                                                {t('tools.setup.torDesc', null, 'Enables .onion darkweb browsing and multi-node encrypted relay circuits at any time.')}
                                            </p>
                                        </div>
                                    </div>
                                    <span className="text-[11px] font-semibold text-purple-300 bg-purple-500/20 px-2.5 py-1 rounded-lg border border-purple-500/30">
                                        {t('tools.setup.ready', null, 'Ready')}
                                    </span>
                                </div>

                                {/* Zero-Background-Requests (Strict Offline) */}
                                <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-between">
                                    <div className="flex items-start gap-3.5 pr-4">
                                        <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 flex items-center justify-center shrink-0">
                                            <WifiOff size={20} />
                                        </div>
                                        <div>
                                            <h4 className="text-sm font-bold text-white">{t('tools.setup.strictOfflineTitle', null, 'Zero-Background-Requests (Strict Offline)')}</h4>
                                            <p className="text-xs text-white/50 mt-0.5 leading-relaxed">
                                                {t('tools.setup.strictOfflineDesc', null, 'Disable all optional background network traffic (update checks, filter refreshes, live suggestions, remote favicons, and cloud sync).')}
                                            </p>
                                        </div>
                                    </div>
                                    <button 
                                        type="button"
                                        onClick={() => toggleSetting('strictOfflineMode')}
                                        className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                                            settings?.strictOfflineMode ? 'bg-emerald-500' : 'bg-white/20'
                                        }`}
                                    >
                                        <div className={`w-5 h-5 rounded-full bg-white transition-transform ${settings?.strictOfflineMode ? 'translate-x-5' : 'translate-x-0'}`} />
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* SLIDE 4: DEFAULT BROWSER */}
                    {currentStep === 4 && (
                        <div className={`${stepAnimClass} space-y-8`}>
                            <div>
                                <span className="text-[11px] font-bold uppercase tracking-widest text-accent">{t('tools.setup.step4Badge', null, 'Step 4 of 6')}</span>
                                <h2 className="text-3xl md:text-4xl font-black tracking-tight mt-1">{t('tools.setup.step4Title', null, 'Set as Default Browser')}</h2>
                                <p className={`text-sm mt-2 leading-relaxed ${isBright ? 'text-zinc-600' : 'text-white/60'}`}>
                                    {t('tools.setup.step4Desc', null, 'Open desktop links in isolated spaces, keeping work and personal research separated automatically.')}
                                </p>
                            </div>

                            <div className="p-6 rounded-3xl bg-white/[0.04] border border-white/10 text-center space-y-5">
                                <div className="w-16 h-16 rounded-2xl bg-accent-10 border border-accent-30 text-accent flex items-center justify-center mx-auto shadow-lg shadow-accent/15">
                                    <Compass size={32} />
                                </div>

                                <div>
                                    <h4 className="text-base font-bold text-white">
                                        {isDefault ? t('tools.setup.isDefaultTitle', null, 'QBrowse is Your Default Browser!') : t('tools.setup.makeDefaultTitle', null, 'Make QBrowse your primary web gateway')}
                                    </h4>
                                    <p className="text-xs text-white/50 max-w-md mx-auto mt-1">
                                        {isDefault ? t('tools.setup.isDefaultDesc', null, 'All desktop links and web files will automatically open in QBrowse.') : t('tools.setup.makeDefaultDesc', null, 'Handles all http://, https://, and HTML files with deep OS system integration.')}
                                    </p>
                                </div>

                                {defaultBrowserHint && !isDefault && (
                                    <div className="mx-auto max-w-md p-3.5 rounded-2xl bg-accent/10 border border-accent/25 text-accent text-xs leading-relaxed flex flex-col items-center gap-2.5 animate-fade-in shadow-inner">
                                        <div className="flex items-center gap-2 font-medium text-center">
                                            <AlertCircle size={16} className="flex-shrink-0 text-accent" />
                                            <span>{t('tools.setup.defaultHint', { label: defaultAppsLabel }, `${defaultAppsLabel} opened — select QBrowse in the system window to confirm.`)}</span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (window.electronAPI && window.electronAPI.systemOpenDefaultAppsSettings) {
                                                    window.electronAPI.systemOpenDefaultAppsSettings();
                                                } else if (window.electronAPI && window.electronAPI.openDefaultAppsSettings) {
                                                    window.electronAPI.openDefaultAppsSettings();
                                                }
                                            }}
                                            className="px-3.5 py-1.5 text-[11px] font-semibold rounded-xl bg-accent/20 hover:bg-accent/30 text-accent border border-accent/30 transition cursor-pointer flex items-center gap-1.5"
                                        >
                                            <Compass size={13} />
                                            <span>{t('tools.setup.openOsSettings', { label: defaultAppsLabel }, `Open ${defaultAppsLabel}`)}</span>
                                        </button>
                                    </div>
                                )}

                                <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                                    <button
                                        onClick={handleSetDefault}
                                        disabled={isDefault || isSettingDefault}
                                        className={`px-6 py-2.5 rounded-xl font-bold text-xs transition cursor-pointer flex items-center gap-2 ${
                                            isDefault 
                                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' 
                                                : 'bg-accent text-black hover:scale-105 active:scale-95 shadow-lg shadow-accent/20'
                                        }`}
                                    >
                                        {isDefault ? (
                                            <>
                                                <CheckCircle2 size={15} />
                                                <span>{t('tools.setup.defaultSet', null, 'Default Browser Set')}</span>
                                            </>
                                        ) : isSettingDefault ? (
                                            <span>{t('tools.setup.openingSettings', null, 'Opening Settings...')}</span>
                                        ) : (
                                            <>
                                                <span>{t('tools.setup.setAsDefault', null, 'Set as Default Browser')}</span>
                                                <ArrowRight size={14} />
                                            </>
                                        )}
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* SLIDE 5: PROFILE & CLOUD SYNC */}
                    {currentStep === 5 && (
                        <div className={`${stepAnimClass} space-y-6`}>
                            <div>
                                <span className="text-[11px] font-bold uppercase tracking-widest text-accent">{t('tools.setup.step5Badge', null, 'Step 5 of 6 • Profile & Cloud Sync')}</span>
                                <h2 className="text-3xl md:text-4xl font-black tracking-tight mt-1">{t('tools.setup.step5Title', null, 'Choose How You Browse')}</h2>
                                <p className={`text-sm mt-2 leading-relaxed ${isBright ? 'text-zinc-600' : 'text-white/60'}`}>
                                    {t('tools.setup.step5Desc', null, 'QBrowse gives you total sovereignty. Browse completely offline with local hardware encryption, or create a free Cloud Sync account to sync your vault, spaces, and bookmarks across multiple devices.')}
                                </p>
                            </div>

                            {/* TWO-CARD PROFILE MODE SELECTOR */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {/* Option 1: Local Profile */}
                                <div 
                                    onClick={() => {
                                        setProfileMode('local');
                                        setSyncLocalError(null);
                                    }}
                                    className={`p-5 rounded-2xl border transition-all duration-300 cursor-pointer text-left relative overflow-hidden group ${
                                        profileMode === 'local'
                                            ? 'bg-emerald-500/10 border-emerald-400/50 shadow-lg shadow-emerald-500/10 ring-1 ring-emerald-400/30'
                                            : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06] hover:border-white/20'
                                    }`}
                                >
                                    <div className="flex items-start justify-between">
                                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                                            profileMode === 'local' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-white/5 text-white/50 border border-white/10'
                                        }`}>
                                            <ShieldCheck size={22} />
                                        </div>
                                        <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                                            profileMode === 'local' ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' : 'bg-white/5 text-white/40 border-white/5'
                                        }`}>
                                            {t('tools.setup.zeroTelemetry', null, 'Zero Telemetry')}
                                        </span>
                                    </div>
                                    <div className="mt-3">
                                        <h4 className="font-bold text-sm text-white flex items-center gap-1.5">
                                            <span>{t('tools.setup.localProfile', null, 'Local Profile')}</span>
                                            {profileMode === 'local' && <Check size={14} className="text-emerald-400 stroke-[3]" />}
                                        </h4>
                                        <p className="text-xs text-white/50 mt-1 leading-snug">
                                            {t('tools.setup.localProfileDesc', null, '100% offline. All passwords, history, and workspace tabs remain encrypted on this machine with local hardware keys. No account needed.')}
                                        </p>
                                    </div>
                                </div>

                                {/* Option 2: Cloud Sync Account */}
                                <div 
                                    onClick={() => {
                                        setProfileMode('sync');
                                        setSyncLocalError(null);
                                    }}
                                    className={`p-5 rounded-2xl border transition-all duration-300 cursor-pointer text-left relative overflow-hidden group ${
                                        profileMode === 'sync'
                                            ? 'bg-accent/10 border-accent/50 shadow-lg shadow-accent/15 ring-1 ring-accent/30'
                                            : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06] hover:border-white/20'
                                    }`}
                                >
                                    <div className="flex items-start justify-between">
                                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                                            profileMode === 'sync' ? 'bg-accent/20 text-accent border border-accent/30' : 'bg-white/5 text-white/50 border border-white/10'
                                        }`}>
                                            <UploadCloud size={22} />
                                        </div>
                                        <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                                            profileMode === 'sync' ? 'bg-accent/20 text-accent border-accent/30' : 'bg-white/5 text-white/40 border-white/5'
                                        }`}>
                                            {t('tools.setup.e2eEncrypted', null, 'E2E Encrypted')}
                                        </span>
                                    </div>
                                    <div className="mt-3">
                                        <h4 className="font-bold text-sm text-white flex items-center gap-1.5">
                                            <span>{t('tools.setup.cloudSync', null, 'QBrowse Cloud Sync')}</span>
                                            {profileMode === 'sync' && <Check size={14} className="text-accent stroke-[3]" />}
                                        </h4>
                                        <p className="text-xs text-white/50 mt-1 leading-snug">
                                            {t('tools.setup.cloudSyncDesc', null, 'Sync your password vault, workspaces, pinned tabs, and bookmarks seamlessly across all your computers via Firebase.')}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* DYNAMIC CONTENT FOR LOCAL PROFILE */}
                            {profileMode === 'local' && (
                                <div className="p-6 rounded-3xl bg-white/[0.03] border border-white/10 space-y-5 animate-fade-in text-center sm:text-left">
                                    <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
                                        <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
                                            <CheckCircle2 size={26} />
                                        </div>
                                        <div className="flex-1 space-y-1">
                                            <h4 className="text-base font-bold text-white">{t('tools.setup.localReadyTitle', null, 'Local Profile is Ready to Launch')}</h4>
                                            <p className="text-xs text-white/60 leading-relaxed">
                                                {t('tools.setup.localReadyDesc', null, 'All bookmarks, vault credentials, and workspaces will remain strictly on this computer with zero telemetry. You can easily enable Cloud Sync at any time in the future from Settings or the Profile menu.')}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex flex-col sm:flex-row gap-3 pt-2">
                                        <button
                                            type="button"
                                            onClick={() => handleFinishSetup(true)}
                                            className="flex-1 py-3 px-5 bg-accent hover:bg-accent/90 text-black font-extrabold text-xs rounded-xl hover:scale-[1.02] active:scale-[0.98] transition shadow-lg shadow-accent/25 flex items-center justify-center gap-2 cursor-pointer"
                                        >
                                            <Sparkles size={15} />
                                            <span>{t('tools.setup.takeTour', null, 'Take the Living Tour')}</span>
                                            <ArrowRight size={13} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleFinishSetup(false)}
                                            className="py-3 px-5 bg-white/10 hover:bg-white/15 text-white font-semibold text-xs rounded-xl transition cursor-pointer flex items-center justify-center gap-1.5"
                                        >
                                            <span>{t('tools.setup.startDirectly', null, 'Start Browsing Directly')}</span>
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* DYNAMIC CONTENT FOR CLOUD SYNC */}
                            {profileMode === 'sync' && (
                                syncUser ? (
                                    /* User Already Signed In */
                                    <div className="p-6 rounded-3xl bg-emerald-500/10 border-2 border-emerald-500/30 shadow-xl shadow-emerald-500/10 space-y-5 animate-fade-in text-left">
                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center gap-3.5">
                                                <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-bold text-lg">
                                                    {syncUser.email ? syncUser.email.charAt(0).toUpperCase() : 'U'}
                                                </div>
                                                <div>
                                                    <div className="flex items-center gap-2">
                                                        <h4 className="font-bold text-sm text-white">{syncUser.email}</h4>
                                                        <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/20 px-2 py-0.5 rounded-full border border-emerald-500/30 flex items-center gap-1">
                                                            <Check size={10} strokeWidth={3} /> {t('tools.setup.activeSync', null, 'Active Sync')}
                                                        </span>
                                                    </div>
                                                    <p className="text-xs text-emerald-300/70 mt-0.5">
                                                        {t('tools.setup.cloudLinked', null, 'End-to-End Encrypted Cloud Storage Linked')}
                                                    </p>
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => syncLogout()}
                                                className="text-xs text-red-400/80 hover:text-red-300 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 px-3 py-1.5 rounded-xl transition cursor-pointer"
                                            >
                                                {t('tools.setup.signOut', null, 'Sign Out')}
                                            </button>
                                        </div>

                                        <p className="text-xs text-white/60 leading-relaxed">
                                            {t('tools.setup.activeSyncDesc', null, 'Your bookmarks, workspace tabs, and encrypted password vault are continuously synchronized across all authorized devices in real-time.')}
                                        </p>

                                        <div className="flex flex-col sm:flex-row gap-3 pt-1">
                                            <button
                                                type="button"
                                                onClick={() => handleFinishSetup(true)}
                                                className="flex-1 py-3 px-5 bg-accent hover:bg-accent/90 text-black font-extrabold text-xs rounded-xl hover:scale-[1.02] active:scale-[0.98] transition shadow-lg shadow-accent/25 flex items-center justify-center gap-2 cursor-pointer"
                                            >
                                                <Sparkles size={15} />
                                                <span>{t('tools.setup.takeTour', null, 'Take the Living Tour')}</span>
                                                <ArrowRight size={13} />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleFinishSetup(false)}
                                                className="py-3 px-5 bg-white/10 hover:bg-white/15 text-white font-semibold text-xs rounded-xl transition cursor-pointer flex items-center justify-center gap-1.5"
                                            >
                                                <span>{t('tools.setup.startDirectly', null, 'Start Browsing Directly')}</span>
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    /* Interactive Sign In / Register Widget */
                                    <form onSubmit={handleSyncSubmit} className="p-6 rounded-3xl bg-white/[0.04] border border-white/10 space-y-5 animate-fade-in text-left">
                                        {/* Mode Switcher: Sign In vs Register */}
                                        <div className="space-y-1.5">
                                            <div onMouseLeave={() => setHoveredSyncAuthTab(null)} className={`relative grid grid-cols-2 p-1 rounded-full border backdrop-blur-2xl ${isBright ? 'border-black/[0.05] bg-black/[0.03]' : 'border-white/[0.06] bg-[#0c0d14]/78 shadow-[0_4px_16px_rgba(0,0,0,0.4)]'} select-none`}>
                                                {/* Hover preview pill */}
                                                {hoveredSyncAuthTab && hoveredSyncAuthTab !== syncAuthTab && (
                                                    <div
                                                        className={`absolute top-1 bottom-1 rounded-full pointer-events-none ${isBright ? 'bg-black/[0.04]' : 'bg-white/[0.05]'}`}
                                                        style={{
                                                            left: '4px',
                                                            width: 'calc((100% - 8px) / 2)',
                                                            transform: `translateX(${hoveredSyncAuthTab === 'register' ? 100 : 0}%)`,
                                                            transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)'
                                                        }}
                                                    />
                                                )}
                                                <div 
                                                    className={`absolute top-1 bottom-1 rounded-full border pointer-events-none ${
                                                        isBright ? 'bg-white border-black/[0.08] shadow-[0_2px_8px_rgba(0,0,0,0.08)]' : 'shadow-xs'
                                                    }`}
                                                    style={{ 
                                                        left: '4px',
                                                        width: 'calc((100% - 8px) / 2)',
                                                        transform: `translateX(${syncAuthTab === 'register' ? 100 : 0}%)`,
                                                        transition: 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)',
                                                        ...(!isBright ? {
                                                            borderColor: 'var(--accent-30, rgba(212, 188, 148, 0.4))',
                                                            backgroundColor: 'var(--accent-15, rgba(212, 188, 148, 0.16))',
                                                            boxShadow: '0 2px 10px rgba(212, 188, 148, 0.18), inset 0 1px 0 0 rgba(255, 255, 255, 0.18)'
                                                        } : {})
                                                    }}
                                                />
                                                <button
                                                    type="button"
                                                    onMouseEnter={() => setHoveredSyncAuthTab('login')}
                                                    onClick={() => {
                                                        setSyncAuthTab('login');
                                                        setSyncLocalError(null);
                                                    }}
                                                    className={`relative z-10 flex-1 py-2 rounded-full text-xs font-bold transition-all duration-300 active:scale-95 flex items-center justify-center gap-2 cursor-pointer ${
                                                        syncAuthTab === 'login'
                                                            ? 'text-accent font-bold'
                                                            : 'text-white/60 hover:text-white'
                                                    }`}
                                                >
                                                    <KeyRound size={13} />
                                                    <span>{t('tools.setup.signIn', null, 'Sign In')}</span>
                                                    <span className="hidden sm:inline text-[10px] opacity-75 font-normal">{t('tools.setup.existingAccount', null, '(Existing Account)')}</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    onMouseEnter={() => setHoveredSyncAuthTab('register')}
                                                    onClick={() => {
                                                        setSyncAuthTab('register');
                                                        setSyncLocalError(null);
                                                    }}
                                                    className={`relative z-10 flex-1 py-2 rounded-full text-xs font-bold transition-all duration-300 active:scale-95 flex items-center justify-center gap-2 cursor-pointer ${
                                                        syncAuthTab === 'register'
                                                            ? 'text-accent font-bold'
                                                            : 'text-white/60 hover:text-white'
                                                    }`}
                                                >
                                                    <Sparkles size={13} />
                                                    <span>{t('tools.setup.register', null, 'Register')}</span>
                                                    <span className="hidden sm:inline text-[10px] opacity-75 font-normal">{t('tools.setup.newAccount', null, '(New Account)')}</span>
                                                </button>
                                            </div>

                                            {/* Explanatory subtitle */}
                                            <p className="text-[11px] text-white/50 text-center pt-1">
                                                {syncAuthTab === 'register' 
                                                    ? t('tools.setup.registerSubtitle', null, 'Create a new QBrowse account to sync data across your devices.')
                                                    : t('tools.setup.signInSubtitle', null, 'Sign in to synchronize your existing bookmarks, spaces, and vault.')}
                                            </p>
                                        </div>

                                        {/* Inline Validation / Firebase Error Banner */}
                                        {(syncLocalError || cloudAuthError) && (
                                            <div className="p-3 bg-red-500/10 border border-red-500/25 rounded-2xl text-xs text-red-300 flex items-center justify-between gap-2 animate-pop-in">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <AlertCircle size={15} className="shrink-0 text-red-400" />
                                                    <span className="truncate">{syncLocalError || cloudAuthError}</span>
                                                </div>
                                                {cloudAuthError && cloudAuthError.includes('already exists') && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setSyncAuthTab('login');
                                                            setSyncLocalError(null);
                                                        }}
                                                        className="shrink-0 text-[11px] font-bold text-accent underline hover:opacity-80"
                                                    >
                                                        {t('tools.setup.switchToSignIn', null, 'Switch to Sign In')}
                                                    </button>
                                                )}
                                            </div>
                                        )}

                                        {/* Form Fields */}
                                        <div className="space-y-3.5">
                                            {/* Email Address */}
                                            <div>
                                                <label className="text-xs font-semibold text-white/80 block mb-1">
                                                    {t('tools.setup.emailLabel', null, 'Email Address')}
                                                </label>
                                                <div className="relative flex items-center">
                                                    <Mail size={15} className="absolute left-3.5 text-white/40 pointer-events-none" />
                                                    <input 
                                                        type="email"
                                                        required
                                                        value={syncEmail}
                                                        onChange={e => {
                                                            setSyncEmail(e.target.value);
                                                            setSyncLocalError(null);
                                                        }}
                                                        placeholder={t('tools.setup.emailPlaceholder', null, 'name@example.com')}
                                                        className="w-full bg-black/40 border border-white/10 rounded-xl py-2.5 pl-10 pr-3 text-xs text-white placeholder-white/30 outline-none focus:border-accent transition"
                                                    />
                                                </div>
                                            </div>

                                            {/* Password */}
                                            <div>
                                                <div className="flex items-center justify-between mb-1">
                                                    <label className="text-xs font-semibold text-white/80 block">
                                                        {syncAuthTab === 'register' ? t('tools.setup.createPassLabel', null, 'Create Password (min. 6 characters)') : t('tools.setup.accountPassLabel', null, 'Account Password')}
                                                    </label>
                                                    {syncAuthTab === 'register' && syncPassword.length > 0 && syncPassword.length < 6 && (
                                                        <span className="text-[10px] text-amber-400">{t('tools.setup.min6Chars', null, 'At least 6 characters')}</span>
                                                    )}
                                                </div>
                                                <div className="relative flex items-center">
                                                    <Lock size={15} className="absolute left-3.5 text-white/40 pointer-events-none" />
                                                    <input 
                                                        type={syncShowPass ? 'text' : 'password'}
                                                        required
                                                        value={syncPassword}
                                                        onChange={e => {
                                                            setSyncPassword(e.target.value);
                                                            setSyncLocalError(null);
                                                        }}
                                                        placeholder="••••••••••••"
                                                        className="w-full bg-black/40 border border-white/10 rounded-xl py-2.5 pl-10 pr-10 text-xs text-white placeholder-white/30 outline-none focus:border-accent transition"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => setSyncShowPass(!syncShowPass)}
                                                        className="absolute right-3 p-1 text-white/40 hover:text-white transition cursor-pointer"
                                                    >
                                                        {syncShowPass ? <EyeOff size={15} /> : <Eye size={15} />}
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Confirm Password (Register Mode Only) */}
                                            {syncAuthTab === 'register' && (
                                                <div className="animate-pop-in">
                                                    <div className="flex items-center justify-between mb-1">
                                                        <label className="text-xs font-semibold text-white/80 block">
                                                            {t('tools.setup.confirmPassLabel', null, 'Confirm Password')}
                                                        </label>
                                                        {syncConfirmPassword.length > 0 && (
                                                            syncPassword === syncConfirmPassword ? (
                                                                <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                                                                    <Check size={11} strokeWidth={3} /> {t('tools.setup.passwordsMatch', null, 'Passwords match')}
                                                                </span>
                                                            ) : (
                                                                <span className="text-[10px] text-red-400">{t('tools.setup.passwordsMismatch', null, 'Passwords do not match')}</span>
                                                            )
                                                        )}
                                                    </div>
                                                    <div className="relative flex items-center">
                                                        <Lock size={15} className={`absolute left-3.5 pointer-events-none transition-colors ${
                                                            syncConfirmPassword.length > 0 && syncPassword !== syncConfirmPassword
                                                                ? 'text-red-400'
                                                                : syncConfirmPassword.length > 0 && syncPassword === syncConfirmPassword
                                                                    ? 'text-emerald-400'
                                                                    : 'text-white/40'
                                                        }`} />
                                                        <input 
                                                            type={syncShowConfirmPass ? 'text' : 'password'}
                                                            required
                                                            value={syncConfirmPassword}
                                                            onChange={e => {
                                                                setSyncConfirmPassword(e.target.value);
                                                                setSyncLocalError(null);
                                                            }}
                                                            placeholder="••••••••••••"
                                                            className={`w-full bg-black/40 border rounded-xl py-2.5 pl-10 pr-10 text-xs text-white placeholder-white/30 outline-none transition ${
                                                                syncConfirmPassword.length > 0 && syncPassword !== syncConfirmPassword
                                                                    ? 'border-red-500/60 bg-red-500/[0.06] focus:border-red-400 ring-1 ring-red-500/20'
                                                                    : syncConfirmPassword.length > 0 && syncPassword === syncConfirmPassword
                                                                        ? 'border-emerald-500/60 bg-emerald-500/[0.06] focus:border-emerald-400 ring-1 ring-emerald-500/20'
                                                                        : 'border-white/10 focus:border-accent'
                                                            }`}
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() => setSyncShowConfirmPass(!syncShowConfirmPass)}
                                                            className="absolute right-3 p-1 text-white/40 hover:text-white transition cursor-pointer"
                                                        >
                                                            {syncShowConfirmPass ? <EyeOff size={15} /> : <Eye size={15} />}
                                                        </button>
                                                    </div>
                                                </div>
                                            )}

                                            {/* Master Key Security Option */}
                                            <div className="pt-1">
                                                <div 
                                                    onClick={() => setSyncUseAccountPassAsMaster(!syncUseAccountPassAsMaster)}
                                                    className="p-3 rounded-xl border border-white/10 bg-white/[0.02] hover:bg-white/[0.05] transition cursor-pointer flex items-center justify-between gap-3 select-none"
                                                >
                                                    <div className="flex items-center gap-2.5 min-w-0">
                                                        <div className="w-7 h-7 rounded-lg bg-accent/15 text-accent flex items-center justify-center shrink-0">
                                                            <KeyRound size={13} />
                                                        </div>
                                                        <div>
                                                            <p className="text-xs font-semibold text-white leading-tight">
                                                                {t('tools.setup.useAccountAsMaster', null, 'Use account password as Master Encryption Key')}
                                                            </p>
                                                            <p className="text-[10px] text-white/40 leading-snug">
                                                                {syncUseAccountPassAsMaster 
                                                                    ? t('tools.setup.masterDerivedDesc', null, 'Derives AES-GCM 256-bit client keys directly from your login password.')
                                                                    : t('tools.setup.masterSeparateDesc', null, 'Using a separate custom encryption passphrase.')}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <div
                                                        className={`w-9 h-5 rounded-full border transition-colors relative flex items-center p-0.5 shrink-0 ${
                                                            syncUseAccountPassAsMaster ? '' : 'bg-white/20 border-transparent'
                                                        }`}
                                                        style={syncUseAccountPassAsMaster ? { backgroundColor: 'var(--accent-switch-track, var(--accent))', borderColor: 'var(--accent-switch-border, transparent)' } : undefined}
                                                    >
                                                        <div
                                                            className={`w-4 h-4 rounded-full ring-1 ring-black/10 transition-transform ${
                                                                syncUseAccountPassAsMaster ? 'translate-x-4' : 'translate-x-0'
                                                            }`}
                                                            style={{ backgroundColor: syncUseAccountPassAsMaster ? 'var(--accent-thumb, #ffffff)' : '#ffffff' }}
                                                        />
                                                    </div>
                                                </div>

                                                {!syncUseAccountPassAsMaster && (
                                                    <div className="mt-2.5 p-3 rounded-xl border border-accent/30 bg-black/50 space-y-1.5 animate-pop-in">
                                                        <label className="text-[11px] font-semibold text-accent block">
                                                            {t('tools.setup.customMasterLabel', null, 'Custom Master Encryption Passphrase')}
                                                        </label>
                                                        <div className="relative flex items-center">
                                                            <input 
                                                                type={syncShowCustomMasterPass ? 'text' : 'password'}
                                                                value={syncCustomMasterPass}
                                                                onChange={e => setSyncCustomMasterPass(e.target.value)}
                                                                placeholder={t('tools.setup.customMasterPlaceholder', null, 'Enter unique vault encryption passphrase...')}
                                                                className="w-full bg-white/5 border border-white/10 rounded-lg py-2 pl-3 pr-8 text-xs text-white font-mono placeholder-white/30 outline-none focus:border-accent"
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() => setSyncShowCustomMasterPass(!syncShowCustomMasterPass)}
                                                                className="absolute right-2.5 p-1 text-white/40 hover:text-white"
                                                            >
                                                                {syncShowCustomMasterPass ? <EyeOff size={13} /> : <Eye size={13} />}
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        {/* Primary Submit Button */}
                                        <button
                                            type="submit"
                                            disabled={isCloudSyncing}
                                            className="w-full py-3.5 bg-accent hover:bg-accent/90 text-black font-extrabold text-xs rounded-xl transition shadow-lg shadow-accent/25 hover:scale-[1.01] active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                                        >
                                            {isCloudSyncing ? (
                                                <>
                                                    <RefreshCw size={15} className="animate-spin" />
                                                    <span>{syncAuthTab === 'register' ? t('tools.setup.creatingAccount', null, 'Creating Encrypted Account...') : t('tools.setup.signingInSyncing', null, 'Signing In & Syncing...')}</span>
                                                </>
                                            ) : syncAuthTab === 'register' ? (
                                                <>
                                                    <Sparkles size={15} />
                                                    <span>{t('tools.setup.createAccountBtn', null, 'Create Account & Enable Cloud Sync')}</span>
                                                    <ArrowRight size={14} />
                                                </>
                                            ) : (
                                                <>
                                                    <KeyRound size={15} />
                                                    <span>{t('tools.setup.signInBtn', null, 'Sign In & Enable Cloud Sync')}</span>
                                                    <ArrowRight size={14} />
                                                </>
                                            )}
                                        </button>

                                        {/* Helper Switcher Links */}
                                        <div className="text-center pt-1 space-y-1.5">
                                            {syncAuthTab === 'register' ? (
                                                <p className="text-xs text-white/50">
                                                    {t('tools.setup.alreadyRegistered', null, 'Already registered with QBrowse?')}{' '}
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setSyncAuthTab('login');
                                                            setSyncLocalError(null);
                                                        }}
                                                        className="text-accent hover:underline font-bold cursor-pointer"
                                                    >
                                                        {t('tools.setup.signInHere', null, 'Sign In here')}
                                                    </button>
                                                </p>
                                            ) : (
                                                <p className="text-xs text-white/50">
                                                    {t('tools.setup.newToSync', null, 'New to QBrowse Cloud Sync?')}{' '}
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setSyncAuthTab('register');
                                                            setSyncLocalError(null);
                                                        }}
                                                        className="text-accent hover:underline font-bold cursor-pointer"
                                                    >
                                                        {t('tools.setup.createFreeAccount', null, 'Create a free account (Register)')}
                                                    </button>
                                                </p>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setProfileMode('local');
                                                    setSyncLocalError(null);
                                                }}
                                                className="text-[11px] text-white/40 hover:text-white/80 transition cursor-pointer underline block mx-auto pt-0.5"
                                            >
                                                {t('tools.setup.skipSyncLocal', null, 'Skip cloud sync and continue with Local Profile (No account needed)')}
                                            </button>
                                        </div>
                                    </form>
                                )
                            )}
                        </div>
                    )}
                </div>
            </main>

            {/* Bottom Controls / Stepper */}
            <footer 
                className={`relative z-10 flex items-center justify-between transition-all duration-300 border-t select-none ${
                    isCompact ? 'px-6 py-2.5 min-h-[52px]' : 'px-8 md:px-10 py-3.5 min-h-[60px]'
                } ${
                    isBright 
                        ? 'border-black/[0.07] shadow-[0_-2px_12px_rgba(0,0,0,0.03)]' 
                        : 'border-white/[0.07] shadow-[0_-2px_16px_rgba(0,0,0,0.25)]'
                }`}
                style={getLiquidGlassStyle(isBright, 0.28, 0.50)}
            >
                <button
                    onClick={() => goToStep(Math.max(0, currentStep - 1))}
                    disabled={currentStep === 0}
                    className={`${
                        isCompact ? 'px-4 py-1.5' : 'px-5 py-2'
                    } rounded-xl text-xs font-semibold transition cursor-pointer disabled:opacity-0 active:scale-95 ${
                        isBright ? 'text-zinc-600 hover:text-zinc-950 hover:bg-black/5' : 'text-white/60 hover:text-white hover:bg-white/5'
                    }`}
                >
                    {t('common.back', null, 'Back')}
                </button>

                <button
                    type="button"
                    role="checkbox"
                    aria-checked={legalAccepted}
                    onClick={() => {
                        const next = !legalAccepted;
                        setLegalAccepted(next);
                        if (next) setLegalHighlight(false);
                    }}
                    className={`group flex items-center gap-2.5 px-3.5 py-2 rounded-full border backdrop-blur-md transition-all duration-300 cursor-pointer select-none ${
                        legalHighlight
                            ? 'border-rose-500/75 bg-rose-500/15 ring-2 ring-rose-500/30 animate-pulse shadow-[0_0_20px_rgba(244,63,94,0.22)]'
                            : legalAccepted
                                ? 'border-accent/60 bg-accent/12 shadow-[0_0_18px_rgba(var(--accent-rgb,212,188,148),0.2)]'
                                : (isBright
                                    ? 'border-black/12 bg-white/65 hover:bg-white/85 hover:border-black/25 shadow-sm'
                                    : 'border-white/12 bg-white/[0.05] hover:bg-white/[0.09] hover:border-white/25')
                    }`}
                >
                    <span className={`w-5 h-5 rounded-full flex items-center justify-center border transition-all duration-300 shrink-0 ${
                        legalAccepted
                            ? 'bg-accent border-accent text-zinc-950 scale-100 shadow-sm shadow-accent/30'
                            : (isBright
                                ? 'border-black/25 bg-black/[0.04] group-hover:border-accent/60'
                                : 'border-white/25 bg-white/[0.04] group-hover:border-accent/60')
                    }`}>
                        <Check
                            size={12}
                            strokeWidth={3}
                            className={`transition-all duration-200 ${
                                legalAccepted ? 'opacity-100 scale-100' : 'opacity-0 scale-50'
                            }`}
                        />
                    </span>
                    <span className={`flex items-center flex-wrap gap-1.5 text-xs font-medium ${isBright ? 'text-zinc-800' : 'text-white/85'}`}>
                        <span>I accept the</span>
                        <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setLegalPreviewTab('terms'); }}
                            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setLegalPreviewTab('terms'); } }}
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                                isBright
                                    ? 'bg-black/[0.05] border-black/10 text-zinc-900 hover:bg-accent/20 hover:border-accent/50'
                                    : 'bg-white/[0.08] border-white/12 text-accent hover:bg-accent/20 hover:border-accent/50'
                            }`}
                        >
                            Terms of Service
                        </span>
                        <span className={isBright ? 'text-zinc-500' : 'text-white/50'}>&amp;</span>
                        <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setLegalPreviewTab('privacy'); }}
                            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setLegalPreviewTab('privacy'); } }}
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                                isBright
                                    ? 'bg-black/[0.05] border-black/10 text-zinc-900 hover:bg-accent/20 hover:border-accent/50'
                                    : 'bg-white/[0.08] border-white/12 text-accent hover:bg-accent/20 hover:border-accent/50'
                            }`}
                        >
                            Privacy Policy
                        </span>
                    </span>
                </button>

                <div className="flex items-center gap-3">
                    {currentStep < steps.length - 1 ? (
                        <button
                            onClick={() => goToStep(Math.min(steps.length - 1, currentStep + 1))}
                            className={`${
                                isCompact ? 'px-5 py-2' : 'px-6 py-2.5'
                            } bg-accent hover:brightness-105 active:scale-95 text-zinc-950 font-bold text-xs rounded-xl transition shadow-lg shadow-accent/20 flex items-center gap-2 cursor-pointer`}
                        >
                            <span>{t('setup.next', null, 'Continue')}</span>
                            <ArrowRight size={14} />
                        </button>
                    ) : (
                        <button
                            onClick={() => handleFinishSetup(false)}
                            className={`${
                                isCompact ? 'px-5 py-2' : 'px-6 py-2.5'
                            } bg-accent hover:brightness-105 active:scale-95 text-zinc-950 font-bold text-xs rounded-xl transition shadow-lg shadow-accent/20 flex items-center gap-2 cursor-pointer ${
                                !legalAccepted ? 'opacity-55' : ''
                            }`}
                        >
                            <span>{profileMode === 'sync' && !syncUser ? t('tools.setup.skipSyncComplete', null, 'Skip Sync & Complete') : t('setup.finish', null, 'Complete Setup & Launch')}</span>
                            <ArrowRight size={14} />
                        </button>
                    )}
                </div>
            </footer>

            {/* In-Setup Terms & Privacy Preview Overlay */}
            {legalPreviewTab && (
                <div
                    onClick={() => setLegalPreviewTab(null)}
                    className="fixed inset-0 z-[600000] flex items-center justify-center bg-black/75 backdrop-blur-md p-4 sm:p-6 animate-fade-in"
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className={`w-full max-w-4xl h-[80vh] rounded-3xl overflow-hidden flex flex-col border shadow-2xl animate-pop-in ${
                            isBright ? 'bg-white/95 border-black/10' : 'bg-[#0c0d14]/95 border-white/15'
                        }`}
                    >
                        <HelpLegalContent
                            activeTab={legalPreviewTab}
                            onTabChange={setLegalPreviewTab}
                            onClose={() => setLegalPreviewTab(null)}
                            mode="page"
                        />
                    </div>
                </div>
            )}

            {/* Modal for Master Password when importing into a locked vault */}
            {showVaultPassModal && (
                <div className="fixed inset-0 z-[600000] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-fade-in">
                    <form 
                        onSubmit={handleConfirmVaultPass}
                        className="w-full max-w-md bg-[#0f1117] border border-white/15 rounded-3xl p-6 shadow-2xl flex flex-col gap-4 animate-pop-in"
                    >
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-2xl bg-accent/15 text-accent border border-accent/30 flex items-center justify-center">
                                <Shield size={20} />
                            </div>
                            <div>
                                <h3 className="font-bold text-sm text-white">{t('tools.setup.vaultModalTitle', null, 'Protect Your Imported Vault')}</h3>
                                <p className="text-xs text-white/50">{t('tools.setup.vaultModalDesc', null, 'Enter or create a Master Password to encrypt your credentials.')}</p>
                            </div>
                        </div>

                        <div className="space-y-3">
                            <div>
                                <label className="text-[11px] font-mono uppercase tracking-wider text-white/60 block mb-1">{t('tools.setup.masterPassLabel', null, 'Master Password')}</label>
                                <input 
                                    type="password"
                                    required
                                    autoFocus
                                    placeholder={t('tools.setup.masterPassPlaceholder', null, 'Enter master password...')}
                                    value={vaultMasterPass}
                                    onChange={e => setVaultMasterPass(e.target.value)}
                                    className="w-full h-10 px-3 rounded-xl bg-white/[0.04] border border-white/10 focus:border-accent outline-none text-xs text-white font-mono"
                                />
                            </div>
                            <div>
                                <label className="text-[11px] font-mono uppercase tracking-wider text-white/60 block mb-1">{t('tools.setup.confirmMasterLabel', null, 'Confirm Master Password')}</label>
                                <input 
                                    type="password"
                                    required
                                    placeholder={t('tools.setup.confirmMasterPlaceholder', null, 'Confirm password...')}
                                    value={vaultMasterPassConfirm}
                                    onChange={e => setVaultMasterPassConfirm(e.target.value)}
                                    className="w-full h-10 px-3 rounded-xl bg-white/[0.04] border border-white/10 focus:border-accent outline-none text-xs text-white font-mono"
                                />
                            </div>
                        </div>

                        <div className="flex gap-2.5 pt-2">
                            <button
                                type="button"
                                onClick={() => {
                                    setShowVaultPassModal(false);
                                    setPendingVaultData(null);
                                    setVaultMasterPass('');
                                    setVaultMasterPassConfirm('');
                                }}
                                className="flex-1 h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white/70 text-xs font-semibold transition cursor-pointer"
                            >
                                {t('tools.setup.cancel', null, 'Cancel')}
                            </button>
                            <button
                                type="submit"
                                disabled={isImportingVault}
                                className="flex-1 h-10 rounded-xl bg-accent hover:opacity-95 text-black text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                            >
                                {isImportingVault ? <RefreshCw size={14} className="animate-spin" /> : <Lock size={14} />}
                                <span>{t('tools.setup.encryptImport', null, 'Encrypt & Import')}</span>
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}
