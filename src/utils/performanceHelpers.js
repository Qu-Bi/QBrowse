/**
 * Pure performance & memory helpers shared by the desktop renderer and unit tests.
 */

export const LOW_MEMORY_HOST_THRESHOLD_GB = 8.5;
export const MID_MEMORY_HOST_THRESHOLD_GB = 14.5;
export const DEFAULT_AUDIO_GRACE_MS = 5 * 60 * 1000;

/**
 * Parses `Pss:` (Proportional Set Size) in KiB from Linux `/proc/<pid>/smaps_rollup`.
 * Returns a positive integer KiB value, or `null` if unavailable/unparseable.
 */
export function parseLinuxPssKb(smapsRollupText) {
    if (typeof smapsRollupText !== 'string' || !smapsRollupText) return null;
    const match = smapsRollupText.match(/^Pss:\s+(\d+)\s*kB/mi);
    if (!match) return null;
    const kb = Number.parseInt(match[1], 10);
    return Number.isFinite(kb) && kb > 0 ? kb : null;
}

/**
 * Maps host RAM (fractional GiB, accounting for iGPU UMA reservations such as
 * 6.7 GiB visible on an 8 GB Ryzen Vega 8 laptop) to a bounded Chromium renderer process cap.
 */
export function getAdaptiveRendererProcessLimit(totalMemGB) {
    if (!Number.isFinite(totalMemGB) || totalMemGB <= 0) return 8;
    if (totalMemGB <= LOW_MEMORY_HOST_THRESHOLD_GB) return 4;
    if (totalMemGB <= MID_MEMORY_HOST_THRESHOLD_GB) return 8;
    return 12;
}

/**
 * Determines whether Chromium Back-Forward Cache (BFCache) should be enabled.
 * Explicit user flags always win; otherwise disable on Eco mode and <= 8.5 GiB hosts
 * to avoid pinning up to 3 dead pages per tab in RAM.
 */
export function shouldEnableBfcacheForHost({
    totalMemGB,
    perfMode = 'balanced',
    userFlag = null
} = {}) {
    if (userFlag === 'enabled') return true;
    if (userFlag === 'disabled') return false;
    if (perfMode === 'eco') return false;
    if (Number.isFinite(totalMemGB) && totalMemGB > 0 && totalMemGB <= LOW_MEMORY_HOST_THRESHOLD_GB) {
        return false;
    }
    return true;
}

/**
 * Determines whether a tab inside `spaceId` should be suspended now.
 * Crucially, `tab.active` only protects a tab when `spaceId === activeSpace`,
 * so last-used tabs sitting inside inactive Spaces can properly auto-sleep.
 */
export function shouldSuspendTabInSpace({
    tab,
    spaceId,
    activeSpace,
    splitTabIds = null,
    now = Date.now(),
    suspendTimeoutMs = 15 * 60 * 1000,
    audioGraceMs = DEFAULT_AUDIO_GRACE_MS,
    allowPinnedSuspend = false
} = {}) {
    if (!tab || tab.suspended) return false;
    if (!tab.url || tab.url === 'about:blank' || tab.url.startsWith('qbrowse://')) return false;

    const isInActiveSpace = spaceId === activeSpace;
    const isActiveInCurrentSpace = Boolean(tab.active) && isInActiveSpace;
    const isSplitVisible = isInActiveSpace && (
        splitTabIds instanceof Set
            ? splitTabIds.has(tab.id)
            : (Array.isArray(splitTabIds) && splitTabIds.includes(tab.id))
    );
    const isAudioGrace = audioGraceMs > 0 && Boolean(tab.lastAudibleAt && (now - tab.lastAudibleAt < audioGraceMs));
    const isPinnedProtected = !allowPinnedSuspend && Boolean(tab.isPinned || tab.pinned);

    const isImmune = (
        isActiveInCurrentSpace ||
        isSplitVisible ||
        Boolean(tab.isAudible) ||
        Boolean(tab.hasAudio) ||
        Boolean(tab.isAudioPlaying) ||
        Boolean(tab.mediaPlaying) ||
        isAudioGrace ||
        isPinnedProtected ||
        Boolean(tab.isDownloading)
    );
    if (isImmune) return false;

    if (suspendTimeoutMs <= 0) return true;
    const lastActive = tab.lastActiveAt || tab.createdAt || now;
    return (now - lastActive) >= suspendTimeoutMs;
}
