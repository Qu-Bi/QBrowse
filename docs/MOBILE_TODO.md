# QBrowse Mobile (Android) — Alpha TODO & Roadmap

Master checklist compiled from development notes, product clarifications, and codebase analysis.

---

## Batch 1 — Bug Fixes & Core Polish (Current Focus)

- [x] **QVault fingerprint-disabled bypass bug** (`QVaultSheet.kt`, `PreferencesRepository.kt`, `BrowserViewModel.kt`)
  - Currently `LaunchedEffect(unlocked)` calls `onUnlock()` when `bioUnlockEnabled == false`, and `bioUnlockEnabled` / `autoLockMinutes` are not persisted.
  - Fix: Persist biometric toggle + auto-lock timeout + salted hash of Vault PIN/Passcode; require PIN/Passcode (or QSync passphrase fallback) when biometric unlock is disabled instead of auto-unlocking.
- [x] **Settings dock shortcut drag-reordering freeze** (`SettingsSheet.kt`)
  - Currently `dockActions.forEach` lacks `key(action)`, so reordering mutates item positions and cancels `pointerInput(action, slotWidthPx)` mid-drag.
  - Fix: Key draggable items properly and decouple drag gesture state from positional list indices.
- [x] **Remove `"QBrowse pasted from your clipboard"` toast + Auto copied link suggestion with disable option** (`OmniboxOverlay.kt`, `PreferencesRepository.kt`, `SettingsSheet.kt`)
  - Currently `OmniboxOverlay` reads `clipboard.getText()` unconditionally on open, triggering Android 12+ system clipboard toasts.
  - Fix: Use `ClipboardManager.primaryClipDescription` URL classification (`TextClassifier.TYPE_URL`) on Android 12+ so opening the omnibox doesn't trigger the toast, only read `primaryClip` on tap, and add a toggle in Settings to disable clipboard link suggestions.
- [x] **QSync cloud login popup cursor offset** (`QSyncAuthSheet.kt`)
  - `QSyncField` overlays mismatched `12.5.sp` placeholder and `13.sp` `BasicTextField` without `decorationBox` alignment or `includeFontPadding = false`.
  - Fix: Use `BasicTextField` `decorationBox` with `Alignment.CenterStart`, unified typography, and `PlatformTextStyle(includeFontPadding = false)`.
- [x] **Bottom pill Tabs button number off-center** (`MorphingBottomPill.kt`)
  - `DockIconButton` renders the tab count without `includeFontPadding = false` / `lineHeight` / `TextAlign.Center`.
  - Fix: Center text metrics cleanly inside the `21.dp` badge (with `99+` / 2-digit sizing).
- [x] **QBrowse Local AI keyboard overlap & input submit** (`LocalAiSheet.kt`)
  - Fixed `260.dp` output box pushes input under the IME keyboard, and `BasicTextField` has no `ImeAction.Send` handler (`BrowserViewModel.askLocalAi` also ignores `prompt`).
  - Fix (Batch 1 UI): Make output container `weight(1f, fill = false)` so keyboard never covers input, wire `ImeAction.Send`, and preserve/display the user's prompt contextually. (Full on-device model inference tracked in Batch 3.)

---

## Batch 2 — UI Minimalism, Icons, Animations & Gestures

- [x] **More minimalistic UI & desktop-like breathing room** (`NewTabPage.kt`, `QuickMenuSheet.kt`, `SettingsSheet.kt`, `MorphingBottomPill.kt`)
  - Reduce visual clutter ("old Opera" feel), soften dense `1.dp` card borders, and increase spacing/hierarchy.
- [x] **Elements should be interactive** (`NewTabPage.kt`, `QSyncAuthSheet.kt`)
  - Make currently static badges/tiles interactive (e.g., QSync stat tiles, NTP elements).
- [x] **Remove NTP shield icon & add Samsung-Internet-style privacy widget** (`NewTabPage.kt`)
  - Remove the static top-right shield circle and replace with a clean, decluttered privacy/shield widget on the home page.
- [x] **Option to show/hide the hardware top bar (Android status bar)** (`MainActivity.kt`, `QBrowseApp.kt`, `PreferencesRepository.kt`, `SettingsSheet.kt`)
  - Toggle `WindowInsetsCompat.Type.statusBars()` via `WindowInsetsControllerCompat` and adjust `statusBarsPadding()` dynamically.
- [x] **Little (collapsed) bottom pill sizing** (`MorphingBottomPill.kt`)
  - Make `PillState.COLLAPSED` narrower horizontally and slightly taller/better positioned (`height`, `widthIn`, bottom inset).
- [x] **Live-refreshing bottom pill blur** (`WebViewPane.kt`, `MorphingBottomPill.kt`)
  - Replace the `160ms`-throttled software `view.draw()` bitmap snapshot with smooth live backdrop updates synced to draws/scrolls/flings.
- [x] **Better home screen icon + Custom dark glass icon** (`AndroidManifest.xml`, `res/mipmap-*`, `SettingsSheet.kt`)
  - Redesign default adaptive + Android 13+ monochrome themed launcher icon and add selectable `<activity-alias>` Dark Glass icon variant in Settings.
- [x] **Overall smoother, more refined animations** (`QBrowseApp.kt`, `QBrowseTheme.kt`, `MorphingBottomPill.kt`, `GlassSheetContainer.kt`)
  - Tune spring damping/stiffness and easing curves to eliminate abrupt/snappy transitions.
- [x] **Tab switcher closing animation** (`QBrowseApp.kt`, `TabSwitcherScreen.kt`)
  - Ensure closing the tab switcher (via Done or selecting a tab) plays a smooth exit transition instead of snapping when the WebView swaps.
- [x] **Better tab closing animation & more animations in tab list** (`TabSwitcherScreen.kt`, `BrowserViewModel.kt`)
  - Animate individual tabs sliding/shrinking out on both `X` tap and swipe-to-dismiss, plus smoother list/grid/stack transitions.
- [x] **Native predictive back gesture behavior & animations** (`MainActivity.kt`, `QBrowseApp.kt`, `AndroidManifest.xml`)
  - Wire Android `PredictiveBackHandler` so swiping back at the start of tab history smoothly closes/animates back to the previous tab or Tab Switcher.
- [x] **Quick swipe gestures in top-left corner for Personal / Work** (`NewTabPage.kt`)
  - Swipe horizontally on the top-left space pill to switch between Personal and Work spaces.
- [x] **Recent searches: show more at blank + clear & disable options** (`OmniboxOverlay.kt`, `PreferencesRepository.kt`, `SettingsSheet.kt`)
  - Track recent search queries separately from URL history, show a bounded list when omnibox is blank, and add Clear + Disable controls.
- [x] **Android system share menu polish** (`QBrowseApp.kt`, `QuickMenuSheet.kt`, `SiteInfoSheet.kt`)
  - Keep Android's native `ACTION_SEND` system share sheet and ensure consistent share entry points.

---

## Batch 3 — Architecture, Privacy, Tor, Passkeys, AI & Sync

- [x] **Complete Personal / Work workspace separation** (`BrowserViewModel.kt`, `PreferencesRepository.kt`, `WebViewPane.kt`)
  - Scope bookmarks, history, recent searches, and WebView cookie/storage operations per workspace (`PERSONAL` vs `WORK`).
- [x] **Selectable default search engine + default torrent search engine (e.g. `duckduckgo.onion` / torrent engine)** (`BrowserModels.kt`, `BrowserViewModel.kt`, `SettingsSheet.kt`, `OmniboxOverlay.kt`)
  - Support selectable normal search engine and selectable torrent search engine (plus bang/prefix integration).
- [x] **Unblock ads on website / temporarily** (`BrowserViewModel.kt`, `SiteInfoSheet.kt`, `WebViewPane.kt`)
  - Add temporary (session/timed) adblock pause per site alongside permanent allowlisting.
- [x] **Ghost doesn't remember Tor + Advanced Tor options (New Identity & Exit Node Country)** (`BrowserViewModel.kt`, `TorManager.kt`, `tor-android`, `WebViewPane.kt`, `TabSwitcherScreen.kt`)
  - Reset `torEnabledInGhost` when leaving Ghost or closing all Ghost tabs.
  - Integrate Guardian Project `info.guardianproject:tor-android` (`TorService` + `TorControlConnection`) and wire `ProxyControllerCompat` in `WebViewPane` so Tor routing, `NEWNYM` (New Identity), Exit Node Country selection, and `.onion` browsing work natively on Android.
- [x] **Passkey support & fix crash on `accounts.google.com` 2-step verification security key** (`WebViewPane.kt`, `SiteInfoSheet.kt`, `QBrowseApp.kt`, `build.gradle.kts`)
  - Use safe `WEB_AUTHENTICATION_SUPPORT_FOR_APP`, add `onRenderProcessGone` recovery, safely handle `intent://`/`fido:` URIs in `shouldOverrideUrlLoading`, and integrate `androidx.credentials` + Custom Tabs passkey/2SV handoff.
- [x] **QBrowse Local AI real inference (Gemini Nano / Gemma 3 1B)** (`LocalAiEngine.kt`, `LocalAiSheet.kt`, `BrowserViewModel.kt`)
  - Wire actual on-device LLM inference (`com.google.mlkit:genai-prompt` Gemini Nano AICore + `com.google.mediapipe:tasks-genai` Gemma 3 1B `.task` model with 45s auto-unload + upgraded extractive Q&A fallback).
- [x] **Nicer QSync menu, auto-sync on app open (`ON_RESUME`), and mobile push notifications** (`QSyncAuthSheet.kt`, `QSyncNotificationWorker.kt`, `QBrowseApp.kt`, `BrowserViewModel.kt`)
  - Redesign QSync sheet with cleaner layout and interactive stats.
  - Trigger `syncQSyncNow(silent = true)` on foreground resume (`ON_RESUME`), not only cold start.
  - Add `WorkManager` background sync + `NotificationCompat` push notifications for newly synced Desktop tabs.

---

## Batch 4 — Remote Device Tabs, Top URL Bar, QSync PFP & Flagship Mobile Features

- [x] **Tabs from other devices & PCs auto-clear after inactivity + fix crash on open** (`BrowserModels.kt`, `QSyncClient.kt`, `TabSwitcherScreen.kt`, `QSyncAuthSheet.kt`)
  - Fix duplicate-key / malformed-URL crash when opening remote device tabs, group by device with relative sync timestamps, and add user-configurable `staleDeviceTabsHours` (`1h`, `6h`, `24h`, `7d`, `Never`) + per-device dismiss & Clear Inactive.
- [x] **Custom QSync icons & image PFP sync** (`QSyncAvatar.kt`, `QSyncClient.kt`, `QSyncAuthSheet.kt`, `NewTabPage.kt`)
  - Sync all 10 Desktop `avatarPreset` icons + `customAvatarUrl` (URL or downscaled Base64 JPEG data URI) via encrypted `profile` Firestore field, and render across QSync sheet & NTP pill.
- [x] **Option to move the URL bar / pill to the Top** (`MorphingBottomPill.kt`, `OmniboxOverlay.kt`, `WebViewPane.kt`, `NewTabPage.kt`, `SettingsSheet.kt`, `QBrowseApp.kt`)
  - Add `AddressBarPosition` (`BOTTOM` / `TOP`) in Settings, mirroring pill alignment, drag gestures, live backdrop strip capture, Omnibox layout, and NTP spacing.
- [x] **Mobile Flagship Features** (`WebViewPane.kt`, `QuickMenuSheet.kt`, `ReaderOverlay.kt`, `QBrowseApp.kt`)
  - Add **Element Eraser / Page Zap** with persistent per-host CSS rules & floating Undo/Clear HUD, **Page Screenshot & Share** saved to `Pictures/QBrowse`, **1-Tap Page Translate**, and **Reader Read Aloud Speed (`0.8x`–`2.0x`) + Live Spoken Paragraph Highlight**.

---

## Batch 5 — Comprehensive Polish, Crash Fixes & Flagship Desktop Parity

- [x] **Tor tab close crash & dedicated bottom-bar Tor panel** (`TorManager.kt`, `AndroidManifest.xml`, `WebViewPane.kt`, `TorControlSheet.kt`, `MorphingBottomPill.kt`, `TabSwitcherScreen.kt`)
  - Bound `TorService` via `bindService` (removing `startForegroundService` / `foregroundServiceType="dataSync"` crash), safely detached & destroyed `WebView`s on disposal, and moved Tor circuit/New Identity/Exit Country into `TorControlSheet` accessible from the bottom bar.
- [x] **Smart Dark persistence & QSync profile (`qu` + PFP URL) sync** (`BrowserModels.kt`, `BrowserViewModel.kt`, `QSyncClient.kt`, `QSyncAuthSheet.kt`)
  - Prevented Desktop Force Dark from overwriting Mobile Smart Dark unless `syncSmartDark` is enabled, added immediate `_uiState` updates, added plain-map/settings profile fallbacks, smooth `AnimatedContent`/`animateContentSize`, removed `E2EE` pill, and replaced solid buttons with Liquid Glass.
- [x] **Live pill blur FPS, collapsed centering, scroll hysteresis & status bar blur** (`WebViewPane.kt`, `MorphingBottomPill.kt`, `QBrowseApp.kt`)
  - Removed `key(webBackdrop.version)` Compose teardown, switched `BottomBackdropCapturer` to fast double-buffered `WebView.draw` at `0.08f` scale, centered collapsed domain text, increased scroll-up threshold to `-220px`, and added iOS-style progressive status bar blur.
- [x] **Desktop App Icon + Dark Glass variant, NTP & Tab Switcher polish** (`ic_launcher_foreground.png`, `ic_launcher_dark_glass_foreground.png`, `NewTabPage.kt`, `TabSwitcherScreen.kt`, `SettingsSheet.kt`)
  - Restored Desktop QBrowse logo (`icon.png`) for Default and Dark Glass adaptive icons, replaced NTP Space dot with Desktop Space icons, redesigned NTP Privacy Shield into an ultra-minimalistic pill, and upgraded Tab Switcher previews (`540px` `ARGB_8888` `PixelCopy` + taller cards).
- [x] **Dedicated Top Address Bar, Desktop Find in Page, QVault, Local AI Download, Snapshot, Eraser, Translate & Send to Device** (`QBrowseApp.kt`, `QVaultSheet.kt`, `LocalAiEngine.kt`, `LocalAiSheet.kt`, `QuickMenuSheet.kt`, `SiteInfoSheet.kt`)
  - Added `TopModeBottomNavBar`, Desktop-parity `FindInPageBar` with centered cursor, Desktop-parity `QVaultSheet` login + `SlidingPillSwitcher` filters, long-press Shield/Smart Dark toolhubs, real in-app Compact LLM download (`LocalAiSheet`), expanded `ScreenshotBar` + `SnippingOverlay`, Element Eraser poof animations, `TranslateBar`, and **Send to Device** push sync.

---

## Batch 6 — Compact LLM Crash Fix, Smart Dark Persistence, Two-Way QSync Push, Scroll Status Blur, Live Backdrop Blur & Stack Tabs

- [x] **Compact LLM native `SIGSEGV` crash fix** (`LocalAiEngine.kt`, `BrowserViewModel.kt`)
  - Bounded prompt/context to `1,400` chars (`maxTokens = 1024`), pinned `LlmInference.Backend.CPU`, and used clean per-request `LlmInferenceSession` so `nativePredictSync` never overflows KV cache or crashes.
- [x] **Smart Dark persistence fix** (`PreferencesRepository.kt`, `BrowserViewModel.kt`, `WebViewPane.kt`)
  - Enabled `encodeDefaults = true` in `PreferencesRepository` (with legacy `Keys.SMART_DARK` fallback when `"enabled"` is absent), prevented QSync background resume from overwriting Mobile Smart Dark, and added immediate `webView.invalidate()`.
- [x] **Two-Way QSync Push Notifications & Profile (`qu` + PFP) Sync** (`src/store/useSyncStore.js`, `src/components/popovers/UserProfilePopover.jsx`, `QSyncClient.kt`, `BrowserViewModel.kt`)
  - Added `pushedTabs` listener + `sendTabToDevices` action + automatic `profile` sync to Desktop `useSyncStore.js` & `UserProfilePopover.jsx`, plus LWW timestamp + non-generic username protection on Mobile so `"qu"` + PFP never get overwritten by `"Personal"`.
- [x] **Home Page & Scroll-Activated Status Bar Blur** (`NewTabPage.kt`, `QBrowseApp.kt`)
  - Removed the NTP Shield pill completely, animated Space-scoped Pinned Shortcuts with directional `AnimatedContent`, and offset `WebViewPane` below the status bar at `scrollY == 0` while fading in the progressive status bar blur only on scroll.
- [x] **Unified Live Webpage Backdrop Blur System** (`WebViewPane.kt`, `MorphingBottomPill.kt`, `QBrowseApp.kt`)
  - Dual-strip `BottomBackdropCapturer` (simultaneous top + bottom `0.10f` strips) with reactive `backdropRefreshKey` + gesture pulse bursts, powering `WebBackdropGlassContainer` across `MorphingBottomPill`, `TopModeBottomNavBar`, `FindInPageBar`, `StatusBanner` toast, `PasskeyChallengePill`, `ElementEraserHUD`, `ScreenshotBar`, and `TranslateBar`.
- [x] **Top Bar Mode Layout & Compact Stack Tabs** (`MorphingBottomPill.kt`, `TabSwitcherScreen.kt`, `WebViewPane.kt`, `QBrowseApp.kt`)
  - Placed **Home** in the Top URL bar, moved **Menu** to the right of `TopModeBottomNavBar` with **Tabs** centered (`[Back] [Forward] [Tabs] [AI] [Menu]`), restored clean `WebView.draw` thumbnails without baked-in overlays, compacted `STACK` cards (`172.dp`, `-44.dp` overlap, `34.dp` header), and styled dark `CustomTabsIntent`.

---

## Batch 7 — Account Username (`qu`), URL-Only PFP, Exact Desktop Lucide Icons, Pixel-Aligned Blur & Apple Status Bar Blur

- [x] **Account Username (`qu`) & URL-Only PFP** (`BrowserModels.kt`, `NewTabPage.kt`, `QSyncAuthSheet.kt`, `BrowserViewModel.kt`, `src/store/useSyncStore.js`)
  - Added `QSyncProfile.resolvedDisplayName(email)` so generic profile names like `"Personal"` fall back to the account email username (`qu`), and removed local file upload (`Photo`) in favor of Lucide avatar icons or `http(s)://` PFP URLs.
- [x] **Exact Desktop Lucide Icons** (`QBrowseIcons.kt`, `QSyncAvatar.kt`, `MorphingBottomPill.kt`, `QuickMenuSheet.kt`, `QSyncAuthSheet.kt`, `NewTabPage.kt`, `QBrowseApp.kt`)
  - Added `24x24` `strokeWidth = 2f` Lucide stroke vectors matching Desktop (`Home`, `RefreshCw`, `Menu`, `ArrowLeft`, `ArrowRight`, `Shield`, `Lock`, `Key`, `Sparkles`, `Download`, `BookOpen`, `Share2`, `Search`, `X`, `Plus`, `Camera`, `EyeOff`, `Languages`, plus all 10 `QSYNC_AVATAR_PRESETS`).
- [x] **Pixel-Aligned 1-to-1 Live Webpage Backdrop Blur** (`BrowserModels.kt`, `WebViewPane.kt`, `MorphingBottomPill.kt`, `QBrowseApp.kt`)
  - Replaced strip crops with a single `0.22f` `RGB_565` full-viewport snapshot with `getLocationInWindow`, captured directly on scroll/pre-draw/gesture pulses and cropped 1-to-1 per pill/overlay via `WebBackdropBlurLayer` (`onGloballyPositioned` + `Canvas.drawImage`).
- [x] **Real Apple-Style Scroll Status Bar Blur** (`QBrowseApp.kt`)
  - Compact `statusTopDp + 4.dp` overlay using `WebBackdropBlurLayer` + light translucent gradient + 6-stop `BlendMode.DstIn` feather mask (zero hard border).

---

## Batch 8 — Mozilla GeckoView Engine Migration & Desktop React PFP Parity

- [x] **GeckoView Runtime, Built-In WebExtension & Native WebAuthn** (`settings.gradle.kts`, `app/build.gradle.kts`, `GeckoEngine.kt`, `MainActivity.kt`, `TorManager.kt`, `assets/qbrowse_ext/*`)
  - Added Mozilla Maven & `org.mozilla.geckoview:geckoview:153.0.20260810162159`, wired `GeckoRuntime.ActivityDelegate` in `MainActivity` for native in-app WebAuthn / Passkeys / Hardware Security Keys, built `qbrowse_ext` for per-space Tor SOCKS5 proxy (`proxyDNS: true`) in Ghost mode + DOM messaging.
- [x] **Full-Parity GeckoView Session Host & GPU `capturePixels()` Blur** (`WebViewPane.kt`, `QBrowseApp.kt`)
  - Replaced `android.webkit.WebView` with `GeckoView` + per-tab `GeckoSession` pool (Private Mode for Ghost, `contextId` container isolation for Personal/Work), `NavigationDelegate` (Rust Shield + HTTPS-Only + magnets/intents), `ProgressDelegate` (TLS info), `ContentDelegate` (fullscreen + downloads + context menu + crash recovery), `ScrollDelegate`, `PromptDelegate` (file chooser), and `geckoView.capturePixels()` for real GPU-rendered live backdrop blur & `540px` tab thumbnails.
- [x] **Desktop React PFP Parity** (`QSyncAvatar.kt`, `QSyncAuthSheet.kt`, `NewTabPage.kt`)
  - Added `"initials"` avatar preset support matching Desktop React (`renderProfileAvatar`) alongside the 10 Lucide icons and `http(s)://` custom PFP URLs.

---

## Batch 9 — GeckoView Sheet Blur Veil, Smart Dark v2, Adaptive Tab Previews & Full-Page Scrollshot

- [x] **Blurred Backdrop Veil Over GeckoView `SurfaceView`** (`QBrowseApp.kt`, `WebViewPane.kt`)
  - Added a full-screen animated `webBackdrop` blur veil behind sheets, Omnibox, and context menus so `SurfaceView` never shines through unblurred.
- [x] **Smart Dark v2 (`Balanced` & `Deep Filter`) + Wikipedia Pastel Fix** (`BrowserModels.kt`, `WebViewPane.kt`, `content.js`)
  - Renamed `SmartDarkEngine` labels from `Smart CSS`/`WebView` to `Balanced`/`Deep Filter`, wired brightness/contrast/engine to `content.js`, added luminance-aware scaling for bright inline/pastel headers (`#cef2e0`), and added hue-preserving inversion for `Deep Filter`.
- [x] **Adaptive Aspect-Accurate Tab Previews & Full-Page Scrollshot** (`WebViewPane.kt`, `TabSwitcherScreen.kt`, `content.js`)
  - Fixed `captureGeckoThumbnail` aspect ratio (removed height clamping distortion), made `STACK` & `GRID` card heights adaptive to `LocalConfiguration` phone aspect ratio, and implemented real multi-step scrolling + stitching for `CaptureFullPageScreenshot`.

---

## Batch 10 — Native QVault Passkeys + Auto System Fallback, Remove System Tab Button & Edge Predictive Back

- [x] **Remove System Tab Passkey Button & Legacy Challenge Pill** (`SiteInfoSheet.kt`, `QBrowseApp.kt`)
  - Removed `"Verify Passkey / 2SV in System Tab"`, `openInCustomTab`, and the legacy `PasskeyChallengePill` now that GeckoView handles WebAuthn natively in-app.
- [x] **QVault Passkey Support + Automatic System / Hardware Security Key Fallback** (`BrowserModels.kt`, `QSyncClient.kt`, `BrowserViewModel.kt`, `WebViewPane.kt`, `QBrowseApp.kt`, `assets/qbrowse_ext/{manifest.json,content.js,webauthn_page.js}`)
  - Preserved full Desktop-compatible ECDSA P-256 `passkeyData` (`privateKey`, `publicKey`, `userHandle`, `backupEligible`) during QSync pull and fixed vault deduplication so passkeys and passwords for the same site never collide.
  - Added main-world `webauthn_page.js` WebAuthn bridge (`navigator.credentials.get` / `create`) with canonical Low-S ASN.1 DER signing & CBOR COSE attestation, Liquid Glass `PasskeyVerificationDialog`, and automatic seamless fallback to GeckoView's native Android System Passkey / USB & NFC Hardware Security Key dialog when QVault has no match, is in Ghost/Tor mode, or the user selects system/hardware key.
- [x] **Edge-Only Predictive Back Indicator** (`QBrowseApp.kt`)
  - Removed root-level UI scaling/shifting during webpage back swipes and replaced it with a floating Liquid Glass edge back-arrow pill so the webpage and chrome stay steady.

---

## Batch 11 — 7x Smaller APK, 120fps Fluidity, Instant Startup, Crash Fixes, Full QSync, BFCache & Flagship Tab/Space UX

- [x] **7x Smaller Split APKs** (`android/app/build.gradle.kts`)
  - Enabled `splits.abi` (`arm64-v8a`, `x86_64`) and `packaging.jniLibs.useLegacyPackaging = true` so debug APKs shrink from ~730MB to ~100MB per ABI.
- [x] **120fps Fluidity & Instant Cold Startup** (`MainActivity.kt`, `GeckoEngine.kt`, `WallpaperBackdrop.kt`, `WebViewPane.kt`, `BrowserViewModel.kt`)
  - Requested highest display refresh rate (`preferredDisplayModeId`), deferred `GeckoRuntime` warm-up until after Frame 1, replaced per-composable `ImageLoader` with singleton `QBrowseImageLoader` (memory + 50MB disk cache), gated infinite aurora drift to gradient-only wallpapers, eliminated continuous 280ms GPU backdrop polling, and offloaded cold-start disk checks to `Dispatchers.IO`.
- [x] **History, Bookmarks & App Icon Crash Fixes** (`HistorySheet.kt`, `BookmarksSheet.kt`, `AppIconManager.kt`, `MainActivity.kt`, `BrowserViewModel.kt`)
  - Fixed `LazyColumn` duplicate-key crashes with composite `itemsIndexed` keys, scheduled app icon `activity-alias` switching for `MainActivity.onStop()` (enabling target before disabling others), and fixed cold-start QVault dedup so passkeys never collide with logins.
- [x] **Full Two-Way QSync Parity** (`QSyncClient.kt`, `BrowserViewModel.kt`)
  - Added pull/merge/push for `bookmarks`, `annotations -> siteNotes`, `vaultDeletedIds` tombstones, `history` (up to 200 items), and `glassBlur` / `glassOpacity` / `textHighlightColor` / `spaceCustomizations`.
- [x] **Real BFCache & Flagship Tab/Space UX** (`QBrowseApp.kt`, `WebViewPane.kt`, `MorphingBottomPill.kt`, `TabSwitcherScreen.kt`, `NewTabPage.kt`, `SettingsSheet.kt`, `QBrowseIcons.kt`)
  - Kept `WebViewPane` mounted across NTP & space switches (`session.setActive` + `View.INVISIBLE`) to preserve GeckoView BFCache, added Move Tab Between Spaces, Long-Hold Tabs button -> New Tab, 3-finger tap to hide/show the URL pill, staggered Close All cascade animation, and per-Space custom name, accent & icon customization.

---

## Batch 12 — Cross-Platform Error Pages + "Ghost Hop" Mini-Game & Morphe-Inspired GPU Glass Polish

- [x] **Desktop & Mobile "Ghost Hop" Offline Mini-Game** (`src/components/common/GhostHopGame.jsx`, `src/components/common/WebviewErrorOverlay.jsx`, `WebErrorOverlay.kt`)
  - Added a 120fps offline arcade mini-game featuring QBrowse's blinking Ghost mascot, double-jump flutter particles, crystal tracker shards, floating firewall drones, golden `Q` sparks (`+25`), parallax aurora hills, and persistent Best Score across both Desktop (`localStorage`) and Mobile (`SharedPreferences`).
- [x] **Mobile Native Website Error Pages** (`BrowserModels.kt`, `WebViewPane.kt`, `BrowserViewModel.kt`, `WebErrorOverlay.kt`, `QBrowseApp.kt`)
  - Mapped GeckoView `WebRequestError` codes (`ERROR_OFFLINE`, `ERROR_UNKNOWN_HOST`, `ERROR_CONNECTION_REFUSED`, `ERROR_NET_TIMEOUT`, `ERROR_NET_RESET`, `ERROR_PROXY_CONNECTION_REFUSED`, `ERROR_REDIRECT_LOOP`, `ERROR_SECURITY_*`) into `WebPageError` and rendered a native Liquid Glass error screen with Try Again, Search Web, Home, collapsible diagnostics, and Ghost Hop.
- [x] **Morphe-Inspired Zero-Lag GPU Frosted Glass & Grouped Cards** (`QBrowseTheme.kt`, `GlassSheetContainer.kt`, `SiteInfoSheet.kt`, `QBrowseApp.kt`)
  - Enabled real GPU `Haze` blur on sheets over webpages via the `webBackdrop` veil (without attaching `hazeSource` to `GeckoView`), tuned luminous specular glass rims + `28.dp` sheet corners, and added `GroupedGlassCard` / `GroupedGlassDivider` in `SiteInfoSheet.kt`.

## Batch 13 — `qbrowse://ghost` Arcade, 120fps Scroll-Locked Webpage Blur & Dynamic Custom Spaces

- [x] **Cross-Platform `qbrowse://ghost` Ghost Hop v2 Overhaul** (`src/components/pages/GhostGamePage.jsx`, `GhostHopGame.jsx`, `WebViewContainer.jsx`, `useTabStore.js`, `WebErrorOverlay.kt`, `BrowserModels.kt`, `BrowserViewModel.kt`, `QBrowseApp.kt`)
  - Fixed aspect-ratio canvas stretching on both platforms with 1:1 uniform world scaling + DPI-native `ResizeObserver` (Desktop) and single-scale Compose Canvas (Mobile), and upgraded `qbrowse://ghost` to a full-bleed atmospheric arcade with 4 dynamic biomes (Starlight, Aurora, Nebula, Eclipse), crescent moon, aurora ribbons, 3-layer parallax mountains, faceted crystal spires, orbital drones, tapered spectral ribbon trail, hold-to-glide, Q-Shield bubble, combo multiplier, and procedural Web Audio synth SFX on Desktop.
- [x] **120fps Scroll-Locked Webpage Backdrop Blur on Mobile** (`BrowserModels.kt`, `QBrowseTheme.kt`, `WebViewPane.kt`, `MorphingBottomPill.kt`, `QBrowseApp.kt`)
  - Tightened `GeckoBackdropCapturer` active scroll throttle to `95ms` at `0.15f` `RGB_565` scale, added debounced `130ms` scroll-settle + touch-end final captures, and tracked `capturedScrollY` vs live `LocalWebScrollYState` inside `WebBackdropBlurLayer`'s draw phase so the blurred backdrop glides pixel-for-pixel at 120fps with webpage scrolling.
- [x] **Desktop-Parity Dynamic Custom Spaces & 2-Way QSync Sync** (`BrowserModels.kt`, `QBrowseIcons.kt`, `QBrowseTheme.kt`, `PreferencesRepository.kt`, `WebViewPane.kt`, `QSyncClient.kt`, `BrowserViewModel.kt`, `NewTabPage.kt`, `TabSwitcherScreen.kt`, `SettingsSheet.kt`, `QBrowseApp.kt`)
  - Replaced fixed 3-enum spaces with dynamic `CustomSpace` workspaces (up to 8 spaces) with create/rename/delete/reorder, all 14 Desktop Lucide `SPACE_ICONS`, per-space accent overrides, isolated GeckoView `qbrowse_$spaceId` container contexts, Move Tab to any custom space, and full 2-way QSync sync (`customSpaces`, `_syncSpaceOrder`, `customSpaceTabs`).

## Batch 14 — 120fps Runtime Performance Overhaul & R8 Release APK

- [x] **Eliminate Root Compose Recomposition Storms & RenderThread Sheet Drag** (`QBrowseApp.kt`, `NewTabPage.kt`, `QBrowseTheme.kt`, `GlassSheetContainer.kt`)
  - Removed root `activeWebScrollYState.intValue` and `predictiveProgress.value` reads from `QBrowseApp`, isolating progressive status-bar blur and edge back indicator into dedicated leaf composables.
  - Replaced `NewTabPage`'s 1-second timer with a minute-boundary `NewTabClockHero` and switched per-tile pinned shortcut boxes from 32dp `Haze` blurs to lightweight translucent `glassCard` surfaces.
  - Hoisted `GlassSpecularOverlayBrush` / `GlassSpecularBorderBrush` in `QBrowseTheme.kt`, disabled per-pixel `noiseFactor` shader overhead, and moved `GlassSheetContainer` vertical drag to `Animatable` + `graphicsLayer { translationY = ... }` on the RenderThread.
- [x] **Eliminate 1440p `capturePixels()` Scroll Stalls, Lock 120Hz LTPO & Enable R8 Release APK** (`WebViewPane.kt`, `MainActivity.kt`, `AndroidManifest.xml`, `build.gradle.kts`, `proguard-rules.pro`)
  - Disabled `capturePixels()` in Eco/AMOLED modes, raised active-scroll readback throttle to `260ms` at `0.12f` `RGB_565` scale with `110ms` settle snap, requested `preferredRefreshRate` + `preferredDisplayModeId` post-attach for Samsung LTPO 120Hz, enabled `android:hardwareAccelerated="true"`, and configured R8-minified + resource-shrunk sideloadable `release` APKs (`signingConfig = debug`).
- [x] **Tier 1 Installed-Storage Reduction** (`rust/Cargo.toml`, `scripts/build-android-rust.cjs`, `rust/crates/qbrowse-mobile-ffi/src/lib.rs`, `android/app/build.gradle.kts`)
  - Added `[profile.release-mobile]` (`opt-level = "z"`, `lto = "fat"`, `panic = "abort"`, `strip = true`), switched `jniLibs.useLegacyPackaging = false` (zero extracted `.so` duplication on Android 6+), and trimmed `resourceConfigurations` to QBrowse's 12 supported locales.
- [x] **R8 Release Startup Crash Fix (`WorkDatabase_Impl.<init>()`)** (`android/app/proguard-rules.pro`)
  - Kept `public <init>()` on `androidx.room.RoomDatabase` subclasses (`androidx.work.impl.WorkDatabase_Impl`), `androidx.work.**`, `QSyncNotificationWorker`, `com.qbrowse.android.model` enums, and `net.freehaven.tor.**` so R8 Full Mode does not strip WorkManager's reflection constructor; verified `app-x86_64-release.apk` live-boots and loads `https://example.com` with zero crashes on `medium_phone` emulator.

## Batch 15 — Pill Geometry Fix, True 120fps TextureView GPU Blur & Dark Reader Smart Dark

- [x] **Collapsed Bottom URL Pill Geometry Fix** (`MorphingBottomPill.kt`)
  - Unified backdrop blur, tint, and specular border onto a single centered capsule `Box`, eliminating the double-capsule offset glitch on short domains.
- [x] **True 120fps Live GPU Blur over Websites (`BACKEND_TEXTURE_VIEW` + `Haze`)** (`WebViewPane.kt`, `QBrowseApp.kt`)
  - Switched `GeckoView` to `BACKEND_TEXTURE_VIEW` inside `hazeSource` when `Liquid Glass` is active on Android 12+, replacing `260ms` `capturePixels()` readbacks with real-time GPU `RenderEffect` blur on the bottom pill, top status bar, and sheets.
- [x] **Dark Reader Dynamic Engine + Native Dark Detection + Spaces-Style Per-Site Switcher** (`darkreader.js`, `manifest.json`, `content.js`, `BrowserModels.kt`, `BrowserViewModel.kt`, `SiteInfoSheet.kt`, `QBrowseApp.kt`)
  - Bundled `darkreader@4.9.135` into `qbrowse_ext`, ported Desktop's native dark-site signal & exclusion list, added `SmartDarkSiteMode` (`Auto | Dynamic | Filter+ | Off`) persistence, and added a 4-way `SlidingPillSwitcher` directly inside `SiteInfoSheet`.

## Batch 16 — Network Adblocking, Background Media/PiP, QVault Inline Autofill & Fluid Navigation Gestures

- [x] **Real Subresource Network Adblocking + YouTube Adblocking** (`manifest.json`, `background.js`, `content.js`, `GeckoEngine.kt`, `WebViewPane.kt`)
  - Hooked `browser.webRequest.onBeforeRequest` & `onBeforeSendHeaders` in `qbrowse_ext/background.js` for subresource ad/tracker/telemetry/annoyance/malware/YouTube ad blocking, tracking-parameter stripping, `DNT`/`Sec-GPC` headers, and YouTube ad-slot hiding + auto-skipper.
- [x] **Background Media Play + Picture-in-Picture (PiP) + Lock-Screen Controls** (`QBrowseMediaService.kt`, `AndroidManifest.xml`, `MainActivity.kt`, `WebViewPane.kt`, `QuickMenuSheet.kt`, `QBrowseApp.kt`)
  - Wired GeckoView `MediaSession.Delegate` to `QBrowseMediaService` (`foregroundServiceType="mediaPlayback"`) with lock-screen `MediaSession` controls, automatic PiP on leaving fullscreen video, and a Now Playing bar + PiP trigger in `QuickMenuSheet`.
- [x] **QVault Inline Autofill & Auto-Save Login Prompt** (`content.js`, `BrowserModels.kt`, `BrowserViewModel.kt`, `WebViewPane.kt`, `QBrowseApp.kt`)
  - Added login-field focus & form-submit capture in `content.js`, native React/Vue input setter autofill, keyboard-docked Liquid Glass QVault autofill bar with `BiometricPrompt` unlock, and `"Save to QVault?"` `GlassModalDialog`.
- [x] **Pull-to-Refresh + Smooth Right-Edge Forward Gesture + Swipe-to-Switch-Tabs Preview** (`WebViewPane.kt`, `MorphingBottomPill.kt`, `QBrowseApp.kt`)
  - Added non-blocking Pull-to-Refresh pill, right-edge swipe-forward pill, and floating Liquid Glass target-tab preview pill during horizontal URL-bar swipes.

## Batch 17 — Extensions, Tab Folders/Hibernation, Preset Studio & Site Data Manager

- [x] **GeckoView Extensions Support (`.xpi` / Mozilla AMO)** (`GeckoEngine.kt`, `ExtensionsSheet.kt`, `QuickMenuSheet.kt`, `QBrowseApp.kt`)
  - Attached `WebExtensionController.PromptDelegate`, added install/enable/disable/private-browsing/uninstall helpers in `GeckoEngine`, and built `ExtensionsSheet` with custom `.xpi` URL install and 1-tap featured AMO add-ons (`uBlock Origin`, `SponsorBlock`, `Return YouTube Dislike`, `Bitwarden`, `Consent-O-Matic`).
- [x] **Tab Groups / Folders, Pinned Tabs & Tab Hibernation** (`BrowserModels.kt`, `PreferencesRepository.kt`, `TabSwitcherScreen.kt`, `BrowserViewModel.kt`, `WebViewPane.kt`, `src/components/layout/Sidebar.jsx`)
  - Restored collapsible drag-and-drop Tab Folders UI in Desktop `Sidebar.jsx`, and added persisted `TabFolder`s, Pinned Tabs strip, and real `GeckoSession` eviction hibernation (`hibernateTab` / `hibernateIdleTabs`) on Mobile.
- [x] **Preset Studio + Shareable Theme Codes** (`PresetStudioSheet.kt`, `SettingsSheet.kt`, `QuickMenuSheet.kt`, `QBrowseApp.kt`)
  - Built `PresetStudioSheet` with curated 1-tap presets, surface/accent studio controls, and `QB1:<base64>` theme-code export & import.
- [x] **Per-Site Cookie & Storage Manager + "Burn Site"** (`GeckoEngine.kt`, `content.js`, `CookiesSheet.kt`, `SiteInfoSheet.kt`, `BrowserViewModel.kt`, `QBrowseApp.kt`)
  - Added live cookie/localStorage/sessionStorage inspection, per-host `StorageController.clearDataFromHost` wipe, and 1-tap `Burn Site` with an animated ember wipe overlay.

## Batch 18 — QR Scanner, OS Widgets, Offline Reading List & 12-Language i18n

- [x] **Omnibox QR / Barcode Scanner** (`QrScannerOverlay.kt`, `OmniboxOverlay.kt`, `AndroidManifest.xml`, `build.gradle.kts`, `proguard-rules.pro`)
  - Built CameraX + ZXing QR/barcode scanner with torch toggle, gallery image picker, and smart handling for URLs, `magnet:?` torrents, Wi-Fi credentials, and search text.
- [x] **Home Screen Widget, Launcher Shortcuts & Share/Search Intents** (`QBrowseSearchWidgetProvider.kt`, `widget_qbrowse_search.xml`, `qbrowse_widget_info.xml`, `MainActivity.kt`, `AndroidManifest.xml`, `BrowserViewModel.kt`)
  - Added translucent Liquid Glass Home Screen search widget (`Search`, `QR`, `Ghost`, `Tor`), 4 dynamic launcher shortcuts (`New Tab`, `Ghost Tab`, `Tor Onion`, `Scan QR`), and `ACTION_SEND` + `PROCESS_TEXT` ("Search with QBrowse") intent handlers.
- [x] **Offline Reading List with Cached Images** (`OfflineReadingStore.kt`, `ReadingListSheet.kt`, `ReaderOverlay.kt`, `BrowserModels.kt`, `BrowserViewModel.kt`)
  - Added offline article persistence with local image/graphic downloading (`leadImage` + inline `<img>` graphics positioned by paragraph), Reader image rendering, and `ReadingListSheet` viewer/manager.
- [x] **Full 12-Language Mobile Localization** (`QStrings.kt`, `PreferencesRepository.kt`, `SettingsSheet.kt`, `QuickMenuSheet.kt`, `OmniboxOverlay.kt`, `ReaderOverlay.kt`, `ReadingListSheet.kt`, `QrScannerOverlay.kt`, `QBrowseApp.kt`)
  - Added all 12 Desktop locales (`en, pl, fr, de, es, pt, zh, ja, ru, it, uk, ko`) plus `"System Default"` selector in Settings and `LocalQStrings` composition local.
