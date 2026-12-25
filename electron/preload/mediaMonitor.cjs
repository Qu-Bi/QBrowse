'use strict';

module.exports = function initMediaMonitor(ctx) {
    const { ipcRenderer, debugLog } = ctx;

    // --- LIVE MEDIA SESSION & PLAYBACK MONITOR ---
    let lastMediaStateKey = '';
    let hasReportedActiveMedia = false;
    let lastActiveMediaEl = null;

    function isYouTubeHost() {
        try {
            const h = (window.location && window.location.hostname ? window.location.hostname : '').toLowerCase();
            return h === 'youtube.com' || h.endsWith('.youtube.com') || h === 'youtu.be';
        } catch (_) {
            return false;
        }
    }

    function getYouTubePlayerIfWatch() {
        try {
            if (!isYouTubeHost()) return null;
            const ytPlayer = document.querySelector('#movie_player');
            if (ytPlayer && typeof ytPlayer.getPlayerState === 'function') {
                return ytPlayer;
            }
        } catch (_) {}
        return null;
    }

    function isMediaElementVisuallyHidden(el) {
        try {
            if (!el || !el.isConnected) return true;
            if (document.pictureInPictureElement === el) return false;
            if (el.hidden) return true;
            const style = window.getComputedStyle ? window.getComputedStyle(el) : null;
            if (style) {
                if (style.display === 'none' || style.visibility === 'hidden') return true;
                if (parseFloat(style.opacity) === 0) return true;
            }
            const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
            if (rect && rect.width <= 1 && rect.height <= 1) return true;
        } catch (_) {}
        return false;
    }

    function isGenuineActiveMediaElement(el) {
        try {
            if (!el || !el.isConnected) return false;
            const tag = String(el.tagName || '').toUpperCase();
            if (tag !== 'VIDEO' && tag !== 'AUDIO') return false;
            if (el.paused || el.ended) return false;
            if (typeof el.readyState === 'number' && el.readyState < 2) return false;

            // Strictly reject muted autoplay / zero-volume media elements
            if (el.muted === true) return false;
            if (typeof el.volume === 'number' && el.volume <= 0) return false;

            // Check YouTube player mute state if this video belongs to YouTube's player
            const ytContainer = el.closest ? el.closest('#movie_player, .html5-video-player') : null;
            if (ytContainer && typeof ytContainer.isMuted === 'function' && ytContainer.isMuted()) {
                return false;
            }

            const duration = el.duration;
            const hasFiniteDuration = typeof duration === 'number' && Number.isFinite(duration) && duration > 0;
            // Reject ultra-short sound effects / micro-clips (live streams have Infinity/NaN and pass)
            if (hasFiniteDuration && duration <= 3) return false;

            if (tag === 'VIDEO') {
                // Reject looping GIF-like / ambient background videos
                if (el.loop === true && hasFiniteDuration && duration <= 15) return false;
                // Reject tiny / spacer / tracking / preview-icon videos
                if ((el.videoWidth || 0) < 160 || (el.videoHeight || 0) < 90) return false;
                // Reject hidden or 0x0 videos (unless currently popped out into native PiP)
                if (isMediaElementVisuallyHidden(el)) return false;
            }
            return true;
        } catch (_) {
            return false;
        }
    }

    function isEligiblePipVideo(el, allowPaused = false) {
        try {
            if (!el || !el.isConnected) return false;
            if (String(el.tagName || '').toUpperCase() !== 'VIDEO') return false;
            if (typeof el.readyState === 'number' && el.readyState < 2) return false;

            const vw = el.videoWidth || 0;
            const vh = el.videoHeight || 0;
            if (vw < 160 || vh < 90) return false;
            if (isMediaElementVisuallyHidden(el)) return false;

            const duration = el.duration;
            const hasFiniteDuration = typeof duration === 'number' && Number.isFinite(duration) && duration > 0;
            if (hasFiniteDuration && duration <= 3) return false;
            if (el.loop === true && hasFiniteDuration && duration <= 15) return false;

            // Never PiP muted autoplay / background videos
            if (el.muted === true || (typeof el.volume === 'number' && el.volume <= 0)) return false;
            const ytContainer = el.closest ? el.closest('#movie_player, .html5-video-player') : null;
            if (ytContainer && typeof ytContainer.isMuted === 'function' && ytContainer.isMuted()) {
                return false;
            }

            if (!el.paused && !el.ended) return true;
            if (!allowPaused) return false;

            // For explicit manual PiP click on a paused main player video, require a large non-looping player
            if (el.ended || el.loop === true) return false;
            if (vw < 320 || vh < 180) return false;
            if (hasFiniteDuration && duration <= 15) return false;
            return true;
        } catch (_) {
            return false;
        }
    }

    function pickBestEligiblePipVideo(allowPaused = false) {
        try {
            const videoEls = Array.from(document.querySelectorAll('video'));
            const score = (v) => (v.videoWidth || 0) * (v.videoHeight || 0);
            const playing = videoEls
                .filter(v => isEligiblePipVideo(v, false))
                .sort((a, b) => score(b) - score(a));
            if (playing.length > 0) return playing[0];

            if (allowPaused) {
                const paused = videoEls
                    .filter(v => isEligiblePipVideo(v, true))
                    .sort((a, b) => score(b) - score(a));
                if (paused.length > 0) return paused[0];
            }
        } catch (_) {}
        return null;
    }

    function extractMediaMetadata(activeMedia) {
        let title = '';
        let artist = '';
        let albumArt = '';
        try {
            const ytTitle = document.querySelector('h1.ytd-watch-metadata, yt-formatted-string.ytd-video-primary-info-renderer, div[data-testid="now-playing-widget"]');
            if (ytTitle && ytTitle.textContent) {
                title = ytTitle.textContent.trim();
            } else if (navigator.mediaSession && navigator.mediaSession.metadata && navigator.mediaSession.metadata.title) {
                title = navigator.mediaSession.metadata.title;
            } else if (document.title) {
                title = document.title.replace(/^\([0-9]+\)\s*/, '').replace(/ - YouTube$/, '').replace(/ - Spotify$/, '').replace(/ \| TIDAL$/, '');
            }

            const ytChannel = document.querySelector('#owner #channel-name, #upload-info #channel-name, a[data-testid="context-item-author"]');
            if (ytChannel && ytChannel.textContent) {
                artist = ytChannel.textContent.trim();
            } else if (navigator.mediaSession && navigator.mediaSession.metadata && navigator.mediaSession.metadata.artist) {
                artist = navigator.mediaSession.metadata.artist;
            } else {
                artist = window.location.hostname || '';
            }

            const ogImage = document.querySelector('meta[property="og:image"]');
            if (ogImage && ogImage.content) {
                albumArt = ogImage.content;
            } else if (navigator.mediaSession && navigator.mediaSession.metadata && navigator.mediaSession.metadata.artwork && navigator.mediaSession.metadata.artwork.length > 0) {
                albumArt = navigator.mediaSession.metadata.artwork[navigator.mediaSession.metadata.artwork.length - 1].src;
            } else {
                const spCover = document.querySelector('img[data-testid="cover-art-image"]');
                if (spCover) albumArt = spCover.src;
            }
        } catch (_) {}
        return {
            title: title || document.title || 'Playing Media',
            artist: artist || (window.location ? window.location.hostname : '') || '',
            albumArt: albumArt || ''
        };
    }

    function sendMediaState(forceClear = false) {
        try {
            const href = (typeof window !== 'undefined' && window.location && window.location.href) ? window.location.href : '';
            if (forceClear || !href || href === 'about:blank' || href.startsWith('about:')) {
                if (hasReportedActiveMedia) {
                    hasReportedActiveMedia = false;
                    lastActiveMediaEl = null;
                    lastMediaStateKey = '';
                    ipcRenderer.sendToHost('media-state-changed', {
                        isPlaying: false,
                        hasMedia: false,
                        cleared: true,
                        hasVideo: false,
                        isPipActive: false,
                        title: '',
                        artist: '',
                        albumArt: '',
                        currentTime: 0,
                        duration: 0,
                        url: href
                    });
                }
                return;
            }

            const mediaEls = Array.from(document.querySelectorAll('video, audio'));
            const genuinePlayingEls = mediaEls.filter(isGenuineActiveMediaElement);

            // Prefer the largest actively playing video, otherwise the first playing audio
            let activeMedia = null;
            if (genuinePlayingEls.length > 0) {
                const playingVideos = genuinePlayingEls
                    .filter(el => el.tagName === 'VIDEO')
                    .sort((a, b) => ((b.videoWidth || 0) * (b.videoHeight || 0)) - ((a.videoWidth || 0) * (a.videoHeight || 0)));
                activeMedia = playingVideos[0] || genuinePlayingEls[0];
            }

            // Cross-check YouTube main watch player so paused/muted state is never misrepresented
            const ytPlayer = getYouTubePlayerIfWatch();
            if (activeMedia && ytPlayer && activeMedia.closest && activeMedia.closest('#movie_player')) {
                const ytState = ytPlayer.getPlayerState();
                const ytMuted = typeof ytPlayer.isMuted === 'function' ? ytPlayer.isMuted() : false;
                if (ytMuted || ytState === 2 || ytState === 0 || ytState === -1) {
                    activeMedia = null;
                }
            }

            const isPipActive = Boolean(document.pictureInPictureElement);

            if (activeMedia) {
                hasReportedActiveMedia = true;
                lastActiveMediaEl = activeMedia;
                const currentTime = Number.isFinite(activeMedia.currentTime) ? activeMedia.currentTime : 0;
                const duration = Number.isFinite(activeMedia.duration) ? activeMedia.duration : 0;
                const { title, artist, albumArt } = extractMediaMetadata(activeMedia);
                const hasVideo = Boolean(pickBestEligiblePipVideo(false));

                const stateKey = `1:${hasVideo ? 1 : 0}:${isPipActive ? 1 : 0}:${title}:${artist}:${Math.floor(currentTime)}:${Math.floor(duration)}`;
                if (stateKey !== lastMediaStateKey) {
                    lastMediaStateKey = stateKey;
                    ipcRenderer.sendToHost('media-state-changed', {
                        isPlaying: true,
                        hasMedia: true,
                        cleared: false,
                        hasVideo,
                        isPipActive,
                        title,
                        artist,
                        albumArt,
                        currentTime,
                        duration,
                        url: href
                    });
                }
                return;
            }

            // Nothing is genuinely playing right now.
            // Only emit an update if this page previously reported active media!
            if (hasReportedActiveMedia) {
                const canResumeLast = Boolean(
                    lastActiveMediaEl &&
                    lastActiveMediaEl.isConnected &&
                    !lastActiveMediaEl.ended &&
                    !lastActiveMediaEl.muted &&
                    (typeof lastActiveMediaEl.volume !== 'number' || lastActiveMediaEl.volume > 0) &&
                    lastActiveMediaEl.readyState >= 2
                );

                if (canResumeLast) {
                    const currentTime = Number.isFinite(lastActiveMediaEl.currentTime) ? lastActiveMediaEl.currentTime : 0;
                    const duration = Number.isFinite(lastActiveMediaEl.duration) ? lastActiveMediaEl.duration : 0;
                    const { title, artist, albumArt } = extractMediaMetadata(lastActiveMediaEl);
                    const hasVideo = Boolean(pickBestEligiblePipVideo(true));
                    const stateKey = `0:${hasVideo ? 1 : 0}:${isPipActive ? 1 : 0}:${title}:${artist}:${Math.floor(currentTime)}:${Math.floor(duration)}`;
                    if (stateKey !== lastMediaStateKey) {
                        lastMediaStateKey = stateKey;
                        ipcRenderer.sendToHost('media-state-changed', {
                            isPlaying: false,
                            hasMedia: true,
                            cleared: false,
                            hasVideo,
                            isPipActive,
                            title,
                            artist,
                            albumArt,
                            currentTime,
                            duration,
                            url: href
                        });
                    }
                } else {
                    hasReportedActiveMedia = false;
                    lastActiveMediaEl = null;
                    lastMediaStateKey = '';
                    ipcRenderer.sendToHost('media-state-changed', {
                        isPlaying: false,
                        hasMedia: false,
                        cleared: true,
                        hasVideo: false,
                        isPipActive: false,
                        title: '',
                        artist: '',
                        albumArt: '',
                        currentTime: 0,
                        duration: 0,
                        url: href
                    });
                }
            }
        } catch (_) {}
    }

    let mediaPollTimer = null;

    function syncMediaPolling() {
        sendMediaState(false);
        const anyGenuinePlaying = Array.from(document.querySelectorAll('video, audio')).some(isGenuineActiveMediaElement);
        if (anyGenuinePlaying && !mediaPollTimer) {
            mediaPollTimer = setInterval(() => {
                if (typeof document !== 'undefined' && document.hidden) return;
                sendMediaState(false);
            }, 1500);
        } else if (!anyGenuinePlaying && mediaPollTimer) {
            clearInterval(mediaPollTimer);
            mediaPollTimer = null;
        }
    }

    ['play', 'playing', 'pause', 'ended', 'emptied', 'ratechange', 'seeked', 'volumechange', 'abort', 'stalled'].forEach(ev => {
        document.addEventListener(ev, syncMediaPolling, true);
    });

    document.addEventListener('enterpictureinpicture', () => {
        try {
            ipcRenderer.sendToHost('media-pip-changed', { isPipActive: true });
            sendMediaState(false);
        } catch (_) {}
    }, true);

    document.addEventListener('leavepictureinpicture', () => {
        try {
            ipcRenderer.sendToHost('media-pip-changed', { isPipActive: false });
            sendMediaState(false);
        } catch (_) {}
    }, true);

    if (typeof window !== 'undefined') {
        const handleUnloadMediaCleanup = () => {
            if (mediaPollTimer) {
                clearInterval(mediaPollTimer);
                mediaPollTimer = null;
            }
            try {
                if (document.pictureInPictureElement) {
                    document.exitPictureInPicture().catch(() => {});
                }
            } catch (_) {}
            sendMediaState(true);
        };
        window.addEventListener('pagehide', handleUnloadMediaCleanup);
        window.addEventListener('beforeunload', handleUnloadMediaCleanup);
    }

    ipcRenderer.on('media-control-command', (event, cmdData) => {
        try {
            const cmd = typeof cmdData === 'string' ? cmdData : (cmdData ? cmdData.action : '');
            debugLog('[Preload MediaControl] Received IPC command in page:', cmd, cmdData);

            if (cmd === 'exit-pip') {
                if (document.pictureInPictureElement) {
                    document.exitPictureInPicture().catch(() => {});
                }
                ipcRenderer.sendToHost('media-pip-changed', { isPipActive: false });
                return;
            }

            if (window.__qbrowse_last_media_cmd && Date.now() - window.__qbrowse_last_media_cmd < 350) {
                debugLog('[Preload MediaControl] Debounced duplicate command:', cmd);
                return;
            }
            window.__qbrowse_last_media_cmd = Date.now();

            const mediaEls = Array.from(document.querySelectorAll('video, audio'));
            const genuinePlaying = mediaEls.find(isGenuineActiveMediaElement);
            const activeMedia = genuinePlaying || (lastActiveMediaEl && lastActiveMediaEl.isConnected ? lastActiveMediaEl : null) || mediaEls.find(el => !el.paused && !el.muted) || mediaEls.find(el => el.readyState >= 2 && !el.muted);

            if (cmd === 'toggle-play' || cmd === 'play-pause') {
                const ytPlayer = getYouTubePlayerIfWatch();
                if (ytPlayer) {
                    const s = ytPlayer.getPlayerState();
                    if (s === 1 || s === 3) {
                        if (typeof ytPlayer.pauseVideo === 'function') ytPlayer.pauseVideo();
                    } else {
                        if (typeof ytPlayer.playVideo === 'function') ytPlayer.playVideo();
                    }
                    syncMediaPolling();
                    return;
                }

                const playBtn = document.querySelector('.ytp-play-button, button[data-testid="control-button-playpause"], button[data-testid="play-pause-button"], button[data-a-target="player-play-pause-button"], .playControl, #play-pause-button');
                if (playBtn) {
                    playBtn.click();
                    syncMediaPolling();
                    return;
                }

                if (activeMedia) {
                    if (activeMedia.paused) {
                        const p = activeMedia.play();
                        if (p && typeof p.catch === 'function') p.catch(() => {});
                    } else {
                        activeMedia.pause();
                    }
                }
            } else if (cmd === 'next-track') {
                const ytPlayer = getYouTubePlayerIfWatch();
                if (ytPlayer && typeof ytPlayer.nextVideo === 'function') {
                    ytPlayer.nextVideo();
                    syncMediaPolling();
                    return;
                }
                const nextBtn = document.querySelector('.ytp-next-button, button[data-testid="control-button-skip-forward"], .skipControl__next, .next-button');
                if (nextBtn) {
                    nextBtn.click();
                } else if (activeMedia && Number.isFinite(activeMedia.duration)) {
                    activeMedia.currentTime = Math.min(activeMedia.duration, activeMedia.currentTime + 10);
                }
            } else if (cmd === 'prev-track') {
                const ytPlayer = getYouTubePlayerIfWatch();
                if (ytPlayer && typeof ytPlayer.previousVideo === 'function') {
                    ytPlayer.previousVideo();
                    syncMediaPolling();
                    return;
                }
                const prevBtn = document.querySelector('.ytp-prev-button, button[data-testid="control-button-skip-back"], .skipControl__previous, .previous-button');
                if (prevBtn) {
                    prevBtn.click();
                } else if (activeMedia) {
                    activeMedia.currentTime = Math.max(0, activeMedia.currentTime - 10);
                }
            } else if (cmd === 'seek') {
                const seekTime = typeof cmdData.time === 'number' ? cmdData.time : 0;
                const ytPlayer = getYouTubePlayerIfWatch();
                if (ytPlayer && typeof ytPlayer.seekTo === 'function') {
                    ytPlayer.seekTo(seekTime, true);
                } else if (activeMedia) {
                    activeMedia.currentTime = seekTime;
                }
            } else if (cmd === 'mute-toggle') {
                const ytPlayer = getYouTubePlayerIfWatch();
                if (ytPlayer && typeof ytPlayer.isMuted === 'function') {
                    if (ytPlayer.isMuted()) ytPlayer.unMute?.();
                    else ytPlayer.mute?.();
                } else if (activeMedia) {
                    activeMedia.muted = !activeMedia.muted;
                }
            } else if (cmd === 'toggle-pip' || cmd === 'pip') {
                try {
                    if (document.pictureInPictureElement) {
                        document.exitPictureInPicture().catch(() => {});
                    } else {
                        const activeVideo = pickBestEligiblePipVideo(true);

                        if (activeVideo) {
                            activeVideo.removeAttribute('disablepictureinpicture');
                            activeVideo.disablePictureInPicture = false;

                            activeVideo.requestPictureInPicture()
                                .then(() => {
                                    ipcRenderer.sendToHost('media-pip-changed', { isPipActive: true });
                                })
                                .catch((err) => {
                                    console.warn('[Preload MediaControl] Direct requestPictureInPicture failed:', err);
                                    const ytPlayer = getYouTubePlayerIfWatch();
                                    const pipBtn = document.querySelector('.ytp-pip-button, button[title*="Picture-in-picture"], button[aria-label*="Picture-in-Picture"]');
                                    if (pipBtn) {
                                        pipBtn.click();
                                    } else if (ytPlayer && typeof ytPlayer.togglePictureInPicture === 'function') {
                                        ytPlayer.togglePictureInPicture();
                                    }
                                });
                        } else {
                            debugLog('[Preload MediaControl] No eligible user-facing video found for PiP.');
                        }
                    }
                } catch (e) {
                    console.error('[Preload MediaControl] Error during PiP toggle:', e);
                }
            }
            syncMediaPolling();
        } catch (e) {
            console.error('[Preload MediaControl] Exception in command handler:', e);
        }
    });
};
