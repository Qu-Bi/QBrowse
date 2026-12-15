import { create } from 'zustand';
import useUIStore from './useUIStore';
import { registerStore, getStore } from './storeRegistry';
import { t } from '../i18n/index';
import { PLACEHOLDER_TAB_TITLE_SET } from '../i18n/helpers.js';
import { stripEphemeralTabMediaFields } from '../utils/mediaStateHelpers.js';
import { extractLocalFileName } from '../utils/fileUrlHelpers.js';
import { getHelpLegalPageTitle } from '../utils/helpLegalContent.js';
import {
  getPinDomain as _getPinDomain,
  getPinHomeUrl,
  isTabForPin as _isTabForPin,
  isUrlAllowedInPin,
  isSamePinHomeUrl,
  migrateLegacyPins
} from '../utils/pinnedAppHelpers.js';
import {
  getGroupMemberIds,
  sanitizeParkedSplitGroups
} from '../utils/splitGroupHelpers.js';
import {
  computeNextTabSelection,
  pruneTabSelection,
  computeBulkMuteTarget,
  collectSelectedTabUrls,
} from '../utils/tabSelectionHelpers.js';

export const getPinDomain = _getPinDomain;
export const isTabForPin = _isTabForPin;

export const isValidSyncTab = (tab) => {
  if (!tab || typeof tab !== 'object') return false;
  const url = typeof tab.url === 'string' ? tab.url.trim() : '';
  if (!url) return false;
  if (url === 'about:blank' || url.startsWith('about:')) return false;
  if (url.startsWith('qbrowse://newtab') || url === 'chrome://newtab' || url === 'edge://newtab') return false;
  if (!url.startsWith('http://') && !url.startsWith('https://') && !url.startsWith('qbrowse://') && !url.startsWith('file://')) {
    return false;
  }
  const title = typeof tab.title === 'string' ? tab.title.trim().toLowerCase() : '';
  if ((title === 'new tab' || title === 'new incognito tab' || title === 'new tor tab' || PLACEHOLDER_TAB_TITLE_SET.has(title)) && (!url || url.startsWith('qbrowse://newtab') || url === 'about:blank')) {
    return false;
  }
  return true;
};

export const getCleanTabTitle = (tab) => {
  if (!tab) return '';
  const rawTitle = typeof tab.title === 'string' ? tab.title.trim() : '';
  const lowerTitle = rawTitle.toLowerCase();
  const isPlaceholderTitle = !rawTitle || 
    lowerTitle === 'new tab' || 
    lowerTitle === 'new incognito tab' ||
    lowerTitle === 'new tor tab' ||
    lowerTitle === 'untitled' ||
    PLACEHOLDER_TAB_TITLE_SET.has(lowerTitle);
  if (!isPlaceholderTitle) return rawTitle;
  if (tab.url) {
    try {
      const parsed = new URL(tab.url);
      return parsed.hostname.replace(/^www\./i, '') || tab.url;
    } catch {
      return tab.url;
    }
  }
  return 'Web Page';
};

export const getSpaceListName = (space) => {
  if (space === 'work') return 'workTabs';
  if (space === 'ghost') return 'ghostTabs';
  if (space === 'tor') return 'torTabs';
  if (space === 'personal') return 'privateTabs';
  return space;
};

export const getFallbackTabForSpace = (space) => {
  const isGhost = space === 'ghost';
  const isTor = space === 'tor';
  const prefix = isGhost ? 'g' : (isTor ? 'tor' : (space === 'work' ? 'w' : (space === 'personal' ? 't' : `s-${space}`)));
  const title = isGhost
    ? t('stores.tab.newIncognitoTab', 'New Incognito Tab')
    : (isTor ? t('stores.tab.newTorTab', 'New Tor Tab') : t('stores.tab.newTab', 'New Tab'));
  return {
    id: `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    title,
    url: '',
    active: true,
    folderId: null,
    lastActiveAt: Date.now(),
    suspended: false
  };
};

export const uuidv4 = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

const useTabStore = create((set, get) => ({
  activeSpace: 'personal',
  getActiveTab: () => {
    const list = get().getActiveList();
    return list.find(t => t.active) || list[0] || null;
  },
  getActiveList: () => {
    const state = get();
    const space = state.activeSpace;
    if (space === 'personal') return state.privateTabs;
    if (space === 'work') return state.workTabs;
    if (space === 'ghost') return state.ghostTabs;
    if (space === 'tor') return state.torTabs || [];
    return state.customSpaceTabs?.[space] || state.privateTabs;
  },
  lastNormalSpace: 'personal',
  setActiveSpace: (space, options = {}) => {
    const prevSpace = get().activeSpace;
    const uiBefore = useUIStore.getState();
    if (prevSpace !== space && uiBefore.isSplitView) {
      uiBefore.parkOrCloseSplitViewForTabSwitch({ instant: true });
    }
    set((state) => {
      const ui = useUIStore.getState();
      ui.setIsReaderAvailable(false);
      if (ui.isFindOpen) {
          ui.setIsFindOpen(false);
      }
      if (ui.isReaderOpen || ui.isReaderClosing) {
          ui.closeReaderMode(true);
      }
      const now = Date.now();
      const updates = { activeSpace: space, selectedTabIds: [], lastSelectedTabId: null };
      if (space !== 'ghost' && space !== 'tor') {
          updates.lastNormalSpace = space;
      } else if (state.activeSpace !== 'ghost' && state.activeSpace !== 'tor') {
          updates.lastNormalSpace = state.activeSpace;
      }

      // Stamp lastActiveAt on the active tab of the space we are leaving, and wake the active tab of the space we are entering
      const stampLeaving = (list) => (list || []).map(t => t.active ? { ...t, lastActiveAt: now } : t);
      const wakeEntering = (list) => (list || []).map(t => t.active ? { ...t, suspended: false, lastActiveAt: now } : t);

      if (state.activeSpace && state.activeSpace !== space) {
          if (state.activeSpace === 'personal') updates.privateTabs = stampLeaving(state.privateTabs);
          else if (state.activeSpace === 'work') updates.workTabs = stampLeaving(state.workTabs);
          if (state.customSpaceTabs?.[state.activeSpace]) {
              updates.customSpaceTabs = { ...(updates.customSpaceTabs || state.customSpaceTabs), [state.activeSpace]: stampLeaving(state.customSpaceTabs[state.activeSpace]) };
          }
      }
      if (space === 'personal') updates.privateTabs = wakeEntering(updates.privateTabs || state.privateTabs);
      else if (space === 'work') updates.workTabs = wakeEntering(updates.workTabs || state.workTabs);
      if (state.customSpaceTabs?.[space]) {
          const baseCustom = updates.customSpaceTabs || state.customSpaceTabs;
          updates.customSpaceTabs = { ...baseCustom, [space]: wakeEntering(baseCustom[space]) };
      }

      if (state.activeSpace === 'ghost' && space !== 'ghost') {
          (state.ghostTabs || []).forEach(t => { if (t?.id) ui.clearMediaStateForTab?.(t.id); });
          updates.ghostTabs = [{ id: 'g-' + now, title: t('stores.tab.newIncognitoTab', 'New Incognito Tab'), url: '', active: true, folderId: null, lastActiveAt: now, suspended: false }];
          if (window.electronAPI && window.electronAPI.clearGhostSession) {
              window.electronAPI.clearGhostSession().catch(() => {});
          }
      }
      if (state.activeSpace === 'tor' && space !== 'tor') {
          (state.torTabs || []).forEach(t => { if (t?.id) ui.clearMediaStateForTab?.(t.id); });
          updates.torTabs = [{ id: 't-' + now, title: t('stores.tab.newTorTab', 'New Tor Tab'), url: '', active: true, folderId: null, lastActiveAt: now, suspended: false }];
          if (window.electronAPI && window.electronAPI.clearTorSession) {
              window.electronAPI.clearTorSession().catch(() => {});
          }
          Promise.resolve().then(() => {
              const torStore = getStore('tor');
              if (!torStore) return;
              const torStatus = torStore.getState().status;
              if (torStatus === 'connected' || torStatus === 'starting') {
                  torStore.getState().stopTor({ keepSpace: true, silentToast: true });
              }
          }).catch(() => {});
      }
      if (space === 'tor') {
          Promise.resolve().then(() => {
              const torStore = getStore('tor');
              if (!torStore) return;
              torStore.setState({ isTorEnabled: true });
              try {
                  localStorage.setItem('qbrowse_tor_enabled', 'true');
              } catch (_) {}
              const torStatus = torStore.getState().status;
              if (torStatus !== 'connected' && torStatus !== 'starting' && torStatus !== 'downloading') {
                  torStore.getState().startTor();
              }
          }).catch(() => {});
      }
      return updates;
    });
    if (!options?.skipAutoSplitRestore) {
      const uiAfter = useUIStore.getState();
      const enteringList = get().getTabsForSpace(space) || [];
      const enteringActive = enteringList.find(t => t && t.active) || enteringList[0];
      if (enteringActive) {
        const matchingGroup = (uiAfter.parkedSplitGroups || []).find(
          pg => pg && pg.space === space && getGroupMemberIds(pg).includes(enteringActive.id)
        );
        if (matchingGroup) {
          uiAfter.restoreParkedSplitGroup(matchingGroup.id, 0, { instant: true });
        }
      }
    }
  },

  bypassedInsecureHosts: new Set(),
  allowInsecureHost: (hostname) => {
    if (!hostname) return;
    const clean = hostname.toLowerCase().trim();
    const cleanNoWww = clean.replace(/^www\./, '');
    set(state => {
      const next = new Set(state.bypassedInsecureHosts);
      next.add(clean);
      next.add(cleanNoWww);
      return { bypassedInsecureHosts: next };
    });
    if (typeof window !== 'undefined' && window.electronAPI?.allowInsecureHost) {
      window.electronAPI.allowInsecureHost(clean).catch(() => {});
    }
  },
  isHostInsecureBypassed: (hostname) => {
    if (!hostname) return false;
    const clean = hostname.toLowerCase().trim();
    const set_ = get().bypassedInsecureHosts;
    return set_.has(clean) || set_.has(clean.replace(/^www\./, ''));
  },

  draggedItem: null,
  setDraggedItem: (item) => set(state => (state.draggedItem === item ? state : { draggedItem: item })),
  dragOverItem: null,
  dragOverPosition: 'before',
  setDragOverItem: (item, position = 'before') => set(state => {
    const nextPos = item ? (position || 'before') : 'before';
    if (state.dragOverItem === item && state.dragOverPosition === nextPos) return state;
    return { dragOverItem: item, dragOverPosition: nextPos };
  }),

  tabNodeOffsets: {},
  setTabNodeOffset: (tabId, offset) => {
    if (!tabId) return;
    set(state => {
      if (!offset) {
        if (!state.tabNodeOffsets || !state.tabNodeOffsets[tabId]) return {};
        const next = { ...state.tabNodeOffsets };
        delete next[tabId];
        return { tabNodeOffsets: next };
      }
      return {
        tabNodeOffsets: {
          ...state.tabNodeOffsets,
          [tabId]: { dx: Number(offset.dx) || 0, dy: Number(offset.dy) || 0 }
        }
      };
    });
  },
  setBatchTabNodeOffsets: (updatesMap) => {
    if (!updatesMap || typeof updatesMap !== 'object') return;
    set(state => {
      const next = { ...(state.tabNodeOffsets || {}) };
      let changed = false;
      for (const [tabId, offset] of Object.entries(updatesMap)) {
        if (!tabId) continue;
        if (!offset) {
          if (tabId in next) {
            delete next[tabId];
            changed = true;
          }
        } else {
          next[tabId] = { dx: Number(offset.dx) || 0, dy: Number(offset.dy) || 0 };
          changed = true;
        }
      }
      return changed ? { tabNodeOffsets: next } : {};
    });
  },
  clearAllTabNodeOffsets: () => set({ tabNodeOffsets: {} }),

  folders: [],
  renamingFolderId: null,
  setRenamingFolderId: (id) => set({ renamingFolderId: id }),
  setFolders: (folders) => set({ folders: typeof folders === 'function' ? folders(get().folders) : folders }),
  
  createFolder: (spaceType, name) => {
    const newFolder = { id: `f-${Date.now()}`, name, spaceType, isOpen: true };
    set(state => ({ folders: [...state.folders, newFolder] }));
    return newFolder.id;
  },
  
  renameFolder: (id, newName) => {
    set(state => ({ folders: state.folders.map(f => f.id === id ? { ...f, name: newName } : f) }));
  },
  
  deleteFolder: (id) => {
    // move tabs out of the folder
    const moveTabs = (list) => (list || []).map(t => t.folderId === id ? { ...t, folderId: null } : t);
    set(state => {
        const nextCustom = {};
        for (const [spId, spTabs] of Object.entries(state.customSpaceTabs || {})) {
            nextCustom[spId] = moveTabs(spTabs);
        }
        return {
            privateTabs: moveTabs(state.privateTabs),
            workTabs: moveTabs(state.workTabs),
            ghostTabs: moveTabs(state.ghostTabs),
            torTabs: moveTabs(state.torTabs || []),
            customSpaceTabs: nextCustom,
            folders: state.folders.filter(f => f.id !== id)
        };
    });
  },
  
  toggleFolder: (id) => {
    set(state => ({ folders: state.folders.map(f => f.id === id ? { ...f, isOpen: !f.isOpen } : f) }));
  },

  ephemeralPinnedTabs: { ghost: [], tor: [] },

  pinnedTabs: (() => {
      try {
          const profileId = (() => {
              try { return localStorage.getItem('qbrowse_active_profile_id') || 'default'; } catch (_) { return 'default'; }
          })();
          const stored = localStorage.getItem(`qbrowse_pins_${profileId}`) || localStorage.getItem('qbrowse_pinned_tabs');
          if (stored !== null) {
              const parsed = JSON.parse(stored);
              if (Array.isArray(parsed)) {
                  return migrateLegacyPins(parsed);
              }
          }
      } catch(e) {}
      return migrateLegacyPins([
          { id: 'pin-1', title: 'GitHub', domain: 'github.com' },
          { id: 'pin-2', title: 'YouTube', domain: 'youtube.com' },
          { id: 'pin-3', title: 'Gemini', domain: 'gemini.google.com' }
      ]);
  })(),
  pinnedDomains: (() => {
      try {
          const profileId = (() => {
              try { return localStorage.getItem('qbrowse_active_profile_id') || 'default'; } catch (_) { return 'default'; }
          })();
          const stored = localStorage.getItem(`qbrowse_pins_${profileId}`) || localStorage.getItem('qbrowse_pinned_tabs');
          if (stored !== null) {
              const parsed = JSON.parse(stored);
              if (Array.isArray(parsed)) {
                  return parsed.map(p => p.domain).filter(Boolean);
              }
          }
      } catch(e) {}
      return ['github.com', 'youtube.com', 'gemini.google.com'];
  })(),
  getPinnedTabsForSpace: (spaceId) => {
      const sp = spaceId || get().activeSpace || 'personal';
      if (sp === 'ghost' || sp === 'tor') {
          return (get().ephemeralPinnedTabs && get().ephemeralPinnedTabs[sp]) || [];
      }
      return (get().pinnedTabs || []).filter(p => (p.spaceId || 'personal') === sp);
  },
  getPinById: (pinId, spaceId = null) => {
      if (!pinId) return null;
      const sp = spaceId || get().activeSpace || 'personal';
      const inSpace = get().getPinnedTabsForSpace(sp).find(p => p.id === pinId);
      if (inSpace) return inSpace;
      return (get().pinnedTabs || []).find(p => p.id === pinId) || null;
  },
  setPinnedTabs: (tabs) => {
      const list = migrateLegacyPins(Array.isArray(tabs) ? tabs : []);
      const domains = list.map(p => p.domain).filter(Boolean);
      set({ pinnedTabs: list, pinnedDomains: domains });
      try {
          localStorage.setItem('qbrowse_pinned_tabs', JSON.stringify(list));
          const profileId = window.__profileStore?.getState()?.activeProfileId || 'default';
          localStorage.setItem(`qbrowse_pins_${profileId}`, JSON.stringify(list));
      } catch(e) {}
      if (typeof window !== 'undefined' && window.__syncStore) {
          window.__syncStore.getState().triggerDebouncedSync?.(25000);
      }
  },

  reorderPinnedTabs: (sourcePinId, targetPinId, targetSpace = null) => {
      if (!sourcePinId || !targetPinId || sourcePinId === targetPinId) return;
      const spaceId = targetSpace || get().activeSpace || 'personal';

      if (spaceId === 'ghost' || spaceId === 'tor') {
          set(state => {
              const list = [...((state.ephemeralPinnedTabs && state.ephemeralPinnedTabs[spaceId]) || [])];
              const fromIdx = list.findIndex(p => p.id === sourcePinId);
              const toIdx = list.findIndex(p => p.id === targetPinId);
              if (fromIdx === -1 || toIdx === -1) return state;
              const [moved] = list.splice(fromIdx, 1);
              list.splice(toIdx, 0, moved);
              return {
                  ephemeralPinnedTabs: {
                      ...state.ephemeralPinnedTabs,
                      [spaceId]: list
                  }
              };
          });
          return;
      }

      set(state => {
          const allPins = [...(state.pinnedTabs || [])];
          const spaceIndices = [];
          const spacePins = [];
          allPins.forEach((p, idx) => {
              if ((p.spaceId || 'personal') === spaceId) {
                  spaceIndices.push(idx);
                  spacePins.push(p);
              }
          });
          const fromIdx = spacePins.findIndex(p => p.id === sourcePinId);
          const toIdx = spacePins.findIndex(p => p.id === targetPinId);
          if (fromIdx === -1 || toIdx === -1) return state;

          const [moved] = spacePins.splice(fromIdx, 1);
          spacePins.splice(toIdx, 0, moved);

          spaceIndices.forEach((origIdx, i) => {
              allPins[origIdx] = spacePins[i];
          });

          const domains = allPins.map(p => p.domain).filter(Boolean);
          try {
              localStorage.setItem('qbrowse_pinned_tabs', JSON.stringify(allPins));
              const profileId = window.__profileStore?.getState()?.activeProfileId || 'default';
              localStorage.setItem(`qbrowse_pins_${profileId}`, JSON.stringify(allPins));
          } catch(e) {}
          return { pinnedTabs: allPins, pinnedDomains: domains };
      });
      if (typeof window !== 'undefined' && window.__syncStore) {
          window.__syncStore.getState().triggerDebouncedSync?.(25000);
      }
  },

  addPinnedTab: (title, urlOrDomain, targetSpace = null) => {
      if (!urlOrDomain) return;
      const spaceId = targetSpace || get().activeSpace || 'personal';
      const raw = String(urlOrDomain).trim();
      const cleanDomain = raw.replace(/^https?:\/\//i, '').split('/')[0];
      const pinUrl = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      const newPin = {
          id: 'pin-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
          title: title ? title.trim() : cleanDomain,
          domain: cleanDomain,
          url: pinUrl,
          spaceId
      };
      if (spaceId === 'ghost' || spaceId === 'tor') {
          set(state => ({
              ephemeralPinnedTabs: {
                  ...state.ephemeralPinnedTabs,
                  [spaceId]: [...(state.ephemeralPinnedTabs?.[spaceId] || []), newPin]
              }
          }));
      } else {
          set(state => {
              const updated = [...state.pinnedTabs, newPin];
              const domains = updated.map(p => p.domain).filter(Boolean);
              try {
                  localStorage.setItem('qbrowse_pinned_tabs', JSON.stringify(updated));
                  const profileId = window.__profileStore?.getState()?.activeProfileId || 'default';
                  localStorage.setItem(`qbrowse_pins_${profileId}`, JSON.stringify(updated));
              } catch(e) {}
              return { pinnedTabs: updated, pinnedDomains: domains };
          });
          if (typeof window !== 'undefined' && window.__syncStore) {
              window.__syncStore.getState().triggerDebouncedSync?.(25000);
          }
      }
      useUIStore.getState().showToast(t('stores.tab.pinnedToSidebar', { title: newPin.title }, `Pinned "${newPin.title}" to sidebar`));
  },

  handleUnpinTab: (pin, targetSpace = null) => {
      const pinId = pin?.id || pin;
      const spaceId = pin?.spaceId || targetSpace || get().activeSpace || 'personal';
      const stripPinnedFromTabs = (list) => (list || []).map(t => (t.pinnedId === pinId ? { ...t, pinnedId: null } : t));

      if (spaceId === 'ghost' || spaceId === 'tor') {
          set(state => ({
              ephemeralPinnedTabs: {
                  ...state.ephemeralPinnedTabs,
                  [spaceId]: (state.ephemeralPinnedTabs?.[spaceId] || []).filter(p => p.id !== pinId)
              },
              ghostTabs: spaceId === 'ghost' ? stripPinnedFromTabs(state.ghostTabs) : state.ghostTabs,
              torTabs: spaceId === 'tor' ? stripPinnedFromTabs(state.torTabs) : state.torTabs
          }));
      } else {
          set(state => {
              const updated = state.pinnedTabs.filter(p => p.id !== pinId);
              const domains = updated.map(p => p.domain).filter(Boolean);
              try {
                  localStorage.setItem('qbrowse_pinned_tabs', JSON.stringify(updated));
                  const profileId = window.__profileStore?.getState()?.activeProfileId || 'default';
                  localStorage.setItem(`qbrowse_pins_${profileId}`, JSON.stringify(updated));
              } catch(e) {}
              const nextCustom = { ...(state.customSpaceTabs || {}) };
              if (nextCustom[spaceId]) {
                  nextCustom[spaceId] = stripPinnedFromTabs(nextCustom[spaceId]);
              }
              return {
                  pinnedTabs: updated,
                  pinnedDomains: domains,
                  privateTabs: spaceId === 'personal' ? stripPinnedFromTabs(state.privateTabs) : state.privateTabs,
                  workTabs: spaceId === 'work' ? stripPinnedFromTabs(state.workTabs) : state.workTabs,
                  customSpaceTabs: nextCustom
              };
          });
          if (typeof window !== 'undefined' && window.__syncStore) {
              window.__syncStore.getState().triggerDebouncedSync?.(25000);
          }
      }
      const pinTitle = pin?.title || t('stores.tab.appDefault', 'app');
      useUIStore.getState().showToast(t('stores.tab.unpinned', { title: pinTitle }, `Unpinned "${pinTitle}"`));
  },

  activatePinnedApp: (pin, anchorRect = null, options = {}) => {
      if (!pin || !pin.id) return;
      const space = get().activeSpace || 'personal';
      const tabs = get().getTabsForSpace(space) || [];
      const setTabs = (updater) => get().setTabsForSpace(space, updater);
      const ui = useUIStore.getState();

      const pinTabsInOrder = tabs.filter(t => isTabForPin(t, pin) && !t.isClosing);
      const pinTabsByMru = [...pinTabsInOrder].sort((a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0));
      const activeTabInStack = pinTabsInOrder.find(t => t.active);

      if (options.openPopupOnly && anchorRect) {
          if (ui.activePinnedStack?.pin?.id === pin.id) {
              ui.closePinnedStack();
          } else {
              ui.setActivePinnedStack({ pin, rect: anchorRect });
          }
          return;
      }

      // If Split View is active, normal click on a pinned app parks Split View and focuses the pin standalone
      if (!ui.isSplitView && activeTabInStack) {
          if (pinTabsInOrder.length > 1) {
              const currentIdx = pinTabsInOrder.findIndex(t => t.id === activeTabInStack.id);
              const nextTab = pinTabsInOrder[(currentIdx + 1) % pinTabsInOrder.length];
              const nowTs = Date.now();
              setTabs(tabs.map(t => ({
                  ...t,
                  active: t.id === nextTab.id,
                  suspended: t.id === nextTab.id ? false : t.suspended,
                  lastActiveAt: (t.id === nextTab.id || t.id === activeTabInStack.id) ? nowTs : t.lastActiveAt
              })));
              ui.setCurrentUrl(nextTab.url || '');
              ui.closePinnedStack();
              setTimeout(() => {
                  const wv = window.qbrowseWebviews ? window.qbrowseWebviews[nextTab.id] : null;
                  if (wv && typeof wv.focus === 'function') {
                      try { wv.focus(); } catch (_) {}
                  }
              }, 30);
              return;
          }
          // Single dedicated tab already active: reset to home URL if navigated away, else toggle stack popup
          if (!isSamePinHomeUrl(activeTabInStack.url, pin)) {
              const homeUrl = getPinHomeUrl(pin);
              get().handleNavigateTab(activeTabInStack.id, homeUrl, pin.title || activeTabInStack.title, { allowExternal: true });
              ui.closePinnedStack();
              return;
          }
          if (ui.activePinnedStack?.pin?.id === pin.id) {
              ui.closePinnedStack();
          } else if (anchorRect) {
              ui.setActivePinnedStack({ pin, rect: anchorRect });
          }
          return;
      }

      if (ui.isSplitView) {
          ui.parkOrCloseSplitViewForTabSwitch?.({ instant: true });
      }

      if (pinTabsInOrder.length > 0) {
          const targetTab = pinTabsByMru[0];
          const nowTs = Date.now();
          setTabs(tabs.map(t => ({
              ...t,
              active: t.id === targetTab.id,
              suspended: t.id === targetTab.id ? false : t.suspended,
              lastActiveAt: (t.id === targetTab.id || t.active) ? nowTs : t.lastActiveAt
          })));
          ui.setCurrentUrl(targetTab.url || '');
          ui.closePinnedStack();
          setTimeout(() => {
              const wv = window.qbrowseWebviews ? window.qbrowseWebviews[targetTab.id] : null;
              if (wv && typeof wv.focus === 'function') {
                  try { wv.focus(); } catch (_) {}
              }
          }, 30);
      } else {
          const targetUrl = getPinHomeUrl(pin);
          const nowTs = Date.now();
          get().addTab({
              id: `t-${nowTs}-${Math.floor(Math.random() * 1000)}`,
              pinnedId: pin.id,
              title: pin.title,
              url: targetUrl,
              active: true,
              folderId: null,
              createdAt: nowTs,
              lastActiveAt: nowTs
          });
          ui.closePinnedStack();
      }
  },

  openPinInSplitView: (pin) => {
      if (!pin || !pin.id) return;
      const space = get().activeSpace || 'personal';
      const tabs = get().getTabsForSpace(space) || [];
      const ui = useUIStore.getState();

      const existing = tabs
          .filter(t => isTabForPin(t, pin) && !t.isClosing)
          .sort((a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0));

      let targetTabId = existing[0]?.id || null;
      if (!targetTabId) {
          const nowTs = Date.now();
          targetTabId = `t-${nowTs}-${Math.floor(Math.random() * 1000)}`;
          get().addTab({
              id: targetTabId,
              pinnedId: pin.id,
              title: pin.title,
              url: getPinHomeUrl(pin),
              active: false,
              folderId: null,
              createdAt: nowTs,
              lastActiveAt: nowTs
          });
      }

      if (ui.isSplitView) {
          const slots = ui.splitPaneTabIds || [null, null, null];
          const emptySlotIdx = slots[0] === null ? 1 : (ui.splitOrientation === 'quad' && slots[1] === null ? 2 : (ui.splitOrientation === 'quad' && slots[2] === null ? 3 : 1));
          ui.setSplitPaneTabId(emptySlotIdx, targetTabId);
      } else {
          ui.toggleSplitView(targetTabId);
      }
      ui.closePinnedStack();
  },

  getSpaceListName: (space) => getSpaceListName(space),
  getFallbackTabForSpace: (space) => getFallbackTabForSpace(space),

  privateTabs: [
    { id: 't1', title: t('stores.tab.newTab', 'New Tab'), url: '', active: true, folderId: null, lastActiveAt: Date.now(), suspended: false }
  ],
  setPrivateTabs: (tabs) => set({ privateTabs: typeof tabs === 'function' ? tabs(get().privateTabs) : tabs }),

  workTabs: [
    { id: 'w1', title: t('stores.tab.newTab', 'New Tab'), url: '', active: true, folderId: null, lastActiveAt: Date.now(), suspended: false }
  ],
  setWorkTabs: (tabs) => set({ workTabs: typeof tabs === 'function' ? tabs(get().workTabs) : tabs }),

  ghostTabs: [
    { id: 'g1', title: t('stores.tab.newIncognitoTab', 'New Incognito Tab'), url: '', active: true, folderId: null, lastActiveAt: Date.now(), suspended: false }
  ],
  setGhostTabs: (tabs) => set({ ghostTabs: typeof tabs === 'function' ? tabs(get().ghostTabs) : tabs }),

  torTabs: [
    { id: 'tor1', title: t('stores.tab.newTorTab', 'New Tor Tab'), url: '', active: true, folderId: null, lastActiveAt: Date.now(), suspended: false }
  ],
  setTorTabs: (tabs) => set({ torTabs: typeof tabs === 'function' ? tabs(get().torTabs) : tabs }),

  customSpaceTabs: {},

  getTabsForSpace: (spaceId) => {
    if (spaceId === 'personal') return get().privateTabs;
    if (spaceId === 'work') return get().workTabs;
    if (spaceId === 'ghost') return get().ghostTabs;
    if (spaceId === 'tor') return get().torTabs || [];
    return get().customSpaceTabs?.[spaceId] || [];
  },

  setTabsForSpace: (spaceId, tabsOrUpdater) => {
    if (spaceId === 'personal') return get().setPrivateTabs(tabsOrUpdater);
    if (spaceId === 'work') return get().setWorkTabs(tabsOrUpdater);
    if (spaceId === 'ghost') return get().setGhostTabs(tabsOrUpdater);
    if (spaceId === 'tor') return get().setTorTabs(tabsOrUpdater);
    set(state => {
      const current = state.customSpaceTabs?.[spaceId] || [];
      const updated = typeof tabsOrUpdater === 'function' ? tabsOrUpdater(current) : tabsOrUpdater;
      return {
        customSpaceTabs: {
          ...state.customSpaceTabs,
          [spaceId]: updated
        }
      };
    });
  },

  initSpaceTabs: (spaceId) => {
    if (!spaceId || spaceId === 'personal' || spaceId === 'work' || spaceId === 'ghost' || spaceId === 'tor') return;
    const initialTabs = [{
      id: `t-${spaceId}-${Date.now()}`,
      title: t('stores.tab.newTab', 'New Tab'),
      url: '',
      active: true,
      folderId: null,
      lastActiveAt: Date.now(),
      suspended: false
    }];
    set(state => ({
      customSpaceTabs: {
        ...state.customSpaceTabs,
        [spaceId]: initialTabs
      }
    }));
  },

  migrateSpaceTabsToPersonal: (spaceId) => {
    if (!spaceId || spaceId === 'personal') return;
    const currentTabs = get().getTabsForSpace(spaceId);
    const validTabsToMigrate = currentTabs.filter(t => !t.isClosing);

    const existingPersonal = get().privateTabs || [];
    const hasPersonalActive = existingPersonal.some(t => t.active);

    const migratedTabs = validTabsToMigrate.map(t => ({
      ...t,
      active: !hasPersonalActive && t.active
    }));

    const updatedFolders = (get().folders || []).map(f => {
      if (f.spaceType === spaceId) {
        return { ...f, spaceType: 'personal' };
      }
      return f;
    });

    set(state => {
      const nextCustom = { ...state.customSpaceTabs };
      delete nextCustom[spaceId];
      return {
        privateTabs: [...existingPersonal, ...migratedTabs],
        customSpaceTabs: nextCustom,
        folders: updatedFolders
      };
    });

    get().saveSession?.();
  },

  closedTabs: [],
  pushClosedTab: (tab) => set(state => ({ closedTabs: [...state.closedTabs, tab].slice(-20) })),
  reopenLastClosedTab: () => {
      const closedTabs = get().closedTabs;
      if (closedTabs.length > 0) {
          const tabToRestore = closedTabs[closedTabs.length - 1];
          set(state => ({ closedTabs: closedTabs.slice(0, -1) }));
          get().addTab({ ...tabToRestore, active: true, id: `t-${Date.now()}` });
      }
  },

  cloudTabs: { privateTabs: [], workTabs: [], customSpaceTabs: {} },
  setCloudTabs: (tabs) => {
      const cleanPrivateTabs = Array.isArray(tabs?.privateTabs) 
          ? tabs.privateTabs.filter(isValidSyncTab) 
          : [];
      const cleanWorkTabs = Array.isArray(tabs?.workTabs) 
          ? tabs.workTabs.filter(isValidSyncTab) 
          : [];
      const cleanCustomSpaceTabs = {};
      if (tabs?.customSpaceTabs && typeof tabs.customSpaceTabs === 'object') {
          Object.entries(tabs.customSpaceTabs).forEach(([sId, list]) => {
              if (Array.isArray(list)) {
                  cleanCustomSpaceTabs[sId] = list.filter(isValidSyncTab);
              }
          });
      }
      set({ cloudTabs: { privateTabs: cleanPrivateTabs, workTabs: cleanWorkTabs, customSpaceTabs: cleanCustomSpaceTabs } });
  },

  openCloudTab: (cloudTab, space) => {
      if (!isValidSyncTab(cloudTab)) {
          useUIStore.getState().showToast(t('stores.tab.cannotOpenEmpty', 'Cannot open empty tab'));
          return;
      }
      const targetSpace = space || get().activeSpace || 'personal';
      const id = `t-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      get().setActiveSpace(targetSpace);
      const cleanTitle = getCleanTabTitle(cloudTab);
      get().addTab({
          id,
          title: cleanTitle,
          url: cloudTab.url,
          active: true,
          folderId: null
      });
      useUIStore.getState().showToast(t('stores.tab.openedTab', { title: cleanTitle }, `Opened: ${cleanTitle}`));
  },

  restoreAllCloudTabs: (targetSpace) => {
      const { cloudTabs } = get();
      const rawPrivate = Array.isArray(cloudTabs?.privateTabs) ? cloudTabs.privateTabs.filter(isValidSyncTab) : [];
      const rawWork = Array.isArray(cloudTabs?.workTabs) ? cloudTabs.workTabs.filter(isValidSyncTab) : [];
      const allTabs = [...rawPrivate, ...rawWork];
      if (allTabs.length === 0) {
          useUIStore.getState().showToast(t('stores.tab.noCloudTabs', 'No cloud tabs found to restore'));
          return;
      }
      const spaceToUse = targetSpace || get().activeSpace || 'personal';
      get().setActiveSpace(spaceToUse);
      let count = 0;
      allTabs.forEach((tab, index) => {
          count++;
          get().addTab({
              id: `t-cloud-${Date.now()}-${index}`,
              title: getCleanTabTitle(tab),
              url: tab.url,
              active: index === 0,
              folderId: null
          });
      });
      useUIStore.getState().showToast(t('stores.tab.restoredCloudTabs', { count }, `Restored ${count} tabs from other devices!`));
  },

  // Actions
  getActiveList: () => {
    const space = get().activeSpace;
    if (space === 'personal') return get().privateTabs;
    if (space === 'work') return get().workTabs;
    if (space === 'ghost') return get().ghostTabs;
    if (space === 'tor') return get().torTabs || [];
    return get().customSpaceTabs?.[space] || get().privateTabs;
  },
  
  getActiveTab: () => {
    const list = get().getActiveList();
    return list.find(t => t.active) || list[0] || null;
  },

  getActiveSetList: () => {
    const space = get().activeSpace;
    if (space === 'personal') return get().setPrivateTabs;
    if (space === 'work') return get().setWorkTabs;
    if (space === 'ghost') return get().setGhostTabs;
    if (space === 'tor') return get().setTorTabs;
    return (tabs) => get().setTabsForSpace(space, tabs);
  },

  reorderTabs: (draggedId, targetId) => {
    if (draggedId === targetId) return;
    const list = get().getActiveList();
    const setList = get().getActiveSetList();
    
    const draggedIndex = list.findIndex(t => t.id === draggedId);
    const targetIndex = list.findIndex(t => t.id === targetId);
    
    if (draggedIndex === -1 || targetIndex === -1) return;
    
    const newList = [...list];
    const [draggedTab] = newList.splice(draggedIndex, 1);
    newList.splice(targetIndex, 0, draggedTab);
    
    setList(newList);
  },

  addTab: (arg1, arg2, arg3) => {
    let space;
    let tabObj;

    const customSpaces = useUIStore.getState().settings?.customSpaces || [];
    const customSpaceIds = customSpaces.map(s => s.id);
    const validSpaces = ['personal', 'work', 'ghost', 'tor', ...customSpaceIds, ...Object.keys(get().customSpaceTabs || {})];

    if (typeof arg1 === 'string' && (validSpaces.includes(arg1) || typeof arg2 === 'string')) {
      space = validSpaces.includes(arg1) ? arg1 : get().activeSpace;
      const url = typeof arg2 === 'string' ? arg2 : '';
      const customProps = (typeof arg3 === 'object' && arg3 !== null) ? arg3 : {};
      tabObj = {
        url,
        ...customProps
      };
    } else if (typeof arg1 === 'object' && arg1 !== null) {
      tabObj = { ...arg1 };
      if (typeof arg2 === 'string' && validSpaces.includes(arg2)) {
        space = arg2;
      } else {
        space = tabObj.space || tabObj.spaceType || get().activeSpace;
      }
    } else {
      tabObj = {};
      space = get().activeSpace;
    }

    const isGhost = space === 'ghost';
    const isTor = space === 'tor';
    const defaultTitle = isGhost
      ? t('stores.tab.newIncognitoTab', 'New Incognito Tab')
      : (isTor ? t('stores.tab.newTorTab', 'New Tor Tab') : t('stores.tab.newTab', 'New Tab'));
    const safeTitle = (typeof tabObj.title === 'string' && tabObj.title.trim()) ? tabObj.title : defaultTitle;
    const safeUrl = (typeof tabObj.url === 'string') ? tabObj.url : '';
    const shouldBeActive = tabObj.active !== undefined ? tabObj.active : true;

    // Preserve or auto-populate openerTabId
    let resolvedOpenerId = null;
    if (tabObj.openerTabId !== undefined) {
      resolvedOpenerId = tabObj.openerTabId;
    } else if (safeUrl && !safeUrl.startsWith('qbrowse://newtab') && safeUrl !== 'about:blank') {
      const activeTab = get().getActiveTab();
      resolvedOpenerId = activeTab?.id || null;
    }

    const newTab = stripEphemeralTabMediaFields({
      ...tabObj,
      title: safeTitle,
      url: safeUrl,
      active: shouldBeActive,
      lastActiveAt: Date.now(),
      suspended: false,
      openerTabId: resolvedOpenerId
    });

    const setList = (tabs) => get().setTabsForSpace(space, tabs);

    if (shouldBeActive) {
      const nowTs = Date.now();
      setList(prev => [...(Array.isArray(prev) ? prev : []).map(t => ({ ...t, active: false, lastActiveAt: t.active ? nowTs : t.lastActiveAt })), newTab]);
      if (space === get().activeSpace) {
        const ui = useUIStore.getState();
        ui.setCurrentUrl(safeUrl);
        ui.setIsReaderAvailable(false);
        if (ui.isFindOpen) {
          ui.setIsFindOpen(false);
        }
        if (ui.isReaderOpen || ui.isReaderClosing) {
          ui.closeReaderMode(true);
        }
      }
    } else {
      setList(prev => [...(Array.isArray(prev) ? prev : []), newTab]);
    }
    const ui = useUIStore.getState();
    ui.showToast(isTor ? t('stores.tab.newTorCreated', 'New Tor tab created') : (isGhost ? t('stores.tab.newIncognitoCreated', 'New incognito tab created') : t('stores.tab.newCreated', 'New tab created')));
    return newTab;
  },

  handleNewTab: (url = '', makeActive = true, meta = {}) => {
    const activeSpace = get().activeSpace;
    const isGhost = activeSpace === 'ghost';
    const isTor = activeSpace === 'tor';
    const cleanUrl = (typeof url === 'string') ? url.trim() : '';

    // Direct app protocol redirect: launch external app without creating a blank/failing tab
    if (cleanUrl && window.electronAPI?.isAppProtocol?.(cleanUrl)) {
        window.electronAPI.openAppProtocol(cleanUrl);
        return;
    }

    const list = get().getActiveList();
    const now = Date.now();
    // Prevent duplicate tab opening if same URL was opened within the last 1200ms
    if (cleanUrl && cleanUrl !== 'about:blank') {
        const recentDuplicate = list.find(t => t.url === cleanUrl && (now - (t.lastActiveAt || 0) < 1200 || now - (t.createdAt || 0) < 1200));
        if (recentDuplicate) return;
    }
    const defaultTitle = isGhost
        ? t('stores.tab.newIncognitoTab', 'New Incognito Tab')
        : (isTor ? t('stores.tab.newTorTab', 'New Tor Tab') : t('stores.tab.newTab', 'New Tab'));
    const defaultUrl = '';
    const targetTitle = (cleanUrl && cleanUrl !== 'about:blank') ? cleanUrl : defaultTitle;
    if (makeActive && !meta.keepSplitView) {
        useUIStore.getState().parkOrCloseSplitViewForTabSwitch?.();
    }
    let inheritedPinnedId = meta.pinnedId;
    if (inheritedPinnedId === undefined && meta.openerTabId && cleanUrl && /^https?:\/\//i.test(cleanUrl)) {
        const openerTab = list.find(t => t && t.id === meta.openerTabId);
        if (openerTab?.pinnedId) {
            const pin = get().getPinById?.(openerTab.pinnedId, activeSpace);
            if (pin && isUrlAllowedInPin(cleanUrl, pin)) {
                inheritedPinnedId = openerTab.pinnedId;
            }
        }
    }
    get().addTab({ 
        id: `t-${now}-${Math.floor(Math.random() * 1000)}`, 
        title: targetTitle, 
        url: cleanUrl || defaultUrl, 
        active: makeActive, 
        folderId: null,
        createdAt: now,
        ...meta,
        ...(inheritedPinnedId !== undefined ? { pinnedId: inheritedPinnedId } : {})
    });
  },

  setTabWebContentsId: (tabId, webContentsId) => {
    if (!tabId || !webContentsId) return;
    const updateList = (list) => (list || []).map(t => t.id === tabId ? { ...t, webContentsId } : t);
    set(state => {
      const updatedCustom = {};
      Object.entries(state.customSpaceTabs || {}).forEach(([sId, tList]) => {
        updatedCustom[sId] = updateList(tList);
      });
      return {
        privateTabs: updateList(state.privateTabs),
        workTabs: updateList(state.workTabs),
        ghostTabs: updateList(state.ghostTabs),
        torTabs: updateList(state.torTabs || []),
        customSpaceTabs: updatedCustom
      };
    });
  },

  getTabIdByWebContentsId: (webContentsId) => {
    if (!webContentsId) return null;
    const state = get();
    const lists = [
      state.privateTabs,
      state.workTabs,
      state.ghostTabs,
      state.torTabs,
      ...Object.values(state.customSpaceTabs || {})
    ];
    for (const list of lists) {
      const found = (list || []).find(t => t.webContentsId === webContentsId);
      if (found) return found.id;
    }
    if (typeof window !== 'undefined' && window.qbrowseWebviews) {
      for (const [tabId, wv] of Object.entries(window.qbrowseWebviews)) {
        try {
          if (wv?.getWebContentsId?.() === webContentsId) return tabId;
        } catch (_) {}
      }
    }
    return null;
  },

  setTabNavigatedToDocument: (tabId) => {
    if (!tabId) return;
    const updateList = (list) => (list || []).map(t => t.id === tabId ? { ...t, hasNavigatedToDocument: true } : t);
    set(state => {
      const updatedCustom = {};
      Object.entries(state.customSpaceTabs || {}).forEach(([sId, tList]) => {
        updatedCustom[sId] = updateList(tList);
      });
      return {
        privateTabs: updateList(state.privateTabs),
        workTabs: updateList(state.workTabs),
        ghostTabs: updateList(state.ghostTabs),
        torTabs: updateList(state.torTabs || []),
        customSpaceTabs: updatedCustom
      };
    });
  },

  closeDownloadTabIfOrphaned: (downloadData) => {
    if (!downloadData) return;
    const { url, urlChain, webContentsId, canGoBack } = downloadData;
    const { privateTabs, workTabs, ghostTabs, torTabs, customSpaceTabs, handleCloseTab } = get();

    const allSpaces = [
        { type: 'personal', list: privateTabs },
        { type: 'work', list: workTabs },
        { type: 'ghost', list: ghostTabs },
        { type: 'tor', list: torTabs || [] },
        ...Object.entries(customSpaceTabs || {}).map(([sId, sList]) => ({ type: sId, list: sList || [] }))
    ];

    const targetUrls = new Set();
    const normalizeUrl = (u) => {
        if (!u || typeof u !== 'string') return '';
        try {
            const parsed = new URL(u);
            return (parsed.origin + parsed.pathname).toLowerCase().replace(/\/$/, '');
        } catch (_) {
            return u.split('?')[0].split('#')[0].toLowerCase().trim().replace(/\/$/, '');
        }
    };

    if (url) {
        targetUrls.add(url.toLowerCase().trim());
        const norm = normalizeUrl(url);
        if (norm) targetUrls.add(norm);
    }
    if (Array.isArray(urlChain)) {
        for (const u of urlChain) {
            if (u && typeof u === 'string') {
                targetUrls.add(u.toLowerCase().trim());
                const norm = normalizeUrl(u);
                if (norm) targetUrls.add(norm);
            }
        }
    }

    for (const { type, list } of allSpaces) {
        for (const tab of list) {
            if (!tab || tab.isPinned || tab.isClosing) continue;

            const tabUrl = (tab.url || '').toLowerCase().trim();
            const tabNorm = normalizeUrl(tab.url);

            const tabMatchesUrl = (tabUrl && targetUrls.has(tabUrl)) || 
                (tabNorm && targetUrls.has(tabNorm)) || 
                (Array.isArray(urlChain) && urlChain.some(u => {
                    if (!u || !tab.url) return false;
                    const cleanU = u.trim().toLowerCase();
                    return tabUrl === cleanU || tabUrl.startsWith(cleanU) || cleanU.startsWith(tabUrl);
                }));

            const tabMatchesWc = Boolean(webContentsId && tab.webContentsId && tab.webContentsId === webContentsId);

            if (tabMatchesWc || tabMatchesUrl) {
                // Determine if this tab is an orphaned tab opened purely for this download
                // A tab is an orphaned download tab ONLY if:
                // 1) It was explicitly designated as a download tab (tab.isDownloadTab), OR
                // 2) It never navigated to a document (!tab.hasNavigatedToDocument && !canGoBack) AND was opened by a new window / blank popup.
                const isExplicitDownloadTab = Boolean(tab.isDownloadTab);
                const isBlankOrNeverNavigated = !tab.hasNavigatedToDocument && !canGoBack;
                const isOrphaned = isExplicitDownloadTab || (isBlankOrNeverNavigated && (tab.isOpenedByNewWindow || !tab.url || tab.url === 'about:blank'));

                if (isOrphaned) {
                    if (typeof window !== 'undefined' && window.__qbrowseDebugLogs) {
                        console.log(`[TabStore] Automatically closing orphaned download tab ${tab.id} (${tab.title || tab.url})`);
                    }
                    
                    // Mark as orphaned download so it won't be pushed into recentlyClosedTabs
                    tab.isOrphanedDownload = true;

                    // If this tab was active, restore focus to opener tab or fallback tab
                    if (tab.active && tab.openerTabId) {
                        const openerStillExists = list.some(t => t.id === tab.openerTabId && !t.isClosing);
                        if (openerStillExists) {
                            get().setActiveTab(tab.openerTabId);
                        }
                    }

                    // Gracefully close the orphaned tab
                    handleCloseTab(tab.id);
                    return;
                }
            }
        }
    }
  },

  suspendTab: (tabId, silent = false) => {
      const { privateTabs, setPrivateTabs, workTabs, setWorkTabs, ghostTabs, setGhostTabs, torTabs, setTorTabs, customSpaceTabs, pinnedTabs } = get();
      const uiState = useUIStore.getState();
      const splitRightTabId = uiState.isSplitView ? uiState.splitRightTabId : null;
      const updateList = (list, setList) => {
          if ((list || []).some(t => t.id === tabId)) {
              const tab = list.find(t => t.id === tabId);
              // Never suspend active tabs across ANY space or active split pane
              const isActiveTab = tab.active || (splitRightTabId && tab.id === splitRightTabId);
              if (isActiveTab) {
                  if (!silent) useUIStore.getState().showToast(t('stores.tab.cannotSuspendActive', 'Cannot suspend active tab'));
                  return true;
              }
              const now = Date.now();
              const lastActive = tab.lastActiveAt || tab.createdAt || 0;
              // If silent background suspend, protect tabs inactive for less than 15 minutes
              if (silent && (now - lastActive < 15 * 60 * 1000)) {
                  return true;
              }
              const isAudioGrace = tab.lastAudibleAt && (now - tab.lastAudibleAt < 5 * 60 * 1000);
              if (tab.isAudible || tab.hasAudio || tab.isAudioPlaying || tab.mediaPlaying || isAudioGrace) {
                  if (!silent) useUIStore.getState().showToast(t('stores.tab.cannotSuspendAudio', 'Cannot suspend tab playing audio'));
                  return true;
              }
              if (tab.isPinned || tab.pinned || Boolean(tab.pinnedId)) {
                  if (!silent) useUIStore.getState().showToast(t('stores.tab.cannotSuspendPinned', 'Cannot suspend pinned tab'));
                  return true;
              }
              if (tab.isDownloading) {
                  if (!silent) useUIStore.getState().showToast(t('stores.tab.cannotSuspendDownload', 'Cannot suspend tab with active download'));
                  return true;
              }
              setList(list.map(t => t.id === tabId ? stripEphemeralTabMediaFields({ ...t, suspended: true, suspendedAt: now }) : t));
              useUIStore.getState().clearMediaStateForTab?.(tabId);
              if (!silent) useUIStore.getState().showToast(t('stores.tab.suspendedMemory', 'Tab suspended to save memory'));
              return true;
          }
          return false;
      };
      
      for (const [sId, tList] of Object.entries(customSpaceTabs || {})) {
          if (updateList(tList, (tabs) => get().setTabsForSpace(sId, tabs))) return;
      }
      if (updateList(privateTabs, setPrivateTabs)) return;
      if (updateList(workTabs, setWorkTabs)) return;
      if (updateList(ghostTabs, setGhostTabs)) return;
      if (updateList(torTabs, setTorTabs)) return;
  },

  wakeTab: (tabId, silent = false) => {
      const { privateTabs, setPrivateTabs, workTabs, setWorkTabs, ghostTabs, setGhostTabs, torTabs, setTorTabs, customSpaceTabs } = get();
      const updateList = (list, setList) => {
          if ((list || []).some(t => t.id === tabId)) {
              setList(list.map(t => t.id === tabId ? { ...t, suspended: false, lastActiveAt: Date.now() } : t));
              if (!silent) useUIStore.getState().showToast(t('stores.tab.restoredFromSleep', 'Tab restored from sleep'));
              return true;
          }
          return false;
      };
      
      if (updateList(privateTabs, setPrivateTabs)) return;
      if (updateList(workTabs, setWorkTabs)) return;
      if (updateList(ghostTabs, setGhostTabs)) return;
      if (updateList(torTabs, setTorTabs)) return;
      for (const [sId, tList] of Object.entries(customSpaceTabs || {})) {
          if (updateList(tList, (tabs) => get().setTabsForSpace(sId, tabs))) return;
      }
  },

  handleSwitchToTab: (tabId, targetSpace = null) => {
    const { privateTabs, workTabs, ghostTabs, torTabs, customSpaceTabs, activeSpace, setActiveSpace } = get();
    let space = targetSpace || activeSpace;
    let list, setList;
    if (privateTabs.some(t => t.id === tabId)) {
      space = 'personal';
      list = privateTabs;
      setList = get().setPrivateTabs;
    } else if (workTabs.some(t => t.id === tabId)) {
      space = 'work';
      list = workTabs;
      setList = get().setWorkTabs;
    } else if (ghostTabs.some(t => t.id === tabId)) {
      space = 'ghost';
      list = ghostTabs;
      setList = get().setGhostTabs;
    } else if ((torTabs || []).some(t => t.id === tabId)) {
      space = 'tor';
      list = torTabs;
      setList = get().setTorTabs;
    } else {
      const foundEntry = Object.entries(customSpaceTabs || {}).find(([_, tabs]) => (tabs || []).some(t => t.id === tabId));
      if (foundEntry) {
        space = foundEntry[0];
        list = foundEntry[1];
        setList = (tabs) => get().setTabsForSpace(space, tabs);
      } else if (targetSpace) {
        space = targetSpace;
        list = get().getTabsForSpace(targetSpace);
        setList = (tabs) => get().setTabsForSpace(targetSpace, tabs);
      }
    }
    
    if (list && setList) {
      if (activeSpace !== space) {
        setActiveSpace(space);
      }
      const nowTs = Date.now();
      setList(list.map(t => ({
        ...t,
        active: t.id === tabId,
        suspended: t.id === tabId ? false : t.suspended,
        lastActiveAt: (t.id === tabId || t.active) ? nowTs : t.lastActiveAt
      })));
      const target = list.find(t => t.id === tabId);
      if (target) {
        const ui = useUIStore.getState();
        ui.setCurrentUrl(target.url || '');
        ui.setIsReaderAvailable(false);
        if (ui.isFindOpen) {
          ui.setIsFindOpen(false);
        }
        if (ui.isReaderOpen || ui.isReaderClosing) {
          ui.closeReaderMode(true);
        }
      }
    }
  },

  closeTabsBatch: (tabIds) => {
      const ids = (Array.isArray(tabIds) ? tabIds : [tabIds]).filter(Boolean);
      if (ids.length === 0) return 0;
      const idSet = new Set(ids);
      const state = get();
      const validSpaces = ['personal', 'work', 'ghost', 'tor', ...Object.keys(state.customSpaceTabs || {})];
      const updates = {};
      const updatedCustomTabs = { ...(state.customSpaceTabs || {}) };
      const nextOffsets = { ...(state.tabNodeOffsets || {}) };
      const newlyClosedForRestore = [];
      let closedCount = 0;

      const uiStore = useUIStore.getState();
      if (uiStore.isSplitView && uiStore.splitRightTabId && idSet.has(uiStore.splitRightTabId)) {
          uiStore.setSplitRightTabId(null);
          uiStore.toggleSplitView();
      }

      validSpaces.forEach(space => {
          const isBuiltIn = ['personal', 'work', 'ghost', 'tor'].includes(space);
          const listName = space === 'personal' ? 'privateTabs' : (space === 'work' ? 'workTabs' : (space === 'ghost' ? 'ghostTabs' : 'torTabs'));
          const list = isBuiltIn ? (state[listName] || []) : (updatedCustomTabs[space] || []);
          const removed = [];
          const remaining = [];

          list.forEach(t => {
              if (idSet.has(t.id)) {
                  removed.push(t);
              } else {
                  remaining.push(t);
              }
          });

          if (removed.length > 0) {
              closedCount += removed.length;
              removed.forEach(t => {
                  delete nextOffsets[t.id];
                  uiStore.clearMediaStateForTab?.(t.id);
                  if (space !== 'ghost' && space !== 'tor' && t.url && t.url !== 'about:blank' && !t.url.includes('.onion')) {
                      newlyClosedForRestore.push({ url: t.url, title: t.title, space });
                  }
              });

              let finalRemaining;
              if (remaining.length === 0) {
                  const fallback = get().getFallbackTabForSpace(space);
                  finalRemaining = [fallback];
                  if (space === state.activeSpace) {
                      uiStore.setCurrentUrl('');
                  }
              } else {
                  if (!remaining.some(t => t.active)) {
                      const nextActiveIdx = Math.max(0, remaining.length - 1);
                      remaining[nextActiveIdx] = {
                          ...remaining[nextActiveIdx],
                          active: true,
                          suspended: false,
                          lastActiveAt: Date.now()
                      };
                      if (space === state.activeSpace) {
                          uiStore.setCurrentUrl(remaining[nextActiveIdx].url || '');
                          const activatedId = remaining[nextActiveIdx].id;
                          const matchingGroup = (uiStore.parkedSplitGroups || []).find(
                              pg => pg && pg.space === space && getGroupMemberIds(pg).includes(activatedId)
                          );
                          if (matchingGroup) {
                              const memberIds = getGroupMemberIds(matchingGroup);
                              const focusIdx = memberIds.indexOf(activatedId);
                              uiStore.restoreParkedSplitGroup(matchingGroup.id, focusIdx >= 0 ? focusIdx : 0, { instant: true });
                          }
                      }
                  }
                  finalRemaining = remaining;
              }

              if (isBuiltIn) {
                  updates[listName] = finalRemaining;
              } else {
                  updatedCustomTabs[space] = finalRemaining;
                  updates.customSpaceTabs = updatedCustomTabs;
              }
          }
      });

      if (closedCount > 0) {
          updates.tabNodeOffsets = nextOffsets;
          if (newlyClosedForRestore.length > 0) {
              updates.recentlyClosedTabs = [
                  ...(state.recentlyClosedTabs || []).slice(-19),
                  ...newlyClosedForRestore
              ].slice(-20);
          }
          set(updates);
          get().saveSession();
      }
      return closedCount;
  },

  closeTabById: (tabId) => {
      const { privateTabs, workTabs, ghostTabs, torTabs, customSpaceTabs, handleCloseTab, activeSpace } = get();
      let targetSpace = activeSpace;
      if (privateTabs.some(t => t.id === tabId)) {
        targetSpace = 'personal';
      } else if (workTabs.some(t => t.id === tabId)) {
        targetSpace = 'work';
      } else if (ghostTabs.some(t => t.id === tabId)) {
        targetSpace = 'ghost';
      } else if ((torTabs || []).some(t => t.id === tabId)) {
        targetSpace = 'tor';
      } else {
        const found = Object.entries(customSpaceTabs || {}).find(([_, list]) => (list || []).some(t => t.id === tabId));
        if (found) {
          targetSpace = found[0];
        }
      }

      if (activeSpace === targetSpace) {
          handleCloseTab(tabId);
      } else {
          get().closeTabsBatch([tabId]);
      }
  },

  recentlyClosedTabs: [],
  restoreRecentlyClosedTab: () => {
    const { recentlyClosedTabs, activeSpace, handleNewTab, setActiveSpace } = get();
    if (!recentlyClosedTabs || recentlyClosedTabs.length === 0) {
      useUIStore.getState().showToast(t('stores.tab.noRecentlyClosed', 'No recently closed tabs to restore'));
      return;
    }
    const recent = recentlyClosedTabs[recentlyClosedTabs.length - 1];
    set({ recentlyClosedTabs: recentlyClosedTabs.slice(0, -1) });
    if (recent.space && recent.space !== activeSpace) {
      setActiveSpace(recent.space);
    }
    handleNewTab(recent.url);
    const label = recent.title || recent.url;
    useUIStore.getState().showToast(t('stores.tab.restoredRecentTab', { title: label }, `Restored tab: ${label}`));
  },

  navigateTabBack: (tabId) => {
    const list = get().getActiveList();
    const setList = get().getActiveSetList();
    const tab = list.find(t => t.id === tabId);
    
    if (tab && tab.history && tab.historyIndex > 0) {
        const newIdx = tab.historyIndex - 1;
        const newUrl = tab.history[newIdx];
        setList(list.map(t => t.id === tabId ? { ...t, url: newUrl, historyIndex: newIdx } : t));
        useUIStore.getState().setCurrentUrl(newUrl);
        return newUrl;
    }
    return null;
  },

  navigateTabForward: (tabId) => {
    const list = get().getActiveList();
    const setList = get().getActiveSetList();
    const tab = list.find(t => t.id === tabId);
    
    if (tab && tab.history && tab.historyIndex < tab.history.length - 1) {
        const newIdx = tab.historyIndex + 1;
        const newUrl = tab.history[newIdx];
        setList(list.map(t => t.id === tabId ? { ...t, url: newUrl, historyIndex: newIdx } : t));
        useUIStore.getState().setCurrentUrl(newUrl);
        return newUrl;
    }
    return null;
  },

  handleCloseTab: (id) => {
    // Dismiss hover preview immediately so tooltips never get stuck
    useUIStore.getState().setHoverPreview(null);

    const list = get().getActiveList();
    const setList = get().getActiveSetList();
    const currentSpace = get().activeSpace;
    const defaultTitle = currentSpace === 'ghost'
      ? t('stores.tab.newIncognitoTab', 'New Incognito Tab')
      : (currentSpace === 'tor' ? t('stores.tab.newTorTab', 'New Tor Tab') : t('stores.tab.newTab', 'New Tab'));
    
    const tabToClose = list.find(t => t.id === id);
    if (!tabToClose || tabToClose.isClosing) return;

    // Prune closed tab from multi-selection
    if ((get().selectedTabIds || []).includes(id) || get().lastSelectedTabId === id) {
        set((state) => pruneTabSelection(state.selectedTabIds, state.lastSelectedTabId, id));
    }

    // Alive tabs are those not currently in closing animation
    const aliveTabs = list.filter(t => !t.isClosing);
    const isLastAliveTab = aliveTabs.length <= 1 && aliveTabs.some(t => t.id === id);

    // If the closed tab is active (or last tab remaining), discard find in page and reader mode
    const uiStore = useUIStore.getState();
    uiStore.clearSplitTabFromPanes?.(id);
    if (tabToClose.active || isLastAliveTab) {
        if (uiStore.isFindOpen) {
            uiStore.setIsFindOpen(false);
        }
        uiStore.setIsReaderAvailable(false);
        if (uiStore.isReaderOpen || uiStore.isReaderClosing) {
            uiStore.closeReaderMode(true);
        }
    }

    // Track in recently closed tabs for Cmd+Shift+T restore (Strict privacy: never for ghost, tor, or .onion, nor download tabs)
    if (!tabToClose.isOrphanedDownload && !tabToClose.isDownloadTab && tabToClose.url && tabToClose.url !== 'about:blank' && currentSpace !== 'ghost' && currentSpace !== 'tor' && !tabToClose.url.includes('.onion')) {
        set(state => ({
            recentlyClosedTabs: [
                ...(state.recentlyClosedTabs || []).slice(-19),
                { url: tabToClose.url, title: tabToClose.title, space: currentSpace }
            ]
        }));
    }

    // Reset split view if the closing tab was in split view
    const { splitRightTabId, setSplitRightTabId, isSplitView, toggleSplitView } = useUIStore.getState();
    if (isSplitView && splitRightTabId === id) {
        setSplitRightTabId(null);
        toggleSplitView();
    }

    // CASE 1: THIS IS THE LAST ALIVE TAB IN THE SPACE
    if (isLastAliveTab) {
        const isTabEmpty = !tabToClose.url || 
            tabToClose.url === '' || 
            tabToClose.url === 'about:blank' || 
            tabToClose.url.startsWith('about:') || 
            tabToClose.url.startsWith('qbrowse://newtab');

        // If this tab was already an empty New Tab on Zen Dashboard, closing it checks if window should close (same as Ctrl+W)
        if (isTabEmpty) {
            const shouldCloseWindowOnEmpty = uiStore.settings?.closeWindowOnLastTab !== false;

            const isTabWithContent = (tab) => {
                if (!tab || tab.isClosing) return false;
                const url = typeof tab.url === 'string' ? tab.url.trim() : '';
                if (!url || url === 'about:blank' || url.startsWith('about:') || url.startsWith('qbrowse://newtab')) {
                    return false;
                }
                return true;
            };

            const pinnedTabs = get().pinnedTabs || [];
            const isAnyPinnedTabOpen = (tabs, pins) => {
                if (!Array.isArray(pins) || pins.length === 0 || !Array.isArray(tabs) || tabs.length === 0) return false;
                return tabs.some(t => isTabWithContent(t) && pins.some(p => isTabForPin(t, p)));
            };

            const isAnyRegularTabOpen = (tabs, pins) => {
                if (!Array.isArray(tabs) || tabs.length === 0) return false;
                return tabs.some(t => isTabWithContent(t) && !(Array.isArray(pins) && pins.some(p => isTabForPin(t, p))));
            };

            const allTabs = [
                ...(get().privateTabs || []),
                ...(get().workTabs || []),
                ...(get().ghostTabs || []),
                ...(get().torTabs || [])
            ];

            const hasRegularTabOpen = isAnyRegularTabOpen(allTabs, pinnedTabs);
            const hasPinnedTabOpen = isAnyPinnedTabOpen(allTabs, pinnedTabs);
            const hasMultipleTabs = aliveTabs.length > 1;

            if (shouldCloseWindowOnEmpty && !hasRegularTabOpen && !hasPinnedTabOpen && !hasMultipleTabs) {
                if (window.electronAPI && typeof window.electronAPI.close === 'function') {
                    window.electronAPI.close();
                } else if (window.electronAPI && typeof window.electronAPI.closeCurrentWindow === 'function') {
                    window.electronAPI.closeCurrentWindow();
                } else {
                    window.close();
                }
                return;
            }

            uiStore.setCurrentUrl('');
            return;
        }

        // Seamlessly reset this tab to a fresh New Tab (Zen Dashboard), detaching any pinnedId
        setList(list.map(t => {
            if (t.id === id) {
                return stripEphemeralTabMediaFields({
                    ...t,
                    pinnedId: null,
                    url: '',
                    title: defaultTitle,
                    active: true,
                    thumbnail: null,
                    isClosing: false,
                    lastActiveAt: Date.now(),
                    suspended: false
                });
            }
            return t;
        }));

        const ui = useUIStore.getState();
        ui.clearMediaStateForTab?.(id);
        ui.setCurrentUrl('');
        ui.setIsReaderAvailable(false);
        if (ui.isFindOpen) ui.setIsFindOpen(false);
        if (ui.isReaderOpen || ui.isReaderClosing) ui.closeReaderMode(true);

        if (currentSpace === 'ghost' && window.electronAPI && window.electronAPI.clearGhostSession) {
            window.electronAPI.clearGhostSession().catch(() => {});
        }
        if (currentSpace === 'tor' && window.electronAPI && window.electronAPI.clearTorSession) {
            window.electronAPI.clearTorSession().catch(() => {});
        }
        return;
    }

    // CASE 2: THERE ARE OTHER ALIVE TABS REMAINING
    let nextActiveId = null;
    let nextUrl = '';

    if (tabToClose.active) {
        const remainingAlive = aliveTabs.filter(t => t.id !== id);
        if (remainingAlive.length > 0) {
            let targetTab = null;
            if (tabToClose.pinnedId) {
                const normalTabs = remainingAlive.filter(t => !t.pinnedId).sort((a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0));
                targetTab = normalTabs[0] || remainingAlive[0];
            } else {
                const closedIdxInAlive = aliveTabs.findIndex(t => t.id === id);
                const targetIdx = Math.max(0, closedIdxInAlive > 0 ? closedIdxInAlive - 1 : 0);
                targetTab = remainingAlive[Math.min(targetIdx, remainingAlive.length - 1)];
            }
            if (targetTab) {
                nextActiveId = targetTab.id;
                nextUrl = targetTab.url || '';
            }
        }
    }

    // Set closing flag; if it was active, seamlessly transfer active to next tab right away
    useUIStore.getState().clearMediaStateForTab?.(id);
    setList(list.map(t => {
        if (t.id === id) {
            return stripEphemeralTabMediaFields({ ...t, isClosing: true, thumbnail: null, active: false });
        }
        if (nextActiveId && t.id === nextActiveId) {
            return { ...t, active: true, suspended: false, lastActiveAt: Date.now() };
        }
        return t;
    }));

    if (nextActiveId) {
        const ui = useUIStore.getState();
        ui.setCurrentUrl(nextUrl);
        ui.setIsReaderAvailable(false);
        const matchingGroup = (ui.parkedSplitGroups || []).find(
            pg => pg && pg.space === currentSpace && getGroupMemberIds(pg).includes(nextActiveId)
        );
        if (matchingGroup) {
            const memberIds = getGroupMemberIds(matchingGroup);
            const focusIdx = memberIds.indexOf(nextActiveId);
            ui.restoreParkedSplitGroup(matchingGroup.id, focusIdx >= 0 ? focusIdx : 0, { instant: true });
        }
    }

    // Remove the tab after its exit animation finishes (250ms)
    setTimeout(() => {
        const currentList = get().getActiveList();
        let newList = currentList.filter(t => t.id !== id);
        
        // Guarantee at least one alive tab exists in the space
        const aliveInNew = newList.filter(t => !t.isClosing);
        if (aliveInNew.length === 0) {
            newList = [{
                id: `t-${Date.now()}`,
                title: defaultTitle,
                url: '',
                active: true,
                folderId: null,
                lastActiveAt: Date.now(),
                suspended: false,
                isClosing: false
            }];
            const ui = useUIStore.getState();
            ui.setCurrentUrl('');
            ui.setIsReaderAvailable(false);
        } else {
            // Guarantee at least one tab is active
            const hasActive = newList.some(t => t.active && !t.isClosing);
            if (!hasActive) {
                const firstAlive = aliveInNew[0];
                newList = newList.map(t => ({
                    ...t,
                    active: t.id === firstAlive.id
                }));
                const ui = useUIStore.getState();
                ui.setCurrentUrl(firstAlive.url || '');
                ui.setIsReaderAvailable(false);
                const matchingGroup = (ui.parkedSplitGroups || []).find(
                    pg => pg && pg.space === currentSpace && getGroupMemberIds(pg).includes(firstAlive.id)
                );
                if (matchingGroup) {
                    const memberIds = getGroupMemberIds(matchingGroup);
                    const focusIdx = memberIds.indexOf(firstAlive.id);
                    ui.restoreParkedSplitGroup(matchingGroup.id, focusIdx >= 0 ? focusIdx : 0, { instant: true });
                }
            }
        }
        
        setList(newList);
    }, 250);
  },

  duplicateTab: (tabId, spaceType) => {
    const space = spaceType || get().activeSpace || 'personal';
    const list = get().getTabsForSpace(space);
    const setList = (tabs) => get().setTabsForSpace(space, tabs);

    const sourceIdx = list.findIndex(t => t.id === tabId);
    if (sourceIdx === -1) return;
    const sourceTab = list[sourceIdx];

    const newTabId = `t-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const clonedTab = stripEphemeralTabMediaFields({
      ...sourceTab,
      id: newTabId,
      title: sourceTab.title || t('stores.tab.newTab', 'New Tab'),
      url: sourceTab.url || '',
      active: true,
      lastActiveAt: Date.now(),
      suspended: false,
      isClosing: false
    });

    const nextList = list.map(t => ({ ...t, active: false }));
    nextList.splice(sourceIdx + 1, 0, clonedTab);
    setList(nextList);

    const ui = useUIStore.getState();
    ui.setCurrentUrl(clonedTab.url);
    ui.showToast(t('stores.tab.duplicatedTab', { title: clonedTab.title }, `Duplicated "${clonedTab.title}"`));
    return newTabId;
  },

  closeOtherTabs: (tabId, spaceType) => {
    const space = spaceType || get().activeSpace || 'personal';
    const list = get().getTabsForSpace(space);
    const setList = (tabs) => get().setTabsForSpace(space, tabs);

    const targetTab = list.find(t => t.id === tabId);
    if (!targetTab) return;

    // Track closed tabs in recentlyClosedTabs (Strict privacy: never for ghost or tor)
    if (space !== 'ghost' && space !== 'tor') {
      const closed = list.filter(t => t.id !== tabId && t.url && t.url !== 'about:blank' && !t.url.includes('.onion'));
      if (closed.length > 0) {
        set(state => ({
          recentlyClosedTabs: [
            ...(state.recentlyClosedTabs || []).slice(-15),
            ...closed.map(t => ({ url: t.url, title: t.title, space }))
          ]
        }));
      }
    }

    const ui = useUIStore.getState();
    list.forEach(t => {
      if (t && t.id !== tabId) ui.clearMediaStateForTab?.(t.id);
    });

    const nextList = [{ ...targetTab, active: true, suspended: false, lastActiveAt: Date.now() }];
    setList(nextList);

    ui.setCurrentUrl(targetTab.url || '');
    ui.showToast(t('stores.tab.closedOtherTabs', 'Closed other tabs'));
  },

  closeTabsBelow: (tabId, spaceType) => {
    const space = spaceType || get().activeSpace || 'personal';
    const list = get().getTabsForSpace(space);
    const setList = (tabs) => get().setTabsForSpace(space, tabs);

    const targetIdx = list.findIndex(t => t.id === tabId);
    if (targetIdx === -1 || targetIdx === list.length - 1) return;

    const remaining = list.slice(0, targetIdx + 1);
    const closedBelow = list.slice(targetIdx + 1);
    closedBelow.forEach(t => {
      if (t?.id) useUIStore.getState().clearMediaStateForTab?.(t.id);
    });
    if (space !== 'ghost' && space !== 'tor') {
      const closed = closedBelow.filter(t => t.url && t.url !== 'about:blank' && !t.url.includes('.onion'));
      if (closed.length > 0) {
        set(state => ({
          recentlyClosedTabs: [
            ...(state.recentlyClosedTabs || []).slice(-15),
            ...closed.map(t => ({ url: t.url, title: t.title, space }))
          ]
        }));
      }
    }

    const hasActive = remaining.some(t => t.active);
    if (!hasActive && remaining.length > 0) {
      remaining[targetIdx].active = true;
      useUIStore.getState().setCurrentUrl(remaining[targetIdx].url || '');
    }

    setList(remaining);
    useUIStore.getState().showToast(t('stores.tab.closedTabsBelow', 'Closed tabs below'));
  },

  moveTabToSpace: (tabId, sourceSpace, targetSpace) => {
    if (!tabId || !targetSpace) return;

    const state = get();
    let resolvedSourceSpace = null;
    let tabToMove = null;

    // Check sourceSpace first if provided
    if (sourceSpace) {
      const list = get().getTabsForSpace(sourceSpace);
      const found = list.find(t => t && t.id === tabId);
      if (found) {
        resolvedSourceSpace = sourceSpace;
        tabToMove = found;
      }
    }

    // If not found in sourceSpace (or if sourceSpace was not passed), search across all spaces
    if (!tabToMove) {
      const allSpaces = ['personal', 'work', 'ghost', 'tor', ...Object.keys(state.customSpaceTabs || {})];
      for (const sp of allSpaces) {
        const list = get().getTabsForSpace(sp);
        const found = list.find(t => t && t.id === tabId);
        if (found) {
          resolvedSourceSpace = sp;
          tabToMove = found;
          break;
        }
      }
    }

    if (!tabToMove || !resolvedSourceSpace || resolvedSourceSpace === targetSpace) return;

    const srcList = get().getTabsForSpace(resolvedSourceSpace);
    const dstList = get().getTabsForSpace(targetSpace);

    // Remove tabToMove from resolvedSourceSpace's list
    let nextSrc = srcList.filter(t => t && t.id !== tabId);
    if (nextSrc.length === 0) {
      nextSrc = [get().getFallbackTabForSpace(resolvedSourceSpace)];
    } else if (!nextSrc.some(t => t && t.active)) {
      nextSrc = nextSrc.map((t, idx) => idx === 0 ? { ...t, active: true } : t);
    }

    // Add movedTab to targetSpace's list (marking existing tabs in targetSpace as active: false)
    const movedTab = { ...tabToMove, folderId: null, active: true, lastActiveAt: Date.now() };
    const nextDst = [...dstList.map(t => ({ ...t, active: false })), movedTab];

    get().setTabsForSpace(resolvedSourceSpace, nextSrc);
    get().setTabsForSpace(targetSpace, nextDst);

    // Clear any tabNodeOffsets for tabId so the Spatial Tab Map stays in sync
    const currentOffsets = state.tabNodeOffsets || {};
    if (tabId in currentOffsets) {
      const nextOffsets = { ...currentOffsets };
      delete nextOffsets[tabId];
      set({ tabNodeOffsets: nextOffsets });
    }

    // Switch active space to target
    get().setActiveSpace(targetSpace);

    const ui = useUIStore.getState();
    ui.setCurrentUrl(movedTab.url || '');
    get().saveSession();

    const customSp = (ui.settings?.customSpaces || []).find(s => s.id === targetSpace);
    const spaceLabel = targetSpace === 'personal'
      ? t('stores.sync.spacePersonal', 'Personal')
      : targetSpace === 'work'
        ? t('stores.sync.spaceWork', 'Work')
        : targetSpace === 'tor'
          ? t('stores.tab.spaceTor', 'Tor')
          : targetSpace === 'ghost'
            ? t('stores.tab.spaceGhost', 'Ghost')
            : (customSp?.name || (targetSpace.charAt(0).toUpperCase() + targetSpace.slice(1)));
    const titleLabel = tabToMove.title || t('stores.tab.tabDefault', 'Tab');
    ui.showToast(t('stores.tab.movedToSpace', { title: titleLabel, space: spaceLabel }, `Moved "${titleLabel}" to ${spaceLabel} space`));
  },

  saveSession: () => {
    try {
      const profileId = (typeof window !== 'undefined' && window.__profileStore?.getState()?.activeProfileId) || 
        (() => { try { return localStorage.getItem('qbrowse_active_profile_id') || 'default'; } catch (_) { return 'default'; } })();
      get().serializeCurrentProfileTabs(profileId);
    } catch (_) {}
    if (typeof window !== 'undefined' && window.__syncStore) {
      window.__syncStore.getState().triggerDebouncedSync?.(25000);
    }
  },

  moveTabsToZone: (tabIds, targetSpace, targetFolderId = null) => {
    const ids = (Array.isArray(tabIds) ? tabIds : [tabIds]).filter(Boolean);
    if (ids.length === 0) return;
    const validSpaces = ['personal', 'work', 'ghost', 'tor'];
    if (!validSpaces.includes(targetSpace)) return;

    const state = get();
    const idSet = new Set(ids);

    // Verify at least one tab exists across spaces
    let totalFound = 0;
    validSpaces.forEach(sp => {
      const listName = sp === 'personal' ? 'privateTabs' : (sp === 'work' ? 'workTabs' : (sp === 'ghost' ? 'ghostTabs' : 'torTabs'));
      const list = state[listName] || [];
      list.forEach(t => {
        if (idSet.has(t.id)) totalFound++;
      });
    });

    if (totalFound === 0) return;

    const updates = {};
    const movedFromOtherSpaces = [];

    // Process source spaces that are NOT targetSpace
    validSpaces.forEach(sp => {
      if (sp === targetSpace) return;
      const listName = sp === 'personal' ? 'privateTabs' : (sp === 'work' ? 'workTabs' : (sp === 'ghost' ? 'ghostTabs' : 'torTabs'));
      const currentList = state[listName] || [];
      const removedTabs = [];
      const remainingTabs = [];

      currentList.forEach(t => {
        if (idSet.has(t.id)) {
          removedTabs.push(t);
        } else {
          remainingTabs.push(t);
        }
      });

      if (removedTabs.length > 0) {
        movedFromOtherSpaces.push(...removedTabs);
        if (remainingTabs.length === 0) {
          const fallback = get().getFallbackTabForSpace(sp);
          updates[listName] = [fallback];
          if (sp === state.activeSpace) {
            useUIStore.getState().setCurrentUrl('');
          }
        } else {
          const wasActiveMoved = removedTabs.some(t => t.active);
          if (wasActiveMoved && !remainingTabs.some(t => t.active)) {
            const lastIdx = remainingTabs.length - 1;
            remainingTabs[lastIdx] = {
              ...remainingTabs[lastIdx],
              active: true
            };
            if (sp === state.activeSpace) {
              useUIStore.getState().setCurrentUrl(remainingTabs[lastIdx].url || '');
            }
          }
          updates[listName] = remainingTabs;
        }
      }
    });

    // Process targetSpace
    const targetListName = targetSpace === 'personal' ? 'privateTabs' : (targetSpace === 'work' ? 'workTabs' : (targetSpace === 'ghost' ? 'ghostTabs' : 'torTabs'));
    const targetList = state[targetListName] || [];

    // Tabs already in targetSpace: simply update folderId in place
    let updatedTargetList = targetList.map(t => {
      if (idSet.has(t.id)) {
        return {
          ...t,
          folderId: targetFolderId
        };
      }
      return t;
    });

    // Tabs moving in from different spaces: append with folderId and active: false (unless targetSpace had no active tab)
    if (movedFromOtherSpaces.length > 0) {
      let targetHasActive = updatedTargetList.some(t => t.active);
      const tabsToAppend = movedFromOtherSpaces.map((tab, idx) => {
        let makeActive = false;
        if (!targetHasActive && idx === 0) {
          makeActive = true;
          targetHasActive = true;
        }
        return {
          ...tab,
          folderId: targetFolderId,
          active: makeActive,
          lastActiveAt: Date.now()
        };
      });
      updatedTargetList = [...updatedTargetList, ...tabsToAppend];
    }

    updates[targetListName] = updatedTargetList;

    // Clear tabNodeOffsets for moved tabIds so they snap cleanly into their new zone/folder
    const currentOffsets = state.tabNodeOffsets || {};
    let offsetsChanged = false;
    const nextOffsets = { ...currentOffsets };
    ids.forEach(id => {
      if (id in nextOffsets) {
        delete nextOffsets[id];
        offsetsChanged = true;
      }
    });
    if (offsetsChanged) {
      updates.tabNodeOffsets = nextOffsets;
    }

    set(updates);
    get().saveSession();
  },

  mergeTabsIntoNewFolder: (sourceTabIds, targetTabId, targetSpace = null, customName = null) => {
    const sourceArr = Array.isArray(sourceTabIds) ? sourceTabIds : [sourceTabIds];
    const combinedIds = [...new Set([targetTabId, ...sourceArr].filter(Boolean))];
    if (combinedIds.length === 0) return null;

    const state = get();
    const validSpaces = ['personal', 'work', 'ghost', 'tor'];
    let destSpace = targetSpace;
    if (!destSpace || !validSpaces.includes(destSpace)) {
      if (state.privateTabs.some(t => t.id === targetTabId)) destSpace = 'personal';
      else if (state.workTabs.some(t => t.id === targetTabId)) destSpace = 'work';
      else if (state.ghostTabs.some(t => t.id === targetTabId)) destSpace = 'ghost';
      else if ((state.torTabs || []).some(t => t.id === targetTabId)) destSpace = 'tor';
      else {
        for (const sp of validSpaces) {
          const listName = sp === 'personal' ? 'privateTabs' : (sp === 'work' ? 'workTabs' : (sp === 'ghost' ? 'ghostTabs' : 'torTabs'));
          if ((state[listName] || []).some(t => combinedIds.includes(t.id))) {
            destSpace = sp;
            break;
          }
        }
      }
    }
    if (!destSpace || !validSpaces.includes(destSpace)) {
      destSpace = state.activeSpace || 'personal';
    }

    // Determine smart folder name
    let folderName = (typeof customName === 'string' && customName.trim()) ? customName.trim() : null;

    if (!folderName) {
      const allTabs = [
        ...state.privateTabs,
        ...state.workTabs,
        ...state.ghostTabs,
        ...(state.torTabs || [])
      ];
      const targetTab = allTabs.find(t => t.id === targetTabId);
      const candidateTabs = targetTab 
        ? [targetTab, ...allTabs.filter(t => t.id !== targetTabId && combinedIds.includes(t.id))]
        : allTabs.filter(t => combinedIds.includes(t.id));

      const brandMap = {
        'github': 'GitHub',
        'youtube': 'YouTube',
        'google': 'Google',
        'reddit': 'Reddit',
        'twitter': 'Twitter',
        'x': 'X',
        'wikipedia': 'Wikipedia',
        'linkedin': 'LinkedIn',
        'facebook': 'Facebook',
        'instagram': 'Instagram',
        'netflix': 'Netflix',
        'amazon': 'Amazon',
        'gemini': 'Gemini',
        'chatgpt': 'ChatGPT'
      };

      for (const tab of candidateTabs) {
        if (!tab || !tab.url) continue;
        try {
          let u = tab.url.trim();
          if (!u.includes('://')) u = 'https://' + u;
          const parsed = new URL(u);
          if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            const hostname = parsed.hostname.toLowerCase().replace(/^www\./i, '');
            if (hostname) {
              const base = hostname.split('.')[0];
              if (brandMap[base]) {
                folderName = brandMap[base];
              } else {
                folderName = base.charAt(0).toUpperCase() + base.slice(1);
              }
              break;
            }
          }
        } catch (_) {}
      }

      if (!folderName) {
        folderName = 'Tab Group';
      }
    }

    const newFolder = {
      id: uuidv4(),
      name: folderName,
      spaceType: destSpace,
      isOpen: true
    };

    set(s => ({ folders: [...(s.folders || []), newFolder] }));

    // Move tabs into destSpace with folderId: newFolder.id
    get().moveTabsToZone(combinedIds, destSpace, newFolder.id);
    get().saveSession();

    return newFolder;
  },

  autoClusterByDomain: (targetSpace = null) => {
    const validSpaces = ['personal', 'work', 'ghost', 'tor'];
    const spacesToScan = targetSpace && validSpaces.includes(targetSpace) ? [targetSpace] : validSpaces;

    const state = get();
    let clusteredTabCount = 0;
    let createdFolderCount = 0;

    let currentFolders = [...(state.folders || [])];
    const nextOffsets = { ...(state.tabNodeOffsets || {}) };
    const updates = {};

    const getCleanHostname = (url) => {
      if (!url || typeof url !== 'string') return null;
      try {
        let u = url.trim();
        if (!u.includes('://')) u = 'https://' + u;
        const parsed = new URL(u);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
        return parsed.hostname.toLowerCase().replace(/^www\./i, '');
      } catch (_) {
        return null;
      }
    };

    spacesToScan.forEach(space => {
      const listName = space === 'personal' ? 'privateTabs' : (space === 'work' ? 'workTabs' : (space === 'ghost' ? 'ghostTabs' : 'torTabs'));
      const list = state[listName] || [];

      // Group ungrouped tabs with valid HTTP/HTTPS URLs by normalized hostname
      const domainGroups = new Map();
      list.forEach(tab => {
        if (!tab || tab.folderId) return;
        const hostname = getCleanHostname(tab.url);
        if (!hostname) return;
        if (!domainGroups.has(hostname)) {
          domainGroups.set(hostname, []);
        }
        domainGroups.get(hostname).push(tab);
      });

      const updatedTabsMap = new Map();

      domainGroups.forEach((tabs, hostname) => {
        if (tabs.length < 2) return;

        const baseName = hostname.split('.')[0];
        let matchingFolder = currentFolders.find(f => {
          if (f.spaceType !== space) return false;
          const fn = (f.name || '').toLowerCase().trim();
          return fn === hostname || fn === baseName;
        });

        if (!matchingFolder) {
          matchingFolder = {
            id: uuidv4(),
            name: hostname,
            spaceType: space,
            isOpen: true
          };
          currentFolders.push(matchingFolder);
          createdFolderCount++;
        }

        tabs.forEach(tab => {
          updatedTabsMap.set(tab.id, matchingFolder.id);
          delete nextOffsets[tab.id];
          clusteredTabCount++;
        });
      });

      if (updatedTabsMap.size > 0) {
        updates[listName] = list.map(t => {
          if (updatedTabsMap.has(t.id)) {
            return {
              ...t,
              folderId: updatedTabsMap.get(t.id)
            };
          }
          return t;
        });
      }
    });

    if (createdFolderCount > 0) {
      updates.folders = currentFolders;
    }
    if (clusteredTabCount > 0) {
      updates.tabNodeOffsets = nextOffsets;
    }

    if (Object.keys(updates).length > 0) {
      set(updates);
    }

    get().saveSession();
    return { clusteredTabCount, createdFolderCount };
  },

  closeDuplicateTabs: (targetSpace = null) => {
    const validSpaces = ['personal', 'work', 'ghost', 'tor'];
    const spacesToScan = targetSpace && validSpaces.includes(targetSpace) ? [targetSpace] : validSpaces;

    const state = get();
    let closedCount = 0;
    const updates = {};
    const nextOffsets = { ...(state.tabNodeOffsets || {}) };

    const normalizeUrlForDedup = (url) => {
      if (!url || typeof url !== 'string') return '';
      const trimmed = url.trim();
      if (!trimmed || trimmed === 'about:blank') return '';
      if (trimmed.startsWith('qbrowse://newtab') || trimmed.startsWith('qbrowse://home') || trimmed.startsWith('qbrowse://blank')) {
        return 'qbrowse://newtab';
      }
      try {
        let u = trimmed;
        if (!u.includes('://')) u = 'https://' + u;
        const parsed = new URL(u);
        parsed.hash = '';
        let res = parsed.toString();
        if (res.endsWith('/') && !res.endsWith('://')) {
          res = res.slice(0, -1);
        }
        return res.toLowerCase();
      } catch (_) {
        let res = trimmed.split('#')[0];
        if (res.endsWith('/') && res.length > 1) {
          res = res.slice(0, -1);
        }
        return res.toLowerCase();
      }
    };

    spacesToScan.forEach(space => {
      const listName = space === 'personal' ? 'privateTabs' : (space === 'work' ? 'workTabs' : (space === 'ghost' ? 'ghostTabs' : 'torTabs'));
      const list = state[listName] || [];
      if (list.length <= 1) return;

      const urlGroups = new Map();
      list.forEach(tab => {
        const norm = normalizeUrlForDedup(tab.url);
        if (!urlGroups.has(norm)) {
          urlGroups.set(norm, []);
        }
        urlGroups.get(norm).push(tab);
      });

      const idsToRemove = new Set();

      urlGroups.forEach((groupTabs) => {
        if (groupTabs.length <= 1) return;

        let keepTab = groupTabs.find(t => t.active);
        if (!keepTab) {
          keepTab = groupTabs.reduce((best, cur) => {
            const bestTime = best.lastActiveAt || best.createdAt || 0;
            const curTime = cur.lastActiveAt || cur.createdAt || 0;
            return curTime > bestTime ? cur : best;
          }, groupTabs[0]);
        }

        groupTabs.forEach(t => {
          if (t.id !== keepTab.id) {
            idsToRemove.add(t.id);
          }
        });
      });

      if (idsToRemove.size > 0) {
        let filtered = list.filter(t => !idsToRemove.has(t.id));

        if (filtered.length === 0) {
          filtered = [get().getFallbackTabForSpace(space)];
        } else if (!filtered.some(t => t.active)) {
          filtered[0] = { ...filtered[0], active: true };
        }

        idsToRemove.forEach(id => {
          delete nextOffsets[id];
        });

        closedCount += idsToRemove.size;
        updates[listName] = filtered;
      }
    });

    if (closedCount > 0) {
      updates.tabNodeOffsets = nextOffsets;
      set(updates);
    }

    get().saveSession();
    return closedCount;
  },

  suspendAllInactiveTabs: (targetSpace = null, pinnedDomains = []) => {
    const validSpaces = ['personal', 'work', 'ghost', 'tor'];
    const spacesToScan = targetSpace && validSpaces.includes(targetSpace) ? [targetSpace] : validSpaces;

    const state = get();
    let suspendedCount = 0;
    const updates = {};

    const pinnedHostSet = new Set();
    const addHost = (val) => {
      if (!val) return;
      if (typeof val === 'string') {
        const clean = val.toLowerCase().trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0].split(':')[0];
        if (clean) pinnedHostSet.add(clean);
      } else if (typeof val === 'object' && val !== null) {
        if (val.domain) addHost(val.domain);
        if (val.url) addHost(val.url);
      }
    };

    if (Array.isArray(pinnedDomains)) pinnedDomains.forEach(addHost);
    const storePinnedTabs = state.pinnedTabs || [];
    if (Array.isArray(storePinnedTabs)) storePinnedTabs.forEach(addHost);
    const storePinnedDomains = state.pinnedDomains || [];
    if (Array.isArray(storePinnedDomains)) storePinnedDomains.forEach(addHost);

    const isTabPinned = (tab) => {
      if (!tab || !tab.url) return false;
      let host = '';
      try {
        let u = tab.url.trim();
        if (!u.includes('://')) u = 'https://' + u;
        host = new URL(u).hostname.toLowerCase().replace(/^www\./i, '');
      } catch (_) {
        host = tab.url.toLowerCase().trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0].split(':')[0];
      }
      if (!host) return false;
      for (const p of pinnedHostSet) {
        if (host === p || host.endsWith('.' + p)) return true;
      }
      return false;
    };

    spacesToScan.forEach(space => {
      const listName = space === 'personal' ? 'privateTabs' : (space === 'work' ? 'workTabs' : (space === 'ghost' ? 'ghostTabs' : 'torTabs'));
      const list = state[listName] || [];
      let spaceChanged = false;

      const nextList = list.map(tab => {
        if (!tab) return tab;
        if (tab.active) return tab;
        if (tab.suspended) return tab;
        if (tab.isAudible || tab.isAudioPlaying || tab.hasAudio) return tab;
        if (tab.isDownloading) return tab;
        if (tab.url && tab.url.startsWith('qbrowse://')) return tab;
        if (isTabPinned(tab)) return tab;

        spaceChanged = true;
        suspendedCount++;
        return {
          ...tab,
          suspended: true,
          suspendedAt: Date.now()
        };
      });

      if (spaceChanged) {
        updates[listName] = nextList;
      }
    });

    if (suspendedCount > 0) {
      set(updates);
    }

    return suspendedCount;
  },

  reloadTab: (tabId) => {
    const wv = window.qbrowseWebviews ? window.qbrowseWebviews[tabId] : null;
    if (wv && typeof wv.reload === 'function') {
      try {
        wv.reload();
        useUIStore.getState().showToast(t('stores.tab.reloadingTab', 'Reloading tab...'));
      } catch (_) {}
    }
  },

  addTabToFolder: (folderId, spaceType) => {
    const space = spaceType || get().activeSpace || 'personal';
    if (get().activeSpace !== space) {
      get().setActiveSpace(space);
    }
    const newTab = {
      id: `t-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title: space === 'ghost' ? t('stores.tab.newIncognitoTab', 'New Incognito Tab') : (space === 'tor' ? t('stores.tab.newTorTab', 'New Tor Tab') : t('stores.tab.newTab', 'New Tab')),
      url: '',
      active: true,
      folderId: folderId,
      lastActiveAt: Date.now(),
      suspended: false
    };
    get().addTab(newTab);
    useUIStore.getState().showToast(t('stores.tab.newInFolder', 'New tab created in folder'));
  },

  closeAllTabsInFolder: (folderId, spaceType) => {
    const space = spaceType || get().activeSpace || 'personal';
    const list = space === 'personal' ? get().privateTabs : (space === 'work' ? get().workTabs : (space === 'ghost' ? get().ghostTabs : get().torTabs));
    const setList = space === 'personal' ? get().setPrivateTabs : (space === 'work' ? get().setWorkTabs : (space === 'ghost' ? get().setGhostTabs : get().setTorTabs));

    list.forEach(t => {
      if (t && t.folderId === folderId) {
        useUIStore.getState().clearMediaStateForTab?.(t.id);
      }
    });
    let nextList = list.filter(t => t.folderId !== folderId);
    if (nextList.length === 0) {
      nextList = [{ id: `t-${Date.now()}`, title: space === 'ghost' ? t('stores.tab.newIncognitoTab', 'New Incognito Tab') : (space === 'tor' ? t('stores.tab.newTorTab', 'New Tor Tab') : t('stores.tab.newTab', 'New Tab')), url: '', active: true, folderId: null, lastActiveAt: Date.now(), suspended: false }];
    } else if (!nextList.some(t => t.active)) {
      nextList[0].active = true;
      useUIStore.getState().setCurrentUrl(nextList[0].url || '');
    }
    setList(nextList);
    useUIStore.getState().showToast(t('stores.tab.closedAllInFolder', 'Closed all tabs in folder'));
  },

  setActiveTab: (tabId, spaceType) => {
    const space = spaceType || get().activeSpace || 'personal';
    get().handleSwitchToTab(tabId, space);
  },

  updateTabThumbnail: (tabId, thumbnail) => {
    if (!tabId || !thumbnail) return;
    const updateList = (list) => (list || []).map(t => t.id === tabId ? { ...t, thumbnail } : t);
    set(state => {
      const updatedCustom = {};
      Object.entries(state.customSpaceTabs || {}).forEach(([sId, tList]) => {
        updatedCustom[sId] = updateList(tList);
      });
      return {
        privateTabs: updateList(state.privateTabs),
        workTabs: updateList(state.workTabs),
        ghostTabs: updateList(state.ghostTabs),
        torTabs: updateList(state.torTabs || []),
        customSpaceTabs: updatedCustom
      };
    });
  },

  handleToggleMute: (id, spaceType) => {
    const toggle = (list, setList) => setList((list || []).map(t => t.id === id ? { ...t, isMuted: !t.isMuted } : t));
    const space = spaceType || get().activeSpace || 'personal';
    const list = get().getTabsForSpace(space);
    toggle(list, (tabs) => get().setTabsForSpace(space, tabs));
  },

  selectedTabIds: [],
  lastSelectedTabId: null,

  toggleTabSelection: (tabId, { ctrl = false, shift = false, orderedTabIds = [] } = {}) => {
    set((state) =>
      computeNextTabSelection(state.selectedTabIds, state.lastSelectedTabId, tabId, {
        ctrl,
        shift,
        orderedTabIds,
      })
    );
  },

  clearTabSelection: () => {
    set({ selectedTabIds: [], lastSelectedTabId: null });
  },

  selectAllTabsInSpace: (spaceId) => {
    const targetSpace = spaceId || get().activeSpace || 'personal';
    const tabs = (get().getTabsForSpace(targetSpace) || []).filter((t) => !t.isClosing);
    const ids = tabs.map((t) => t.id);
    set({
      selectedTabIds: ids,
      lastSelectedTabId: ids.length > 0 ? ids[ids.length - 1] : null,
    });
  },

  getSelectedTabUrls: (tabIds) => {
    const state = get();
    const targetIds = Array.isArray(tabIds) ? tabIds : state.selectedTabIds;
    const allTabs = [
      ...(state.privateTabs || []),
      ...(state.workTabs || []),
      ...(state.ghostTabs || []),
      ...(state.torTabs || []),
      ...Object.values(state.customSpaceTabs || {}).flat(),
    ];
    return collectSelectedTabUrls(allTabs, targetIds);
  },

  bulkToggleMuteTabs: (tabIds) => {
    const targetIds = Array.isArray(tabIds) ? tabIds : get().selectedTabIds;
    if (!targetIds || targetIds.length === 0) return;

    const state = get();
    const allTabs = [
      ...(state.privateTabs || []),
      ...(state.workTabs || []),
      ...(state.ghostTabs || []),
      ...(state.torTabs || []),
      ...Object.values(state.customSpaceTabs || {}).flat(),
    ];
    const nextMuted = computeBulkMuteTarget(allTabs, targetIds);
    const idsSet = new Set(targetIds);

    const updateList = (list) => {
      if (!Array.isArray(list) || !list.some((t) => idsSet.has(t.id))) return list;
      return list.map((t) => (idsSet.has(t.id) ? { ...t, isMuted: nextMuted } : t));
    };

    const nextCustom = { ...(state.customSpaceTabs || {}) };
    for (const [spId, spList] of Object.entries(nextCustom)) {
      const updated = updateList(spList);
      if (updated !== spList) nextCustom[spId] = updated;
    }

    set({
      privateTabs: updateList(state.privateTabs),
      workTabs: updateList(state.workTabs),
      ghostTabs: updateList(state.ghostTabs),
      torTabs: updateList(state.torTabs || []),
      customSpaceTabs: nextCustom,
    });
  },

  bulkSuspendTabs: (tabIds) => {
    const targetIds = Array.isArray(tabIds) ? tabIds : get().selectedTabIds;
    if (!targetIds || targetIds.length === 0) return 0;

    const idsSet = new Set(targetIds);
    const state = get();
    const uiState = useUIStore.getState();
    const splitRightTabId = uiState.isSplitView ? uiState.splitRightTabId : null;
    const pinnedTabs = state.pinnedTabs || [];
    const now = Date.now();
    let suspendedCount = 0;

    const isEligible = (tab) => {
      if (!tab || !idsSet.has(tab.id) || tab.suspended || tab.isClosing) return false;
      if (tab.active || (splitRightTabId && tab.id === splitRightTabId)) return false;
      const isAudioGrace = tab.lastAudibleAt && (now - tab.lastAudibleAt < 5 * 60 * 1000);
      if (tab.isAudible || tab.hasAudio || tab.isAudioPlaying || tab.mediaPlaying || isAudioGrace) return false;
      if (tab.isPinned || tab.pinned || Boolean(tab.pinnedId)) return false;
      if (tab.isDownloading) return false;
      return true;
    };

    const updateList = (list) => {
      if (!Array.isArray(list) || !list.some((t) => idsSet.has(t.id))) return list;
      return list.map((t) => {
        if (!isEligible(t)) return t;
        suspendedCount += 1;
        uiState.clearMediaStateForTab?.(t.id);
        return stripEphemeralTabMediaFields({ ...t, suspended: true, suspendedAt: now });
      });
    };

    const nextCustom = { ...(state.customSpaceTabs || {}) };
    for (const [spId, spList] of Object.entries(nextCustom)) {
      const updated = updateList(spList);
      if (updated !== spList) nextCustom[spId] = updated;
    }

    set({
      privateTabs: updateList(state.privateTabs),
      workTabs: updateList(state.workTabs),
      ghostTabs: updateList(state.ghostTabs),
      torTabs: updateList(state.torTabs || []),
      customSpaceTabs: nextCustom,
      selectedTabIds: [],
      lastSelectedTabId: null,
    });

    if (suspendedCount > 0) {
      uiState.showToast(`Suspended ${suspendedCount} tab${suspendedCount === 1 ? '' : 's'}`);
    } else {
      uiState.showToast(t('stores.tab.cannotSuspendActive', 'No eligible tabs to suspend'));
    }
    return suspendedCount;
  },

  bulkCloseTabs: (tabIds) => {
    const targetIds = Array.isArray(tabIds) ? tabIds : get().selectedTabIds;
    const idsSet = new Set((targetIds || []).filter(Boolean));
    if (idsSet.size === 0) {
      set({ selectedTabIds: [], lastSelectedTabId: null });
      return;
    }

    const uiStore = useUIStore.getState();
    uiStore.setHoverPreview(null);

    const list = get().getActiveList() || [];
    const setList = get().getActiveSetList();
    const currentSpace = get().activeSpace;
    const defaultTitle = currentSpace === 'ghost'
      ? t('stores.tab.newIncognitoTab', 'New Incognito Tab')
      : (currentSpace === 'tor' ? t('stores.tab.newTorTab', 'New Tor Tab') : t('stores.tab.newTab', 'New Tab'));

    const closingTabs = list.filter((t) => idsSet.has(t.id) && !t.isClosing);
    if (closingTabs.length === 0) {
      set({ selectedTabIds: [], lastSelectedTabId: null });
      return;
    }

    const { splitRightTabId, setSplitRightTabId, isSplitView, toggleSplitView } = uiStore;
    if (isSplitView && splitRightTabId && idsSet.has(splitRightTabId)) {
      setSplitRightTabId(null);
      toggleSplitView();
    }

    const recentlyClosedAdditions = [];
    for (const tabToClose of closingTabs) {
      uiStore.clearMediaStateForTab?.(tabToClose.id);
      if (
        !tabToClose.isOrphanedDownload &&
        !tabToClose.isDownloadTab &&
        tabToClose.url &&
        tabToClose.url !== 'about:blank' &&
        currentSpace !== 'ghost' &&
        currentSpace !== 'tor' &&
        !tabToClose.url.includes('.onion')
      ) {
        recentlyClosedAdditions.push({ url: tabToClose.url, title: tabToClose.title, space: currentSpace });
      }
    }

    const remaining = list.filter((t) => !idsSet.has(t.id) && !t.isClosing);
    if (remaining.length === 0) {
      const fallbackTab = {
        ...getFallbackTabForSpace(currentSpace),
        title: defaultTitle,
      };
      setList([fallbackTab]);
      uiStore.setCurrentUrl('');
      uiStore.setIsReaderAvailable(false);
      if (uiStore.isFindOpen) uiStore.setIsFindOpen(false);
      if (uiStore.isReaderOpen || uiStore.isReaderClosing) uiStore.closeReaderMode(true);
    } else {
      let nextList = remaining;
      const activeRemaining = remaining.find((t) => t.active);
      if (!activeRemaining) {
        const firstAlive = remaining[0];
        nextList = remaining.map((t) => ({
          ...t,
          active: t.id === firstAlive.id,
          suspended: t.id === firstAlive.id ? false : t.suspended,
          lastActiveAt: t.id === firstAlive.id ? Date.now() : t.lastActiveAt,
        }));
        uiStore.setCurrentUrl(firstAlive.url || '');
        uiStore.setIsReaderAvailable(false);
        if (uiStore.isFindOpen) uiStore.setIsFindOpen(false);
        if (uiStore.isReaderOpen || uiStore.isReaderClosing) uiStore.closeReaderMode(true);
      }
      setList(nextList);
    }

    set((state) => ({
      selectedTabIds: [],
      lastSelectedTabId: null,
      recentlyClosedTabs: recentlyClosedAdditions.length > 0
        ? [...(state.recentlyClosedTabs || []), ...recentlyClosedAdditions].slice(-20)
        : state.recentlyClosedTabs,
    }));
  },

  handlePinTab: (tab) => {
    if (!tab.url || tab.url === 'about:blank') return;
    const { activeSpace } = get();
    const cleanDomain = tab.url.trim().replace(/^https?:\/\//i, '').split('/')[0];
    const spacePins = get().getPinnedTabsForSpace(activeSpace);
    const existingPin = spacePins.find(p => _getPinDomain(p) === cleanDomain.toLowerCase().replace(/^www\./, ''));
    let pinToUse = existingPin;

    if (!pinToUse) {
      pinToUse = {
        id: `p-${tab.id}-${Date.now()}`,
        title: tab.title || cleanDomain,
        domain: cleanDomain,
        url: tab.url.trim(),
        spaceId: activeSpace
      };
      if (activeSpace === 'ghost' || activeSpace === 'tor') {
        set(state => ({
          ephemeralPinnedTabs: {
            ...state.ephemeralPinnedTabs,
            [activeSpace]: [...(state.ephemeralPinnedTabs?.[activeSpace] || []), pinToUse]
          }
        }));
      } else {
        const nextPins = [...(get().pinnedTabs || []), pinToUse];
        get().setPinnedTabs(nextPins);
      }
    }

    // Keep the live tab alive and bind it to the pin via pinnedId
    get().setTabsForSpace(activeSpace, (tabs) => (tabs || []).map(t => t.id === tab.id ? { ...t, pinnedId: pinToUse.id } : t));
    useUIStore.getState().showToast(t('stores.tab.pinnedTab', { title: pinToUse.title }, `Pinned: ${pinToUse.title}`));
  },

  handleDragStart: (e, tab, spaceType) => {
    if (e && e.dataTransfer) {
      e.dataTransfer.effectAllowed = "move";
      const payload = {
        tab: { ...tab },
        spaceType,
        sourceWindowId: window.__qbrowseWindowId || null
      };
      e.dataTransfer.setData('application/qbrowse-tab', JSON.stringify(payload));
      e.dataTransfer.setData('text/plain', tab.url || tab.title || tab.id);
      e.dataTransfer.setData('text/uri-list', tab.url || '');
    }
    setTimeout(() => {
      get().setDraggedItem({ tab, spaceType });
    }, 0);
  },

  handleDrop: (e, targetTab, spaceType) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const dropPos = get().dragOverPosition;
    get().setDragOverItem(null);

    // Cross-window tab transfer detection
    let crossPayload = null;
    if (e && e.dataTransfer) {
      try {
        const raw = e.dataTransfer.getData('application/qbrowse-tab');
        if (raw) crossPayload = JSON.parse(raw);
      } catch (_) {}
    }

    const draggedItem = get().draggedItem;

    if (crossPayload && (!draggedItem || (crossPayload.sourceWindowId && crossPayload.sourceWindowId !== window.__qbrowseWindowId))) {
      get().setDraggedItem(null);
      const incomingTab = stripEphemeralTabMediaFields({ 
        ...crossPayload.tab,
        id: `tab_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        active: true,
        lastActiveAt: Date.now()
      });
      const targetSpace = spaceType || get().activeSpace || 'personal';
      const list = get().getTabsForSpace(targetSpace) || [];
      const setList = (tabs) => get().setTabsForSpace(targetSpace, tabs);

      const deactivatedList = list.map(t => ({ ...t, active: false }));
      let targetIdx = deactivatedList.findIndex(t => t.id === targetTab?.id);
      if (targetIdx === -1) {
        deactivatedList.push(incomingTab);
      } else {
        if (dropPos === 'after') targetIdx += 1;
        deactivatedList.splice(targetIdx, 0, incomingTab);
      }
      setList(deactivatedList);
      if (get().activeSpace !== targetSpace) {
        get().setActiveSpace(targetSpace);
      }
      useUIStore.getState().setCurrentUrl(incomingTab.url || '');

      if (crossPayload.sourceWindowId && window.electronAPI?.tabTransferred) {
        window.electronAPI.tabTransferred({
          sourceWindowId: crossPayload.sourceWindowId,
          tabId: crossPayload.tab.id
        });
      }
      const movedTitle = incomingTab.title || t('stores.tab.tabDefault', 'Tab');
      useUIStore.getState().showToast(t('stores.tab.movedToWindow', { title: movedTitle }, `Moved "${movedTitle}" to this window`));
      return;
    }

    if (!draggedItem || !targetTab || draggedItem.tab.id === targetTab.id) {
      get().setDraggedItem(null);
      return;
    }
    if (draggedItem.spaceType !== spaceType) {
      useUIStore.getState().showToast(t('stores.tab.onlySameSpaceMove', 'You can only move tabs within the same space'));
      get().setDraggedItem(null);
      return;
    }
    const list = get().getTabsForSpace(spaceType);
    const setList = (tabs) => get().setTabsForSpace(spaceType, tabs);
    const draggedIdx = list.findIndex(t => t.id === draggedItem.tab.id);
    const originalTargetIdx = list.findIndex(t => t.id === targetTab.id);
    if (draggedIdx === -1 || originalTargetIdx === -1) {
      get().setDraggedItem(null);
      return;
    }
    const newList = [...list];

    // Remove dragged item
    const [removed] = newList.splice(draggedIdx, 1);
    removed.folderId = targetTab.folderId;

    // Find target index in NEW list
    let targetIdx = newList.findIndex(t => t.id === targetTab.id);

    // Place before or after targetTab matching the visual drop indicator
    if (dropPos === 'after' || (!dropPos && draggedIdx < originalTargetIdx)) {
      targetIdx += 1;
    }

    newList.splice(targetIdx, 0, removed);
    setList(newList);
    get().setDraggedItem(null);
  },

  handleDropFolder: (e, spaceType, targetFolderId) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    get().setDragOverItem(null);

    let crossPayload = null;
    if (e && e.dataTransfer) {
      try {
        const raw = e.dataTransfer.getData('application/qbrowse-tab');
        if (raw) crossPayload = JSON.parse(raw);
      } catch (_) {}
    }

    const draggedItem = get().draggedItem;

    if (crossPayload && (!draggedItem || (crossPayload.sourceWindowId && crossPayload.sourceWindowId !== window.__qbrowseWindowId))) {
      get().setDraggedItem(null);
      const incomingTab = stripEphemeralTabMediaFields({ 
        ...crossPayload.tab,
        id: `tab_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        active: true,
        folderId: targetFolderId,
        lastActiveAt: Date.now()
      });
      const targetSpace = spaceType || get().activeSpace || 'personal';
      const list = get().getTabsForSpace(targetSpace) || [];
      const setList = (tabs) => get().setTabsForSpace(targetSpace, tabs);

      const deactivatedList = list.map(t => ({ ...t, active: false }));
      deactivatedList.push(incomingTab);
      setList(deactivatedList);
      if (get().activeSpace !== targetSpace) {
        get().setActiveSpace(targetSpace);
      }
      useUIStore.getState().setCurrentUrl(incomingTab.url || '');

      if (crossPayload.sourceWindowId && window.electronAPI?.tabTransferred) {
        window.electronAPI.tabTransferred({
          sourceWindowId: crossPayload.sourceWindowId,
          tabId: crossPayload.tab.id
        });
      }
      const movedFolderTitle = incomingTab.title || t('stores.tab.tabDefault', 'Tab');
      useUIStore.getState().showToast(t('stores.tab.movedToFolder', { title: movedFolderTitle }, `Moved "${movedFolderTitle}" to folder`));
      return;
    }

    if (!draggedItem || draggedItem.spaceType !== spaceType) return;
    
    const list = get().getTabsForSpace(spaceType);
    const setList = (tabs) => get().setTabsForSpace(spaceType, tabs);
    
    const newList = [...list];
    const draggedTab = newList.find(t => t.id === draggedItem.tab.id);
    if (draggedTab) {
        draggedTab.folderId = targetFolderId;
        const draggedIdx = newList.findIndex(t => t.id === draggedItem.tab.id);
        const [removed] = newList.splice(draggedIdx, 1);
        newList.push(removed);
    }
    setList(newList);
    get().setDraggedItem(null);
  },

  handleDropRoot: (e, spaceType) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    get().setDragOverItem(null);

    let crossPayload = null;
    if (e && e.dataTransfer) {
      try {
        const raw = e.dataTransfer.getData('application/qbrowse-tab');
        if (raw) crossPayload = JSON.parse(raw);
      } catch (_) {}
    }

    const draggedItem = get().draggedItem;

    if (crossPayload && (!draggedItem || (crossPayload.sourceWindowId && crossPayload.sourceWindowId !== window.__qbrowseWindowId))) {
      get().setDraggedItem(null);
      const incomingTab = stripEphemeralTabMediaFields({ 
        ...crossPayload.tab,
        id: `tab_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        active: true,
        folderId: null,
        lastActiveAt: Date.now()
      });
      const targetSpace = spaceType || get().activeSpace || 'personal';
      const list = get().getTabsForSpace(targetSpace) || [];
      const setList = (tabs) => get().setTabsForSpace(targetSpace, tabs);

      const deactivatedList = list.map(t => ({ ...t, active: false }));
      deactivatedList.push(incomingTab);
      setList(deactivatedList);
      if (get().activeSpace !== targetSpace) {
        get().setActiveSpace(targetSpace);
      }
      useUIStore.getState().setCurrentUrl(incomingTab.url || '');

      if (crossPayload.sourceWindowId && window.electronAPI?.tabTransferred) {
        window.electronAPI.tabTransferred({
          sourceWindowId: crossPayload.sourceWindowId,
          tabId: crossPayload.tab.id
        });
      }
      const movedTitle = incomingTab.title || t('stores.tab.tabDefault', 'Tab');
      useUIStore.getState().showToast(t('stores.tab.movedToWindow', { title: movedTitle }, `Moved "${movedTitle}" to this window`));
      return;
    }

    if (!draggedItem || draggedItem.spaceType !== spaceType) return;

    const list = get().getTabsForSpace(spaceType);
    const setList = (tabs) => get().setTabsForSpace(spaceType, tabs);
    
    const newList = [...list];
    const draggedIdx = newList.findIndex(t => t.id === draggedItem.tab.id);
    if (draggedIdx !== -1) {
        const [removed] = newList.splice(draggedIdx, 1);
        removed.folderId = null;
        newList.push(removed);
        setList(newList);
    }
    get().setDraggedItem(null);
  },

  removeTabById: (tabId) => {
    if (!tabId) return;
    const allSpaces = ['personal', 'work', 'ghost', 'tor', ...(useUIStore.getState().customSpaces || []).map(s => s.id)];
    for (const space of allSpaces) {
      const tabs = get().getTabsForSpace(space);
      if (!tabs) continue;
      const targetIdx = tabs.findIndex(t => t.id === tabId);
      if (targetIdx !== -1) {
        useUIStore.getState().clearMediaStateForTab?.(tabId);
        const wasActive = tabs[targetIdx]?.active;
        const newTabs = tabs.filter(t => t.id !== tabId);
        if (wasActive && newTabs.length > 0) {
          const nextActiveIdx = Math.min(targetIdx, newTabs.length - 1);
          newTabs[nextActiveIdx].active = true;
          if (space === get().activeSpace) {
            useUIStore.getState().setCurrentUrl(newTabs[nextActiveIdx].url || '');
          }
        } else if (newTabs.length === 0) {
          const freshTitle = space === 'ghost'
            ? t('stores.tab.newIncognitoTab', 'New Incognito Tab')
            : (space === 'tor' ? t('stores.tab.newTorTab', 'New Tor Tab') : t('stores.tab.newTab', 'New Tab'));
          const freshTab = {
            id: `tab_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            url: '',
            title: freshTitle,
            active: true,
            lastActiveAt: Date.now()
          };
          newTabs.push(freshTab);
          if (space === get().activeSpace) {
            useUIStore.getState().setCurrentUrl('');
          }
        }
        get().setTabsForSpace(space, newTabs);
        break;
      }
    }
  },

  handleGoHome: () => {
    const activeSpace = get().activeSpace;
    const homeTitle = activeSpace === 'ghost'
      ? t('stores.tab.newIncognitoTab', 'New Incognito Tab')
      : (activeSpace === 'tor' ? t('stores.tab.newTorTab', 'New Tor Tab') : t('stores.tab.newTab', 'New Tab'));
    const updateTab = (list, setList) => setList(list.map(t => {
      if (!t.active) return t;
      useUIStore.getState().clearMediaStateForTab?.(t.id);
      return stripEphemeralTabMediaFields({ ...t, url: '', title: homeTitle, lastActiveAt: Date.now(), suspended: false });
    }));
    if (activeSpace === 'personal') updateTab(get().privateTabs, get().setPrivateTabs);
    else if (activeSpace === 'work') updateTab(get().workTabs, get().setWorkTabs);
    else if (activeSpace === 'ghost') updateTab(get().ghostTabs, get().setGhostTabs);
    else if (activeSpace === 'tor') updateTab(get().torTabs, get().setTorTabs);
    else updateTab(get().getTabsForSpace(activeSpace), (tabs) => get().setTabsForSpace(activeSpace, tabs));

    useUIStore.getState().setCurrentUrl('');
    useUIStore.getState().setIsFullscreen(false);
  },

  updateTabActivity: (tabId) => {
    const now = Date.now();
    const update = (list) => (list || []).map(t => t.id === tabId ? { ...t, lastActiveAt: now, suspended: false } : t);
    get().setPrivateTabs(update(get().privateTabs));
    get().setWorkTabs(update(get().workTabs));
    get().setGhostTabs(update(get().ghostTabs));
    get().setTorTabs(update(get().torTabs));
    set(state => {
      const updatedCustom = {};
      Object.entries(state.customSpaceTabs || {}).forEach(([sId, tList]) => {
        updatedCustom[sId] = update(tList);
      });
      return { customSpaceTabs: updatedCustom };
    });
  },

  updateTabAudible: (tabId, isAudible) => {
    if (!tabId) return;
    const nextAudible = Boolean(isAudible);
    const now = Date.now();
    const updateListIfMatch = (list) => {
      if (!Array.isArray(list)) return null;
      const idx = list.findIndex(t => t && t.id === tabId);
      if (idx === -1) return null;
      const prev = list[idx];
      if (Boolean(prev.isAudible) === nextAudible && Boolean(prev.isAudioPlaying) === nextAudible) {
        return null;
      }
      const next = [...list];
      const tabUpdates = {
        ...prev,
        isAudioPlaying: nextAudible,
        isAudible: nextAudible
      };
      if (nextAudible || prev.isAudible || prev.isAudioPlaying) {
        tabUpdates.lastAudibleAt = now;
      }
      next[idx] = tabUpdates;
      return next;
    };

    set(state => {
      const nextPrivate = updateListIfMatch(state.privateTabs);
      if (nextPrivate) return { privateTabs: nextPrivate };
      const nextWork = updateListIfMatch(state.workTabs);
      if (nextWork) return { workTabs: nextWork };
      const nextGhost = updateListIfMatch(state.ghostTabs);
      if (nextGhost) return { ghostTabs: nextGhost };
      const nextTor = updateListIfMatch(state.torTabs);
      if (nextTor) return { torTabs: nextTor };

      for (const [sId, tList] of Object.entries(state.customSpaceTabs || {})) {
        const nextCustomList = updateListIfMatch(tList);
        if (nextCustomList) {
          return {
            customSpaceTabs: {
              ...state.customSpaceTabs,
              [sId]: nextCustomList
            }
          };
        }
      }
      return state;
    });
  },

  updateTabTitle: (tabId, title) => {
    if (!tabId || !title) return;
    const current = get().privateTabs.find(t => t.id === tabId) ||
                    get().workTabs.find(t => t.id === tabId) ||
                    get().ghostTabs.find(t => t.id === tabId) ||
                    get().torTabs.find(t => t.id === tabId) ||
                    Object.values(get().customSpaceTabs || {}).flat().find(t => t.id === tabId);
    if (current && current.title === title) return;
    const update = (list) => (list || []).map(t => t.id === tabId ? { ...t, title } : t);
    get().setPrivateTabs(update(get().privateTabs));
    get().setWorkTabs(update(get().workTabs));
    get().setGhostTabs(update(get().ghostTabs));
    get().setTorTabs(update(get().torTabs));
    set(state => {
      const updatedCustom = {};
      Object.entries(state.customSpaceTabs || {}).forEach(([sId, tList]) => {
        updatedCustom[sId] = update(tList);
      });
      return { customSpaceTabs: updatedCustom };
    });
  },

  updateTabState: (tabId, updates) => {
    if (!tabId || !updates) return;
    const update = (list) => (list || []).map(t => t.id === tabId ? { ...t, ...updates } : t);
    get().setPrivateTabs(update(get().privateTabs));
    get().setWorkTabs(update(get().workTabs));
    get().setGhostTabs(update(get().ghostTabs));
    get().setTorTabs(update(get().torTabs));
    set(state => {
      const updatedCustom = {};
      Object.entries(state.customSpaceTabs || {}).forEach(([sId, tList]) => {
        updatedCustom[sId] = update(tList);
      });
      return { customSpaceTabs: updatedCustom };
    });
  },

  handleNavigateTab: (tabId, url, title, options = {}) => {
    let targetUrl = url || '';
    if (targetUrl && window.electronAPI?.isAppProtocol?.(targetUrl)) {
      window.electronAPI.openAppProtocol(targetUrl);
      return;
    }
    if (targetUrl && !targetUrl.includes('://') && !targetUrl.startsWith('about:')) {
      targetUrl = `https://${targetUrl}`;
    }

    const isBlank = !targetUrl || targetUrl === 'about:blank' || targetUrl.startsWith('qbrowse://newtab') || targetUrl.startsWith('qbrowse://home') || targetUrl.startsWith('qbrowse://blank');
    if (!isBlank && !options.allowExternal && /^https?:\/\//i.test(targetUrl)) {
      const targetTab = get().getActiveList?.().find(t => t.id === tabId);
      if (targetTab?.pinnedId) {
        const pin = get().getPinById?.(targetTab.pinnedId, get().activeSpace);
        if (pin && !isUrlAllowedInPin(targetUrl, pin)) {
          get().handleNewTab(targetUrl, true);
          return;
        }
      }
    }
    const cleanUrl = isBlank ? '' : targetUrl;
    const cleanTitle = isBlank 
      ? (get().activeSpace === 'ghost' ? 'New Incognito Tab' : 'New Tab')
      : (title || getHelpLegalPageTitle(targetUrl) || (targetUrl === 'qbrowse://flags' ? 'QBrowse Flags' : (targetUrl.toLowerCase().startsWith('qbrowse://ghost') ? 'Ghost Hop' : targetUrl)));

    const update = (list) => (list || []).map(t => {
      if (t.id !== tabId) return t;
      const isChangingPage = isBlank || (t.url || '') !== cleanUrl;
      const updated = {
        ...t,
        url: cleanUrl,
        title: cleanTitle,
        suspended: false,
        lastActiveAt: Date.now()
      };
      if (isChangingPage) {
        useUIStore.getState().clearMediaStateForTab?.(tabId);
        return stripEphemeralTabMediaFields(updated);
      }
      return updated;
    });

    get().setPrivateTabs(update(get().privateTabs));
    get().setWorkTabs(update(get().workTabs));
    get().setGhostTabs(update(get().ghostTabs));
    get().setTorTabs(update(get().torTabs));
    set(state => {
      const updatedCustom = {};
      Object.entries(state.customSpaceTabs || {}).forEach(([sId, tList]) => {
        updatedCustom[sId] = update(tList);
      });
      return { customSpaceTabs: updatedCustom };
    });

    const activeTab = get().getActiveTab();
    if (activeTab && activeTab.id === tabId) {
      useUIStore.getState().setCurrentUrl(cleanUrl);
    }

    // Directly command the underlying Electron <webview> if available in DOM
    if (typeof window !== 'undefined' && targetUrl && !targetUrl.startsWith('file://')) {
      if (targetUrl.startsWith('qbrowse://')) {
        if (targetUrl.startsWith('qbrowse://ai')) {
          const actualLoadUrl = targetUrl.replace('qbrowse://ai', 'http://127.0.0.1:8080');
          const wv = window.qbrowseWebviews?.[tabId] || document.getElementById(`webview-${tabId}`);
          if (wv && typeof wv.loadURL === 'function') {
            try {
              wv.loadURL(actualLoadUrl).catch(() => {});
            } catch (_) {}
          }
        }
        return;
      }
      // If targetUrl is an unencrypted HTTP URL (and not local or onion), do not blindly load before security confirmation
      const isHttp = targetUrl.startsWith('http://') && !targetUrl.includes('localhost') && !targetUrl.includes('127.0.0.1') && !targetUrl.includes('.onion');
      let isBypassed = false;
      if (isHttp) {
        try {
          const parsed = new URL(targetUrl);
          isBypassed = get().isHostInsecureBypassed(parsed.hostname);
        } catch (_) {}
      }
      if (isHttp && !isBypassed) {
        return; // WebViewContainer will display the HTTP Security Warning interstitial!
      }
      const wv = window.qbrowseWebviews?.[tabId] || document.getElementById(`webview-${tabId}`);
      if (wv && typeof wv.loadURL === 'function') {
        try {
          wv.loadURL(targetUrl).catch(() => {});
        } catch (_) {}
      }
    }
  },

  openLocalFiles: (fileUrls) => {
    if (!Array.isArray(fileUrls) || fileUrls.length === 0) return;
    const activeTab = get().getActiveTab();
    const isBlank = !activeTab?.url || activeTab.url === 'about:blank' || activeTab.url.startsWith('qbrowse://newtab') || activeTab.url.startsWith('qbrowse://home') || activeTab.url.startsWith('qbrowse://blank');
    
    fileUrls.forEach((url, idx) => {
      const title = extractLocalFileName(url);

      if (idx === 0 && isBlank && activeTab) {
        get().handleNavigateTab(activeTab.id, url, title);
      } else {
        get().handleNewTab(url, idx === 0, { title });
      }
    });
  },

  updateTabNavState: (tabId, canGoBack, canGoForward) => {
    const update = (list) => (list || []).map(t => t.id === tabId ? { ...t, canGoBack: !!canGoBack, canGoForward: !!canGoForward } : t);
    get().setPrivateTabs(update(get().privateTabs));
    get().setWorkTabs(update(get().workTabs));
    get().setGhostTabs(update(get().ghostTabs));
    get().setTorTabs(update(get().torTabs));
    set(state => {
      const updatedCustom = {};
      Object.entries(state.customSpaceTabs || {}).forEach(([sId, tList]) => {
        updatedCustom[sId] = update(tList);
      });
      return { customSpaceTabs: updatedCustom };
    });
  },

  clearPersistedProfileTabs: (profileId) => {
    if (!profileId) return;
    try {
      localStorage.removeItem(`qbrowse_tabs_${profileId}_personal`);
      localStorage.removeItem(`qbrowse_tabs_${profileId}_work`);
      localStorage.removeItem(`qbrowse_tabs_${profileId}_ghost`);
      localStorage.removeItem(`qbrowse_tabs_${profileId}_tor`);
      localStorage.removeItem(`qbrowse_folders_${profileId}`);
      localStorage.removeItem(`qbrowse_active_space_${profileId}`);
      localStorage.removeItem(`qbrowse_split_state_${profileId}`);
      const customSpaces = useUIStore.getState().settings?.customSpaces || [];
      customSpaces.forEach(s => {
        if (s?.id) localStorage.removeItem(`qbrowse_tabs_${profileId}_${s.id}`);
      });
    } catch (_) {}
  },

  serializeCurrentProfileTabs: (profileId) => {
    if (!profileId) return;
    const { privateTabs, workTabs, pinnedTabs, folders, customSpaceTabs, activeSpace } = get();
    const uiSettings = useUIStore.getState().settings || {};
    const shouldPersistTabs = uiSettings.restoreTabsOnStartup !== false && !uiSettings.clearOnExit;
    try {
      localStorage.setItem(`qbrowse_pins_${profileId}`, JSON.stringify(pinnedTabs));
      localStorage.setItem('qbrowse_pinned_tabs', JSON.stringify(pinnedTabs));
      // STRICT PRIVACY: Never persist ghost or tor tabs locally under any circumstances
      localStorage.removeItem(`qbrowse_tabs_${profileId}_ghost`);
      localStorage.removeItem(`qbrowse_tabs_${profileId}_tor`);

      if (!shouldPersistTabs) {
        get().clearPersistedProfileTabs(profileId);
        return;
      }

      const cleanList = (list) => (Array.isArray(list) ? list : [])
        .filter(t => t && !t.isClosing)
        .map(t => stripEphemeralTabMediaFields({ ...t, isLoading: false, isClosing: false }, { omitKeys: true }));

      localStorage.setItem(`qbrowse_tabs_${profileId}_personal`, JSON.stringify(cleanList(privateTabs)));
      localStorage.setItem(`qbrowse_tabs_${profileId}_work`, JSON.stringify(cleanList(workTabs)));

      const customSpaces = uiSettings.customSpaces || [];
      customSpaces.forEach(s => {
        if (!s || !s.id || s.id === 'personal' || s.id === 'work' || s.id === 'ghost' || s.id === 'tor') return;
        localStorage.setItem(`qbrowse_tabs_${profileId}_${s.id}`, JSON.stringify(cleanList(customSpaceTabs?.[s.id] || [])));
      });

      localStorage.setItem(`qbrowse_folders_${profileId}`, JSON.stringify(folders || []));
      if (activeSpace && activeSpace !== 'ghost' && activeSpace !== 'tor') {
        localStorage.setItem(`qbrowse_active_space_${profileId}`, activeSpace);
      }

      // Persist active or parked Split View state (strictly excluding Ghost/Tor)
      try {
        const ui = useUIStore.getState();
        const isNormalSpace = activeSpace && activeSpace !== 'ghost' && activeSpace !== 'tor';
        const hasActiveSecondary = isNormalSpace && ui.isSplitView && (ui.splitPaneTabIds || []).some(Boolean);
        const validParkedGroups = (ui.parkedSplitGroups || []).filter(
          pg => pg && pg.space && pg.space !== 'ghost' && pg.space !== 'tor'
        );
        localStorage.setItem(`qbrowse_split_state_${profileId}`, JSON.stringify({
          isSplitView: Boolean(hasActiveSecondary),
          activeSplitGroupId: hasActiveSecondary ? (ui.activeSplitGroupId || null) : null,
          activeSplitGroupName: hasActiveSecondary ? (ui.activeSplitGroupName || '') : '',
          splitSpace: hasActiveSecondary ? activeSpace : null,
          splitOrientation: ui.splitOrientation || 'horizontal',
          splitRatio: ui.splitRatio || 50,
          splitRatioY: ui.splitRatioY || 50,
          splitPaneTabIds: hasActiveSecondary ? (ui.splitPaneTabIds || [null, null, null]) : [null, null, null],
          parkedSplitGroups: validParkedGroups
        }));
      } catch (_) {}
    } catch(e) {}
  },

  loadProfileTabs: (profileId) => {
    if (!profileId) return;
    try {
      // Purge any accidental legacy ghost or tor persisted tabs
      try {
        localStorage.removeItem(`qbrowse_tabs_${profileId}_ghost`);
        localStorage.removeItem(`qbrowse_tabs_${profileId}_tor`);
      } catch (_) {}

      const uiSettings = useUIStore.getState().settings || {};
      const shouldRestore = uiSettings.restoreTabsOnStartup !== false && !uiSettings.clearOnExit;
      if (!shouldRestore) {
        get().clearPersistedProfileTabs(profileId);
      }

      const storedPersonal = shouldRestore ? localStorage.getItem(`qbrowse_tabs_${profileId}_personal`) : null;
      const storedWork = shouldRestore ? localStorage.getItem(`qbrowse_tabs_${profileId}_work`) : null;
      const storedPins = localStorage.getItem(`qbrowse_pins_${profileId}`) || localStorage.getItem('qbrowse_pinned_tabs');
      const storedFolders = shouldRestore ? localStorage.getItem(`qbrowse_folders_${profileId}`) : null;
      const storedActiveSpace = shouldRestore ? localStorage.getItem(`qbrowse_active_space_${profileId}`) : null;

      const defaultPersonal = [{ id: `t1-${profileId}`, title: t('stores.tab.newTab', 'New Tab'), url: '', active: true, folderId: null, lastActiveAt: Date.now(), suspended: false }];
      const defaultWork = [{ id: `w1-${profileId}`, title: t('stores.tab.newTab', 'New Tab'), url: '', active: true, folderId: null, lastActiveAt: Date.now(), suspended: false }];
      const defaultGhost = [{ id: `g1-${profileId}`, title: t('stores.tab.newIncognitoTab', 'New Incognito Tab'), url: '', active: true, folderId: null, lastActiveAt: Date.now(), suspended: false }];
      const defaultTor = [{ id: `t1-${profileId}`, title: t('stores.tab.newTorTab', 'New Tor Tab'), url: '', active: true, folderId: null, lastActiveAt: Date.now(), suspended: false }];

      const sanitizeTabList = (rawJson, fallbackList) => {
        if (!rawJson) return fallbackList;
        try {
          const parsed = JSON.parse(rawJson);
          if (!Array.isArray(parsed)) return fallbackList;
          const valid = parsed
            .filter(t => t && typeof t === 'object' && !t.isClosing)
            .map(t => stripEphemeralTabMediaFields({ ...t, isLoading: false, isClosing: false }));
          if (valid.length === 0) return fallbackList;
          const hasActive = valid.some(t => t.active);
          if (!hasActive) valid[0].active = true;
          return valid;
        } catch (_) {
          return fallbackList;
        }
      };

      const pTabs = sanitizeTabList(storedPersonal, defaultPersonal);
      const wTabs = sanitizeTabList(storedWork, defaultWork);

      const customSpaces = uiSettings.customSpaces || [];
      const loadedCustomSpaceTabs = {};
      customSpaces.forEach(s => {
        if (!s || !s.id || s.id === 'personal' || s.id === 'work' || s.id === 'ghost' || s.id === 'tor') return;
        const fallbackCustom = [{
          id: `t-${s.id}-${Date.now()}`,
          title: t('stores.tab.newTab', 'New Tab'),
          url: '',
          active: true,
          folderId: null,
          lastActiveAt: Date.now(),
          suspended: false
        }];
        const storedCustom = shouldRestore ? localStorage.getItem(`qbrowse_tabs_${profileId}_${s.id}`) : null;
        loadedCustomSpaceTabs[s.id] = sanitizeTabList(storedCustom, fallbackCustom);
      });

      let pins = null;
      if (storedPins) {
        try {
          const parsed = JSON.parse(storedPins);
          if (Array.isArray(parsed)) pins = parsed;
        } catch (_) {}
      }
      if (!pins) {
        pins = [
          { id: 'pin-1', title: 'GitHub', domain: 'github.com' },
          { id: 'pin-2', title: 'YouTube', domain: 'youtube.com' },
          { id: 'pin-3', title: 'Gemini', domain: 'gemini.google.com' }
        ];
      }
      pins = migrateLegacyPins(pins);
      let folders = [];
      if (storedFolders) {
        try {
          const parsed = JSON.parse(storedFolders);
          if (Array.isArray(parsed)) folders = parsed;
        } catch (_) {}
      }

      const validSpaceIds = ['personal', 'work', ...customSpaces.map(s => s?.id).filter(Boolean)];
      const restoredSpace = (storedActiveSpace && validSpaceIds.includes(storedActiveSpace)) ? storedActiveSpace : 'personal';

      set({
        privateTabs: pTabs,
        workTabs: wTabs,
        ghostTabs: defaultGhost,
        torTabs: defaultTor,
        customSpaceTabs: loadedCustomSpaceTabs,
        pinnedTabs: pins,
        pinnedDomains: pins.map(p => p.domain).filter(Boolean),
        folders: folders,
        activeSpace: restoredSpace
      });

      const spaceList = restoredSpace === 'personal' ? pTabs : (restoredSpace === 'work' ? wTabs : (loadedCustomSpaceTabs[restoredSpace] || pTabs));
      const activeTab = spaceList.find(t => t.active) || spaceList[0];
      const uiStore = useUIStore.getState();
      uiStore.resetAllMediaState?.();
      uiStore.setCurrentUrl(activeTab ? (activeTab.url || '') : '');

      // Restore persisted Split View & Parked Split Groups for this profile
      try {
        const rawSplit = shouldRestore ? localStorage.getItem(`qbrowse_split_state_${profileId}`) : null;
        const parsedSplit = rawSplit ? JSON.parse(rawSplit) : null;
        const getListBySpace = (spId) => spId === 'personal' ? pTabs : (spId === 'work' ? wTabs : (loadedCustomSpaceTabs[spId] || []));
        const validOrient = ['horizontal', 'vertical', 'quad'].includes(parsedSplit?.splitOrientation)
          ? parsedSplit.splitOrientation
          : (uiStore.splitOrientation || 'horizontal');

        const rawParkedList = Array.isArray(parsedSplit?.parkedSplitGroups)
          ? parsedSplit.parkedSplitGroups
          : (parsedSplit?.parkedSplitGroup ? [parsedSplit.parkedSplitGroup] : []);

        let activeExcludeIds = [];
        let activeSplitState = {
          isSplitView: false,
          activeSplitGroupId: null,
          activeSplitGroupName: '',
          splitPaneTabIds: [null, null, null],
          splitRightTabId: null
        };

        if (parsedSplit?.isSplitView && parsedSplit.splitSpace && parsedSplit.splitSpace !== 'ghost' && parsedSplit.splitSpace !== 'tor') {
          const spList = getListBySpace(parsedSplit.splitSpace);
          const validIds = new Set(spList.map(t => t.id));
          const activeId = (spList.find(t => t.active) || spList[0])?.id;
          const cleanedPaneIds = (parsedSplit.splitPaneTabIds || [null, null, null]).map(id => (id && id !== activeId && validIds.has(id) ? id : null));
          if (cleanedPaneIds.some(Boolean) && parsedSplit.splitSpace === restoredSpace) {
            activeExcludeIds = [activeId, ...cleanedPaneIds.filter(Boolean)].filter(Boolean);
            activeSplitState = {
              isSplitView: true,
              activeSplitGroupId: parsedSplit.activeSplitGroupId || `sg-${Date.now()}`,
              activeSplitGroupName: typeof parsedSplit.activeSplitGroupName === 'string' ? parsedSplit.activeSplitGroupName : '',
              splitOrientation: validOrient,
              splitRatio: Math.min(80, Math.max(20, Number(parsedSplit.splitRatio) || 50)),
              splitRatioY: Math.min(80, Math.max(20, Number(parsedSplit.splitRatioY) || 50)),
              splitPaneTabIds: cleanedPaneIds,
              splitRightTabId: cleanedPaneIds[0] || null,
              focusedPane: 'left',
              splitTransitionMode: 'instant'
            };
          } else if (cleanedPaneIds.some(Boolean) && activeId) {
            // Active split belonged to a non-restored space; preserve it as a parked group
            rawParkedList.unshift({
              id: parsedSplit.activeSplitGroupId || `sg-${Date.now()}`,
              space: parsedSplit.splitSpace,
              name: typeof parsedSplit.activeSplitGroupName === 'string' ? parsedSplit.activeSplitGroupName : '',
              primaryTabId: activeId,
              paneTabIds: cleanedPaneIds,
              orientation: validOrient,
              splitRatio: parsedSplit.splitRatio || 50,
              splitRatioY: parsedSplit.splitRatioY || 50
            });
          }
        }

        const sanitizedParked = sanitizeParkedSplitGroups(rawParkedList, getListBySpace, activeExcludeIds);
        useUIStore.setState({
          ...activeSplitState,
          ...(parsedSplit ? {
            splitOrientation: validOrient,
            splitRatio: Math.min(80, Math.max(20, Number(parsedSplit.splitRatio) || 50)),
            splitRatioY: Math.min(80, Math.max(20, Number(parsedSplit.splitRatioY) || 50))
          } : {}),
          parkedSplitGroups: sanitizedParked
        });
      } catch (_) {}
    } catch(e) {
      console.warn('[TabStore] Failed to load profile tabs:', e);
    }
  }
}));

// Clean up any legacy ghost or tor persisted keys from localStorage immediately on startup
try {
  if (typeof localStorage !== 'undefined') {
    Object.keys(localStorage).forEach(key => {
      if (key.includes('_ghost') || key.includes('_tor')) {
        localStorage.removeItem(key);
      }
    });
  }
} catch (_) {}

if (typeof window !== 'undefined') {
  window.__tabStore = useTabStore;

  // Hydrate persisted tabs on initial startup according to restoreTabsOnStartup setting
  try {
    const initialProfileId = localStorage.getItem('qbrowse_active_profile_id') || 'default';
    useTabStore.getState().loadProfileTabs(initialProfileId);
  } catch (_) {}

  // Automatically persist open tabs when tabs/folders/activeSpace change
  let tabPersistTimer = null;
  useTabStore.subscribe((state, prevState) => {
    if (
      state.privateTabs !== prevState?.privateTabs ||
      state.workTabs !== prevState?.workTabs ||
      state.customSpaceTabs !== prevState?.customSpaceTabs ||
      state.folders !== prevState?.folders ||
      state.activeSpace !== prevState?.activeSpace
    ) {
      if (tabPersistTimer) clearTimeout(tabPersistTimer);
      tabPersistTimer = setTimeout(() => {
        try {
          if (typeof window !== 'undefined' && window.__qbrowseWipingLocalData) return;
          const profileId = window.__profileStore?.getState()?.activeProfileId || localStorage.getItem('qbrowse_active_profile_id') || 'default';
          useTabStore.getState().serializeCurrentProfileTabs(profileId);
        } catch (_) {}
      }, 250);
    }
  });

  // Also persist when Split View state changes
  useUIStore.subscribe((state, prevState) => {
    if (
      state.isSplitView !== prevState?.isSplitView ||
      state.splitPaneTabIds !== prevState?.splitPaneTabIds ||
      state.splitOrientation !== prevState?.splitOrientation ||
      state.splitRatio !== prevState?.splitRatio ||
      state.splitRatioY !== prevState?.splitRatioY ||
      state.activeSplitGroupId !== prevState?.activeSplitGroupId ||
      state.activeSplitGroupName !== prevState?.activeSplitGroupName ||
      state.parkedSplitGroups !== prevState?.parkedSplitGroups
    ) {
      if (tabPersistTimer) clearTimeout(tabPersistTimer);
      tabPersistTimer = setTimeout(() => {
        try {
          if (typeof window !== 'undefined' && window.__qbrowseWipingLocalData) return;
          const profileId = window.__profileStore?.getState()?.activeProfileId || localStorage.getItem('qbrowse_active_profile_id') || 'default';
          useTabStore.getState().serializeCurrentProfileTabs(profileId);
        } catch (_) {}
      }, 250);
    }
  });

  // Flush open tabs synchronously before window close
  window.addEventListener('beforeunload', () => {
    try {
      if (tabPersistTimer) clearTimeout(tabPersistTimer);
      if (typeof window !== 'undefined' && window.__qbrowseWipingLocalData) return;
      const profileId = window.__profileStore?.getState()?.activeProfileId || localStorage.getItem('qbrowse_active_profile_id') || 'default';
      useTabStore.getState().serializeCurrentProfileTabs(profileId);
    } catch (_) {}
  });
}

registerStore('tab', useTabStore);

export default useTabStore;
