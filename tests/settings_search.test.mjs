import assert from 'node:assert/strict';
import {
    normalizeSearchText,
    matchesSettingQuery,
    searchSettingsCatalog
} from '../src/components/settings/settingsSearchIndex.js';

// normalizeSearchText strips diacritics, handles Polish ł, trims and lowercases
assert.equal(normalizeSearchText('  Przełącznik Kart  '), 'przelacznik kart');
assert.equal(normalizeSearchText('Global Privacy Control'), 'global privacy control');
assert.equal(normalizeSearchText(null), '');

// matchesSettingQuery supports multi-word AND matching
assert.equal(matchesSettingQuery('ctrl tab', 'Visual Tab Switcher (Ctrl+Tab)'), true);
assert.equal(matchesSettingQuery('visual switcher', 'Visual Tab Switcher (Ctrl+Tab)'), true);
assert.equal(matchesSettingQuery('gpc signal', 'Global Privacy Control (GPC)', 'privacy signal'), true);
assert.equal(matchesSettingQuery('wallpaper blur', 'Wallpaper & Backdrop'), false);
assert.equal(matchesSettingQuery('', 'Anything'), false);

// searchSettingsCatalog finds visual tab switcher in layout -> behavior
const ctrlTabRes = searchSettingsCatalog('ctrl+tab');
assert.ok(ctrlTabRes.matches.length >= 2, 'Expected Ctrl+Tab to match switcher and order');
assert.ok(
    ctrlTabRes.matches.some(m => m.id === 'layout.visualTabSwitcher' && m.tabId === 'layout' && m.subTab === 'behavior'),
    'Expected visualTabSwitcher to live under layout/behavior'
);
assert.ok(ctrlTabRes.matchesByTab.layout >= 2);

const visualRes = searchSettingsCatalog('visual switcher');
assert.equal(visualRes.matches[0].id, 'layout.visualTabSwitcher');

// searchSettingsCatalog finds blur, gpc, and Polish tapeta
const blurRes = searchSettingsCatalog('blur');
assert.ok(blurRes.matches.some(m => m.tabId === 'appearance'));

const gpcRes = searchSettingsCatalog('gpc');
assert.equal(gpcRes.matches[0].id, 'privacy.gpc');
assert.equal(gpcRes.matches[0].tabId, 'privacy');
assert.equal(gpcRes.matches[0].subTab, 'protection');

const tapetaRes = searchSettingsCatalog('tapeta');
assert.equal(tapetaRes.matches[0].id, 'appearance.wallpaper');
assert.equal(tapetaRes.matches[0].tabId, 'appearance');
assert.equal(tapetaRes.matches[0].subTab, 'wallpaper');

// Empty query returns empty result
const emptyRes = searchSettingsCatalog('   ');
assert.deepEqual(emptyRes, { matches: [], matchesByTab: {} });

console.log('settings_search.test.mjs: ALL PASSED');
