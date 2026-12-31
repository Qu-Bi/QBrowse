import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft, ShieldCheck, Trash2, LogOut, AlertTriangle, Mail, Lock,
  Smartphone, Monitor, CheckCircle2, Loader2, Database, User, KeyRound,
  Copy, Check, RefreshCw, Download, Layers, HardDrive, Send, UserPlus,
  LogIn, RotateCcw, Info, Eye, EyeOff
} from 'lucide-react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  verifyBeforeUpdateEmail,
  applyActionCode,
  checkActionCode,
  verifyPasswordResetCode,
  confirmPasswordReset,
  updateProfile,
  updatePassword,
  signOut,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential
} from 'firebase/auth';
import { doc, getDoc, updateDoc, deleteDoc, deleteField } from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from '../services/firebase.js';
import SpacePillSwitcher from '../components/SpacePillSwitcher.jsx';

const QSYNC_CATEGORIES = [
  { key: 'tabs', en: 'Open Tabs', pl: 'Otwarte karty' },
  { key: 'bookmarks', en: 'Bookmarks', pl: 'Zakładki' },
  { key: 'settings', en: 'Settings & Theme', pl: 'Ustawienia i motyw' },
  { key: 'presets', en: 'Layout Presets', pl: 'Presety układu' },
  { key: 'vault', en: 'QVault (Encrypted)', pl: 'QVault (Zaszyfrowany)' },
  { key: 'history', en: 'History', pl: 'Historia' },
  { key: 'extensions', en: 'Extensions', pl: 'Rozszerzenia' },
  { key: 'userscripts', en: 'Userscripts', pl: 'Skrypty użytkownika' },
  { key: 'fonts', en: 'Custom Fonts', pl: 'Własne czcionki' },
  { key: 'customSpaces', en: 'Custom Spaces', pl: 'Własne przestrzenie' },
  { key: 'pwas', en: 'Web Apps (PWAs)', pl: 'Aplikacje webowe (PWA)' }
];

const COPY = {
  en: {
    back: 'Back to QBrowse',
    eyebrow: 'QSYNC & GOOGLE PLAY ACCOUNT MANAGEMENT',
    title: 'Manage your QBrowse account',
    subtitle: 'Full control over your email-authenticated QSync profile, paired devices, encrypted cloud backups, password security, and account deletion.',
    authModes: {
      signin: 'Sign In',
      signup: 'Create Account',
      reset: 'Reset Password'
    },
    tabs: {
      overview: 'Overview',
      devices: 'Devices & Sync',
      security: 'Security',
      danger: 'Danger Zone'
    },
    disclosureTitle: 'What data QBrowse stores for signed-in accounts',
    disclosureItems: [
      'Your authentication email, optional display name, and Firebase UID (used only to route encrypted sync — email & password only, no third-party OAuth).',
      'Client-side AES-256-GCM encrypted QSync blobs (users/{uid}): tabs, bookmarks, spaces, settings, presets, extensions, and optional encrypted QVault backup.',
      'Paired device metadata, synced tab snapshots, and Android push wake tokens (FCM) when QSync notifications are enabled.'
    ],
    retention: 'Retention: Clearing a category, removing a device, wiping QSync data, or deleting your account removes records immediately from Firestore and Firebase Auth. Support: qu@qubi.uk.',
    notConfigured: 'Firebase credentials are not configured in this preview environment. Set VITE_FIREBASE_* environment variables to enable live sign-in, sync inspection, and account deletion.',
    email: 'Email address',
    password: 'Password',
    newPassword: 'New password (min. 6 chars)',
    currentPassword: 'Current password',
    confirmPassword: 'Confirm new password',
    displayName: 'Display name',
    displayNamePlaceholder: 'How should QBrowse greet you?',
    signInBtn: 'Sign in with Email',
    signUpBtn: 'Create QBrowse Account',
    resetBtn: 'Send Password Reset Email',
    resetSent: 'Password reset link sent. Check your inbox (and spam folder).',
    createdSuccess: 'Account created! We sent a verification link to your email address (check spam if it does not arrive right away).',
    passwordMismatch: 'Passwords do not match.',
    passwordTooShort: 'Password must be at least 6 characters long.',
    signOut: 'Sign out',
    refresh: 'Refresh',
    copied: 'Copied',
    copyUid: 'Copy UID',
    verified: 'Verified',
    unverified: 'Unverified',
    sendVerify: 'Send verification email',
    verifySent: 'Verification email sent. Refresh after confirming in your inbox.',
    verifyComplete: 'Your email address has been verified!',
    verifyInvalid: 'This verification link is invalid or has expired.',
    resetActionTitle: 'Choose a new password',
    resetActionDesc: 'Enter a new password for your QBrowse account:',
    resetActionBtn: 'Save new password',
    resetActionSuccess: 'Your password has been reset. You can now sign in with your new password.',
    resetActionInvalid: 'This password reset link is invalid or has expired. Please request a new one.',
    recoverComplete: 'Your previous email address has been restored!',
    recoverInvalid: 'This email recovery link is invalid or has expired.',
    actionProcessing: 'Verifying your secure link…',
    actionContinue: 'Continue to QBrowse Account',
    actionErrorTitle: 'Link expired or invalid',
    saveProfile: 'Save name',
    profileSaved: 'Display name updated.',
    accountCreated: 'Account created',
    lastSignIn: 'Last sign-in',
    lastSync: 'Last QSync',
    pairedDevices: 'Paired devices',
    encryptedCategories: 'Encrypted categories',
    cloudFootprint: 'Cloud footprint',
    noSyncDoc: 'No QSync cloud document exists yet for this account. Sign in from QBrowse Desktop or Android to start syncing.',
    devicesTitle: 'Paired Devices & Push Wake Tokens',
    devicesDesc: 'Manage computers and phones connected to your QSync document. Removing a device clears its metadata, synced tabs, inbox, and FCM push token immediately.',
    noDevices: 'No paired devices registered yet.',
    removeDevice: 'Remove',
    deviceRemoved: 'Device removed from QSync.',
    syncedTabs: 'synced tabs',
    fcmActive: 'FCM wake active',
    categoriesTitle: 'Encrypted QSync Categories (users/{uid})',
    categoriesDesc: 'Each category is encrypted client-side with AES-256-GCM before leaving your device. You can inspect approximate size or wipe individual categories.',
    clearCategory: 'Clear',
    categoryCleared: 'Category cleared from Firestore.',
    empty: 'Empty',
    exportTitle: 'Export Encrypted Cloud Backup',
    exportDesc: 'Downloads your raw users/{uid} Firestore document as a JSON archive. Encrypted payloads remain unreadable without your QSync Master Password.',
    exportBtn: 'Export JSON Backup',
    exportDone: 'Encrypted backup downloaded.',
    securityTitle: 'Change Account Password',
    securityDesc: 'Update the email sign-in password for your QBrowse account. This does not change your client-side QSync Master Password.',
    changeEmailTitle: 'Change Account Email',
    changeEmailDesc: 'Move your account (keeping the exact same UID and all encrypted QSync data) to a new email address. We send a verification link ONLY to the new email — your old address does not need to work.',
    newEmailPlaceholder: 'new@example.com',
    changeEmailBtn: 'Send Change Email Link',
    changeEmailSent: 'Verification link sent to your new email address! Open it to complete the switch, then sign in with the new email (same password & Master Password).',
    changeEmailComplete: 'Your account email has been updated and verified! All QSync data remains attached to your account.',
    changeEmailSame: 'Enter a different email address than your current one.',
    updatePasswordBtn: 'Update Password',
    passwordUpdated: 'Account password updated successfully.',
    sendResetAltTitle: 'Password Reset Email',
    sendResetAltDesc: 'Prefer resetting via email? Send a one-time reset link to your registered address.',
    masterPassTitle: 'Zero-Knowledge QSync Master Password',
    masterPassDesc: 'QBrowse encrypts your tabs, settings, bookmarks, and QVault entries locally on your device using AES-256-GCM derived from your QSync Master Password. We never see, store, or recover it on any server. If you forget it, use Danger Zone to wipe your cloud document and start fresh.',
    clearDataTitle: 'Delete All QSync Cloud Data',
    clearDataDesc: 'Immediately removes your users/{uid} Firestore document (all encrypted sync backups, paired devices, tabs & FCM wake tokens) while keeping your login account active.',
    clearDataBtn: 'Delete QSync Data',
    deleteAccountTitle: 'Permanently Delete Account',
    deleteAccountDesc: 'Deletes your QSync cloud data and permanently removes your Firebase Authentication account. This action cannot be undone.',
    typeDelete: 'Type DELETE to confirm',
    deleteAccountBtn: 'Permanently Delete Account',
    cancel: 'Cancel',
    confirm: 'Confirm',
    reauthTitle: 'Verify your identity to finish deleting your account',
    reauthDesc: 'Firebase requires a recent sign-in before deleting an account. Enter your account password below.',
    reauthBtn: 'Verify & Delete Account',
    clearedSuccess: 'All QSync cloud data has been deleted from Firestore.',
    deletedSuccess: 'Your QBrowse account and all associated cloud data have been permanently deleted.',
    authNote: 'QBrowse uses Email & Password authentication only — no Google Sign-In or third-party trackers.'
  },
  pl: {
    back: 'Wróć do QBrowse',
    eyebrow: 'ZARZĄDZANIE KONTEM QSYNC & GOOGLE PLAY',
    title: 'Zarządzaj kontem QBrowse',
    subtitle: 'Pełna kontrola nad kontem e-mail QSync, sparowanymi urządzeniami, zaszyfrowanymi kopiami w chmurze, hasłem i trwałym usuwaniem konta.',
    authModes: {
      signin: 'Logowanie',
      signup: 'Załóż konto',
      reset: 'Reset hasła'
    },
    tabs: {
      overview: 'Przegląd',
      devices: 'Urządzenia i Sync',
      security: 'Bezpieczeństwo',
      danger: 'Strefa zagrożenia'
    },
    disclosureTitle: 'Jakie dane przechowuje QBrowse dla zalogowanych kont',
    disclosureItems: [
      'Adres e-mail, opcjonalna nazwa wyświetlana i identyfikator Firebase UID (wyłącznie do routingu zaszyfrowanej synchronizacji — tylko e-mail i hasło, bez OAuth firm trzecich).',
      'Zaszyfrowane po stronie klienta (AES-256-GCM) paczki QSync w users/{uid}: karty, zakładki, przestrzenie, ustawienia, presety, rozszerzenia i opcjonalna kopia QVault.',
      'Metadane sparowanych urządzeń, zsynchronizowane karty oraz tokeny budzenia Android (FCM) przy włączonych powiadomieniach QSync.'
    ],
    retention: 'Retencja: Wyczyszczenie kategorii, usunięcie urządzenia, wyczyszczenie QSync lub usunięcie konta usuwa dane natychmiast z Firestore i Firebase Auth. Kontakt: qu@qubi.uk.',
    notConfigured: 'Zmienne Firebase nie są skonfigurowane w tym środowisku podglądu. Ustaw VITE_FIREBASE_*, aby włączyć logowanie, podgląd synchronizacji i usuwanie konta.',
    email: 'Adres e-mail',
    password: 'Hasło',
    newPassword: 'Nowe hasło (min. 6 znaków)',
    currentPassword: 'Obecne hasło',
    confirmPassword: 'Potwierdź nowe hasło',
    displayName: 'Nazwa wyświetlana',
    displayNamePlaceholder: 'Jak mamy Cię wyświetlać?',
    signInBtn: 'Zaloguj się e-mailem',
    signUpBtn: 'Utwórz konto QBrowse',
    resetBtn: 'Wyślij link do resetu hasła',
    resetSent: 'Link do resetu hasła został wysłany. Sprawdź skrzynkę (oraz folder spam).',
    createdSuccess: 'Konto utworzone! Wysłaliśmy link weryfikacyjny na Twój adres e-mail (sprawdź spam, jeśli nie dotrze od razu).',
    passwordMismatch: 'Hasła nie są identyczne.',
    passwordTooShort: 'Hasło musi mieć co najmniej 6 znaków.',
    signOut: 'Wyloguj się',
    refresh: 'Odśwież',
    copied: 'Skopiowano',
    copyUid: 'Kopiuj UID',
    verified: 'Zweryfikowany',
    unverified: 'Niezweryfikowany',
    sendVerify: 'Wyślij link weryfikacyjny',
    verifySent: 'Wiadomość weryfikacyjna została wysłana. Odśwież po potwierdzeniu.',
    verifyComplete: 'Twój adres e-mail został zweryfikowany!',
    verifyInvalid: 'Ten link weryfikacyjny jest nieprawidłowy lub wygasł.',
    resetActionTitle: 'Ustaw nowe hasło',
    resetActionDesc: 'Wpisz nowe hasło dla konta QBrowse:',
    resetActionBtn: 'Zapisz nowe hasło',
    resetActionSuccess: 'Hasło zostało zresetowane. Możesz teraz zalogować się nowym hasłem.',
    resetActionInvalid: 'Ten link do resetu hasła jest nieprawidłowy lub wygasł. Wygeneruj nowy.',
    recoverComplete: 'Twój poprzedni adres e-mail został przywrócony!',
    recoverInvalid: 'Ten link odzyskiwania e-maila jest nieprawidłowy lub wygasł.',
    actionProcessing: 'Weryfikowanie bezpiecznego linku…',
    actionContinue: 'Przejdź do konta QBrowse',
    actionErrorTitle: 'Link wygasł lub jest nieprawidłowy',
    saveProfile: 'Zapisz nazwę',
    profileSaved: 'Nazwa wyświetlana została zaktualizowana.',
    accountCreated: 'Data utworzenia',
    lastSignIn: 'Ostatnie logowanie',
    lastSync: 'Ostatni QSync',
    pairedDevices: 'Sparowane urządzenia',
    encryptedCategories: 'Zaszyfrowane kategorie',
    cloudFootprint: 'Rozmiar w chmurze',
    noSyncDoc: 'To konto nie ma jeszcze dokumentu QSync w chmurze. Zaloguj się w QBrowse Desktop lub Android, aby rozpocząć synchronizację.',
    devicesTitle: 'Sparowane urządzenia i tokeny budzenia',
    devicesDesc: 'Zarządzaj komputerami i telefonami podpiętymi pod dokument QSync. Usunięcie urządzenia natychmiast kasuje jego metadane, karty, skrzynkę i token FCM.',
    noDevices: 'Brak zarejestrowanych urządzeń.',
    removeDevice: 'Usuń',
    deviceRemoved: 'Urządzenie zostało usunięte z QSync.',
    syncedTabs: 'kart w chmurze',
    fcmActive: 'FCM aktywny',
    categoriesTitle: 'Zaszyfrowane kategorie QSync (users/{uid})',
    categoriesDesc: 'Każda kategoria jest szyfrowana lokalnie (AES-256-GCM) przed opuszczeniem urządzenia. Możesz sprawdzić przybliżony rozmiar lub wyczyścić wybraną kategorię.',
    clearCategory: 'Wyczyść',
    categoryCleared: 'Kategoria została wyczyszczona z Firestore.',
    empty: 'Pusta',
    exportTitle: 'Eksport zaszyfrowanej kopii zapasowej',
    exportDesc: 'Pobiera surowy dokument users/{uid} z Firestore jako plik JSON. Zaszyfrowane ładunki pozostają nieczytelne bez Twojego hasła głównego QSync.',
    exportBtn: 'Eksportuj kopię JSON',
    exportDone: 'Zaszyfrowana kopia została pobrana.',
    securityTitle: 'Zmiana hasła do konta',
    securityDesc: 'Zaktualizuj hasło logowania e-mail do konta QBrowse. Nie zmienia to lokalnego hasła głównego QSync.',
    changeEmailTitle: 'Zmiana adresu e-mail',
    changeEmailDesc: 'Przenieś konto (zachowując dokładnie ten sam UID i wszystkie zaszyfrowane dane QSync) na nowy adres e-mail. Link potwierdzający leci WYŁĄCZNIE na nowy adres — stary mail nie musi działać.',
    newEmailPlaceholder: 'nowy@example.com',
    changeEmailBtn: 'Wyślij link zmiany e-maila',
    changeEmailSent: 'Link potwierdzający został wysłany na nowy adres e-mail! Kliknij go, aby zakończyć przeniesienie, a potem zaloguj się nowym e-mailem (to samo hasło i Master Password).',
    changeEmailComplete: 'Adres e-mail konta został zmieniony i zweryfikowany! Wszystkie dane QSync zostały zachowane.',
    changeEmailSame: 'Wpisz adres e-mail inny niż obecny.',
    updatePasswordBtn: 'Zaktualizuj hasło',
    passwordUpdated: 'Hasło do konta zostało zaktualizowane.',
    sendResetAltTitle: 'Link do resetu hasła',
    sendResetAltDesc: 'Wolisz zresetować hasło przez e-mail? Wyślemy jednorazowy link na Twój adres.',
    masterPassTitle: 'Hasło główne QSync (Zero-Knowledge)',
    masterPassDesc: 'QBrowse szyfruje Twoje karty, zakładki, ustawienia i wpisy QVault lokalnie na urządzeniu za pomocą AES-256-GCM z Twojego hasła głównego. Nigdy go nie widzimy ani nie przechowujemy na serwerze. Jeśli je zapomnisz, wyczyść dokument w Strefie zagrożenia i zacznij od nowa.',
    clearDataTitle: 'Usuń wszystkie dane QSync z chmury',
    clearDataDesc: 'Natychmiast usuwa dokument users/{uid} w Firestore (wszystkie zaszyfrowane kopie, urządzenia, karty i tokeny FCM), zachowując konto logowania.',
    clearDataBtn: 'Usuń dane QSync',
    deleteAccountTitle: 'Trwale usuń konto',
    deleteAccountDesc: 'Usuwa dane QSync z chmury oraz trwale usuwa Twoje konto Firebase Authentication. Tej operacji nie można cofnąć.',
    typeDelete: 'Wpisz DELETE, aby potwierdzić',
    deleteAccountBtn: 'Trwale usuń konto',
    cancel: 'Anuluj',
    confirm: 'Potwierdź',
    reauthTitle: 'Potwierdź tożsamość, aby dokończyć usuwanie konta',
    reauthDesc: 'Firebase wymaga świeżego logowania przed usunięciem konta. Wpisz obecne hasło poniżej.',
    reauthBtn: 'Potwierdź i usuń konto',
    clearedSuccess: 'Wszystkie dane QSync zostały usunięte z Firestore.',
    deletedSuccess: 'Twoje konto QBrowse i wszystkie powiązane dane w chmurze zostały trwale usunięte.',
    authNote: 'QBrowse używa wyłącznie logowania przez e-mail i hasło — bez Google Sign-In i trackerów firm trzecich.'
  }
};

function approxBytes(val) {
  if (val == null) return 0;
  try {
    return new Blob([typeof val === 'string' ? val : JSON.stringify(val)]).size;
  } catch (_) {
    return 0;
  }
}

function formatSize(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
}

function formatDate(val) {
  if (!val) return '—';
  const d = typeof val === 'number' ? new Date(val) : new Date(val);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString();
}

function getActionCodeSettings() {
  if (typeof window === 'undefined') return undefined;
  return {
    url: `${window.location.origin}/account`,
    handleCodeInApp: false
  };
}

async function sendWithFallback(fn, ...args) {
  const settings = getActionCodeSettings();
  try {
    await fn(...args, settings);
  } catch (err) {
    if (err?.code === 'auth/unauthorized-continue-uri' || err?.code === 'auth/invalid-continue-uri') {
      await fn(...args);
    } else {
      throw err;
    }
  }
}

export default function AccountPage({ lang = 'en', onBack }) {
  const c = COPY[lang] || COPY.en;

  const [user, setUser] = useState(null);
  const [loadingAuth, setLoadingAuth] = useState(isFirebaseConfigured);
  const [authMode, setAuthMode] = useState('signin');
  const [activeTab, setActiveTab] = useState('overview');

  // Auth form fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPass, setConfirmPass] = useState('');

  // Incoming Firebase email link action state (?mode=...&oobCode=...)
  // actionState: null | { view: 'loading' | 'resetForm' | 'success' | 'error', title?, message?, email?, oobCode? }
  const [actionState, setActionState] = useState(null);
  const [resetNewPass, setResetNewPass] = useState('');
  const [resetConfirmPass, setResetConfirmPass] = useState('');
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);

  // Profile fields
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [copiedUid, setCopiedUid] = useState(false);

  // Security fields
  const [newEmailForChange, setNewEmailForChange] = useState('');
  const [curPassForEmailChange, setCurPassForEmailChange] = useState('');
  const [curPassForChange, setCurPassForChange] = useState('');
  const [newPassForChange, setNewPassForChange] = useState('');
  const [confirmNewPass, setConfirmNewPass] = useState('');

  // Firestore document
  const [syncDocData, setSyncDocData] = useState(null);
  const [syncDocExists, setSyncDocExists] = useState(false);
  const [loadingSync, setLoadingSync] = useState(false);

  // Status feedback
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Destructive actions
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletePhrase, setDeletePhrase] = useState('');
  const [needsReauth, setNeedsReauth] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');

  const clearMessages = () => {
    setError('');
    setNotice('');
  };

  const fetchSyncDoc = useCallback(async (uid) => {
    if (!uid || !db) return;
    setLoadingSync(true);
    try {
      const snap = await getDoc(doc(db, 'users', uid));
      if (snap.exists()) {
        setSyncDocExists(true);
        setSyncDocData(snap.data() || {});
      } else {
        setSyncDocExists(false);
        setSyncDocData(null);
      }
    } catch (err) {
      setError(err?.message || 'Failed to read QSync document.');
    } finally {
      setLoadingSync(false);
    }
  }, []);

  // Handle incoming Firebase email action links directly on /account (and /auth/action)
  useEffect(() => {
    if (!isFirebaseConfigured || !auth || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    const oobCode = params.get('oobCode');
    if (!mode || !oobCode) return;

    const cleanUrl = () => {
      window.history.replaceState({}, '', '/account');
    };

    setActionState({ view: 'loading' });

    if (mode === 'verifyEmail' || mode === 'verifyAndChangeEmail') {
      applyActionCode(auth, oobCode)
        .then(async () => {
          cleanUrl();
          if (auth.currentUser) {
            await auth.currentUser.reload().catch(() => {});
            setUser({ ...auth.currentUser });
          }
          setActionState({
            view: 'success',
            title: mode === 'verifyAndChangeEmail' ? c.changeEmailTitle : c.verified,
            message: mode === 'verifyAndChangeEmail' ? c.changeEmailComplete : c.verifyComplete
          });
        })
        .catch(() => {
          cleanUrl();
          setActionState({
            view: 'error',
            title: c.actionErrorTitle,
            message: c.verifyInvalid
          });
        });
    } else if (mode === 'resetPassword') {
      verifyPasswordResetCode(auth, oobCode)
        .then((resolvedEmail) => {
          setActionState({
            view: 'resetForm',
            email: resolvedEmail || '',
            oobCode
          });
        })
        .catch(() => {
          cleanUrl();
          setActionState({
            view: 'error',
            title: c.actionErrorTitle,
            message: c.resetActionInvalid
          });
        });
    } else if (mode === 'recoverEmail') {
      checkActionCode(auth, oobCode)
        .then(async (info) => {
          await applyActionCode(auth, oobCode);
          cleanUrl();
          if (auth.currentUser) {
            await auth.currentUser.reload().catch(() => {});
            setUser({ ...auth.currentUser });
          }
          setActionState({
            view: 'success',
            title: c.changeEmailTitle,
            message: c.recoverComplete,
            email: info?.data?.email || ''
          });
        })
        .catch(() => {
          cleanUrl();
          setActionState({
            view: 'error',
            title: c.actionErrorTitle,
            message: c.recoverInvalid
          });
        });
    } else {
      setActionState(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) return;
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoadingAuth(false);
      if (u) {
        setDisplayNameInput(u.displayName || '');
        fetchSyncDoc(u.uid);
      } else {
        setSyncDocExists(false);
        setSyncDocData(null);
      }
    });
    return () => unsub();
  }, [fetchSyncDoc]);

  const parsedDevices = useMemo(() => {
    if (!syncDocData) return [];
    const devicesMap = syncDocData.devices && typeof syncDocData.devices === 'object' ? syncDocData.devices : {};
    const tabsMap = syncDocData.deviceTabs && typeof syncDocData.deviceTabs === 'object' ? syncDocData.deviceTabs : {};
    const fcmMap = syncDocData.fcmTokens && typeof syncDocData.fcmTokens === 'object' ? syncDocData.fcmTokens : {};
    const ids = new Set([...Object.keys(devicesMap), ...Object.keys(tabsMap), ...Object.keys(fcmMap)]);
    return Array.from(ids).map((id) => {
      const meta = devicesMap[id] && typeof devicesMap[id] === 'object' ? devicesMap[id] : {};
      const tabEntry = tabsMap[id];
      const tabCount = Array.isArray(tabEntry)
        ? tabEntry.length
        : Array.isArray(tabEntry?.tabs)
          ? tabEntry.tabs.length
          : 0;
      const platformRaw = String(meta.platform || meta.os || (id.toLowerCase().includes('android') ? 'android' : 'desktop'));
      const isMobile = /android|ios|mobile|phone/i.test(platformRaw);
      return {
        id,
        name: meta.name || meta.deviceName || meta.model || id,
        platform: platformRaw,
        isMobile,
        lastSeen: meta.lastSeen || meta.updatedAt || tabEntry?.updatedAt || null,
        tabCount,
        hasFcm: Boolean(fcmMap[id])
      };
    });
  }, [syncDocData]);

  const parsedCategories = useMemo(() => {
    if (!syncDocData) return [];
    return QSYNC_CATEGORIES.map((cat) => {
      const val = syncDocData[cat.key];
      const present = val !== undefined && val !== null;
      return {
        ...cat,
        label: lang === 'pl' ? cat.pl : cat.en,
        present,
        size: present ? approxBytes(val) : 0
      };
    });
  }, [syncDocData, lang]);

  const totalSize = useMemo(() => approxBytes(syncDocData), [syncDocData]);
  const activeCategoryCount = useMemo(
    () => parsedCategories.filter((cat) => cat.present).length,
    [parsedCategories]
  );

  // Confirm incoming password reset link
  const handleConfirmResetAction = async (e) => {
    e.preventDefault();
    if (!auth || !actionState?.oobCode) return;
    clearMessages();
    if (resetNewPass.length < 6) {
      setError(c.passwordTooShort);
      return;
    }
    if (resetNewPass !== resetConfirmPass) {
      setError(c.passwordMismatch);
      return;
    }
    setBusy(true);
    try {
      await confirmPasswordReset(auth, actionState.oobCode, resetNewPass);
      window.history.replaceState({}, '', '/account');
      setResetNewPass('');
      setResetConfirmPass('');
      setShowNewPass(false);
      setShowConfirmPass(false);
      setAuthMode('signin');
      setActionState({
        view: 'success',
        title: c.resetActionTitle,
        message: c.resetActionSuccess,
        email: actionState.email || ''
      });
    } catch (err) {
      setError(err?.message || c.resetActionInvalid);
    } finally {
      setBusy(false);
    }
  };

  // Auth handlers
  const handleSignIn = async (e) => {
    e.preventDefault();
    if (!auth) return;
    clearMessages();
    setBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      setPassword('');
    } catch (err) {
      setError(err?.message || 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignUp = async (e) => {
    e.preventDefault();
    if (!auth) return;
    clearMessages();
    if (password.length < 6) {
      setError(c.passwordTooShort);
      return;
    }
    if (password !== confirmPass) {
      setError(c.passwordMismatch);
      return;
    }
    setBusy(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await sendWithFallback(sendEmailVerification, cred.user).catch(() => {});
      setPassword('');
      setConfirmPass('');
      setNotice(c.createdSuccess);
    } catch (err) {
      setError(err?.message || 'Account creation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!auth) return;
    clearMessages();
    setBusy(true);
    try {
      await sendWithFallback(sendPasswordResetEmail, auth, email.trim());
      setNotice(c.resetSent);
    } catch (err) {
      setError(err?.message || 'Failed to send password reset email.');
    } finally {
      setBusy(false);
    }
  };

  // Profile handlers
  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!auth?.currentUser) return;
    clearMessages();
    setBusy(true);
    try {
      await updateProfile(auth.currentUser, { displayName: displayNameInput.trim() });
      setUser({ ...auth.currentUser });
      setNotice(c.profileSaved);
    } catch (err) {
      setError(err?.message || 'Failed to update profile.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendVerification = async () => {
    if (!auth?.currentUser) return;
    clearMessages();
    setBusy(true);
    try {
      await sendWithFallback(sendEmailVerification, auth.currentUser);
      setNotice(c.verifySent);
    } catch (err) {
      setError(err?.message || 'Failed to send verification email.');
    } finally {
      setBusy(false);
    }
  };

  const handleRefresh = async () => {
    if (!auth?.currentUser) return;
    clearMessages();
    try {
      await auth.currentUser.reload();
      setUser({ ...auth.currentUser });
      await fetchSyncDoc(auth.currentUser.uid);
    } catch (err) {
      setError(err?.message || 'Refresh failed.');
    }
  };

  const handleCopyUid = async () => {
    if (!user?.uid) return;
    try {
      await navigator.clipboard.writeText(user.uid);
      setCopiedUid(true);
      setTimeout(() => setCopiedUid(false), 1800);
    } catch (_) {}
  };

  // Devices & Sync handlers
  const handleRemoveDevice = async (deviceId) => {
    if (!user || !db) return;
    clearMessages();
    setBusy(true);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        [`devices.${deviceId}`]: deleteField(),
        [`deviceTabs.${deviceId}`]: deleteField(),
        [`fcmTokens.${deviceId}`]: deleteField(),
        [`deviceInbox.${deviceId}`]: deleteField()
      });
      await fetchSyncDoc(user.uid);
      setNotice(c.deviceRemoved);
    } catch (err) {
      setError(err?.message || 'Failed to remove device.');
    } finally {
      setBusy(false);
    }
  };

  const handleClearCategory = async (catKey) => {
    if (!user || !db) return;
    clearMessages();
    setBusy(true);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        [catKey]: deleteField()
      });
      await fetchSyncDoc(user.uid);
      setNotice(c.categoryCleared);
    } catch (err) {
      setError(err?.message || 'Failed to clear category.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportBackup = () => {
    if (!syncDocData || !user) return;
    const blob = new Blob([JSON.stringify({ uid: user.uid, exportedAt: new Date().toISOString(), data: syncDocData }, null, 2)], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qbrowse-qsync-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(c.exportDone);
  };

  // Security handlers
  const handleChangeEmail = async (e) => {
    e.preventDefault();
    if (!auth?.currentUser?.email) return;
    clearMessages();
    const targetEmail = newEmailForChange.trim();
    if (!targetEmail || targetEmail.toLowerCase() === auth.currentUser.email.toLowerCase()) {
      setError(c.changeEmailSame);
      return;
    }
    setBusy(true);
    try {
      const cred = EmailAuthProvider.credential(auth.currentUser.email, curPassForEmailChange);
      await reauthenticateWithCredential(auth.currentUser, cred);
      await sendWithFallback(verifyBeforeUpdateEmail, auth.currentUser, targetEmail);
      setNewEmailForChange('');
      setCurPassForEmailChange('');
      setNotice(c.changeEmailSent);
    } catch (err) {
      setError(err?.message || 'Failed to send email change link.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!auth?.currentUser?.email) return;
    clearMessages();
    if (newPassForChange.length < 6) {
      setError(c.passwordTooShort);
      return;
    }
    if (newPassForChange !== confirmNewPass) {
      setError(c.passwordMismatch);
      return;
    }
    setBusy(true);
    try {
      const cred = EmailAuthProvider.credential(auth.currentUser.email, curPassForChange);
      await reauthenticateWithCredential(auth.currentUser, cred);
      await updatePassword(auth.currentUser, newPassForChange);
      setCurPassForChange('');
      setNewPassForChange('');
      setConfirmNewPass('');
      setNotice(c.passwordUpdated);
    } catch (err) {
      setError(err?.message || 'Failed to update password.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendResetSignedIn = async () => {
    if (!auth || !user?.email) return;
    clearMessages();
    setBusy(true);
    try {
      await sendWithFallback(sendPasswordResetEmail, auth, user.email);
      setNotice(c.resetSent);
    } catch (err) {
      setError(err?.message || 'Failed to send reset email.');
    } finally {
      setBusy(false);
    }
  };

  // Destructive handlers
  const handleClearSyncData = async () => {
    if (!user || !db) return;
    clearMessages();
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'users', user.uid));
      setSyncDocExists(false);
      setSyncDocData(null);
      setConfirmClear(false);
      setNotice(c.clearedSuccess);
    } catch (err) {
      setError(err?.message || 'Failed to delete QSync data.');
    } finally {
      setBusy(false);
    }
  };

  const performFullDelete = async () => {
    if (!user || !auth?.currentUser) return;
    clearMessages();
    setBusy(true);
    try {
      if (db) {
        await deleteDoc(doc(db, 'users', user.uid)).catch(() => {});
      }
      await deleteUser(auth.currentUser);
      setConfirmDelete(false);
      setNeedsReauth(false);
      setDeletePhrase('');
      setNotice(c.deletedSuccess);
    } catch (err) {
      if (err?.code === 'auth/requires-recent-login') {
        setNeedsReauth(true);
        setError(c.reauthDesc);
      } else {
        setError(err?.message || 'Account deletion failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReauthAndDelete = async (e) => {
    e.preventDefault();
    if (!auth?.currentUser?.email) return;
    clearMessages();
    setBusy(true);
    try {
      const cred = EmailAuthProvider.credential(auth.currentUser.email, reauthPassword);
      await reauthenticateWithCredential(auth.currentUser, cred);
      setReauthPassword('');
      await performFullDelete();
    } catch (err) {
      setError(err?.message || 'Re-authentication failed.');
      setBusy(false);
    }
  };

  const initials = (user?.displayName || user?.email || 'Q')
    .trim()
    .slice(0, 2)
    .toUpperCase();

  const authModeOptions = [
    { id: 'signin', label: c.authModes.signin, shortLabel: lang === 'pl' ? 'Zaloguj' : 'Sign In', icon: LogIn },
    { id: 'signup', label: c.authModes.signup, shortLabel: lang === 'pl' ? 'Rejestracja' : 'Sign Up', icon: UserPlus },
    { id: 'reset', label: c.authModes.reset, shortLabel: 'Reset', icon: RotateCcw }
  ];

  const dashboardTabs = [
    { id: 'overview', label: c.tabs.overview, shortLabel: lang === 'pl' ? 'Przegląd' : 'Overview', icon: User },
    { id: 'devices', label: c.tabs.devices, shortLabel: 'Sync', icon: Smartphone },
    { id: 'security', label: c.tabs.security, shortLabel: lang === 'pl' ? 'Hasło' : 'Security', icon: KeyRound },
    { id: 'danger', label: c.tabs.danger, shortLabel: lang === 'pl' ? 'Usuń' : 'Danger', icon: Trash2, color: '#fb7185' }
  ];

  // Focused centered Liquid Glass card for incoming Firebase email action links
  if (actionState) {
    const passesMatch = resetNewPass.length > 0 && resetConfirmPass.length > 0 && resetNewPass === resetConfirmPass;
    return (
      <main className="relative z-10 min-h-[82vh] max-w-md mx-auto px-4 sm:px-6 pt-28 pb-20 flex flex-col justify-center">
        <motion.section
          initial={{ opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
          className="glass-frame rounded-[1.85rem] p-6 sm:p-8 space-y-6"
        >
          <div className="flex items-center gap-3">
            <img
              src="/favicon-32x32.png?v=2"
              alt="QBrowse"
              className="w-9 h-9 rounded-xl border border-[var(--border-strong)] shadow-lg"
            />
            <div>
              <div className="text-sm font-semibold tracking-tight">QBrowse</div>
              <div className="text-[10px] font-mono-meta uppercase tracking-[0.18em] text-accent">
                QSync Auth
              </div>
            </div>
          </div>

          {actionState.view === 'loading' && (
            <div className="py-10 flex flex-col items-center gap-3 text-center">
              <Loader2 size={24} className="animate-spin text-accent" />
              <p className="text-sm text-[var(--ink-muted)]">{c.actionProcessing}</p>
            </div>
          )}

          {actionState.view === 'resetForm' && (
            <form onSubmit={handleConfirmResetAction} className="space-y-4">
              <div>
                <h1 className="font-serif-display text-3xl sm:text-4xl leading-tight">
                  {c.resetActionTitle}
                </h1>
                <p className="text-xs sm:text-sm text-[var(--ink-muted)] mt-1.5 leading-relaxed">
                  {c.resetActionDesc}{' '}
                  {actionState.email && (
                    <span className="font-mono-meta text-accent break-all">{actionState.email}</span>
                  )}
                </p>
              </div>

              <AnimatePresence>
                {error && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300 flex items-center gap-2"
                  >
                    <AlertTriangle size={14} className="shrink-0" />
                    <span>{error}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <label className="block space-y-1.5">
                <span className="text-[11px] font-mono-meta text-[var(--ink-subtle)] flex items-center gap-1.5">
                  <Lock size={11} /> {c.newPassword}
                </span>
                <div className="relative">
                  <input
                    type={showNewPass ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={resetNewPass}
                    onChange={(e) => setResetNewPass(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] pl-3.5 pr-10 py-2.5 text-sm outline-none focus:border-accent transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-subtle)] hover:text-accent cursor-pointer p-1"
                    aria-label="Toggle password visibility"
                  >
                    {showNewPass ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </label>

              <label className="block space-y-1.5">
                <span className="text-[11px] font-mono-meta text-[var(--ink-subtle)] flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    <KeyRound size={11} /> {c.confirmPassword}
                  </span>
                  {resetConfirmPass.length > 0 && (
                    <span className={passesMatch ? 'text-emerald-300' : 'text-rose-300'}>
                      {passesMatch ? '✓' : '✕'}
                    </span>
                  )}
                </span>
                <div className="relative">
                  <input
                    type={showConfirmPass ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={resetConfirmPass}
                    onChange={(e) => setResetConfirmPass(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] pl-3.5 pr-10 py-2.5 text-sm outline-none focus:border-accent transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-subtle)] hover:text-accent cursor-pointer p-1"
                    aria-label="Toggle confirm password visibility"
                  >
                    {showConfirmPass ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </label>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={busy}
                  className="cta-primary flex-1 rounded-full py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {busy && <Loader2 size={14} className="animate-spin" />}
                  <span>{c.resetActionBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    window.history.replaceState({}, '', '/account');
                    setActionState(null);
                  }}
                  className="glass-pill rounded-full px-4 py-3 text-xs cursor-pointer"
                >
                  {c.cancel}
                </button>
              </div>
            </form>
          )}

          {actionState.view === 'success' && (
            <div className="space-y-5 text-center py-2">
              <motion.div
                initial={{ scale: 0.7, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 320, damping: 20 }}
                className="w-14 h-14 mx-auto rounded-2xl border border-emerald-500/40 bg-emerald-500/12 flex items-center justify-center text-emerald-300"
              >
                <CheckCircle2 size={28} />
              </motion.div>
              <div className="space-y-1.5">
                <h1 className="font-serif-display text-3xl leading-tight">{actionState.title}</h1>
                <p className="text-xs sm:text-sm text-[var(--ink-muted)] leading-relaxed">
                  {actionState.message}
                </p>
                {actionState.email && (
                  <p className="text-xs font-mono-meta text-accent pt-1">{actionState.email}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  window.history.replaceState({}, '', '/account');
                  setActionState(null);
                }}
                className="cta-primary w-full rounded-full py-3 text-sm font-semibold cursor-pointer"
              >
                {c.actionContinue}
              </button>
            </div>
          )}

          {actionState.view === 'error' && (
            <div className="space-y-5 text-center py-2">
              <div className="w-14 h-14 mx-auto rounded-2xl border border-rose-500/40 bg-rose-500/12 flex items-center justify-center text-rose-300">
                <AlertTriangle size={26} />
              </div>
              <div className="space-y-1.5">
                <h1 className="font-serif-display text-3xl leading-tight">{actionState.title}</h1>
                <p className="text-xs sm:text-sm text-[var(--ink-muted)] leading-relaxed">
                  {actionState.message}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  window.history.replaceState({}, '', '/account');
                  setActionState(null);
                }}
                className="cta-primary w-full rounded-full py-3 text-sm font-semibold cursor-pointer"
              >
                {c.actionContinue}
              </button>
            </div>
          )}
        </motion.section>
      </main>
    );
  }

  return (
    <main className="relative z-10 max-w-4xl mx-auto px-3.5 sm:px-6 pt-24 sm:pt-28 pb-16 sm:pb-24">
      <button
        type="button"
        onClick={onBack}
        className="glass-pill rounded-full px-4 py-2 text-xs font-medium inline-flex items-center gap-2 mb-6 sm:mb-8 hover:border-accent transition-colors cursor-pointer"
      >
        <ArrowLeft size={13} className="text-accent" />
        <span>{c.back}</span>
      </button>

      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col gap-5 sm:gap-6"
      >
        <div>
          <p className="font-mono-meta text-[10.5px] sm:text-[11px] uppercase tracking-[0.2em] text-accent mb-2.5 sm:mb-3">
            {c.eyebrow}
          </p>
          <h1 className="font-serif-display text-[2.25rem] sm:text-5xl md:text-6xl leading-[1.04]">
            {c.title}
          </h1>
          <p className="mt-2.5 sm:mt-3 text-[13.5px] sm:text-base text-[var(--ink-muted)] max-w-2xl leading-relaxed">
            {c.subtitle}
          </p>
        </div>

        {/* Always-visible Google Play Data Safety Disclosure (below auth card on mobile, above on desktop) */}
        <section className="order-3 sm:order-1 glass-card rounded-[1.5rem] p-4 sm:p-6 space-y-3.5 sm:space-y-4">
          <div className="flex items-center gap-2.5 text-sm font-semibold">
            <ShieldCheck size={17} className="text-accent shrink-0" />
            <span>{c.disclosureTitle}</span>
          </div>
          <ul className="space-y-2 text-xs sm:text-sm text-[var(--ink-muted)] list-disc pl-5 leading-relaxed">
            {c.disclosureItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className="text-[11px] sm:text-xs font-mono-meta text-[var(--ink-subtle)] pt-2 border-t border-[var(--border)] leading-relaxed">
            {c.retention}
          </p>
        </section>

        <div className="order-2 empty:hidden">
          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-300 flex items-center gap-2"
              >
                <AlertTriangle size={14} className="shrink-0" />
                <span>{error}</span>
              </motion.div>
            )}
            {notice && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300 flex items-center gap-2"
              >
                <CheckCircle2 size={14} className="shrink-0" />
                <span>{notice}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Auth / Account Management Frame (first on mobile so Sign In / Dashboard is above the fold) */}
        <section className="order-1 sm:order-3 glass-frame rounded-[1.5rem] sm:rounded-[1.75rem] p-4 sm:p-8">
          {!isFirebaseConfigured ? (
            <div className="space-y-4">
              <div className="w-full flex justify-center">
                <SpacePillSwitcher
                  options={authModeOptions}
                  value={authMode}
                  onChange={(id) => setAuthMode(id)}
                  size="sm"
                  fullWidth
                  className="w-full sm:w-auto"
                  idPrefix="account-auth-preview"
                />
              </div>
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4 sm:p-5 text-xs sm:text-sm text-[var(--ink-muted)] leading-relaxed flex items-start gap-3">
                <AlertTriangle size={18} className="text-accent shrink-0 mt-0.5" />
                <div className="space-y-2">
                  <p>{c.notConfigured}</p>
                  <p className="text-[11px] font-mono-meta text-[var(--ink-subtle)]">{c.authNote}</p>
                </div>
              </div>
            </div>
          ) : loadingAuth ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-[var(--ink-muted)]">
              <Loader2 size={16} className="animate-spin text-accent" />
              <span>Loading…</span>
            </div>
          ) : !user ? (
            <div className="max-w-md mx-auto space-y-5 sm:space-y-6">
              <div className="w-full flex justify-center">
                <SpacePillSwitcher
                  options={authModeOptions}
                  value={authMode}
                  onChange={(id) => {
                    clearMessages();
                    setAuthMode(id);
                  }}
                  size="sm"
                  fullWidth
                  className="w-full sm:w-auto"
                  idPrefix="account-auth-mode"
                />
              </div>

              <AnimatePresence mode="wait">
                {authMode === 'signin' && (
                  <motion.form
                    key="signin"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22 }}
                    onSubmit={handleSignIn}
                    className="space-y-4"
                  >
                    <label className="block space-y-1.5">
                      <span className="text-[11px] font-mono-meta text-[var(--ink-subtle)] flex items-center gap-1.5">
                        <Mail size={11} /> {c.email}
                      </span>
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none focus:border-accent transition-colors"
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-[11px] font-mono-meta text-[var(--ink-subtle)] flex items-center gap-1.5">
                        <Lock size={11} /> {c.password}
                      </span>
                      <input
                        type="password"
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none focus:border-accent transition-colors"
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={busy}
                      className="cta-primary w-full rounded-full py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      {busy && <Loader2 size={14} className="animate-spin" />}
                      <span>{c.signInBtn}</span>
                    </button>
                  </motion.form>
                )}

                {authMode === 'signup' && (
                  <motion.form
                    key="signup"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22 }}
                    onSubmit={handleSignUp}
                    className="space-y-4"
                  >
                    <label className="block space-y-1.5">
                      <span className="text-[11px] font-mono-meta text-[var(--ink-subtle)] flex items-center gap-1.5">
                        <Mail size={11} /> {c.email}
                      </span>
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none focus:border-accent transition-colors"
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-[11px] font-mono-meta text-[var(--ink-subtle)] flex items-center gap-1.5">
                        <Lock size={11} /> {c.newPassword}
                      </span>
                      <input
                        type="password"
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none focus:border-accent transition-colors"
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-[11px] font-mono-meta text-[var(--ink-subtle)] flex items-center gap-1.5">
                        <KeyRound size={11} /> {c.confirmPassword}
                      </span>
                      <input
                        type="password"
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={confirmPass}
                        onChange={(e) => setConfirmPass(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none focus:border-accent transition-colors"
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={busy}
                      className="cta-primary w-full rounded-full py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      {busy && <Loader2 size={14} className="animate-spin" />}
                      <span>{c.signUpBtn}</span>
                    </button>
                  </motion.form>
                )}

                {authMode === 'reset' && (
                  <motion.form
                    key="reset"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22 }}
                    onSubmit={handleResetPassword}
                    className="space-y-4"
                  >
                    <label className="block space-y-1.5">
                      <span className="text-[11px] font-mono-meta text-[var(--ink-subtle)] flex items-center gap-1.5">
                        <Mail size={11} /> {c.email}
                      </span>
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm outline-none focus:border-accent transition-colors"
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={busy}
                      className="cta-primary w-full rounded-full py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      {busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                      <span>{c.resetBtn}</span>
                    </button>
                  </motion.form>
                )}
              </AnimatePresence>

              <p className="text-center text-[11px] font-mono-meta text-[var(--ink-subtle)] pt-3 border-t border-[var(--border)]">
                {c.authNote}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Profile Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[var(--border)]">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className="w-12 h-12 rounded-2xl border border-[var(--border-strong)] flex items-center justify-center font-serif-display text-xl shrink-0"
                    style={{ backgroundColor: 'rgba(var(--accent-rgb), 0.16)', color: 'var(--accent-ink)' }}
                  >
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base font-semibold truncate">
                        {user.displayName || user.email}
                      </span>
                      <span
                        className={`text-[10px] font-mono-meta px-2 py-0.5 rounded-full border ${
                          user.emailVerified
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                            : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                        }`}
                      >
                        {user.emailVerified ? c.verified : c.unverified}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--ink-muted)] truncate">{user.email}</div>
                    <div className="flex items-center gap-1.5 mt-1">
                      <span className="text-[10px] font-mono-meta text-[var(--ink-subtle)] truncate max-w-[200px] sm:max-w-xs">
                        UID: {user.uid}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyUid}
                        className="text-[10px] font-mono-meta text-accent inline-flex items-center gap-1 hover:underline cursor-pointer"
                        title={c.copyUid}
                      >
                        {copiedUid ? <Check size={10} /> : <Copy size={10} />}
                        <span>{copiedUid ? c.copied : c.copyUid}</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                  <button
                    type="button"
                    onClick={handleRefresh}
                    disabled={loadingSync}
                    className="glass-pill flex-1 sm:flex-initial justify-center rounded-full px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 hover:border-accent cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw size={13} className={loadingSync ? 'animate-spin' : ''} />
                    <span>{c.refresh}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => signOut(auth)}
                    className="glass-pill flex-1 sm:flex-initial justify-center rounded-full px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 hover:border-accent cursor-pointer"
                  >
                    <LogOut size={13} />
                    <span>{c.signOut}</span>
                  </button>
                </div>
              </div>

              {/* 4-Tab Dashboard Switcher (unclipped so active pill glow is never cut) */}
              <div className="w-full">
                <SpacePillSwitcher
                  options={dashboardTabs}
                  value={activeTab}
                  onChange={(id) => {
                    clearMessages();
                    setActiveTab(id);
                  }}
                  size="sm"
                  fullWidth
                  className="w-full sm:w-auto"
                  idPrefix="account-dashboard-tabs"
                />
              </div>

              <AnimatePresence mode="wait">
                {/* OVERVIEW TAB */}
                {activeTab === 'overview' && (
                  <motion.div
                    key="overview"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22 }}
                    className="space-y-4 sm:space-y-5"
                  >
                    <div className="grid grid-cols-3 gap-2 sm:gap-3">
                      <div className="glass-card rounded-2xl p-3 sm:p-4">
                        <div className="text-[9.5px] sm:text-[10px] font-mono-meta text-[var(--ink-subtle)] flex items-center gap-1 truncate">
                          <Smartphone size={11} className="shrink-0" /> <span className="truncate">{c.pairedDevices}</span>
                        </div>
                        <div className="text-xl sm:text-2xl font-serif-display text-accent mt-1">
                          {parsedDevices.length}
                        </div>
                      </div>
                      <div className="glass-card rounded-2xl p-3 sm:p-4">
                        <div className="text-[9.5px] sm:text-[10px] font-mono-meta text-[var(--ink-subtle)] flex items-center gap-1 truncate">
                          <Layers size={11} className="shrink-0" /> <span className="truncate">{c.encryptedCategories}</span>
                        </div>
                        <div className="text-xl sm:text-2xl font-serif-display text-accent mt-1">
                          {activeCategoryCount} / {QSYNC_CATEGORIES.length}
                        </div>
                      </div>
                      <div className="glass-card rounded-2xl p-3 sm:p-4">
                        <div className="text-[9.5px] sm:text-[10px] font-mono-meta text-[var(--ink-subtle)] flex items-center gap-1 truncate">
                          <HardDrive size={11} className="shrink-0" /> <span className="truncate">{c.cloudFootprint}</span>
                        </div>
                        <div className="text-xl sm:text-2xl font-serif-display text-accent mt-1 truncate">
                          {syncDocExists ? formatSize(totalSize) : '0 B'}
                        </div>
                      </div>
                    </div>

                    <form onSubmit={handleSaveProfile} className="glass-card rounded-2xl p-5 space-y-3">
                      <label className="block space-y-1.5">
                        <span className="text-xs font-semibold">{c.displayName}</span>
                        <div className="flex flex-col sm:flex-row gap-2.5">
                          <input
                            type="text"
                            value={displayNameInput}
                            onChange={(e) => setDisplayNameInput(e.target.value)}
                            placeholder={c.displayNamePlaceholder}
                            className="flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2 text-sm outline-none focus:border-accent transition-colors"
                          />
                          <button
                            type="submit"
                            disabled={busy}
                            className="cta-primary rounded-full px-5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
                          >
                            {c.saveProfile}
                          </button>
                        </div>
                      </label>

                      {!user.emailVerified && (
                        <div className="pt-2 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs text-amber-300/90 flex items-center gap-1.5">
                            <Info size={13} /> {c.unverified}
                          </span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={handleSendVerification}
                            className="glass-pill rounded-full px-4 py-1.5 text-xs font-medium hover:border-accent cursor-pointer disabled:opacity-60"
                          >
                            {c.sendVerify}
                          </button>
                        </div>
                      )}
                    </form>

                    <div className="glass-card rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                      <div>
                        <div className="text-[10px] font-mono-meta text-[var(--ink-subtle)]">{c.accountCreated}</div>
                        <div className="font-mono-meta mt-1">{formatDate(user.metadata?.creationTime)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-mono-meta text-[var(--ink-subtle)]">{c.lastSignIn}</div>
                        <div className="font-mono-meta mt-1">{formatDate(user.metadata?.lastSignInTime)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-mono-meta text-[var(--ink-subtle)]">{c.lastSync}</div>
                        <div className="font-mono-meta mt-1">{formatDate(syncDocData?.lastSync)}</div>
                      </div>
                    </div>

                    {!syncDocExists && !loadingSync && (
                      <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4 text-xs text-[var(--ink-muted)] flex items-start gap-2.5">
                        <Database size={14} className="text-accent shrink-0 mt-0.5" />
                        <p>{c.noSyncDoc}</p>
                      </div>
                    )}
                  </motion.div>
                )}

                {/* DEVICES & SYNC TAB */}
                {activeTab === 'devices' && (
                  <motion.div
                    key="devices"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22 }}
                    className="space-y-5"
                  >
                    {/* Devices */}
                    <div className="glass-card rounded-2xl p-5 space-y-4">
                      <div>
                        <h2 className="text-sm font-semibold">{c.devicesTitle}</h2>
                        <p className="text-xs text-[var(--ink-muted)] mt-1">{c.devicesDesc}</p>
                      </div>
                      {parsedDevices.length === 0 ? (
                        <p className="text-xs text-[var(--ink-subtle)] italic">{c.noDevices}</p>
                      ) : (
                        <div className="space-y-2.5">
                          {parsedDevices.map((dev) => (
                            <div
                              key={dev.id}
                              className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                {dev.isMobile ? (
                                  <Smartphone size={16} className="text-accent shrink-0" />
                                ) : (
                                  <Monitor size={16} className="text-accent shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold truncate">{dev.name}</div>
                                  <div className="text-[10px] font-mono-meta text-[var(--ink-subtle)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    <span>{dev.platform}</span>
                                    {dev.tabCount > 0 && <span>· {dev.tabCount} {c.syncedTabs}</span>}
                                    {dev.hasFcm && <span className="text-emerald-300">· {c.fcmActive}</span>}
                                    {dev.lastSeen && <span>· {formatDate(dev.lastSeen)}</span>}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleRemoveDevice(dev.id)}
                                className="glass-pill rounded-full px-3 py-1.5 text-[11px] font-semibold text-rose-300 border-rose-500/30 hover:bg-rose-500/10 cursor-pointer shrink-0 disabled:opacity-50"
                              >
                                {c.removeDevice}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Encrypted Categories */}
                    <div className="glass-card rounded-2xl p-5 space-y-4">
                      <div>
                        <h2 className="text-sm font-semibold">{c.categoriesTitle}</h2>
                        <p className="text-xs text-[var(--ink-muted)] mt-1">{c.categoriesDesc}</p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {parsedCategories.map((cat) => (
                          <div
                            key={cat.key}
                            className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-medium truncate">{cat.label}</div>
                              <div className="text-[10px] font-mono-meta text-[var(--ink-subtle)]">
                                {cat.present ? formatSize(cat.size) : c.empty}
                              </div>
                            </div>
                            {cat.present && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleClearCategory(cat.key)}
                                className="text-[10px] font-mono-meta px-2.5 py-1 rounded-full border border-amber-400/35 text-amber-300 hover:bg-amber-400/10 cursor-pointer shrink-0 disabled:opacity-50"
                              >
                                {c.clearCategory}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Export Backup */}
                    <div className="glass-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <h2 className="text-sm font-semibold">{c.exportTitle}</h2>
                        <p className="text-xs text-[var(--ink-muted)] mt-1 max-w-lg">{c.exportDesc}</p>
                      </div>
                      <button
                        type="button"
                        disabled={!syncDocExists}
                        onClick={handleExportBackup}
                        className="glass-pill rounded-full px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 hover:border-accent cursor-pointer shrink-0 disabled:opacity-40"
                      >
                        <Download size={13} className="text-accent" />
                        <span>{c.exportBtn}</span>
                      </button>
                    </div>
                  </motion.div>
                )}

                {/* SECURITY TAB */}
                {activeTab === 'security' && (
                  <motion.div
                    key="security"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22 }}
                    className="space-y-5"
                  >
                    <form onSubmit={handleChangeEmail} className="glass-card rounded-2xl p-5 space-y-4">
                      <div>
                        <h2 className="text-sm font-semibold flex items-center gap-2">
                          <Mail size={14} className="text-accent" />
                          <span>{c.changeEmailTitle}</span>
                        </h2>
                        <p className="text-xs text-[var(--ink-muted)] mt-1 leading-relaxed">{c.changeEmailDesc}</p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          value={newEmailForChange}
                          onChange={(e) => setNewEmailForChange(e.target.value)}
                          placeholder={c.newEmailPlaceholder}
                          className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs outline-none focus:border-accent"
                        />
                        <input
                          type="password"
                          required
                          autoComplete="current-password"
                          value={curPassForEmailChange}
                          onChange={(e) => setCurPassForEmailChange(e.target.value)}
                          placeholder={c.currentPassword}
                          className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs outline-none focus:border-accent"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={busy}
                        className="cta-primary rounded-full px-5 py-2.5 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                      >
                        {busy ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                        <span>{c.changeEmailBtn}</span>
                      </button>
                    </form>

                    <form onSubmit={handleChangePassword} className="glass-card rounded-2xl p-5 space-y-4">
                      <div>
                        <h2 className="text-sm font-semibold">{c.securityTitle}</h2>
                        <p className="text-xs text-[var(--ink-muted)] mt-1">{c.securityDesc}</p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="password"
                          required
                          value={curPassForChange}
                          onChange={(e) => setCurPassForChange(e.target.value)}
                          placeholder={c.currentPassword}
                          className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs outline-none focus:border-accent"
                        />
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={newPassForChange}
                          onChange={(e) => setNewPassForChange(e.target.value)}
                          placeholder={c.newPassword}
                          className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs outline-none focus:border-accent"
                        />
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={confirmNewPass}
                          onChange={(e) => setConfirmNewPass(e.target.value)}
                          placeholder={c.confirmPassword}
                          className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs outline-none focus:border-accent"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={busy}
                        className="cta-primary rounded-full px-5 py-2.5 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                      >
                        {busy && <Loader2 size={13} className="animate-spin" />}
                        <span>{c.updatePasswordBtn}</span>
                      </button>
                    </form>

                    <div className="glass-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <h2 className="text-sm font-semibold">{c.sendResetAltTitle}</h2>
                        <p className="text-xs text-[var(--ink-muted)] mt-1 max-w-lg">{c.sendResetAltDesc}</p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleSendResetSignedIn}
                        className="glass-pill rounded-full px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 hover:border-accent cursor-pointer shrink-0 disabled:opacity-60"
                      >
                        <Send size={13} className="text-accent" />
                        <span>{c.resetBtn}</span>
                      </button>
                    </div>

                    <div className="glass-card rounded-2xl p-5 space-y-2">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <ShieldCheck size={16} className="text-accent" />
                        <span>{c.masterPassTitle}</span>
                      </div>
                      <p className="text-xs text-[var(--ink-muted)] leading-relaxed">{c.masterPassDesc}</p>
                    </div>
                  </motion.div>
                )}

                {/* DANGER ZONE TAB */}
                {activeTab === 'danger' && (
                  <motion.div
                    key="danger"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22 }}
                    className="space-y-4"
                  >
                    {/* Clear QSync Cloud Data */}
                    <div className="glass-card rounded-2xl p-5 flex flex-col gap-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <h2 className="text-sm font-semibold">{c.clearDataTitle}</h2>
                          <p className="text-xs text-[var(--ink-muted)] mt-1 max-w-lg">{c.clearDataDesc}</p>
                        </div>
                        {!confirmClear && (
                          <button
                            type="button"
                            onClick={() => setConfirmClear(true)}
                            className="glass-pill rounded-full px-4 py-2 text-xs font-semibold text-amber-300 border-amber-400/35 hover:bg-amber-400/10 cursor-pointer shrink-0"
                          >
                            {c.clearDataBtn}
                          </button>
                        )}
                      </div>
                      {confirmClear && (
                        <div className="flex items-center gap-2 pt-2 border-t border-[var(--border)]">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={handleClearSyncData}
                            className="rounded-full px-4 py-2 text-xs font-semibold bg-amber-500 text-black cursor-pointer disabled:opacity-60"
                          >
                            {c.confirm}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmClear(false)}
                            className="glass-pill rounded-full px-4 py-2 text-xs cursor-pointer"
                          >
                            {c.cancel}
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Permanently Delete Account */}
                    <div className="rounded-2xl border border-rose-500/35 bg-rose-500/[0.06] p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <h2 className="text-sm font-semibold text-rose-300 flex items-center gap-1.5">
                            <Trash2 size={14} /> {c.deleteAccountTitle}
                          </h2>
                          <p className="text-xs text-[var(--ink-muted)] mt-1 max-w-lg">{c.deleteAccountDesc}</p>
                        </div>
                        {!confirmDelete && (
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(true)}
                            className="rounded-full px-4 py-2 text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer shrink-0"
                          >
                            {c.deleteAccountBtn}
                          </button>
                        )}
                      </div>

                      {confirmDelete && !needsReauth && (
                        <div className="space-y-3 pt-3 border-t border-rose-500/20">
                          <input
                            type="text"
                            value={deletePhrase}
                            onChange={(e) => setDeletePhrase(e.target.value)}
                            placeholder={c.typeDelete}
                            className="w-full sm:w-64 rounded-xl border border-rose-500/40 bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-mono-meta outline-none"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busy || deletePhrase.trim() !== 'DELETE'}
                              onClick={performFullDelete}
                              className="rounded-full px-4 py-2 text-xs font-semibold bg-rose-600 text-white cursor-pointer disabled:opacity-40"
                            >
                              {busy ? '…' : c.deleteAccountBtn}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDelete(false);
                                setDeletePhrase('');
                              }}
                              className="glass-pill rounded-full px-4 py-2 text-xs cursor-pointer"
                            >
                              {c.cancel}
                            </button>
                          </div>
                        </div>
                      )}

                      {needsReauth && (
                        <form onSubmit={handleReauthAndDelete} className="space-y-3 pt-3 border-t border-rose-500/20">
                          <div className="text-xs font-semibold text-rose-200">{c.reauthTitle}</div>
                          <input
                            type="password"
                            required
                            value={reauthPassword}
                            onChange={(e) => setReauthPassword(e.target.value)}
                            placeholder={c.password}
                            className="w-full sm:w-64 rounded-xl border border-rose-500/40 bg-[var(--bg-elevated)] px-3.5 py-2 text-xs outline-none"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="submit"
                              disabled={busy}
                              className="rounded-full px-4 py-2 text-xs font-semibold bg-rose-600 text-white cursor-pointer disabled:opacity-60"
                            >
                              {c.reauthBtn}
                            </button>
                            <button
                              type="button"
                              onClick={() => setNeedsReauth(false)}
                              className="glass-pill rounded-full px-4 py-2 text-xs cursor-pointer"
                            >
                              {c.cancel}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </section>
      </motion.div>
    </main>
  );
}
