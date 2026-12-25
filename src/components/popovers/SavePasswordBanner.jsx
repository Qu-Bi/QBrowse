import React, { useState, useEffect, useRef } from 'react';
import { 
    KeyRound, Lock, Eye, EyeOff, X, Check, Fingerprint, 
    Shield, ArrowLeft, RefreshCw, AlertCircle, User 
} from 'lucide-react';
import useVaultStore from '../../store/useVaultStore';
import useUIStore from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import { isLinuxPlatform } from '../../utils/platform';
import { getLiquidGlassInlineStyle, getLiquidGlassSurfaceClasses, getLiquidGlassCardClasses } from '../common/ContextMenuProvider';
import { SlidingPillSwitcher } from '../common/SlidingPillSwitcher';
import { useTranslation } from '../../i18n/index';
import ColorCodedPassword from '../common/ColorCodedPassword';

const getBiometricLabel = (t) => {
    const p = (typeof window !== 'undefined' && (window.electronAPI?.platform || window.process?.platform))
        || (typeof process !== 'undefined' && process?.platform)
        || '';
    let os = p;
    if (os !== 'darwin' && os !== 'linux' && os !== 'win32') {
        const ua = typeof navigator !== 'undefined'
            ? `${navigator.userAgentData?.platform || ''} ${navigator.platform || ''} ${navigator.userAgent || ''}`.toLowerCase()
            : '';
        if (ua.includes('mac') || ua.includes('darwin')) os = 'darwin';
        else if (ua.includes('win')) os = 'win32';
        else if (ua.includes('linux')) os = 'linux';
        else os = 'win32';
    }
    if (os === 'darwin') return 'Touch ID';
    if (os === 'linux') return t ? t('pop.vault.systemBiometrics', null, 'System Biometrics') : 'System Biometrics';
    return 'Windows Hello';
};

export default function SavePasswordBanner() {
    const { t } = useTranslation();
    const { 
        pendingSavePrompt, dismissSavePrompt, addNeverSaveDomain, 
        saveOrUpdateCredential, isUnlocked, pinEnabled, unlockWithPin, 
        unlockWithWindowsHello, unlock 
    } = useVaultStore();

    const showToast = useUIStore(state => state.showToast);
    const theme = useUIStore(state => state.theme);
    const vaultProvider = useUIStore(state => state.settings?.vaultProvider || 'qvault');
    const activeSpace = useTabStore(state => state.activeSpace);
    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor';
    const biometricLabel = getBiometricLabel(t);

    const [usernameInput, setUsernameInput] = useState('');
    const [passwordInput, setPasswordInput] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [isUnlocking, setIsUnlocking] = useState(false);
    const [unlockMode, setUnlockMode] = useState(pinEnabled ? 'pin' : 'password'); // 'pin' | 'password'
    const [pinInput, setPinInput] = useState('');
    const [masterPassInput, setMasterPassInput] = useState('');
    const [unlockError, setUnlockError] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [displayedPrompt, setDisplayedPrompt] = useState(null);
    const [isClosing, setIsClosing] = useState(false);

    const pinInputRef = useRef(null);
    const closeTimerRef = useRef(null);

    useEffect(() => {
        if (pendingSavePrompt) {
            useVaultStore.getState().syncVaultStatus?.();
            if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
            setDisplayedPrompt(pendingSavePrompt);
            setIsClosing(false);
            setUsernameInput(pendingSavePrompt.username || '');
            setPasswordInput(pendingSavePrompt.password || '');
            setShowPassword(false);
            setIsUnlocking(false);
            setPinInput('');
            setMasterPassInput('');
            setUnlockError('');
            setUnlockMode(pinEnabled ? 'pin' : 'password');
        } else if (displayedPrompt && !isClosing) {
            setIsClosing(true);
            closeTimerRef.current = setTimeout(() => {
                setDisplayedPrompt(null);
                setIsClosing(false);
            }, 220);
        }
        return () => {
            if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
        };
    }, [pendingSavePrompt, pinEnabled]);

    if (!displayedPrompt || vaultProvider.startsWith('ext:')) return null;

    const { domain, url, isUpdate, existingId } = displayedPrompt;

    const handleSaveDirect = async () => {
        if (!passwordInput.trim()) {
            showToast(t('pop.savePwd.emptyPass', null, 'Password cannot be empty'), 'error');
            return;
        }

        if (!isUnlocked) {
            setIsUnlocking(true);
            setTimeout(() => {
                if (pinInputRef.current) pinInputRef.current.focus();
            }, 100);
            return;
        }

        setIsSaving(true);
        try {
            await saveOrUpdateCredential({
                domain,
                url,
                username: usernameInput.trim(),
                password: passwordInput.trim(),
                isUpdate,
                existingId
            });
            showToast(isUpdate
                ? t('pop.savePwd.updatedFor', { domain }, 'Updated password for {domain}')
                : t('pop.savePwd.savedFor', { domain }, 'Saved password for {domain}!'), 'success');
        } catch (err) {
            showToast(t('pop.savePwd.saveFailed', { error: err.message || err }, 'Failed to save: {error}'), 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const handleInlineUnlockAndSave = async (e) => {
        if (e) e.preventDefault();
        setUnlockError('');
        setIsSaving(true);

        try {
            let unlocked = false;
            if (unlockMode === 'pin') {
                if (!pinInput.trim()) {
                    setUnlockError(t('pop.savePwd.enterPin', null, 'Please enter your PIN'));
                    setIsSaving(false);
                    return;
                }
                unlocked = await unlockWithPin(pinInput.trim());
            } else {
                if (!masterPassInput.trim()) {
                    setUnlockError(t('pop.savePwd.enterMasterPass', null, 'Please enter your Master Password'));
                    setIsSaving(false);
                    return;
                }
                unlocked = await unlock(masterPassInput.trim());
                if (unlocked) {
                    sessionStorage.setItem('qbrowse_vault_mp', masterPassInput.trim());
                }
            }

            if (unlocked) {
                await saveOrUpdateCredential({
                    domain,
                    url,
                    username: usernameInput.trim(),
                    password: passwordInput.trim(),
                    isUpdate,
                    existingId
                });
                showToast(isUpdate
                    ? t('pop.savePwd.updatedFor', { domain }, 'Updated password for {domain}')
                    : t('pop.savePwd.savedFor', { domain }, 'Saved password for {domain}!'), 'success');
            } else {
                setUnlockError(unlockMode === 'pin'
                    ? t('pop.savePwd.incorrectPin', null, 'Incorrect PIN code')
                    : t('pop.savePwd.invalidMasterPass', null, 'Invalid Master Password'));
            }
        } catch (err) {
            setUnlockError(err.message || t('pop.savePwd.authFailed', null, 'Authentication failed'));
        } finally {
            setIsSaving(false);
        }
    };

    const handleWindowsHelloUnlock = async () => {
        setUnlockError('');
        setIsSaving(true);
        try {
            const success = await unlockWithWindowsHello();
            if (success) {
                await saveOrUpdateCredential({
                    domain,
                    url,
                    username: usernameInput.trim(),
                    password: passwordInput.trim(),
                    isUpdate,
                    existingId
                });
                showToast(isUpdate
                    ? t('pop.savePwd.updatedFor', { domain }, 'Updated password for {domain}')
                    : t('pop.savePwd.savedFor', { domain }, 'Saved password for {domain}!'), 'success');
            } else {
                setUnlockError(t('pop.savePwd.bioVerifyFailed', { label: biometricLabel }, '{label} verification failed'));
            }
        } catch (err) {
            setUnlockError(err.message || t('pop.savePwd.bioError', { label: biometricLabel }, '{label} error'));
        } finally {
            setIsSaving(false);
        }
    };

    const handleNeverForSite = () => {
        addNeverSaveDomain(domain);
        showToast(t('pop.savePwd.neverForSiteToast', { domain }, 'QVault will never ask to save passwords for {domain}'));
    };

    const inputClass = isBright
        ? 'bg-black/[0.04] border-black/10 text-zinc-900 placeholder-zinc-400 focus:border-accent focus:bg-white'
        : 'bg-black/30 border-white/10 text-white placeholder-white/45 focus:border-accent focus:bg-black/40';
    const cardClass = getLiquidGlassCardClasses(isBright);

    return (
        <div 
            id="save-password-banner"
            style={getLiquidGlassInlineStyle(isBright)}
            className={`absolute top-16 right-6 z-[70000] w-[360px] rounded-3xl p-4 ${
                isClosing ? 'animate-slide-up-fade-out' : 'animate-slide-down-fade'
            } origin-top-right overflow-hidden select-none transition-all duration-300 ${getLiquidGlassSurfaceClasses(isBright)}`}
            onClick={e => e.stopPropagation()}
        >
            {/* Header matching QVaultPopover */}
            <div className={`flex items-center justify-between pb-3 border-b mb-3.5 ${isBright ? 'border-black/[0.06]' : 'border-white/[0.08]'}`}>
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center border shrink-0 transition-colors ${
                        isUnlocking
                            ? (isBright ? 'bg-black/[0.04] text-zinc-700 border-black/10 shadow-xs' : 'bg-white/[0.06] text-white/75 border-white/[0.08]')
                            : (isBright ? 'bg-accent/15 text-zinc-900 border-accent/35 shadow-xs' : 'bg-accent/15 text-accent border-accent/30')
                    }`}>
                        {isUnlocking ? <Lock size={14} /> : <KeyRound size={14} />}
                    </div>
                    <div className="min-w-0">
                        <h4 className={`text-xs font-bold tracking-tight leading-tight truncate ${isBright ? 'text-zinc-950' : 'text-white'}`}>
                            {isUnlocking 
                                ? t('pop.savePwd.unlockTitle', null, 'Unlock QVault to Save')
                                : (isUpdate ? t('pop.savePwd.updateTitle', null, 'Update Password?') : t('pop.savePwd.saveTitle', null, 'Save Password?'))
                            }
                        </h4>
                        <p className={`text-[10px] font-mono truncate mt-0.5 ${isBright ? 'text-zinc-600' : 'text-white/70'}`} title={domain}>
                            {isUnlocking ? t('pop.vault.aesVaultSubtitle', null, 'AES-256 Encrypted Vault') : domain}
                        </p>
                    </div>
                </div>
                <button 
                    type="button"
                    onClick={dismissSavePrompt}
                    className={`w-7 h-7 rounded-full border flex items-center justify-center transition active:scale-95 cursor-pointer shrink-0 ${
                        isBright
                            ? 'bg-black/[0.03] border-black/10 text-zinc-600 hover:text-zinc-900 hover:bg-black/[0.06]'
                            : 'bg-white/[0.06] border-white/[0.08] text-white/75 hover:text-white hover:bg-white/10'
                    }`}
                    title={t('pop.savePwd.dismiss', null, 'Dismiss')}
                >
                    <X size={13} />
                </button>
            </div>

            {/* Content Body */}
            {!isUnlocking ? (
                <div className="flex flex-col gap-3">
                    {/* Username Input */}
                    <div className="flex flex-col gap-1">
                        <label className={`text-[10px] font-mono uppercase tracking-wider px-1 font-bold ${isBright ? 'text-zinc-700' : 'text-white/75'}`}>
                            {t('pop.savePwd.usernamePlaceholder', null, 'Username or Email')}
                        </label>
                        <div className={`relative flex items-center h-10 rounded-full border px-3.5 transition-all ${inputClass}`}>
                            <User size={13} className={`shrink-0 mr-2 ${isBright ? 'text-zinc-500' : 'text-white/60'}`} />
                            <input 
                                type="text"
                                value={usernameInput}
                                onChange={e => setUsernameInput(e.target.value)}
                                placeholder={t('pop.savePwd.usernamePlaceholder', null, 'Username or Email')}
                                className={`w-full bg-transparent text-xs outline-none font-medium ${
                                    isBright ? 'text-zinc-900 placeholder-zinc-400' : 'text-white placeholder-white/45'
                                }`}
                            />
                        </div>
                    </div>

                    {/* Password Input */}
                    <div className="flex flex-col gap-1">
                        <label className={`text-[10px] font-mono uppercase tracking-wider px-1 font-bold ${isBright ? 'text-zinc-700' : 'text-white/75'}`}>
                            {t('pop.savePwd.passwordPlaceholder', null, 'Password')}
                        </label>
                        <div className={`relative flex items-center h-10 rounded-full border px-3.5 transition-all ${inputClass}`}>
                            <Lock size={13} className={`shrink-0 mr-2 ${isBright ? 'text-zinc-500' : 'text-white/60'}`} />
                            <input 
                                type={showPassword ? 'text' : 'password'}
                                value={passwordInput}
                                onChange={e => setPasswordInput(e.target.value)}
                                placeholder={t('pop.savePwd.passwordPlaceholder', null, 'Password')}
                                className={`w-full bg-transparent text-xs outline-none font-mono ${
                                    isBright ? 'text-zinc-900 placeholder-zinc-400' : 'text-white placeholder-white/45'
                                }`}
                            />
                            <button 
                                type="button"
                                onClick={() => setShowPassword(!showPassword)}
                                className={`p-1 ml-1 rounded-full transition-colors cursor-pointer ${
                                    isBright ? 'text-zinc-500 hover:text-zinc-900 hover:bg-black/5' : 'text-white/65 hover:text-white hover:bg-white/10'
                                }`}
                                tabIndex={-1}
                            >
                                {showPassword ? <EyeOff size={13} /> : <Eye size={13} />}
                            </button>
                        </div>
                        {showPassword && passwordInput && (
                            <div className={`px-3 py-1.5 rounded-xl border text-[11px] break-all ${
                                isBright ? 'bg-black/[0.03] border-black/10' : 'bg-white/[0.04] border-white/10'
                            }`}>
                                <ColorCodedPassword value={passwordInput} isBright={isBright} breakAll />
                            </div>
                        )}
                    </div>

                    {/* Actions */}
                    <div className="pt-1.5 flex items-center justify-between gap-2">
                        <button 
                            type="button"
                            onClick={handleNeverForSite}
                            className={`text-[11px] font-medium transition-colors cursor-pointer px-2 py-1.5 rounded-full ${
                                isBright ? 'text-zinc-500 hover:text-red-600 hover:bg-red-500/10' : 'text-white/65 hover:text-red-400 hover:bg-red-500/10'
                            }`}
                        >
                            {t('pop.savePwd.neverForSite', null, 'Never for this site')}
                        </button>
                        <div className="flex items-center gap-1.5">
                            <button 
                                type="button"
                                onClick={dismissSavePrompt}
                                className={`px-3.5 py-1.5 rounded-full border text-xs font-semibold transition active:scale-95 cursor-pointer ${
                                    isBright
                                        ? 'bg-black/[0.03] border-black/10 text-zinc-700 hover:text-zinc-950 hover:bg-black/[0.06]'
                                        : 'bg-white/[0.06] border-white/[0.08] text-white/75 hover:text-white hover:bg-white/10'
                                }`}
                            >
                                {t('pop.savePwd.notNow', null, 'Not now')}
                            </button>
                            <button 
                                type="button"
                                onClick={handleSaveDirect}
                                disabled={isSaving || !passwordInput.trim()}
                                className="px-4 py-1.5 rounded-full border border-accent/40 text-xs font-bold bg-accent text-zinc-950 hover:brightness-110 shadow-xs transition active:scale-95 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
                            >
                                {isSaving ? <RefreshCw size={12} className="animate-spin" /> : null}
                                <span>{isUpdate ? t('pop.savePwd.update', null, 'Update') : t('common.save', null, 'Save')}</span>
                            </button>
                        </div>
                    </div>
                </div>
            ) : (
                /* Inline Unlock Body matching QVaultPopover */
                <form onSubmit={handleInlineUnlockAndSave} className="flex flex-col gap-3.5">
                    {pinEnabled && (
                        <SlidingPillSwitcher
                            size="sm"
                            isBright={isBright}
                            value={unlockMode}
                            onChange={(nextMode) => {
                                setUnlockMode(nextMode);
                                setUnlockError('');
                                setTimeout(() => pinInputRef.current?.focus(), 50);
                            }}
                            options={[
                                { id: 'pin', label: t('pop.vault.quickPin', null, 'Quick PIN'), icon: KeyRound },
                                { id: 'password', label: t('pop.vault.masterPassword', null, 'Master Password'), icon: Lock }
                            ]}
                        />
                    )}

                    <div className={`p-3 rounded-2xl flex items-center gap-3 border ${cardClass}`}>
                        <Shield size={16} className="text-accent shrink-0" />
                        <p className={`text-[11px] leading-relaxed font-medium ${isBright ? 'text-zinc-700' : 'text-white/85'}`}>
                            {t('pop.savePwd.lockedDesc', null, 'Your vault is locked. Enter authentication to encrypt and store this login:')}
                        </p>
                    </div>

                    {unlockMode === 'pin' ? (
                        <div className="flex flex-col gap-1.5">
                            <label className={`text-[10px] font-mono uppercase tracking-wider px-1 font-bold ${isBright ? 'text-zinc-700' : 'text-white/75'}`}>
                                {t('pop.vault.pinCode', null, 'PIN Code')}
                            </label>
                            <input 
                                ref={pinInputRef}
                                type="password"
                                inputMode="numeric"
                                maxLength={6}
                                value={pinInput}
                                onChange={e => { setPinInput(e.target.value.replace(/\D/g, '')); setUnlockError(''); }}
                                placeholder="••••"
                                className={`w-full h-10 rounded-full px-4 text-center text-lg font-mono tracking-[0.5em] outline-none transition-all border ${inputClass}`}
                                autoFocus
                            />
                        </div>
                    ) : (
                        <div className="flex flex-col gap-1.5">
                            <label className={`text-[10px] font-mono uppercase tracking-wider px-1 font-bold ${isBright ? 'text-zinc-700' : 'text-white/75'}`}>
                                {t('pop.vault.masterPassword', null, 'Master Password')}
                            </label>
                            <input 
                                ref={pinInputRef}
                                type="password"
                                value={masterPassInput}
                                onChange={e => { setMasterPassInput(e.target.value); setUnlockError(''); }}
                                placeholder={t('pop.savePwd.masterPlaceholder', null, 'Master Password...')}
                                className={`w-full h-10 rounded-full px-4 text-xs font-mono outline-none transition-all border ${inputClass}`}
                                autoFocus
                            />
                        </div>
                    )}

                    {unlockError && (
                        <div className="flex items-center gap-1.5 text-xs text-red-500 bg-red-500/10 border border-red-500/20 px-3.5 py-2 rounded-2xl font-mono font-medium">
                            <AlertCircle size={12} className="shrink-0" />
                            <span>{unlockError}</span>
                        </div>
                    )}

                    <div className="flex items-center justify-between pt-0.5">
                        <button 
                            type="button"
                            onClick={() => { setIsUnlocking(false); setUnlockError(''); }}
                            className={`flex items-center gap-1 px-3 py-1.5 rounded-full border text-xs font-medium transition active:scale-95 cursor-pointer ${
                                isBright
                                    ? 'bg-black/[0.03] border-black/10 text-zinc-700 hover:text-zinc-950 hover:bg-black/[0.06]'
                                    : 'bg-white/[0.06] border-white/[0.08] text-white/75 hover:text-white hover:bg-white/10'
                            }`}
                        >
                            <ArrowLeft size={12} />
                            <span>{t('common.back', null, 'Back')}</span>
                        </button>

                        <div className="flex items-center gap-1.5">
                            {!isLinuxPlatform() && window.electronAPI?.unlockVaultWindowsHello && (
                                <button 
                                    type="button"
                                    onClick={handleWindowsHelloUnlock}
                                    disabled={isSaving}
                                    className={`w-9 h-9 rounded-full border flex items-center justify-center transition active:scale-95 cursor-pointer ${
                                        isBright
                                            ? 'bg-black/[0.04] hover:bg-black/[0.08] border-black/10 text-zinc-700 hover:text-zinc-950'
                                            : 'bg-white/[0.08] hover:bg-white/[0.14] border-white/10 text-white/80 hover:text-white'
                                    }`}
                                    title={t('pop.profile.unlockWith', { method: biometricLabel }, 'Unlock with {method}')}
                                >
                                    <Fingerprint size={15} />
                                </button>
                            )}

                            <button 
                                type="submit"
                                disabled={isSaving || (unlockMode === 'pin' ? !pinInput.trim() : !masterPassInput.trim())}
                                className="px-4 py-2 rounded-full border border-accent/40 text-xs font-bold bg-accent text-zinc-950 hover:brightness-110 transition active:scale-95 shadow-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
                            >
                                {isSaving ? <RefreshCw size={12} className="animate-spin" /> : null}
                                <span>{t('pop.savePwd.unlockAndSave', null, 'Unlock & Save')}</span>
                            </button>
                        </div>
                    </div>
                </form>
            )}
        </div>
    );
}
