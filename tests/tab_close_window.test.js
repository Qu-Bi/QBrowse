import test from 'node:test';
import assert from 'node:assert/strict';

import {
    isEmptyTabUrl,
    shouldCloseWindowOnLastTab,
} from '../src/utils/tabCloseHelpers.js';
import { resolveActionForEvent } from '../src/utils/shortcutRegistry.js';

test('isEmptyTabUrl treats blank/newtab/home/internal stub URLs as empty and real pages as content', () => {
    for (const url of [
        '',
        null,
        undefined,
        'about:blank',
        'about:srcdoc',
        'qbrowse://newtab',
        'qbrowse://home',
        'qbrowse://blank',
        'chrome://newtab',
        'edge://newtab',
    ]) {
        assert.equal(isEmptyTabUrl(url), true, `Expected empty URL: ${String(url)}`);
    }

    for (const url of [
        'https://example.com',
        'qbrowse://flags',
        'qbrowse://ai',
        'qbrowse://ghost',
        'qbrowse://help',
    ]) {
        assert.equal(isEmptyTabUrl(url), false, `Expected content URL: ${url}`);
    }
});

test('shouldCloseWindowOnLastTab closes window only when all alive tabs in current space are empty', () => {
    const emptyTab = { id: 't1', url: '', active: true };
    const persistedPins = [{ id: 'pin-1', title: 'GitHub', domain: 'github.com', spaceId: 'personal' }];

    // Single empty tab in current space -> close window (independent of other workspaces)
    assert.equal(
        shouldCloseWindowOnLastTab({
            spaceTabs: [emptyTab],
            spacePinnedTabs: persistedPins,
            focusedTab: emptyTab,
            closeWindowOnLastTab: true,
        }),
        true
    );

    // Single tab with qbrowse://home or qbrowse://blank -> close window
    for (const emptyInternalUrl of ['qbrowse://home', 'qbrowse://blank']) {
        const homeTab = { id: 't-home', url: emptyInternalUrl, active: true };
        assert.equal(
            shouldCloseWindowOnLastTab({
                spaceTabs: [homeTab],
                spacePinnedTabs: persistedPins,
                focusedTab: homeTab,
                closeWindowOnLastTab: true,
            }),
            true
        );
    }

    // Single tab with content -> reset to Zen Dashboard first instead of closing window
    for (const contentUrl of ['https://example.com', 'qbrowse://flags']) {
        const contentTab = { id: 't-content', url: contentUrl, active: true };
        assert.equal(
            shouldCloseWindowOnLastTab({
                spaceTabs: [contentTab],
                spacePinnedTabs: [],
                focusedTab: contentTab,
                closeWindowOnLastTab: true,
            }),
            false
        );
    }

    // Rapid Ctrl+W race: newly-closed tab still in exit animation (isClosing: true) must not block close
    assert.equal(
        shouldCloseWindowOnLastTab({
            spaceTabs: [
                emptyTab,
                { id: 't-closing', url: 'https://example.com', active: false, isClosing: true },
            ],
            spacePinnedTabs: persistedPins,
            focusedTab: emptyTab,
            closeWindowOnLastTab: true,
        }),
        true
    );

    // Two alive empty tabs -> close extra empty tab first
    assert.equal(
        shouldCloseWindowOnLastTab({
            spaceTabs: [emptyTab, { id: 't2', url: '', active: false }],
            spacePinnedTabs: [],
            focusedTab: emptyTab,
            closeWindowOnLastTab: true,
        }),
        false
    );

    // Live pinned tab with content -> unload pinned tab first
    const livePinTab = { id: 't-pin', pinnedId: 'pin-1', url: 'https://github.com', active: true };
    assert.equal(
        shouldCloseWindowOnLastTab({
            spaceTabs: [livePinTab],
            spacePinnedTabs: persistedPins,
            focusedTab: livePinTab,
            closeWindowOnLastTab: true,
        }),
        false
    );

    // Unloaded / persisted pin with no live tab in spaceTabs -> close window
    assert.equal(
        shouldCloseWindowOnLastTab({
            spaceTabs: [emptyTab],
            spacePinnedTabs: persistedPins,
            focusedTab: emptyTab,
            closeWindowOnLastTab: true,
        }),
        true
    );

    // Empty tab carrying stale pinnedId after Home -> close window
    const stalePinTab = { id: 't-stale-pin', pinnedId: 'pin-1', url: '', active: true };
    assert.equal(
        shouldCloseWindowOnLastTab({
            spaceTabs: [stalePinTab],
            spacePinnedTabs: persistedPins,
            focusedTab: stalePinTab,
            closeWindowOnLastTab: true,
        }),
        true
    );

    // Disabled closeWindowOnLastTab setting -> keep window open
    assert.equal(
        shouldCloseWindowOnLastTab({
            spaceTabs: [emptyTab],
            spacePinnedTabs: [],
            focusedTab: emptyTab,
            closeWindowOnLastTab: false,
        }),
        false
    );

    // Empty spaceTabs array -> close window
    assert.equal(
        shouldCloseWindowOnLastTab({
            spaceTabs: [],
            spacePinnedTabs: persistedPins,
            focusedTab: null,
            closeWindowOnLastTab: true,
        }),
        true
    );
});

test('resolveActionForEvent maps Ctrl+W (Latin and non-Latin layouts) and Ctrl+Shift+W', () => {
    assert.equal(
        resolveActionForEvent({ key: 'w', code: 'KeyW', ctrlKey: true }, {}, false),
        'closeTab'
    );
    assert.equal(
        resolveActionForEvent({ key: 'ц', code: 'KeyW', ctrlKey: true }, {}, false),
        'closeTab'
    );
    assert.equal(
        resolveActionForEvent({ key: 'W', code: 'KeyW', ctrlKey: true, shiftKey: true }, {}, false),
        'closeWindow'
    );
});
