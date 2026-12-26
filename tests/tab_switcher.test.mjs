import assert from 'node:assert/strict';
import {
  isTabKeyInput,
  isCtrlOrMetaKeyInput,
  isCtrlTabShortcutInput,
  shouldConfirmSwitcherOnKeyUp,
  buildSwitcherOrder
} from '../src/utils/tabSwitcherHelpers.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('Running tab switcher unit tests...');

test('isTabKeyInput recognizes Tab, ISO_Left_Tab, BackTab, and Tab code', () => {
  assert.equal(isTabKeyInput({ key: 'Tab', code: 'Tab' }), true);
  assert.equal(isTabKeyInput({ key: 'ISO_Left_Tab', code: 'Tab' }), true);
  assert.equal(isTabKeyInput({ key: 'BackTab', code: '' }), true);
  assert.equal(isTabKeyInput({ key: '', code: 'Tab' }), true);
  assert.equal(isTabKeyInput({ key: 'a', code: 'KeyA' }), false);
  assert.equal(isTabKeyInput({ key: 'Escape', code: 'Escape' }), false);
});

test('isCtrlOrMetaKeyInput recognizes Control and Meta keys and codes', () => {
  assert.equal(isCtrlOrMetaKeyInput({ key: 'Control', code: 'ControlLeft' }), true);
  assert.equal(isCtrlOrMetaKeyInput({ key: 'Control', code: 'ControlRight' }), true);
  assert.equal(isCtrlOrMetaKeyInput({ key: '', code: 'ControlLeft' }), true);
  assert.equal(isCtrlOrMetaKeyInput({ key: 'Meta', code: 'MetaLeft' }), true);
  assert.equal(isCtrlOrMetaKeyInput({ key: '', code: 'MetaRight' }), true);
  assert.equal(isCtrlOrMetaKeyInput({ key: 'Shift', code: 'ShiftLeft' }), false);
  assert.equal(isCtrlOrMetaKeyInput({ key: 'Tab', code: 'Tab' }), false);
});

test('isCtrlTabShortcutInput matches only Ctrl+Tab and Ctrl+Shift+Tab', () => {
  assert.equal(isCtrlTabShortcutInput({ key: 'Tab', code: 'Tab', ctrlKey: true, shiftKey: false, metaKey: false, altKey: false }), true);
  assert.equal(isCtrlTabShortcutInput({ key: 'ISO_Left_Tab', code: 'Tab', control: true, shift: true, meta: false, alt: false }), true);
  assert.equal(isCtrlTabShortcutInput({ key: 'Tab', code: 'Tab', ctrlKey: false, altKey: true, metaKey: false }), false);
  assert.equal(isCtrlTabShortcutInput({ key: 'Tab', code: 'Tab', ctrlKey: true, altKey: true, metaKey: false }), false);
  assert.equal(isCtrlTabShortcutInput({ key: 'Tab', code: 'Tab', ctrlKey: false, metaKey: true, altKey: false }), false);
  assert.equal(isCtrlTabShortcutInput({ key: 'Tab', code: 'Tab', ctrlKey: true, metaKey: true, altKey: false }), false);
  assert.equal(isCtrlTabShortcutInput({ key: 'Tab', code: 'Tab', ctrlKey: false, metaKey: false, altKey: false }), false);
});

test('shouldConfirmSwitcherOnKeyUp handles modifier release and fast Ctrl-before-Tab release', () => {
  assert.equal(shouldConfirmSwitcherOnKeyUp({ key: 'Control', code: 'ControlLeft', ctrlKey: false, metaKey: false }), true);
  assert.equal(shouldConfirmSwitcherOnKeyUp({ key: 'Meta', code: 'MetaLeft', ctrlKey: false, metaKey: false }), true);
  assert.equal(shouldConfirmSwitcherOnKeyUp({ key: 'Tab', code: 'Tab', ctrlKey: true, metaKey: false }), false);
  assert.equal(shouldConfirmSwitcherOnKeyUp({ key: 'Shift', code: 'ShiftLeft', ctrlKey: true, metaKey: false }), false);
  assert.equal(shouldConfirmSwitcherOnKeyUp({ key: 'Tab', code: 'Tab', ctrlKey: false, metaKey: false }), true);
  assert.equal(shouldConfirmSwitcherOnKeyUp({ key: 'Tab', code: 'Tab', control: false, meta: false }), true);
});

test('buildSwitcherOrder handles MRU forward, backward, and ping-pong switching', () => {
  const entries = [
    { id: 'a', active: false, lastActiveAt: 100 },
    { id: 'b', active: false, lastActiveAt: 300 },
    { id: 'c', active: true, lastActiveAt: 200 }
  ];

  const fwd = buildSwitcherOrder({ entries, order: 'mru', direction: 1 });
  assert.deepEqual(fwd.orderedTabs.map((t) => t.id), ['c', 'b', 'a']);
  assert.equal(fwd.initialIndex, 1);
  assert.equal(fwd.activeEntry.id, 'c');

  const bwd = buildSwitcherOrder({ entries, order: 'mru', direction: -1 });
  assert.deepEqual(bwd.orderedTabs.map((t) => t.id), ['c', 'b', 'a']);
  assert.equal(bwd.initialIndex, 2);

  // Simulate switching A -> B (B active now=500, A outgoing=499) then quick Ctrl+Tab back to A
  const afterSwitchToB = [
    { id: 'a', active: false, lastActiveAt: 499 },
    { id: 'b', active: true, lastActiveAt: 500 },
    { id: 'c', active: false, lastActiveAt: 200 }
  ];
  const backToA = buildSwitcherOrder({ entries: afterSwitchToB, order: 'mru', direction: 1 });
  assert.equal(backToA.orderedTabs[backToA.initialIndex].id, 'a');

  // And again back to B
  const afterSwitchToA = [
    { id: 'a', active: true, lastActiveAt: 600 },
    { id: 'b', active: false, lastActiveAt: 599 },
    { id: 'c', active: false, lastActiveAt: 200 }
  ];
  const backToB = buildSwitcherOrder({ entries: afterSwitchToA, order: 'mru', direction: 1 });
  assert.equal(backToB.orderedTabs[backToB.initialIndex].id, 'b');
});

test('buildSwitcherOrder handles sidebar order wrapping and small lists', () => {
  const entries = [
    { id: 'a', active: true, lastActiveAt: 100 },
    { id: 'b', active: false, lastActiveAt: 200 },
    { id: 'c', active: false, lastActiveAt: 300 }
  ];

  const fwd = buildSwitcherOrder({ entries, order: 'sidebar', direction: 1 });
  assert.deepEqual(fwd.orderedTabs.map((t) => t.id), ['a', 'b', 'c']);
  assert.equal(fwd.initialIndex, 1);

  const bwd = buildSwitcherOrder({ entries, order: 'sidebar', direction: -1 });
  assert.equal(bwd.initialIndex, 2);

  assert.deepEqual(buildSwitcherOrder({ entries: [] }), { orderedTabs: [], initialIndex: 0, activeEntry: null });
  assert.deepEqual(buildSwitcherOrder({ entries: [{ id: 'only', active: true }] }), { orderedTabs: [], initialIndex: 0, activeEntry: null });
});

console.log(`${passed} tab switcher unit tests passed.`);
