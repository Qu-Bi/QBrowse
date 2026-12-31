export const TRANSLATIONS = {
  en: {
    nav: {
      features: 'Features',
      privacy: 'Privacy',
      download: 'Download',
      faq: 'FAQ',
      account: 'Account',
      downloadCta: 'Download'
    },
    hero: {
      badge: 'Chromium + Rust Native Core',
      titleLine1: 'More than a browser.',
      titleLine2: 'Built for your flow.',
      subtitle:
        'Liquid Glass workspace with organized Spaces, ephemeral Ghost & Tor sessions, Rust Shield, Local AI, QVault & QSync E2EE — on desktop and Android.',
      ctaForOs: {
        windows: 'Download for Windows',
        macos: 'Download for macOS',
        linux: 'Download for Linux',
        android: 'Download Android APK'
      },
      ctaSub: 'Free & open-source · MIT License · Zero telemetry',
      availablePlatforms: 'Windows · Linux · macOS · Android (Alpha)'
    },
    story: {
      eyebrow: 'DESIGNED FOR FOCUS',
      heading: 'A calm workspace between every tab',
      steps: [
        {
          num: '01',
          title: 'Spaces for focus, Ghost & Tor for isolation',
          desc: 'Separate tabs, folders, pinned apps, notes, and GitHub Work Mode across Personal, Work, and custom Spaces (sharing your profile session). Switch to Ghost or Tor when you need truly isolated, RAM-only partitions that leave zero history or cookies on disk.',
          badge: 'SPACES & EPHEMERAL',
          file: 'spaces-tabmap.png'
        },
        {
          num: '02',
          title: 'Split View, Tab Map & instant switching',
          desc: 'Place 2 columns, 2 rows, or a 2×2 quad grid side by side. Jump across workspaces with Tab Map (Ctrl+E) or a zero-lag Ctrl+Tab switcher.',
          badge: 'SPATIAL MULTITASKING',
          file: 'split-view.png'
        },
        {
          num: '03',
          title: 'Liquid Glass tuned to your hardware',
          desc: 'Adaptive blur, dark & bright themes, custom wallpapers, dynamic accent palettes, and an automatic Eco mode that keeps low-RAM laptops whisper-quiet.',
          badge: 'LIQUID GLASS UI',
          file: 'appearance-glass.png'
        }
      ]
    },
    interactive: {
      eyebrow: 'FEATURES OVERVIEW',
      heading: 'Try the architecture live',
      tabs: {
        spaces: 'Spaces & Split View',
        spacesShort: 'Spaces',
        shield: 'Rust Shield & Tor',
        shieldShort: 'Shield & Tor',
        ai: 'Local AI & Tool Hub',
        aiShort: 'Local AI'
      },
      spaces: {
        hint: 'Switch Space or Split layout',
        personal: 'Personal',
        work: 'Work',
        ghost: 'Ghost',
        tor: 'Tor',
        single: 'Single',
        singleShort: '1 Pane',
        split2: '2-Column',
        split2Short: '2-Col',
        quad: '2×2 Quad',
        quadShort: '2×2',
        caption: 'Personal & Work organize tabs, folders, pinned apps, and notes in your shared profile session; Ghost and Tor run in separate, ephemeral Chromium partitions (zero cookies or history written to disk).'
      },
      shield: {
        blockedLabel: 'Trackers & nags blocked this session',
        nagsLabel: 'Browser upsell popups suppressed',
        cnameLabel: 'CNAME trackers uncloaked',
        rotateBtn: 'New Tor Circuit',
        guard: 'Guard Node',
        middle: 'Middle Relay',
        exit: 'Exit Node',
        caption: 'Powered by in-process adblock-rust + surgical browser-nag blocking (DuckDuckGo, Chrome, Edge) + on-demand 3-hop Tor routing.'
      },
      ai: {
        promptLabel: 'Local prompt · 0 bytes sent to cloud',
        promptText: 'Summarize this 42-page research paper into 3 key takeaways.',
        models: {
          gemma: 'Gemma 4 E4B',
          bielik: 'Bielik 11B v3.1',
          qwen: 'Qwen 3.5 4B'
        },
        responses: {
          gemma:
            '1. On-device quantization achieves sub-40ms token latency with GPU offload.\n2. Ephemeral Ghost and Tor partitions keep sensitive sessions off disk by default.\n3. Local AES-256-GCM sync keeps user data unreadable to cloud storage.',
          bielik:
            '1. Runs 100% locally via llama.cpp with GPU offload (-ngl).\n2. Tuned for both English and Polish without sending a single byte to the cloud.\n3. Ideal for summarizing articles, PDFs, and notes right inside Tool Hub.',
          qwen:
            '1. Native vision mmproj lets you paste screenshots straight into chat.\n2. Integrated PDF & DOCX extraction runs inside the Rust native core.\n3. Optional DuckDuckGo context stays strictly opt-in per query.'
        }
      }
    },
    bento: {
      eyebrow: 'EVERYTHING BUILT IN',
      heading: 'Built for how you actually browse',
      cards: [
        {
          badge: 'QVAULT & QSYNC',
          title: 'Zero-knowledge passwords & sync',
          desc: 'Local AES-256-GCM vault with PIN, Windows Hello, TOTP 2FA, WebAuthn passkeys, and Brotli-compressed E2EE sync across devices.',
          file: 'qvault-sync.png'
        },
        {
          badge: 'NATIVE BITTORRENT',
          title: 'Rust BitTorrent inside Tool Hub',
          desc: 'Drop magnet links or .torrent files straight into QBrowse. Powered by librqbit with DHT, speed graphs, and file/peer inspection.',
          file: ''
        },
        {
          badge: 'EXTENSIONS & USERSCRIPTS',
          title: 'Chrome Web Store & .user.js native',
          desc: 'Install MV2/MV3 extensions (including uBlock Origin Lite) and run Tampermonkey-compatible userscripts with zero extra add-ons.',
          file: 'extensions-userscripts.png'
        },
        {
          badge: 'SMART DARK & SITE COLORS',
          title: 'Re-color any website smoothly',
          desc: 'Automatic dark mode with native-dark detection and media protection, plus per-domain color studio palettes.',
          file: ''
        },
        {
          badge: 'READER & ANNOTATIONS',
          title: 'Read calmly. Highlight anything.',
          desc: 'Sanitized Reader Mode, local Read Aloud TTS, Element Eraser, sticky page notes, PDF viewer, and instant snipping.',
          file: 'reader-mode.png'
        },
        {
          badge: 'ANDROID COMPANION',
          title: 'Your Spaces, in your pocket',
          desc: 'Native Kotlin & Jetpack Compose browser sharing the exact same Rust core via JNI and end-to-end encrypted QSync.',
          file: 'android-companion.jpg'
        }
      ]
    },
    privacy: {
      titleTop: 'Privacy first',
      titleBottom: 'with you in control',
      desc: 'No ad networks. No analytics SDKs. No "Try our browser" popups. Every signal — from Rust Shield and Sec-GPC to Tor routing and E2EE sync — sits under one clean switch.',
      pause: 'Pause marquee',
      play: 'Resume marquee',
      pills: [
        { label: 'Rust Shield', state: 'On', dot: '#34d399' },
        { label: 'Browser Nags', state: 'Blocked', dot: '#d4bc94' },
        { label: 'Sec-GPC Signal', state: 'On', dot: '#38bdf8' },
        { label: 'Telemetry', state: 'Off', dot: '#94a3b8' },
        { label: 'Built-in Tor', state: 'Ready', dot: '#a78bfa' },
        { label: 'QSync AES-256', state: 'On', dot: '#34d399' },
        { label: 'CNAME Uncloaking', state: 'On', dot: '#fbbf24' },
        { label: 'HTTPS-Only', state: 'On', dot: '#38bdf8' }
      ],
      cta: 'Inspect source on GitHub'
    },
    download: {
      eyebrow: 'DOWNLOAD',
      heading: 'Get QBrowse for every screen',
      subtitle: 'Latest release fetched live from GitHub Releases. Always free, open-source, and ad-free.',
      recommended: 'Recommended',
      copy: 'Copy',
      copied: 'Copied',
      allReleases: 'View all releases & checksums',
      platforms: [
        {
          id: 'windows',
          name: 'Windows',
          meta: 'x64 Installer · WinGet',
          cmd: 'winget install QuBI.QBrowse',
          btn: 'Download .exe'
        },
        {
          id: 'linux',
          name: 'Linux',
          meta: 'AppImage / .deb · AUR',
          cmd: 'yay -S qbrowse-bin',
          btn: 'Download AppImage'
        },
        {
          id: 'macos',
          name: 'macOS',
          meta: 'Apple Silicon · Homebrew',
          cmd: 'brew install --cask qbrowse',
          btn: 'Download .dmg'
        },
        {
          id: 'android',
          name: 'Android (Alpha)',
          meta: 'Kotlin + Compose · Shared Rust JNI',
          cmd: null,
          btn: 'Get APK'
        }
      ]
    },
    faq: {
      eyebrow: 'FAQ',
      heading: 'Common questions',
      items: [
        {
          q: 'Is QBrowse really free and open-source?',
          a: 'Yes. QBrowse is licensed under MIT, free forever, with zero telemetry, zero ads, and full source code publicly auditable on GitHub (Qu-Bi/QBrowse).'
        },
        {
          q: 'How is it different from standard Chromium browsers?',
          a: 'QBrowse pairs Chromium rendering with a 15-crate in-process Rust native core (napi-rs on Desktop, JNI on Android) handling adblocking, CNAME uncloaking, SQLite WAL storage, QVault, QSync E2EE, Tor, BitTorrent, and Reader extraction.'
        },
        {
          q: 'Do Chrome extensions and userscripts work?',
          a: 'Yes. Install MV2 and MV3 extensions directly from the Chrome Web Store (including uBlock Origin Lite) or load unpacked extensions in Developer Mode. Native .user.js scripts with GM_* APIs work right out of the box.'
        },
        {
          q: 'How does the new Browser-Nag blocker work?',
          a: 'QBrowse Shield ships surgical baseline rules plus uBlock Annoyances lists that suppress "Try DuckDuckGo Browser", "Switch to Chrome", "Use Edge", and app-install popups without touching Gmail, OAuth logins, or CAPTCHA challenges.'
        },
        {
          q: 'Does Local AI send anything to the cloud?',
          a: 'Never. Models like Gemma 4, Qwen 3.5, and Bielik 11B run locally through a managed llama.cpp server on your CPU/GPU. Optional web search context is strictly opt-in per message.'
        },
        {
          q: 'How does QSync protect my data between Desktop and Android?',
          a: 'Everything is compressed with Brotli and encrypted client-side with AES-256-GCM (PBKDF2-HMAC-SHA256, 100,000 iterations) before leaving your device. Even the sync server cannot read your tabs, vault, or settings.'
        }
      ]
    },
    footer: {
      closingTitle: 'Ready for a calmer web?',
      closingSub: 'Available for Windows, Linux, macOS, and Android Alpha.',
      cols: [
        {
          heading: 'PRODUCT',
          links: [
            { label: 'Features', href: '#features' },
            { label: 'Interactive Demo', href: '#interactive' },
            { label: 'Download', href: '#download' },
            { label: 'FAQ', href: '#faq' }
          ]
        },
        {
          heading: 'PRIVACY',
          links: [
            { label: 'Rust Shield', href: '#privacy' },
            { label: 'Built-in Tor', href: '#interactive' },
            { label: 'Security Policy', href: 'https://github.com/Qu-Bi/QBrowse/blob/main/SECURITY.md', external: true },
            { label: 'MIT License', href: 'https://github.com/Qu-Bi/QBrowse/blob/main/LICENSE', external: true }
          ]
        },
        {
          heading: 'PLATFORMS',
          links: [
            { label: 'Windows (WinGet)', href: '#download' },
            { label: 'Linux (AUR / AppImage)', href: '#download' },
            { label: 'macOS (Homebrew)', href: '#download' },
            { label: 'Android Alpha', href: '#download' }
          ]
        },
        {
          heading: 'COMMUNITY',
          links: [
            { label: 'GitHub', href: 'https://github.com/Qu-Bi/QBrowse', external: true },
            { label: 'Releases', href: 'https://github.com/Qu-Bi/QBrowse/releases', external: true },
            { label: 'Report an Issue', href: 'https://github.com/Qu-Bi/QBrowse/issues', external: true },
            { label: 'qu@qubi.uk', href: 'mailto:qu@qubi.uk', external: true }
          ]
        }
      ],
      copyright: '© 2026 QBrowse by Qu-Bi. Open-source under MIT.'
    }
  },
  pl: {
    nav: {
      features: 'Funkcje',
      privacy: 'Prywatność',
      download: 'Pobierz',
      faq: 'FAQ',
      account: 'Konto',
      downloadCta: 'Pobierz'
    },
    hero: {
      badge: 'Chromium + Natywny Rdzeń Rust',
      titleLine1: 'Więcej niż przeglądarka.',
      titleLine2: 'Zaprojektowana pod Twój flow.',
      subtitle:
        'Workspace Liquid Glass z uporządkowanymi Spaces, efemerycznymi sesjami Ghost i Tor, Rust Shield, Local AI, QVault oraz QSync E2EE — na Desktop i Androida.',
      ctaForOs: {
        windows: 'Pobierz na Windows',
        macos: 'Pobierz na macOS',
        linux: 'Pobierz na Linux',
        android: 'Pobierz APK na Androida'
      },
      ctaSub: 'Darmowa & open-source · Licencja MIT · Zero telemetrii',
      availablePlatforms: 'Windows · Linux · macOS · Android (Alpha)'
    },
    story: {
      eyebrow: 'STWORZONA DO SKUPIENIA',
      heading: 'Spokojna przestrzeń między każdą kartą',
      steps: [
        {
          num: '01',
          title: 'Spaces do porządku, Ghost i Tor do pełnej izolacji',
          desc: 'Rozdzielaj karty, foldery, przypięte aplikacje, notatki i tryb GitHub Work Mode między Personal, Work i własnymi Spaces (we wspólnej sesji profilu). Gdy potrzebujesz pełnej izolacji, przełącz się na Ghost lub Tor — to osobne, efemeryczne partycje bez zapisu historii czy ciasteczek na dysku.',
          badge: 'SPACES & EPHEMERAL',
          file: 'spaces-tabmap.png'
        },
        {
          num: '02',
          title: 'Split View, Tab Map i błyskawiczny switcher',
          desc: 'Ustaw 2 kolumny, 2 wiersze lub siatkę 2×2 obok siebie. Przeskakuj między kartami przez Tab Map (Ctrl+E) albo natychmiastowy Ctrl+Tab.',
          badge: 'WIELOZADANIOWOŚĆ',
          file: 'split-view.png'
        },
        {
          num: '03',
          title: 'Liquid Glass dopasowany do Twojego sprzętu',
          desc: 'Adaptacyjny blur, motywy dark & light, własne tapety, dynamiczne akcenty oraz tryb Eco dbający o kulturę pracy na słabszych laptopach.',
          badge: 'LIQUID GLASS UI',
          file: 'appearance-glass.png'
        }
      ]
    },
    interactive: {
      eyebrow: 'PRZEGLĄD FUNKCJI',
      heading: 'Sprawdź architekturę na żywo',
      tabs: {
        spaces: 'Spaces & Split View',
        spacesShort: 'Spaces',
        shield: 'Rust Shield & Tor',
        shieldShort: 'Shield & Tor',
        ai: 'Local AI & Tool Hub',
        aiShort: 'Lokalne AI'
      },
      spaces: {
        hint: 'Przełącz Space lub układ Split',
        personal: 'Osobiste',
        work: 'Praca',
        ghost: 'Ghost',
        tor: 'Tor',
        single: 'Jedna karta',
        singleShort: '1 karta',
        split2: '2 kolumny',
        split2Short: '2 kol.',
        quad: '2×2 Quad',
        quadShort: '2×2',
        caption: 'Personal i Work porządkują karty, foldery, przypięte aplikacje i notatki we wspólnej sesji profilu; Ghost i Tor działają w osobnych, efemerycznych partycjach Chromium (zero ciasteczek i historii na dysku).'
      },
      shield: {
        blockedLabel: 'Zablokowane trackery i nagi w tej sesji',
        nagsLabel: 'Ukryte popupy „Pobierz przeglądarkę”',
        cnameLabel: 'Odkryte maskowane trackery CNAME',
        rotateBtn: 'Nowy obwód Tor',
        guard: 'Węzeł Guard',
        middle: 'Przekaźnik Middle',
        exit: 'Węzeł Exit',
        caption: 'Działa na natywnym adblock-rust + chirurgicznej blokadzie popupów (DuckDuckGo, Chrome, Edge) + 3-hopowym Tor na żądanie.'
      },
      ai: {
        promptLabel: 'Lokalne zapytanie · 0 bajtów wysłanych w chmurę',
        promptText: 'Podsumuj tę 42-stronicową publikację w 3 najważniejszych punktach.',
        models: {
          gemma: 'Gemma 4 E4B',
          bielik: 'Bielik 11B v3.1',
          qwen: 'Qwen 3.5 4B'
        },
        responses: {
          gemma:
            '1. Kwantyzacja lokalna daje czas reakcji poniżej 40 ms z offloadem na GPU.\n2. Efemeryczne partycje Ghost i Tor trzymają wrażliwe sesje poza dyskiem.\n3. Szyfrowanie AES-256-GCM przed wysyłką chroni dane w chmurze QSync.',
          bielik:
            '1. Model działa w 100% lokalnie przez llama.cpp z akceleracją GPU (-ngl).\n2. Świetnie rozumie polski i angielski bez wysyłania żadnego tekstu w chmurę.\n3. Idealny do podsumowań artykułów, PDF-ów i notatek w Tool Hubie.',
          qwen:
            '1. Natywne vision mmproj pozwala wklejać screenshoty prosto do czatu.\n2. Ekstrakcja tekstu z PDF i DOCX działa w natywnym rdzeniu Rust.\n3. Opcjonalny kontekst z wyszukiwarki działa tylko na wyraźne żądanie.'
        }
      }
    },
    bento: {
      eyebrow: 'WSZYSTKO WBUDOWANE',
      heading: 'Zrobiona pod to, jak naprawdę korzystasz z sieci',
      cards: [
        {
          badge: 'QVAULT & QSYNC',
          title: 'Hasła i sync zero-knowledge',
          desc: 'Lokalny sejf AES-256-GCM z PIN-em, Windows Hello, TOTP 2FA, kluczami WebAuthn oraz szyfrowanym QSync z kompresją Brotli.',
          file: 'qvault-sync.png'
        },
        {
          badge: 'NATYWNY BITTORRENT',
          title: 'Klient BitTorrent w Rust',
          desc: 'Wklej link magnet lub plik .torrent prosto do Tool Hub. Silnik librqbit z DHT, wykresami prędkości i podglądem plików.',
          file: ''
        },
        {
          badge: 'ROZSZERZENIA & USERSCRIPTS',
          title: 'Chrome Web Store i .user.js',
          desc: 'Instaluj rozszerzenia MV2/MV3 (w tym uBlock Origin Lite) oraz skrypty zgodne z Tampermonkey bez dodatkowych wtyczek.',
          file: 'extensions-userscripts.png'
        },
        {
          badge: 'SMART DARK & SITE COLORS',
          title: 'Dopasuj kolory dowolnej strony',
          desc: 'Automatyczny tryb ciemny z detekcją natywnego dark mode i ochroną mediów oraz studio palet kolorów per domena.',
          file: ''
        },
        {
          badge: 'READER & ANNOTATIONS',
          title: 'Czytaj spokojnie. Zaznaczaj wszystko.',
          desc: 'Tryb czytania bez rozpraszaczy, lokalne Read Aloud TTS, usuwanie elementów, notatki na stronie, PDF i screenshoty.',
          file: 'reader-mode.png'
        },
        {
          badge: 'ANDROID COMPANION',
          title: 'Twoje Spaces w kieszeni',
          desc: 'Natywna aplikacja Kotlin & Jetpack Compose dzieląca ten sam rdzeń Rust przez JNI oraz szyfrowany QSync.',
          file: 'android-companion.jpg'
        }
      ]
    },
    privacy: {
      titleTop: 'Prywatność przede wszystkim',
      titleBottom: 'z pełną kontrolą po Twojej stronie',
      desc: 'Zero sieci reklamowych. Zero telemetrii. Zero popupów „Wypróbuj naszą przeglądarkę”. Każdy mechanizm — od Rust Shield i Sec-GPC po Tor i QSync E2EE — pod jednym czystym przełącznikiem.',
      pause: 'Zatrzymaj pasek',
      play: 'Wznów pasek',
      pills: [
        { label: 'Rust Shield', state: 'Wł.', dot: '#34d399' },
        { label: 'Browser Nags', state: 'Blokowane', dot: '#d4bc94' },
        { label: 'Sygnał Sec-GPC', state: 'Wł.', dot: '#38bdf8' },
        { label: 'Telemetria', state: 'Wył.', dot: '#94a3b8' },
        { label: 'Wbudowany Tor', state: 'Gotowy', dot: '#a78bfa' },
        { label: 'QSync AES-256', state: 'Wł.', dot: '#34d399' },
        { label: 'CNAME Uncloaking', state: 'Wł.', dot: '#fbbf24' },
        { label: 'HTTPS-Only', state: 'Wł.', dot: '#38bdf8' }
      ],
      cta: 'Zobacz kod na GitHubie'
    },
    download: {
      eyebrow: 'POBIERANIE',
      heading: 'QBrowse na każdy ekran',
      subtitle: 'Najnowsze wydanie pobierane na żywo z GitHub Releases. Zawsze darmowa, open-source i bez reklam.',
      recommended: 'Polecane',
      copy: 'Kopiuj',
      copied: 'Skopiowano',
      allReleases: 'Wszystkie wydania i sumy kontrolne',
      platforms: [
        {
          id: 'windows',
          name: 'Windows',
          meta: 'Instalator x64 · WinGet',
          cmd: 'winget install QuBI.QBrowse',
          btn: 'Pobierz .exe'
        },
        {
          id: 'linux',
          name: 'Linux',
          meta: 'AppImage / .deb · AUR',
          cmd: 'yay -S qbrowse-bin',
          btn: 'Pobierz AppImage'
        },
        {
          id: 'macos',
          name: 'macOS',
          meta: 'Apple Silicon · Homebrew',
          cmd: 'brew install --cask qbrowse',
          btn: 'Pobierz .dmg'
        },
        {
          id: 'android',
          name: 'Android (Alpha)',
          meta: 'Kotlin + Compose · Rdzeń Rust JNI',
          cmd: null,
          btn: 'Pobierz APK'
        }
      ]
    },
    faq: {
      eyebrow: 'FAQ',
      heading: 'Najczęstsze pytania',
      items: [
        {
          q: 'Czy QBrowse jest naprawdę darmowa i open-source?',
          a: 'Tak. QBrowse działa na licencji MIT, jest darmowa na zawsze, bez reklam i bez telemetrii, a cały kod możesz sprawdzić na GitHubie (Qu-Bi/QBrowse).'
        },
        {
          q: 'Czym różni się od zwykłych przeglądarek Chromium?',
          a: 'Łączy silnik Chromium z 15-crate’owym natywnym rdzeniem Rust (napi-rs na Desktopie, JNI na Androidzie), który odpowiada za adblock, CNAME uncloaking, SQLite WAL, QVault, QSync E2EE, Tor, BitTorrent i Reader Mode.'
        },
        {
          q: 'Czy działają rozszerzenia z Chrome i userscripty?',
          a: 'Tak. Zainstalujesz rozszerzenia MV2 i MV3 prosto z Chrome Web Store (w tym uBlock Origin Lite) lub rozpakowane w trybie developera. Skrypty .user.js z API GM_* działają natywnie.'
        },
        {
          q: 'Jak działa blokowanie popupów przeglądarek (DuckDuckGo / Chrome / Edge)?',
          a: 'QBrowse Shield ma wbudowane reguły baseline oraz listy uBlock Annoyances, które ukrywają nagi „Try DuckDuckGo Browser”, „Switch to Chrome”, „Use Edge” i banery instalacji aplikacji bez psucia Gmaila, logowania OAuth czy CAPTCHA.'
        },
        {
          q: 'Czy Local AI wysyła cokolwiek w chmurę?',
          a: 'Nigdy. Modele takie jak Gemma 4, Qwen 3.5 i Bielik 11B działają lokalnie przez llama.cpp na Twoim CPU/GPU. Kontekst z wyszukiwarki włącza się wyłącznie na życzenie.'
        },
        {
          q: 'Jak QSync chroni moje dane między Desktopem a Androidem?',
          a: 'Wszystko jest kompresowane (Brotli) i szyfrowane lokalnie algorytmem AES-256-GCM (PBKDF2-HMAC-SHA256, 100 000 iteracji) jeszcze przed wysłaniem. Nawet serwer nie może odczytać Twoich kart, sejfu ani ustawień.'
        }
      ]
    },
    footer: {
      closingTitle: 'Gotowy na spokojniejszy internet?',
      closingSub: 'Dostępna na Windows, Linux, macOS oraz Android Alpha.',
      cols: [
        {
          heading: 'PRODUKT',
          links: [
            { label: 'Funkcje', href: '#features' },
            { label: 'Demo na żywo', href: '#interactive' },
            { label: 'Pobierz', href: '#download' },
            { label: 'FAQ', href: '#faq' }
          ]
        },
        {
          heading: 'PRYWATNOŚĆ',
          links: [
            { label: 'Rust Shield', href: '#privacy' },
            { label: 'Wbudowany Tor', href: '#interactive' },
            { label: 'Polityka bezpieczeństwa', href: 'https://github.com/Qu-Bi/QBrowse/blob/main/SECURITY.md', external: true },
            { label: 'Licencja MIT', href: 'https://github.com/Qu-Bi/QBrowse/blob/main/LICENSE', external: true }
          ]
        },
        {
          heading: 'PLATFORMY',
          links: [
            { label: 'Windows (WinGet)', href: '#download' },
            { label: 'Linux (AUR / AppImage)', href: '#download' },
            { label: 'macOS (Homebrew)', href: '#download' },
            { label: 'Android Alpha', href: '#download' }
          ]
        },
        {
          heading: 'SPOŁECZNOŚĆ',
          links: [
            { label: 'GitHub', href: 'https://github.com/Qu-Bi/QBrowse', external: true },
            { label: 'Wydania', href: 'https://github.com/Qu-Bi/QBrowse/releases', external: true },
            { label: 'Zgłoś błąd', href: 'https://github.com/Qu-Bi/QBrowse/issues', external: true },
            { label: 'qu@qubi.uk', href: 'mailto:qu@qubi.uk', external: true }
          ]
        }
      ],
      copyright: '© 2026 QBrowse by Qu-Bi. Open-source na licencji MIT.'
    }
  }
};
