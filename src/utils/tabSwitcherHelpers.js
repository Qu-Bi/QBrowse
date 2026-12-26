// Pure helpers for Ctrl+Tab / Ctrl+Shift+Tab detection, release confirmation, and tab ordering

export function isTabKeyInput(input = {}) {
  const keyLower = String(input.key || '').toLowerCase();
  const codeLower = String(input.code || '').toLowerCase();
  return (
    codeLower === 'tab' ||
    keyLower === 'tab' ||
    keyLower === 'iso_left_tab' ||
    keyLower === 'backtab'
  );
}

export function isCtrlOrMetaKeyInput(input = {}) {
  const keyLower = String(input.key || '').toLowerCase();
  const codeLower = String(input.code || '').toLowerCase();
  return (
    keyLower === 'control' ||
    keyLower === 'meta' ||
    codeLower.startsWith('control') ||
    codeLower.startsWith('meta')
  );
}

export function isCtrlTabShortcutInput(input = {}) {
  const hasCtrl = Boolean(input.ctrlKey ?? input.control);
  const hasMeta = Boolean(input.metaKey ?? input.meta);
  const hasAlt = Boolean(input.altKey ?? input.alt);
  return isTabKeyInput(input) && hasCtrl && !hasMeta && !hasAlt;
}

export function shouldConfirmSwitcherOnKeyUp(input = {}) {
  if (isCtrlOrMetaKeyInput(input)) {
    return true;
  }
  const hasCtrl = Boolean(input.ctrlKey ?? input.control);
  const hasMeta = Boolean(input.metaKey ?? input.meta);
  return !hasCtrl && !hasMeta;
}

export function buildSwitcherOrder({ entries = [], order = 'mru', direction = 1 } = {}) {
  if (!Array.isArray(entries) || entries.length <= 1) {
    return { orderedTabs: [], initialIndex: 0, activeEntry: null };
  }

  const activeIndex = entries.findIndex((entry) => entry && entry.active);
  const activeEntry = activeIndex !== -1 ? entries[activeIndex] : entries[0];
  const step = direction < 0 ? -1 : 1;

  if (order === 'sidebar') {
    const orderedTabs = [...entries];
    const curIdx = activeIndex !== -1 ? activeIndex : 0;
    const initialIndex = (curIdx + step + orderedTabs.length) % orderedTabs.length;
    return { orderedTabs, initialIndex, activeEntry };
  }

  const otherTabs = entries
    .filter((entry) => entry.id !== activeEntry.id)
    .sort((a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0));
  const orderedTabs = [activeEntry, ...otherTabs];
  const initialIndex = step === -1 ? orderedTabs.length - 1 : 1;
  return { orderedTabs, initialIndex, activeEntry };
}
