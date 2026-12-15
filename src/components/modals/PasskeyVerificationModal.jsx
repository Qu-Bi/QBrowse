import React, { useState, useEffect, useRef } from 'react';
import { KeyRound, Lock, Fingerprint, X, Loader2, AlertCircle, Eye, EyeOff, Globe, Check, Usb } from 'lucide-react';
import useUIStore, { getAnimationTimeout } from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import useVaultStore, { enrichPasswords } from '../../store/useVaultStore';
import { isLinuxPlatform } from '../../utils/platform';
import { getLiquidGlassInlineStyle, getLiquidGlassSurfaceClasses, getLiquidGlassCardClasses } from '../common/ContextMenuProvider';
import { useTranslation } from '../../i18n/index';

// Apple-style synthesized unlock chime using Web Audio API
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

        // Crisp multi-tone harmonic chime
        osc1.frequency.setValueAtTime(659.25, now); // E5
        osc1.frequency.exponentialRampToValueAtTime(880, now + 0.08); // A5
        osc1.frequency.exponentialRampToValueAtTime(1318.51, now + 0.16); // E6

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

const PasskeyVerificationModal = () => {
    const { t } = useTranslation();
    const { passkeyPrompt, setPasskeyPrompt, showToast, theme } = useUIStore();
    const activeSpace = useTabStore(state => state.activeSpace);
    const { pinEnabled, biometricsEnabled, isUnlocked, lockoutUntil } = useVaultStore();
    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor';
    const osPlatform = (typeof window !== 'undefined' && window.electronAPI?.platform) || (typeof navigator !== 'undefined' && navigator.platform?.toLowerCase().includes('linux') ? 'linux' : typeof navigator !== 'undefined' && navigator.platform?.toLowerCase().includes('mac') ? 'darwin' : 'win32');
    const osKey = osPlatform === 'darwin' ? 'darwin' : osPlatform === 'linux' ? 'linux' : 'win32';
    const supportsBiometrics = !isLinuxPlatform();
    const biometricLabel = t(`tools.passkey.biometrics.${osKey}`, null, osKey === 'darwin' ? 'Touch ID' : osKey === 'linux' ? 'System Biometrics' : 'Windows Hello');
    const biometricPinHint = t(
        `tools.passkey.hints.${osKey}`,
        null,
        osKey === 'darwin'
            ? 'Touch the Touch ID sensor or enter your macOS password'
            : osKey === 'linux'
                ? 'Touch your fingerprint sensor or enter your system password'
                : 'Touch your fingerprint sensor or enter your Windows PIN'
    );

    const [passwordInput, setPasswordInput] = useState('');
    const [pinInput, setPinInput] = useState('');
    const [unlockMode, setUnlockMode] = useState(pinEnabled ? 'pin' : 'password'); // 'pin' | 'password'
    const [hoveredUnlockMode, setHoveredUnlockMode] = useState(null);
    const [showPass, setShowPass] = useState(false);
    const [authStatus, setAuthStatus] = useState('idle'); // 'idle' | 'scanning' | 'checking-pass' | 'success'
    const [errorMessage, setErrorMessage] = useState('');

    const [displayedPrompt, setDisplayedPrompt] = useState(null);
    const [isClosing, setIsClosing] = useState(false);
    const closeTimerRef = useRef(null);
    const passwordRef = useRef('');
    passwordRef.current = passwordInput;

    useEffect(() => {
        if (passkeyPrompt) {
            if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
            setDisplayedPrompt(passkeyPrompt);
            setIsClosing(false);
            setPasswordInput('');
            setPinInput('');
            setErrorMessage('');
            setAuthStatus('idle');
            setUnlockMode(useVaultStore.getState().pinEnabled ? 'pin' : 'password');
            // Refresh fresh QVault security status (PIN, biometrics, lockout)
            useVaultStore.getState().syncVaultStatus?.().then((status) => {
                if (status?.hasPin && !passwordRef.current) {
                    setUnlockMode('pin');
                }
            }).catch(() => {});
        } else if (displayedPrompt && !isClosing) {
            setIsClosing(true);
            closeTimerRef.current = setTimeout(() => {
                setDisplayedPrompt(null);
                setIsClosing(false);
                setPasswordInput('');
                setPinInput('');
                setErrorMessage('');
                setAuthStatus('idle');
            }, 200);
        }
        return () => {
            if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
        };
    }, [passkeyPrompt]);

    // Handle Escape key to cancel
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape' && displayedPrompt && authStatus !== 'success') {
                handleCancel();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [displayedPrompt, authStatus]);

    if (!displayedPrompt) return null;
    const activePrompt = displayedPrompt || passkeyPrompt;

    const handleCancel = async () => {
        if (authStatus === 'success') return;
        if (window.electronAPI && window.electronAPI.respondPasskeyVerification && activePrompt?.requestId) {
            await window.electronAPI.respondPasskeyVerification(activePrompt.requestId, {
                approved: false,
                verified: false,
                fallbackToNative: false
            });
        }
        setPasskeyPrompt(null);
    };

    const handleHardwareFallback = async () => {
        if (authStatus === 'success') return;
        if (window.electronAPI && window.electronAPI.respondPasskeyVerification && activePrompt?.requestId) {
            await window.electronAPI.respondPasskeyVerification(activePrompt.requestId, {
                approved: false,
                verified: false,
                fallbackToNative: true
            });
        }
        const domain = activePrompt?.rpId || activePrompt?.hostname || t('tools.passkey.websiteFallback', null, 'Website');
        showToast(
            t('tools.passkey.toastHardwareHandoff', { domain }, `Switching to Hardware / System Security Key for ${domain}...`),
            'info'
        );
        setPasskeyPrompt(null);
    };

    const isWebAuthnPrompt = activePrompt?.mode !== 'autofill';
    const canUseHardwareKey = isWebAuthnPrompt && activePrompt?.hardwareFallbackAvailable !== false;
    const hardwareKeyHint = t(
        `tools.passkey.useHardwareKeyHint.${osKey}`,
        null,
        osKey === 'darwin'
            ? 'YubiKey · FIDO2 · Touch ID · Phone QR'
            : osKey === 'linux'
                ? 'YubiKey · FIDO2 · USB / NFC / BLE · Phone QR'
                : 'YubiKey · FIDO2 · Windows Hello · Phone QR'
    );

    const triggerSuccessSequence = async () => {
        setAuthStatus('success');
        playUnlockChime();
        setErrorMessage('');

        // Wait 750ms for user to enjoy the Apple-like Face ID checkmark animation
        await new Promise(r => setTimeout(r, 750));

        if (window.electronAPI && window.electronAPI.respondPasskeyVerification && activePrompt?.requestId) {
            await window.electronAPI.respondPasskeyVerification(activePrompt.requestId, true);
        }
        const domain = activePrompt?.rpId || activePrompt?.hostname || t('tools.passkey.websiteFallback', null, 'Website');
        const isAutofill = activePrompt?.mode === 'autofill';
        const isCreate = activePrompt?.mode === 'passkey-create';
        showToast(
            isAutofill
                ? t('tools.passkey.toastAutofill', { domain }, `Vault unlocked & credentials autofilled for ${domain}!`)
                : isCreate
                    ? t('tools.passkey.toastPasskeyCreated', { domain }, `Passkey verified & saving for ${domain}!`)
                    : t('tools.passkey.toastPasskey', { domain }, `Passkey verified for ${domain}!`)
        );
        setPasskeyPrompt(null);
    };

    const completeVerification = async (success = true) => {
        if (success) {
            await triggerSuccessSequence();
        } else {
            await handleCancel();
        }
    };

    const handleWindowsHello = async () => {
        if (!supportsBiometrics || authStatus !== 'idle') return;
        setAuthStatus('scanning');
        setErrorMessage('');
        try {
            const vaultState = useVaultStore.getState();
            let verified = false;

            // If QVault has biometrics enabled and is currently locked, unlockWithWindowsHello
            // will run ONE single Windows Hello prompt to unwrap the vault key AND verify identity.
            if (vaultState.biometricsEnabled && !vaultState.isUnlocked) {
                const unlocked = await vaultState.unlockWithWindowsHello();
                if (unlocked) {
                    verified = true;
                } else {
                    const currentErr = useVaultStore.getState().error;
                    if (currentErr && !currentErr.toLowerCase().includes('cancel')) {
                        setErrorMessage(currentErr);
                    }
                }
            } else {
                // If biometrics not bound to vault or vault already unlocked, verify identity directly
                const domain = activePrompt?.rpId || activePrompt?.hostname || t('tools.passkey.theWebsiteFallback', null, 'the website');
                if (window.electronAPI?.verifyWindowsHello) {
                    const isAutofill = activePrompt?.mode === 'autofill';
                    const isCreate = activePrompt?.mode === 'passkey-create';
                    const promptMsg = isAutofill
                        ? t('tools.passkey.promptAutofill', { domain }, `Verify your identity to autofill credentials for ${domain}`)
                        : isCreate
                            ? t('tools.passkey.promptPasskeyCreate', { domain }, `Create and save a QVault passkey for ${domain}`)
                            : t('tools.passkey.promptPasskey', { domain }, `Sign in to ${domain} with your QVault passkey`);
                    const res = await window.electronAPI.verifyWindowsHello(promptMsg);
                    if (res && (res.verified || res.success)) {
                        verified = true;
                        if (res.unlockedVault) {
                            const rawPasswords = await window.electronAPI.getPasswords?.();
                            if (Array.isArray(rawPasswords) && rawPasswords.length > 0) {
                                useVaultStore.setState({
                                    isUnlocked: true,
                                    masterPassword: res.masterPassword || useVaultStore.getState().masterPassword || '',
                                    passwords: enrichPasswords(rawPasswords)
                                });
                            }
                        }
                        vaultState.syncVaultStatus?.();
                    } else if (res && res.error && !res.error.toLowerCase().includes('cancel')) {
                        setErrorMessage(res.error);
                    }
                }
            }

            if (verified) {
                await completeVerification(true);
            } else {
                setAuthStatus('idle');
            }
        } catch (e) {
            setAuthStatus('idle');
            setErrorMessage(t('tools.passkey.biometricError', { error: e.message || e }, 'Biometric error: ' + (e.message || e)));
        }
    };

    const handlePasswordSubmit = async (e) => {
        e?.preventDefault?.();
        const isPinMode = pinEnabled && unlockMode === 'pin';
        const trimmed = (isPinMode ? pinInput : passwordInput).trim();
        if (!trimmed || authStatus !== 'idle') return;

        const vaultState = useVaultStore.getState();

        // Check if vault is locked out from failed PIN attempts
        if (vaultState.lockoutUntil && Date.now() < vaultState.lockoutUntil) {
            const remainingSec = Math.max(1, Math.ceil((vaultState.lockoutUntil - Date.now()) / 1000));
            setErrorMessage(t('tools.passkey.vaultLockedOut', { seconds: remainingSec }, `Vault locked due to failed attempts. Try again in ${remainingSec}s.`));
            return;
        }

        setAuthStatus('checking-pass');
        setErrorMessage('');

        try {
            if (isPinMode) {
                const pinOk = await vaultState.unlockWithPin(trimmed);
                if (pinOk) {
                    await completeVerification(true);
                    return;
                }
                const updatedState = useVaultStore.getState();
                setAuthStatus('idle');
                if (updatedState.lockoutUntil && Date.now() < updatedState.lockoutUntil) {
                    const remainingSec = Math.max(1, Math.ceil((updatedState.lockoutUntil - Date.now()) / 1000));
                    setErrorMessage(t('tools.passkey.vaultLockedOut', { seconds: remainingSec }, `Vault locked due to failed attempts. Try again in ${remainingSec}s.`));
                    return;
                }
                setErrorMessage(updatedState.error || t('pop.vault.incorrectPin', null, 'Incorrect PIN code'));
                return;
            }

            // Master Password Check: verify password and unlock vault (or initialize if first-time vault setup)
            if (!vaultState.isInitialized) {
                const initializedOk = await useVaultStore.getState().unlock(trimmed);
                if (initializedOk) {
                    await completeVerification(true);
                    return;
                }
            } else if (window.electronAPI && window.electronAPI.checkVaultPassword) {
                const res = await window.electronAPI.checkVaultPassword(trimmed);
                const isValid = res === true || res?.valid === true || res?.success === true;
                if (isValid) {
                    if (!useVaultStore.getState().isUnlocked) {
                        await useVaultStore.getState().unlock(trimmed);
                    }
                    await completeVerification(true);
                    return;
                }
            }

            setAuthStatus('idle');
            setErrorMessage(useVaultStore.getState().error || t('pop.vault.invalidMasterPass', null, 'Invalid Master Password'));
        } catch (e) {
            setAuthStatus('idle');
            setErrorMessage(t('tools.passkey.verificationFailed', { error: e.message || e }, 'Verification failed: ' + (e.message || e)));
        }
    };

    const cardClass = getLiquidGlassCardClasses(isBright);
    const inputClass = isBright
        ? 'bg-black/[0.04] border-black/[0.10] focus:border-accent focus:bg-white text-zinc-900 placeholder-zinc-400'
        : 'bg-black/30 border-white/[0.10] focus:border-accent focus:bg-black/40 text-white placeholder-white/45';
    const isPinMode = pinEnabled && unlockMode === 'pin';
    const unlockModeIndex = unlockMode === 'password' ? 1 : 0;
    const hoveredUnlockIndex = hoveredUnlockMode === 'password' ? 1 : 0;
    const activeInputValue = isPinMode ? pinInput : passwordInput;

    return (
        <div
            className={`fixed inset-0 z-[300] flex items-center justify-center p-4 ${
                isBright ? 'bg-black/25 backdrop-blur-xl text-zinc-900' : 'bg-black/70 backdrop-blur-2xl text-white'
            } font-sans ${isClosing ? 'animate-fade-out pointer-events-none' : 'animate-fade-in'}`}
            onClick={handleCancel}
        >
            <style>{`
                @keyframes qvStaggerIn {
                    0% { opacity: 0; transform: translateY(6px); }
                    100% { opacity: 1; transform: translateY(0); }
                }
                .qv-stagger-1 { animation: qvStaggerIn 240ms cubic-bezier(0.22, 1, 0.36, 1) both; }
                .qv-stagger-2 { animation: qvStaggerIn 260ms cubic-bezier(0.22, 1, 0.36, 1) 45ms both; }
                .qv-stagger-3 { animation: qvStaggerIn 280ms cubic-bezier(0.22, 1, 0.36, 1) 90ms both; }
            `}</style>
            <div
                id="passkey-modal"
                className={`w-full max-w-[380px] rounded-3xl p-4 relative overflow-hidden transition-all duration-300 border ${isClosing ? 'animate-modal-dialog-out' : 'animate-modal-dialog'} ${getLiquidGlassSurfaceClasses(isBright)} ${
                    authStatus === 'success' ? '!border-emerald-500/40' : ''
                }`}
                style={getLiquidGlassInlineStyle(isBright)}
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className={`qv-stagger-1 flex items-center justify-between pb-3 mb-3 border-b ${isBright ? 'border-black/[0.06]' : 'border-white/[0.08]'}`}>
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative shrink-0">
                            {authStatus === 'scanning' && (
                                <span className="absolute inset-0 rounded-full bg-accent/35 animate-ping pointer-events-none" />
                            )}
                            <div className={`relative w-8 h-8 rounded-full flex items-center justify-center border transition-all duration-300 ${
                                authStatus === 'success'
                                    ? (isBright ? 'bg-emerald-50 text-emerald-600 border-emerald-200 scale-110' : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 scale-110')
                                    : authStatus === 'scanning'
                                        ? 'bg-accent/15 text-accent border-accent/40 scale-105'
                                        : (isBright ? 'bg-black/[0.04] text-zinc-700 border-black/10' : 'bg-white/[0.06] text-accent border-white/[0.08]')
                            }`}>
                                {authStatus === 'success' ? (
                                    <Check size={15} className="stroke-[2.5] animate-checkmark-bloom" />
                                ) : authStatus === 'scanning' ? (
                                    <Fingerprint size={15} className="animate-pulse" />
                                ) : (
                                    <KeyRound size={15} />
                                )}
                            </div>
                        </div>
                        <div className="min-w-0">
                            <h2 className={`text-xs font-bold tracking-tight truncate transition-colors duration-200 ${
                                authStatus === 'success'
                                    ? (isBright ? 'text-emerald-700' : 'text-emerald-400')
                                    : (isBright ? 'text-zinc-950' : 'text-white')
                            }`}>
                                {authStatus === 'success'
                                    ? t('tools.passkey.verifiedTitle', null, 'Identity Verified!')
                                    : authStatus === 'scanning'
                                        ? t('tools.passkey.scanningTitle', { biometric: biometricLabel }, `Scanning ${biometricLabel}...`)
                                        : (activePrompt?.mode === 'autofill'
                                            ? t('tools.passkey.autofillTitle', null, 'Autofill Saved Password')
                                            : activePrompt?.mode === 'passkey-create'
                                                ? t('tools.passkey.passkeyCreateTitle', null, 'Create QVault Passkey')
                                                : t('tools.passkey.passkeyTitle', null, 'Passkey Authentication'))}
                            </h2>
                            <p className={`text-[10px] font-mono truncate ${isBright ? 'text-zinc-600' : 'text-white/65'}`}>
                                {authStatus === 'success'
                                    ? (activePrompt?.mode === 'autofill'
                                        ? t('tools.passkey.verifiedAutofillDesc', null, 'Vault unlocked and credentials autofilled')
                                        : activePrompt?.mode === 'passkey-create'
                                            ? t('tools.passkey.verifiedPasskeyCreateDesc', null, 'Identity verified — saving passkey to QVault')
                                            : t('tools.passkey.verifiedPasskeyDesc', null, 'Passkey released and signed successfully'))
                                    : authStatus === 'scanning'
                                        ? biometricPinHint
                                        : (activePrompt?.mode === 'autofill'
                                            ? t('tools.passkey.requireAutofillDesc', null, 'Verification required to unlock vault & autofill')
                                            : activePrompt?.mode === 'passkey-create'
                                                ? t('tools.passkey.requirePasskeyCreateDesc', null, 'Verification required to create and save this passkey')
                                                : t('tools.passkey.requirePasskeyDesc', null, 'Verification required to sign in with your passkey'))}
                            </p>
                        </div>
                    </div>

                    {authStatus !== 'success' && (
                        <button
                            type="button"
                            onClick={handleCancel}
                            className={`w-8 h-8 rounded-full flex items-center justify-center border shrink-0 transition active:scale-95 cursor-pointer ${
                                isBright
                                    ? 'bg-black/[0.03] border-black/10 text-zinc-600 hover:text-zinc-900 hover:bg-black/[0.06]'
                                    : 'bg-white/[0.06] border-white/[0.08] text-white/70 hover:text-white hover:bg-white/10'
                            }`}
                            title={t('tools.passkey.cancelDenyTitle', null, 'Cancel & Deny')}
                        >
                            <X size={14} />
                        </button>
                    )}
                </div>

                {/* Site & Account Row */}
                <div className={`qv-stagger-2 p-3 rounded-2xl border mb-3 flex items-center gap-2.5 transition-all duration-200 ${cardClass}`}>
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center border shrink-0 ${
                        isBright ? 'bg-black/[0.04] text-zinc-700 border-black/10' : 'bg-white/[0.06] text-accent border-white/[0.08]'
                    }`}>
                        <Globe size={14} />
                    </div>
                    <div className="flex-1 min-w-0">
                        <div className={`text-xs font-semibold truncate ${isBright ? 'text-zinc-950' : 'text-white'}`}>
                            {activePrompt?.rpId || activePrompt?.hostname || t('tools.passkey.websiteFallback', null, 'Website')}
                        </div>
                        <div className={`text-[11px] font-mono truncate ${isBright ? 'text-zinc-600' : 'text-white/65'}`}>
                            {activePrompt?.username || (activePrompt?.mode === 'autofill' ? t('tools.passkey.savedLogin', null, 'Saved Login') : t('tools.passkey.passkeyUser', null, 'Passkey User'))}
                        </div>
                    </div>
                </div>

                {/* Error Banner */}
                {errorMessage && (
                    <div className="mb-3 px-3 py-2 bg-red-500/10 border border-red-500/20 rounded-2xl flex items-center gap-2 text-[11px] font-mono font-medium text-red-500 animate-shake">
                        <AlertCircle size={13} className="shrink-0" />
                        <span className="flex-1">{errorMessage}</span>
                    </div>
                )}

                {/* Verification Actions */}
                <div className="qv-stagger-3 flex flex-col gap-2.5">
                    {supportsBiometrics && (
                        <button
                            type="button"
                            onClick={handleWindowsHello}
                            disabled={authStatus !== 'idle'}
                            className={`w-full h-10 rounded-full font-bold text-xs flex items-center justify-center gap-2 transition-all duration-200 hover:-translate-y-[0.5px] active:scale-[0.97] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed border shadow-xs ${
                                authStatus === 'success'
                                    ? 'bg-emerald-500 text-zinc-950 border-emerald-400/50'
                                    : 'bg-accent hover:brightness-110 text-zinc-950 border-accent/40'
                            }`}
                        >
                            {authStatus === 'scanning' ? (
                                <>
                                    <Loader2 size={14} className="animate-spin" />
                                    <span>{t('tools.passkey.verifyingWith', { biometric: biometricLabel }, `Verifying with ${biometricLabel}...`)}</span>
                                </>
                            ) : authStatus === 'success' ? (
                                <>
                                    <Check size={15} className="stroke-[2.5] animate-checkmark-bloom" />
                                    <span>{t('tools.passkey.verifiedBtn', null, 'Verified!')}</span>
                                </>
                            ) : (
                                <>
                                    <Fingerprint size={15} />
                                    <span>{t('tools.passkey.verifyWith', { biometric: biometricLabel }, `Verify with ${biometricLabel}`)}</span>
                                </>
                            )}
                        </button>
                    )}

                    {/* Quick PIN / Master Password Switcher */}
                    {pinEnabled && authStatus !== 'success' && (
                        <div
                            onMouseLeave={() => setHoveredUnlockMode(null)}
                            className={`relative grid grid-cols-2 p-1 rounded-full border shadow-xs transition-colors duration-200 select-none ${
                                isBright ? 'bg-black/[0.03] border-black/[0.05]' : 'bg-black/25 border-white/[0.08]'
                            }`}
                        >
                            {hoveredUnlockMode && hoveredUnlockMode !== unlockMode && (
                                <div
                                    className={`absolute top-1 bottom-1 rounded-full pointer-events-none ${
                                        isBright ? 'bg-black/[0.04]' : 'bg-white/[0.06]'
                                    }`}
                                    style={{
                                        left: '4px',
                                        width: 'calc((100% - 8px) / 2)',
                                        transform: `translateX(${hoveredUnlockIndex * 100}%)`,
                                        transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)'
                                    }}
                                />
                            )}
                            <div
                                className={`absolute top-1 bottom-1 rounded-full pointer-events-none ${
                                    isBright
                                        ? 'bg-white border border-black/[0.08] shadow-[0_2px_8px_rgba(0,0,0,0.08)]'
                                        : 'bg-white/[0.12] border border-white/20 shadow-xs'
                                }`}
                                style={{
                                    left: '4px',
                                    width: 'calc((100% - 8px) / 2)',
                                    transform: `translateX(${unlockModeIndex * 100}%)`,
                                    transition: 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)'
                                }}
                            />
                            <button
                                type="button"
                                onMouseEnter={() => setHoveredUnlockMode('pin')}
                                onClick={() => { setUnlockMode('pin'); setErrorMessage(''); }}
                                className={`relative z-10 py-1.5 text-center text-[11px] font-semibold rounded-full transition-colors duration-200 active:scale-95 cursor-pointer ${
                                    unlockMode === 'pin'
                                        ? (isBright ? 'text-zinc-950 font-bold' : 'text-accent font-bold')
                                        : (isBright ? 'text-zinc-600 hover:text-zinc-900' : 'text-white/70 hover:text-white')
                                }`}
                            >
                                {t('pop.vault.quickPin', null, 'Quick PIN')}
                            </button>
                            <button
                                type="button"
                                onMouseEnter={() => setHoveredUnlockMode('password')}
                                onClick={() => { setUnlockMode('password'); setErrorMessage(''); }}
                                className={`relative z-10 py-1.5 text-center text-[11px] font-semibold rounded-full transition-colors duration-200 active:scale-95 cursor-pointer ${
                                    unlockMode === 'password'
                                        ? (isBright ? 'text-zinc-950 font-bold' : 'text-accent font-bold')
                                        : (isBright ? 'text-zinc-600 hover:text-zinc-900' : 'text-white/70 hover:text-white')
                                }`}
                            >
                                {t('pop.vault.masterPassword', null, 'Master Password')}
                            </button>
                        </div>
                    )}

                    {/* Quick PIN or Master Password Inline Row */}
                    {authStatus !== 'success' && (
                        <form key={isPinMode ? 'pin' : 'password'} onSubmit={handlePasswordSubmit} className="qv-stagger-1 flex items-center gap-2">
                            {isPinMode ? (
                                <input
                                    type="password"
                                    inputMode="numeric"
                                    maxLength={8}
                                    value={pinInput}
                                    onChange={e => setPinInput(e.target.value.replace(/\D/g, ''))}
                                    placeholder="••••"
                                    disabled={authStatus !== 'idle'}
                                    autoFocus
                                    className={`flex-1 min-w-0 h-10 border rounded-full px-4 text-center text-base font-mono tracking-[0.45em] outline-none transition-all disabled:opacity-40 ${inputClass}`}
                                />
                            ) : (
                                <div className="relative flex-1 min-w-0">
                                    <Lock size={13} className={`absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${isBright ? 'text-zinc-400' : 'text-white/45'}`} />
                                    <input
                                        type={showPass ? 'text' : 'password'}
                                        value={passwordInput}
                                        onChange={e => setPasswordInput(e.target.value)}
                                        placeholder={t('tools.passkey.placeholderPass', null, 'Enter QVault Master Password')}
                                        disabled={authStatus !== 'idle'}
                                        autoFocus
                                        className={`w-full h-10 border rounded-full pl-9 pr-9 text-xs font-mono outline-none transition-all disabled:opacity-40 ${inputClass}`}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPass(!showPass)}
                                        disabled={authStatus !== 'idle'}
                                        className={`absolute right-3 top-1/2 -translate-y-1/2 transition cursor-pointer disabled:opacity-40 ${
                                            isBright ? 'text-zinc-400 hover:text-zinc-700' : 'text-white/45 hover:text-white'
                                        }`}
                                    >
                                        {showPass ? <EyeOff size={13} /> : <Eye size={13} />}
                                    </button>
                                </div>
                            )}

                            <button
                                type="submit"
                                disabled={!activeInputValue.trim() || authStatus !== 'idle'}
                                className={`px-4 h-10 rounded-full text-xs border transition-all duration-200 hover:-translate-y-[0.5px] active:scale-[0.97] flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                    !supportsBiometrics
                                        ? 'bg-accent hover:brightness-110 text-zinc-950 font-bold border-accent/40 shadow-xs'
                                        : (isBright
                                            ? 'bg-black/[0.06] hover:bg-black/[0.10] border-black/10 text-zinc-900 font-semibold'
                                            : 'bg-white/[0.10] hover:bg-white/[0.15] border-white/15 text-white font-semibold')
                                }`}
                            >
                                {authStatus === 'checking-pass' ? (
                                    <Loader2 size={13} className="animate-spin" />
                                ) : (
                                    <span>{t('tools.passkey.verifyBtn', null, 'Verify')}</span>
                                )}
                            </button>
                        </form>
                    )}

                    {/* Hardware / System Key Fallback */}
                    {canUseHardwareKey && authStatus !== 'success' && (
                        <button
                            type="button"
                            onClick={handleHardwareFallback}
                            title={hardwareKeyHint}
                            className={`w-full h-9 rounded-full border text-xs font-semibold flex items-center justify-center gap-2 transition-all duration-200 hover:-translate-y-[0.5px] active:scale-[0.97] cursor-pointer ${
                                isBright
                                    ? 'bg-black/[0.04] hover:bg-black/[0.08] text-zinc-800 border-black/10'
                                    : 'bg-white/[0.06] hover:bg-white/[0.10] text-white/90 border-white/10'
                            }`}
                        >
                            <Usb size={13} className="text-accent shrink-0" />
                            <span className="truncate">{t('tools.passkey.useHardwareKeyBtn', null, 'Use Hardware / System Key')}</span>
                        </button>
                    )}
                </div>

                {/* Minimal Cancel */}
                {authStatus !== 'success' && (
                    <div className="mt-3 flex justify-center">
                        <button
                            type="button"
                            onClick={handleCancel}
                            className={`text-[11px] font-medium transition cursor-pointer ${
                                isBright ? 'text-zinc-500 hover:text-zinc-900' : 'text-white/45 hover:text-white/85'
                            }`}
                        >
                            {t('tools.passkey.cancelDenyBtn', null, 'Cancel & Deny Request')}
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
};

export default PasskeyVerificationModal;
