// Base locale additions (common, nav, settings.tabs) for all 12 locales
const LANGS = ['en', 'pl', 'fr', 'de', 'es', 'pt', 'zh', 'ja', 'ru', 'it', 'uk', 'ko'];

function setNested(obj, dotPath, value) {
    const parts = dotPath.split('.');
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) {
        if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') {
            cur[parts[i]] = {};
        }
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
    'common.add': ['Add', 'Dodaj', 'Ajouter', 'Hinzufügen', 'Añadir', 'Adicionar', '添加', '追加', 'Добавить', 'Aggiungi', 'Додати', '추가'],
    'common.clear': ['Clear', 'Wyczyść', 'Effacer', 'Löschen', 'Limpiar', 'Limpar', '清除', 'クリア', 'Очистить', 'Cancella', 'Очистити', '지우기'],
    'common.remove': ['Remove', 'Usuń', 'Supprimer', 'Entfernen', 'Eliminar', 'Remover', '移除', '削除', 'Удалить', 'Rimuovi', 'Видалити', '제거'],
    'common.saved': ['Saved!', 'Zapisano!', 'Enregistré !', 'Gespeichert!', '¡Guardado!', 'Salvo!', '已保存！', '保存しました！', 'Сохранено!', 'Salvato!', 'Збережено!', '저장됨!'],
    'nav.ghost': ['Ghost', 'Ghost', 'Ghost', 'Ghost', 'Ghost', 'Ghost', '隐身', 'Ghost', 'Ghost', 'Ghost', 'Ghost', '고스트'],
    'nav.tor': ['Tor', 'Tor', 'Tor', 'Tor', 'Tor', 'Tor', 'Tor', 'Tor', 'Tor', 'Tor', 'Tor', 'Tor'],
    'settings.tabs.apps': ['Web Apps (PWAs)', 'Aplikacje webowe (PWA)', 'Applications web (PWA)', 'Web-Apps (PWAs)', 'Apps web (PWA)', 'Apps web (PWA)', '网页应用 (PWA)', 'ウェブアプリ (PWA)', 'Веб-приложения (PWA)', 'App web (PWA)', 'Веб-додатки (PWA)', '웹 앱 (PWA)'],
    'settings.tabs.userscripts': ['Userscripts & Dev', 'Skrypty i narz. dev', 'Scripts & Dév', 'Userscripts & Dev', 'Scripts y Dev', 'Scripts e Dev', '用户脚本与开发', 'ユーザースクリプトと開発', 'Скрипты и разработка', 'Userscript e Dev', 'Скрипти та розробка', '유저스크립트 및 개발'],
});
