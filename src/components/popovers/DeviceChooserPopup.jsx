import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Gamepad2, Usb, Bluetooth, Cable, Shield, X, Check, Loader2 } from 'lucide-react';
import useUIStore from '../../store/useUIStore';
import useTabStore from '../../store/useTabStore';
import { useTranslation } from '../../i18n/index';

function getKindMeta(kind, host, t) {
    const safeHost = host || t('pop.permission.thisSite', null, 'This site');
    switch (kind) {
        case 'hid':
            return {
                icon: Gamepad2,
                badge: t('pop.device.kindHid', null, 'HID / Controller'),
                title: t('pop.device.titleHid', null, 'Connect Controller or HID Device'),
                description: t('pop.device.descHid', { host: safeHost }, `${safeHost} wants to connect to a HID device`),
                accentClass: 'text-indigo-400 bg-indigo-500/15 border-indigo-500/30',
                accentBrightClass: 'text-indigo-600 bg-indigo-500/10 border-indigo-500/25'
            };
        case 'usb':
            return {
                icon: Usb,
                badge: t('pop.device.kindUsb', null, 'USB Device'),
                title: t('pop.device.titleUsb', null, 'Connect USB Device'),
                description: t('pop.device.descUsb', { host: safeHost }, `${safeHost} wants to connect to a USB device`),
                accentClass: 'text-sky-400 bg-sky-500/15 border-sky-500/30',
                accentBrightClass: 'text-sky-600 bg-sky-500/10 border-sky-500/25'
            };
        case 'serial':
            return {
                icon: Cable,
                badge: t('pop.device.kindSerial', null, 'Serial Port'),
                title: t('pop.device.titleSerial', null, 'Connect Serial Port'),
                description: t('pop.device.descSerial', { host: safeHost }, `${safeHost} wants to connect to a serial port`),
                accentClass: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
                accentBrightClass: 'text-emerald-600 bg-emerald-500/10 border-emerald-500/25'
            };
        case 'bluetooth':
            return {
                icon: Bluetooth,
                badge: t('pop.device.kindBluetooth', null, 'Bluetooth'),
                title: t('pop.device.titleBluetooth', null, 'Connect Bluetooth Device'),
                description: t('pop.device.descBluetooth', { host: safeHost }, `${safeHost} wants to pair with a Bluetooth device`),
                accentClass: 'text-blue-400 bg-blue-500/15 border-blue-500/30',
                accentBrightClass: 'text-blue-600 bg-blue-500/10 border-blue-500/25'
            };
        default:
            return {
                icon: Gamepad2,
                badge: t('pop.device.kindGeneric', null, 'Physical Device'),
                title: t('pop.device.titleGeneric', null, 'Connect Device'),
                description: t('pop.device.descGeneric', { host: safeHost }, `${safeHost} wants to connect to a physical device`),
                accentClass: 'text-accent bg-accent/15 border-accent/30',
                accentBrightClass: 'text-amber-700 bg-amber-500/10 border-amber-500/25'
            };
    }
}

export default function DeviceChooserPopup() {
    const { t } = useTranslation();
    const deviceChooserQueue = useUIStore(state => state.deviceChooserQueue) || [];
    const dismissDeviceChooser = useUIStore(state => state.dismissDeviceChooser);
    const bluetoothPairingPrompt = useUIStore(state => state.bluetoothPairingPrompt);
    const setBluetoothPairingPrompt = useUIStore(state => state.setBluetoothPairingPrompt);
    const activeDownloadPopup = useUIStore(state => state.activeDownloadPopup);
    const permissionQueue = useUIStore(state => state.permissionQueue) || [];
    const theme = useUIStore(state => state.theme);
    const isReducedMotion = useUIStore(state => Boolean(state.settings?.a11yReducedMotion || state.isSystemReducedMotion));
    const activeSpace = useTabStore(state => state.activeSpace);

    const activeChooser = deviceChooserQueue[0] || null;
    const [selectedId, setSelectedId] = useState('');
    const [rememberDevice, setRememberDevice] = useState(true);
    const [pairingPin, setPairingPin] = useState('');

    const [displayedChooser, setDisplayedChooser] = useState(null);
    const [isClosing, setIsClosing] = useState(false);
    const closeTimerRef = useRef(null);

    useEffect(() => {
        if (activeChooser) {
            if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
            setDisplayedChooser(activeChooser);
            setIsClosing(false);
            setSelectedId(prev => {
                const list = activeChooser.devices || [];
                if (prev && list.some(d => d.id === prev)) return prev;
                return list[0]?.id || '';
            });
        } else if (displayedChooser && !isClosing) {
            if (isReducedMotion) {
                setDisplayedChooser(null);
                setIsClosing(false);
            } else {
                setIsClosing(true);
                closeTimerRef.current = setTimeout(() => {
                    setDisplayedChooser(null);
                    setIsClosing(false);
                }, 180);
            }
        }
        return () => {
            if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
        };
    }, [activeChooser?.requestId, Boolean(activeChooser), activeChooser?.devices, isReducedMotion]);

    useEffect(() => {
        if (activeChooser?.requestId) {
            setRememberDevice(!activeChooser.isEphemeral);
        }
    }, [activeChooser?.requestId]);

    useEffect(() => {
        if (bluetoothPairingPrompt?.requestId) {
            setPairingPin('');
        }
    }, [bluetoothPairingPrompt?.requestId]);

    const handleRespond = useCallback((deviceIdToConnect) => {
        const target = activeChooser || displayedChooser;
        if (!target?.requestId) return;
        const chosenId = deviceIdToConnect || '';
        try {
            window.electronAPI?.respondDeviceChooser?.(
                target.requestId,
                chosenId,
                Boolean(chosenId && rememberDevice && !target.isEphemeral)
            );
        } catch (_) {}
        dismissDeviceChooser(target.requestId);
    }, [activeChooser, displayedChooser, rememberDevice, dismissDeviceChooser]);

    const handlePairingRespond = useCallback((confirmed) => {
        if (!bluetoothPairingPrompt?.requestId) return;
        try {
            window.electronAPI?.respondBluetoothPairing?.(
                bluetoothPairingPrompt.requestId,
                confirmed,
                pairingPin
            );
        } catch (_) {}
        setBluetoothPairingPrompt(null);
    }, [bluetoothPairingPrompt, pairingPin, setBluetoothPairingPrompt]);

    if (!displayedChooser && !bluetoothPairingPrompt) return null;

    const isEphemeral = Boolean((displayedChooser || activeChooser)?.isEphemeral) || activeSpace === 'ghost' || activeSpace === 'tor';
    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor' && !isEphemeral;

    const surfaceStyle = isBright
        ? {
            backgroundColor: '#fcfcfd',
            backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.98) 0%, rgba(246,247,251,0.98) 100%)',
            boxShadow: '0 20px 48px rgba(0, 0, 0, 0.16), 0 4px 12px rgba(0, 0, 0, 0.08)',
            isolation: 'isolate'
        }
        : {
            backgroundColor: isEphemeral ? '#14111f' : '#13151f',
            backgroundImage: isEphemeral
                ? 'linear-gradient(180deg, rgba(32, 24, 52, 0.98) 0%, rgba(17, 14, 27, 0.99) 100%)'
                : 'linear-gradient(180deg, rgba(28, 31, 44, 0.98) 0%, rgba(17, 19, 29, 0.99) 100%)',
            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.68), 0 6px 18px rgba(0, 0, 0, 0.42)',
            isolation: 'isolate'
        };

    const topOffsetClass = permissionQueue.length > 0
        ? (activeDownloadPopup ? 'top-[288px]' : 'top-[176px]')
        : (activeDownloadPopup ? 'top-[136px]' : 'top-4');

    // Bluetooth PIN / Confirmation sub-dialog takes priority while active
    if (bluetoothPairingPrompt) {
        return (
            <div
                id="qbrowse-bluetooth-pairing-popup"
                role="dialog"
                aria-modal="false"
                onClick={(e) => e.stopPropagation()}
                style={surfaceStyle}
                className={`absolute ${topOffsetClass} right-5 z-[76000] w-[364px] max-w-[calc(100%-2.5rem)] rounded-2xl overflow-hidden select-none border transition-[top,opacity,transform] duration-200 origin-top-right animate-slide-down-fade ${
                    isBright ? 'border-black/[0.10] text-zinc-900' : 'border-white/[0.12] text-white'
                }`}
            >
                <div className="p-3.5 flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-2.5">
                            <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                                isBright ? 'text-blue-600 bg-blue-500/10 border-blue-500/25' : 'text-blue-400 bg-blue-500/15 border-blue-500/30'
                            }`}>
                                <Bluetooth size={16} />
                            </div>
                            <div>
                                <div className={`text-xs font-bold ${isBright ? 'text-zinc-900' : 'text-white'}`}>
                                    {t('pop.device.btPairingTitle', null, 'Bluetooth Pairing')}
                                </div>
                                <div className={`text-[10px] ${isBright ? 'text-zinc-500' : 'text-white/50'}`}>
                                    {bluetoothPairingPrompt.deviceId || 'Bluetooth Device'}
                                </div>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => handlePairingRespond(false)}
                            className={`w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer ${
                                isBright ? 'text-zinc-500 hover:bg-black/[0.06]' : 'text-white/55 hover:bg-white/10'
                            }`}
                        >
                            <X size={13} />
                        </button>
                    </div>

                    {bluetoothPairingPrompt.pairingKind === 'confirmPin' && (
                        <div className="flex flex-col gap-2">
                            <p className={`text-xs ${isBright ? 'text-zinc-700' : 'text-white/80'}`}>
                                {t('pop.device.btConfirmPin', null, 'Confirm that this PIN matches the code shown on your device:')}
                            </p>
                            <div className={`py-2 px-3 rounded-xl text-center font-mono text-lg font-bold tracking-[0.25em] border ${
                                isBright ? 'bg-black/[0.04] border-black/10 text-zinc-900' : 'bg-white/[0.06] border-white/10 text-white'
                            }`}>
                                {bluetoothPairingPrompt.pin}
                            </div>
                        </div>
                    )}

                    {bluetoothPairingPrompt.pairingKind === 'providePin' && (
                        <div className="flex flex-col gap-2">
                            <p className={`text-xs ${isBright ? 'text-zinc-700' : 'text-white/80'}`}>
                                {t('pop.device.btEnterPin', null, 'Enter the pairing PIN for this Bluetooth device:')}
                            </p>
                            <input
                                type="text"
                                autoFocus
                                value={pairingPin}
                                onChange={(e) => setPairingPin(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') handlePairingRespond(true);
                                }}
                                placeholder="0000"
                                className={`w-full px-3 py-1.5 rounded-xl text-xs font-mono border outline-none ${
                                    isBright
                                        ? 'bg-white border-black/15 text-zinc-900 focus:border-blue-500'
                                        : 'bg-black/40 border-white/15 text-white focus:border-blue-400'
                                }`}
                            />
                        </div>
                    )}

                    {bluetoothPairingPrompt.pairingKind === 'confirm' && (
                        <p className={`text-xs ${isBright ? 'text-zinc-700' : 'text-white/80'}`}>
                            {t('pop.device.btConfirmPair', null, 'Allow this Bluetooth device to pair with your computer?')}
                        </p>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-0.5">
                        <button
                            type="button"
                            onClick={() => handlePairingRespond(false)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition ${
                                isBright ? 'bg-black/[0.06] hover:bg-black/[0.1] text-zinc-700' : 'bg-white/[0.08] hover:bg-white/[0.14] text-white/80'
                            }`}
                        >
                            {t('common.cancel', null, 'Cancel')}
                        </button>
                        <button
                            type="button"
                            onClick={() => handlePairingRespond(true)}
                            className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-accent text-zinc-950 hover:brightness-110 active:scale-95 transition cursor-pointer"
                        >
                            {t('pop.device.pairBtn', null, 'Pair')}
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    const meta = getKindMeta(displayedChooser.kind, displayedChooser.host, t);
    const Icon = meta.icon;
    const devices = displayedChooser.devices || [];

    return (
        <div
            id="qbrowse-device-chooser-popup"
            role="dialog"
            aria-modal="false"
            aria-label={meta.title}
            onClick={(e) => e.stopPropagation()}
            style={surfaceStyle}
            className={`liquid-glass-surface absolute ${topOffsetClass} right-5 z-[75500] w-[372px] max-w-[calc(100%-2.5rem)] rounded-2xl overflow-hidden select-none border transition-[top,opacity,transform] duration-200 origin-top-right ${
                isBright
                    ? 'border-black/[0.10] text-zinc-900'
                    : (isEphemeral ? 'border-purple-400/25 text-white' : 'border-white/[0.12] text-white')
            } ${
                isReducedMotion
                    ? ''
                    : (isClosing ? 'animate-slide-up-fade-out pointer-events-none' : 'animate-slide-down-fade')
            }`}
        >
            <div className="p-3.5 flex flex-col gap-3">
                {/* Header */}
                <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 shadow-xs ${
                            isBright ? meta.accentBrightClass : meta.accentClass
                        }`}>
                            <Icon size={16} />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                                <span className={`text-xs font-bold truncate ${isBright ? 'text-zinc-900' : 'text-white/95'}`}>
                                    {displayedChooser.host || displayedChooser.origin}
                                </span>
                                {isEphemeral && (
                                    <span className="inline-flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-400/25 shrink-0">
                                        <Shield size={9} />
                                        {t('pop.permission.sessionOnly', null, 'Session only')}
                                    </span>
                                )}
                            </div>
                            <div className={`text-[10px] font-semibold uppercase tracking-wider mt-0.5 ${
                                isBright ? 'text-zinc-500' : 'text-white/50'
                            }`}>
                                {meta.badge}
                            </div>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => handleRespond('')}
                        className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition cursor-pointer ${
                            isBright ? 'text-zinc-500 hover:text-zinc-900 hover:bg-black/[0.06]' : 'text-white/55 hover:text-white hover:bg-white/10'
                        }`}
                        title={t('chrome.closeEsc', null, 'Close (Esc)')}
                    >
                        <X size={13} />
                    </button>
                </div>

                <p className={`text-xs leading-relaxed ${isBright ? 'text-zinc-700' : 'text-white/80'}`}>
                    {meta.description}
                </p>

                {/* Device List */}
                <div className={`max-h-48 overflow-y-auto rounded-xl border p-1 flex flex-col gap-1 ${
                    isBright ? 'bg-black/[0.03] border-black/[0.08]' : 'bg-black/25 border-white/[0.08]'
                }`}>
                    {devices.length === 0 ? (
                        <div className={`py-6 px-3 flex flex-col items-center justify-center gap-2 text-center ${
                            isBright ? 'text-zinc-500' : 'text-white/50'
                        }`}>
                            <Loader2 size={16} className="animate-spin text-accent" />
                            <span className="text-[11px] leading-snug">
                                {t('pop.device.scanning', null, 'Looking for compatible devices… Connect your controller or put it in pairing mode.')}
                            </span>
                        </div>
                    ) : (
                        devices.map((dev) => {
                            const isSelected = selectedId === dev.id;
                            return (
                                <button
                                    key={dev.id}
                                    type="button"
                                    onClick={() => setSelectedId(dev.id)}
                                    onDoubleClick={() => handleRespond(dev.id)}
                                    className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 transition cursor-pointer border ${
                                        isSelected
                                            ? (isBright
                                                ? 'bg-accent/15 border-accent/50 text-zinc-900'
                                                : 'bg-accent/20 border-accent/45 text-white')
                                            : (isBright
                                                ? 'border-transparent hover:bg-black/[0.05] text-zinc-800'
                                                : 'border-transparent hover:bg-white/[0.06] text-white/85')
                                    }`}
                                >
                                    <div className="min-w-0">
                                        <div className="text-xs font-semibold truncate">{dev.name}</div>
                                        {dev.detail && (
                                            <div className={`text-[10px] font-mono truncate mt-0.5 ${
                                                isBright ? 'text-zinc-500' : 'text-white/45'
                                            }`}>
                                                {dev.detail}
                                            </div>
                                        )}
                                    </div>
                                    {isSelected && <Check size={14} className="text-accent shrink-0" />}
                                </button>
                            );
                        })
                    )}
                </div>

                {/* Remember Checkbox (persistent profiles only) */}
                {!isEphemeral && displayedChooser.kind !== 'bluetooth' && (
                    <label className={`flex items-center gap-2 text-[11px] cursor-pointer select-none ${
                        isBright ? 'text-zinc-600' : 'text-white/65'
                    }`}>
                        <input
                            type="checkbox"
                            checked={rememberDevice}
                            onChange={(e) => setRememberDevice(e.target.checked)}
                            className="accent-[var(--accent)] rounded cursor-pointer"
                        />
                        <span>{t('pop.device.remember', null, 'Remember this device for this site')}</span>
                    </label>
                )}

                {/* Actions */}
                <div className="flex items-center justify-end gap-2 pt-0.5">
                    <button
                        type="button"
                        onClick={() => handleRespond('')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition ${
                            isBright ? 'bg-black/[0.06] hover:bg-black/[0.1] text-zinc-700' : 'bg-white/[0.08] hover:bg-white/[0.14] text-white/80'
                        }`}
                    >
                        {t('common.cancel', null, 'Cancel')}
                    </button>
                    <button
                        type="button"
                        disabled={!selectedId}
                        onClick={() => handleRespond(selectedId)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
                            selectedId
                                ? 'bg-accent text-zinc-950 hover:brightness-110 active:scale-95 cursor-pointer'
                                : 'bg-white/10 text-white/30 cursor-not-allowed'
                        }`}
                    >
                        {t('pop.device.connect', null, 'Connect')}
                    </button>
                </div>
            </div>
        </div>
    );
}
