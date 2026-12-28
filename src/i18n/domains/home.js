// Home screen & greeting translations for all 12 locales
const LANGS = ['en', 'pl', 'fr', 'de', 'es', 'pt', 'zh', 'ja', 'ru', 'it', 'uk', 'ko'];

function setNested(obj, dotPath, value) {
    const parts = dotPath.split('.');
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) {
        if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
        cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
}

function expand(rows) {
    const out = {};
    for (const lang of LANGS) out[lang] = {};
    for (const [key, values] of Object.entries(rows)) {
        if (values.length !== LANGS.length) {
            throw new Error(`i18n row "${key}" has ${values.length} translations, expected ${LANGS.length}`);
        }
        LANGS.forEach((lang, idx) => setNested(out[lang], key, values[idx]));
    }
    return out;
}

export default expand({
    'greeting.morning': ['Good morning', 'Dzień dobry', 'Bonjour', 'Guten Morgen', 'Buenos días', 'Bom dia', '早上好', 'おはようございます', 'Доброе утро', 'Buongiorno', 'Доброго ранку', '좋은 아침입니다'],
    'greeting.afternoon': ['Good afternoon', 'Miłego popołudnia', 'Bon après-midi', 'Guten Tag', 'Buenas tardes', 'Boa tarde', '下午好', 'こんにちは', 'Добрый день', 'Buon pomeriggio', 'Доброго дня', '좋은 오후입니다'],
    'greeting.evening': ['Good evening', 'Dobry wieczór', 'Bonsoir', 'Guten Abend', 'Buenas noches', 'Boa noite', '晚上好', 'こんばんは', 'Добрый вечер', 'Buonasera', 'Доброго вечора', '좋은 저녁입니다'],
    'greeting.night': ['Good night', 'Dobrej nocy', 'Bonne nuit', 'Gute Nacht', 'Buenas noches', 'Boa noite', '晚安', 'おやすみなさい', 'Доброй ночи', 'Buonanotte', 'На добраніч', '안녕히 주무세요'],
    'customize.addQuickLink': ['Add Quick Link', 'Dodaj szybki link', 'Ajouter un raccourci', 'Schnelllink hinzufügen', 'Añadir enlace rápido', 'Adicionar atalho', '添加快捷链接', 'クイックリンクを追加', 'Добавить ссылку', 'Aggiungi link rapido', 'Додати швидке посилання', '빠른 링크 추가'],
    'customize.btn': ['Customize', 'Dostosuj', 'Personnaliser', 'Anpassen', 'Personalizar', 'Personalizar', '自定义', 'カスタマイズ', 'Настроить', 'Personalizza', 'Налаштувати', '사용자 지정'],
    'customize.clockDesc': ['Display the hero clock on empty space tabs.', 'Wyświetlaj duży zegar na pustych kartach przestrzeni.', 'Afficher la grande horloge sur les nouveaux onglets.', 'Große Uhr auf leeren Space-Tabs anzeigen.', 'Mostrar el reloj principal en pestañas vacías.', 'Exibir o relógio principal em abas vazias.', '在空白空间标签页上显示主时钟。', '空のスペースタブにメイン時計を表示します。', 'Показывать крупные часы на пустых вкладках.', 'Mostra l’orologio principale sulle schede vuote.', 'Показувати великий годинник на порожніх вкладках.', '빈 스페이스 탭에 메인 시계를 표시합니다.'],
    'customize.clockStyle': ['Clock Style', 'Styl zegara', 'Style d’horloge', 'Uhrstil', 'Estilo del reloj', 'Estilo do relógio', '时钟样式', '時計スタイル', 'Стиль часов', 'Stile orologio', 'Стиль годинника', '시계 스타일'],
    'customize.dateDesc': ['Display the current date above the clock.', 'Wyświetlaj aktualną datę nad zegarem.', 'Afficher la date actuelle au-dessus de l’horloge.', 'Aktuelles Datum über der Uhr anzeigen.', 'Mostrar la fecha actual encima del reloj.', 'Exibir a data atual acima do relógio.', '在时钟上方显示当前日期。', '時計の上に現在の日付を表示します。', 'Показывать текущую дату над часами.', 'Mostra la data corrente sopra l’orologio.', 'Показувати поточну дату над годинником.', '시계 위에 현재 날짜를 표시합니다.'],
    'customize.elements': ['Elements', 'Elementy', 'Éléments', 'Elemente', 'Elementos', 'Elementos', '元素', '要素', 'Элементы', 'Elementi', 'Елементи', '요소'],
    'customize.greeting': ['Greeting / Motto', 'Powitanie / Motto', 'Salutation / Devise', 'Begrüßung / Motto', 'Saludo / Lema', 'Saudação / Lema', '问候语 / 格言', '挨拶 / モットー', 'Приветствие / Девиз', 'Saluto / Motto', 'Привітання / Девіз', '인사말 / 문구'],
    'customize.greetingAuto': ['Auto', 'Auto', 'Auto', 'Auto', 'Auto', 'Auto', '自动', '自動', 'Авто', 'Auto', 'Авто', '자동'],
    'customize.greetingCustom': ['Custom', 'Własne', 'Personnalisé', 'Eigenes', 'Personalizado', 'Personalizado', '自定义', 'カスタム', 'Своё', 'Personalizzato', 'Власне', '직접 입력'],
    'customize.greetingDesc': ['Show a subtle time-of-day greeting or custom note.', 'Wyświetlaj subtelne powitanie zależne od pory dnia lub własną notatkę.', 'Afficher une salutation selon l’heure ou une note personnalisée.', 'Dezenten Tageszeit-Gruß oder eigene Notiz anzeigen.', 'Mostrar un saludo según la hora o una nota personalizada.', 'Mostrar uma saudação conforme a hora ou nota personalizada.', '显示简洁的时段问候或自定义备注。', '時間帯に応じた挨拶やカスタムメモを表示します。', 'Показывать приветствие по времени суток или свою заметку.', 'Mostra un saluto in base all’ora o una nota personalizzata.', 'Показувати привітання залежно від часу доби або власну нотатку.', '시간대별 인사말이나 사용자 메모를 표시합니다.'],
    'customize.linkTitlePlaceholder': ['Name', 'Nazwa', 'Nom', 'Name', 'Nombre', 'Nome', '名称', '名前', 'Название', 'Nome', 'Назва', '이름'],
    'customize.mottoPlaceholder': ['Write a motto or reminder...', 'Wpisz motto lub przypomnienie...', 'Écrivez une devise ou un rappel...', 'Motto oder Erinnerung eingeben...', 'Escribe un lema o recordatorio...', 'Escreva um lema ou lembrete...', '输入格言或提醒...', 'モットーやメモを入力...', 'Введите девиз или напоминание...', 'Scrivi un motto o promemoria...', 'Введіть девіз або нагадування...', '문구나 메모를 입력하세요...'],
    'customize.posCenter': ['Center', 'Środek', 'Centre', 'Mitte', 'Centro', 'Centro', '居中', '中央', 'Центр', 'Centro', 'Центр', '가운데'],
    'customize.position': ['Vertical Position', 'Pozycja w pionie', 'Position verticale', 'Vertikale Position', 'Posición vertical', 'Posição vertical', '垂直位置', '垂直位置', 'Вертикальное положение', 'Posizione verticale', 'Вертикальне положення', '세로 위치'],
    'customize.posLower': ['Lower', 'Niżej', 'Bas', 'Unten', 'Abajo', 'Abaixo', '靠下', '下', 'Ниже', 'In basso', 'Нижче', '아래쪽'],
    'customize.posUpper': ['Upper', 'Wyżej', 'Haut', 'Oben', 'Arriba', 'Acima', '靠上', '上', 'Выше', 'In alto', 'Вище', '위쪽'],
    'customize.presets': ['Layout Presets', 'Gotowe układy', 'Préréglages', 'Layout-Vorlagen', 'Preajustes', 'Predefinições', '布局预设', 'レイアウトプリセット', 'Макеты', 'Preset layout', 'Готові макети', '레이아웃 프리셋'],
    'customize.quickLinks': ['Quick Links', 'Szybkie linki', 'Liens rapides', 'Schnelllinks', 'Enlaces rápidos', 'Links rápidos', '快捷链接', 'クイックリンク', 'Быстрые ссылки', 'Link rapidi', 'Швидкі посилання', '빠른 링크'],
    'customize.quickLinksDesc': ['Show a minimalistic row of pinned sites below the search bar.', 'Wyświetlaj minimalistyczny rząd przypiętych stron pod paskiem wyszukiwania.', 'Afficher une ligne minimaliste de sites épinglés sous la barre de recherche.', 'Minimalistische Reihe angehefteter Seiten unter der Suchleiste anzeigen.', 'Mostrar una fila minimalista de sitios fijados bajo la barra de búsqueda.', 'Mostrar uma linha minimalista de sites fixados abaixo da barra de pesquisa.', '在搜索栏下方显示一排简洁的固定网站。', '検索バーの下にピン留めサイトをシンプルに表示します。', 'Показывать минималистичный ряд закреплённых сайтов под строкой поиска.', 'Mostra una riga minimalista di siti fissati sotto la barra di ricerca.', 'Показувати мінімалістичний ряд закріплених сайтів під рядком пошуку.', '검색창 아래에 고정된 사이트 목록을 미니멀하게 표시합니다.'],
    'customize.reset': ['Reset Minimal', 'Resetuj do minimum', 'Réinitialiser (minimal)', 'Minimal zurücksetzen', 'Restablecer mínimo', 'Restaurar mínimo', '重置为极简', 'ミニマルにリセット', 'Сбросить к минимуму', 'Ripristina minimo', 'Скинути до мінімуму', '미니멀로 초기화'],
    'customize.settingsDesc': ['Customize the minimalistic Zen Home Screen clock, greeting, and quick links.', 'Dostosuj minimalistyczny zegar, powitanie i szybkie linki ekranu głównego.', 'Personnalisez l’horloge, la salutation et les liens rapides de l’écran d’accueil.', 'Minimalistische Uhr, Begrüßung und Schnelllinks der Startseite anpassen.', 'Personaliza el reloj, el saludo y los enlaces rápidos de la pantalla de inicio.', 'Personalize o relógio, saudação e links rápidos da tela inicial.', '自定义简洁的禅意主页时钟、问候语和快捷链接。', 'シンプルなホーム画面の時計、挨拶、クイックリンクをカスタマイズします。', 'Настройте минималистичные часы, приветствие и быстрые ссылки стартового экрана.', 'Personalizza orologio, saluto e link rapidi della schermata Home.', 'Налаштуйте мінімалістичний годинник, привітання та швидкі посилання.', '미니멀한 홈 화면의 시계, 인사말, 빠른 링크를 사용자 지정합니다.'],
    'customize.showClock': ['Clock', 'Zegar', 'Horloge', 'Uhr', 'Reloj', 'Relógio', '时钟', '時計', 'Часы', 'Orologio', 'Годинник', '시계'],
    'customize.showDate': ['Date', 'Data', 'Date', 'Datum', 'Fecha', 'Data', '日期', '日付', 'Дата', 'Data', 'Дата', '날짜'],
    'customize.showSearchBar': ['Search Bar', 'Pasek wyszukiwania', 'Barre de recherche', 'Suchleiste', 'Barra de búsqueda', 'Barra de pesquisa', '搜索栏', '検索バー', 'Строка поиска', 'Barra di ricerca', 'Рядок пошуку', '검색창'],
    'customize.subtitle': ['Shape your New Tab experience', 'Dostosuj wygląd nowej karty', 'Façonnez votre nouvel onglet', 'Gestalte deinen neuen Tab', 'Dale forma a tu nueva pestaña', 'Personalize sua nova aba', '打造你的新标签页', '新しいタブを自由にカスタマイズ', 'Настройте новую вкладку', 'Modella la tua nuova scheda', 'Налаштуйте свою нову вкладку', '새 탭 화면을 나만의 스타일로 꾸미세요'],
    'customize.title': ['Customize Home', 'Dostosuj ekran główny', 'Personnaliser l’accueil', 'Startseite anpassen', 'Personalizar inicio', 'Personalizar início', '自定义主页', 'ホームをカスタマイズ', 'Настроить главную', 'Personalizza Home', 'Налаштувати головну', '홈 화면 사용자 지정'],
});
