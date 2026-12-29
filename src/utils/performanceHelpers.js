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

/**
 * Returns the maximum number of simultaneously live (unsuspended) webviews
 * for a given host RAM size and active performance tier, or `null` for no cap.
 */
export function getAdaptiveLiveWebviewLimit({ totalMemGB, activeTier = 'balanced' } = {}) {
    const isLowMem = Number.isFinite(totalMemGB) && totalMemGB > 0 && totalMemGB <= LOW_MEMORY_HOST_THRESHOLD_GB;
    const isMidMem = Number.isFinite(totalMemGB) && totalMemGB > LOW_MEMORY_HOST_THRESHOLD_GB && totalMemGB <= MID_MEMORY_HOST_THRESHOLD_GB;

    if (activeTier === 'eco') {
        return isLowMem ? 4 : 6;
    }
    if (isLowMem) {
        return activeTier === 'ultra' ? 8 : 6;
    }
    if (isMidMem) {
        return activeTier === 'ultra' ? 14 : 10;
    }
    return null;
}

/**
 * Returns true if the URL spawns a webview renderer process (matches suspension rules).
 */
export function isWebviewBackedUrl(url) {
    if (!url || typeof url !== 'string') return false;
    return url !== 'about:blank' && !url.startsWith('qbrowse://');
}

/**
 * Selects the least-recently-used suspendable tab IDs to bring live webviews
 * back within `maxLiveWebviews`. Protected tabs (active in active space, split,
 * audible, audio grace, pinned unless allowed, downloading) are never selected.
 */
export function selectTabsToSuspendForLiveLimit({
    spaceEntries = [],
    activeSpace,
    splitTabIds = null,
    maxLiveWebviews,
    now = Date.now(),
    audioGraceMs = DEFAULT_AUDIO_GRACE_MS,
    allowPinnedSuspend = false
} = {}) {
    if (!Number.isFinite(maxLiveWebviews) || maxLiveWebviews <= 0) return [];
    const seenIds = new Set();
    let liveCount = 0;
    const candidates = [];

    for (const [spaceId, list] of spaceEntries) {
        if (!Array.isArray(list)) continue;
        for (const tab of list) {
            if (!tab || !tab.id || seenIds.has(tab.id)) continue;
            seenIds.add(tab.id);
            if (tab.suspended || !isWebviewBackedUrl(tab.url)) continue;
            liveCount += 1;
            if (shouldSuspendTabInSpace({
                tab,
                spaceId,
                activeSpace,
                splitTabIds,
                now,
                suspendTimeoutMs: 0,
                audioGraceMs,
                allowPinnedSuspend
            })) {
                candidates.push(tab);
            }
        }
    }

    const excess = liveCount - maxLiveWebviews;
    if (excess <= 0 || candidates.length === 0) return [];

    candidates.sort((a, b) => Number(a.lastActiveAt || a.createdAt || 0) - Number(b.lastActiveAt || b.createdAt || 0));
    return candidates.slice(0, excess).map(t => t.id);
}

/**
 * Evaluates host RAM and QBrowse process usage to determine whether to trigger
 * proactive memory pressure tab suspension.
 */
export function evaluateMemoryPressure({ totalMemMB, freeMemMB, totalQBrowseMB } = {}) {
    if (!Number.isFinite(totalMemMB) || totalMemMB <= 0) {
        return { shouldTrigger: false, isCritical: false, capMB: 4096, reason: null };
    }

    let capMB;
    let lowFreeMB;
    let criticalFreeMB;

    if (totalMemMB <= 8704) {
        capMB = Math.min(2200, Math.round(totalMemMB * 0.30));
        lowFreeMB = 950;
        criticalFreeMB = 600;
    } else if (totalMemMB <= 14848) {
        capMB = Math.min(3400, Math.round(totalMemMB * 0.35));
        lowFreeMB = 900;
        criticalFreeMB = 512;
    } else {
        capMB = Math.min(4096, Math.round(totalMemMB * 0.45));
        lowFreeMB = 768;
        criticalFreeMB = 512;
    }

    const isCritical = Number.isFinite(freeMemMB) && freeMemMB < criticalFreeMB;
    const highAppUsage = Number.isFinite(totalQBrowseMB) && totalQBrowseMB > capMB;
    const lowFree = Number.isFinite(freeMemMB) && freeMemMB < lowFreeMB;
    const shouldTrigger = isCritical || highAppUsage || lowFree;

    return {
        shouldTrigger,
        isCritical,
        capMB,
        lowFreeMB,
        criticalFreeMB,
        reason: isCritical ? 'critical-free-ram' : (highAppUsage ? 'app-cap' : (lowFree ? 'low-free-ram' : null))
    };
}

/**
 * Returns true when disabling Windows EcoQoS (`UseEcoQoSForBackgroundProcess`) is appropriate.
 * On <= 8.5 GiB laptops or Eco mode, keeping EcoQoS enabled allows Windows 11 to schedule
 * background tab renderers onto E-cores.
 */
export function shouldDisableBackgroundEcoQos({ totalMemGB, perfMode = 'auto' } = {}) {
    return perfMode !== 'eco' && (!Number.isFinite(totalMemGB) || totalMemGB <= 0 || totalMemGB > LOW_MEMORY_HOST_THRESHOLD_GB);
}

/**
 * Returns true for low-RAM hosts (<= 8.5 GiB) without a dedicated GPU (integrated GPU / UMA).
 * Used to gently calm idle 60Hz pulse/ping loops inside persistent glass chrome without
 * touching animations or Liquid Glass on capable machines.
 */
export function isLowRamIgpuHost(hardwareProfile) {
    if (!hardwareProfile || typeof hardwareProfile !== 'object') return false;
    const totalMemGB = Number(hardwareProfile.totalMemGB);
    return Number.isFinite(totalMemGB) && totalMemGB > 0 && totalMemGB <= LOW_MEMORY_HOST_THRESHOLD_GB && !hardwareProfile.isDedicatedGpu;
}

/**
 * Returns the bounded Chromium raster thread count for the host topology.
 * Caps at 2 threads on <= 8.5 GiB or Eco mode to reduce UMA tile-pool RAM overhead.
 */
export function getAdaptiveRasterThreads({ cpuCores, totalMemGB, perfMode = 'auto' } = {}) {
    const cores = Number.isFinite(cpuCores) && cpuCores > 0 ? cpuCores : 4;
    if (perfMode === 'eco' || (Number.isFinite(totalMemGB) && totalMemGB > 0 && totalMemGB <= LOW_MEMORY_HOST_THRESHOLD_GB)) {
        return 2;
    }
    return Math.max(2, Math.min(4, Math.floor(cores / 2)));
}

/**
 * Returns the GPU memory cap (MB) for Windows Chromium switches, or `null` when uncapped (Ultra).
 */
export function getAdaptiveGpuMemLimitMB({ totalMemGB, perfMode = 'auto' } = {}) {
    if (perfMode === 'ultra') return null;
    if (perfMode === 'eco') return 128;
    if (Number.isFinite(totalMemGB) && totalMemGB > 0 && totalMemGB <= LOW_MEMORY_HOST_THRESHOLD_GB) {
        return 160;
    }
    return 256;
}
