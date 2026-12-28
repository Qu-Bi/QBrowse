package com.qbrowse.android.media

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.IBinder
import androidx.core.content.ContextCompat
import com.qbrowse.android.MainActivity
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.MediaSession as GeckoMediaSession
import java.lang.ref.WeakReference

data class ActiveMediaState(
    val isActive: Boolean = false,
    val isPlaying: Boolean = false,
    val title: String = "",
    val artist: String = "",
    val isFullscreenVideo: Boolean = false,
    val isMuted: Boolean = false,
    val tabId: Long = -1L,
)

object MediaPlaybackController {
    private val _state = MutableStateFlow(ActiveMediaState())
    val state: StateFlow<ActiveMediaState> = _state.asStateFlow()

    @Volatile
    private var appContext: Context? = null
    @Volatile
    private var runningServiceRef: WeakReference<QBrowseMediaService>? = null
    @Volatile
    private var activeGeckoSessionRef: WeakReference<GeckoSession>? = null
    @Volatile
    private var activeMediaSessionRef: WeakReference<GeckoMediaSession>? = null

    fun attachService(service: QBrowseMediaService?) {
        runningServiceRef = service?.let { WeakReference(it) }
    }

    fun isSessionPlaying(session: GeckoSession?): Boolean {
        if (session == null) return false
        val st = _state.value
        return st.isActive && st.isPlaying && activeGeckoSessionRef?.get() === session
    }

    fun onMediaActivated(
        context: Context,
        tabId: Long,
        geckoSession: GeckoSession,
        mediaSession: GeckoMediaSession,
        fallbackTitle: String,
    ) {
        appContext = context.applicationContext
        activeGeckoSessionRef = WeakReference(geckoSession)
        activeMediaSessionRef = WeakReference(mediaSession)
        _state.update {
            it.copy(
                isActive = true,
                tabId = tabId,
                title = it.title.ifBlank { fallbackTitle.ifBlank { "QBrowse Media" } },
            )
        }
    }

    fun onMediaDeactivated(geckoSession: GeckoSession) {
        if (activeGeckoSessionRef?.get() !== geckoSession && activeGeckoSessionRef?.get() != null) return
        activeMediaSessionRef = null
        activeGeckoSessionRef = null
        _state.value = ActiveMediaState()
        stopServiceInternal()
    }

    fun onMetadata(
        context: Context,
        geckoSession: GeckoSession,
        meta: GeckoMediaSession.Metadata,
        fallbackTitle: String,
    ) {
        appContext = context.applicationContext
        if (activeGeckoSessionRef?.get() !== geckoSession && activeGeckoSessionRef?.get() != null) return
        _state.update {
            it.copy(
                title = meta.title?.takeIf { t -> t.isNotBlank() } ?: it.title.ifBlank { fallbackTitle.ifBlank { "QBrowse Media" } },
                artist = meta.artist?.takeIf { a -> a.isNotBlank() } ?: meta.album?.takeIf { a -> a.isNotBlank() } ?: it.artist,
            )
        }
        if (_state.value.isActive) syncServiceNotification()
    }

    fun onPlay(context: Context, tabId: Long, geckoSession: GeckoSession, mediaSession: GeckoMediaSession, fallbackTitle: String) {
        appContext = context.applicationContext
        activeGeckoSessionRef = WeakReference(geckoSession)
        activeMediaSessionRef = WeakReference(mediaSession)
        _state.update {
            it.copy(
                isActive = true,
                isPlaying = true,
                tabId = tabId,
                title = it.title.ifBlank { fallbackTitle.ifBlank { "QBrowse Media" } },
            )
        }
        startOrUpdateService()
    }

    fun onPause(geckoSession: GeckoSession) {
        if (activeGeckoSessionRef?.get() !== geckoSession && activeGeckoSessionRef?.get() != null) return
        _state.update { it.copy(isPlaying = false) }
        if (_state.value.isActive) syncServiceNotification()
    }

    fun onStop(geckoSession: GeckoSession) {
        if (activeGeckoSessionRef?.get() !== geckoSession && activeGeckoSessionRef?.get() != null) return
        _state.update { it.copy(isPlaying = false, isFullscreenVideo = false) }
        stopServiceInternal()
    }

    fun onFullscreen(geckoSession: GeckoSession, enabled: Boolean) {
        if (activeGeckoSessionRef?.get() !== geckoSession && activeGeckoSessionRef?.get() != null) return
        _state.update { it.copy(isFullscreenVideo = enabled) }
    }

    fun play() {
        runCatching { activeMediaSessionRef?.get()?.play() }
    }

    fun pause() {
        runCatching { activeMediaSessionRef?.get()?.pause() }
    }

    fun togglePlayPause() {
        val ms = activeMediaSessionRef?.get() ?: return
        if (_state.value.isPlaying) {
            runCatching { ms.pause() }
        } else {
            runCatching { ms.play() }
        }
    }

    fun toggleMute() {
        val ms = activeMediaSessionRef?.get() ?: return
        val nextMuted = !_state.value.isMuted
        runCatching { ms.muteAudio(nextMuted) }
        _state.update { it.copy(isMuted = nextMuted) }
    }

    fun skipNext() {
        runCatching { activeMediaSessionRef?.get()?.nextTrack() }
    }

    fun skipPrevious() {
        runCatching { activeMediaSessionRef?.get()?.previousTrack() }
    }

    fun stopPlayback() {
        runCatching { activeMediaSessionRef?.get()?.stop() }
        _state.value = ActiveMediaState()
        stopServiceInternal()
    }

    private fun startOrUpdateService() {
        val ctx = appContext ?: return
        runCatching {
            val intent = Intent(ctx, QBrowseMediaService::class.java).setAction(QBrowseMediaService.ACTION_SYNC)
            ContextCompat.startForegroundService(ctx, intent)
        }
    }

    private fun syncServiceNotification() {
        val svc = runningServiceRef?.get()
        if (svc != null) {
            runCatching { svc.refreshNotification(_state.value) }
            return
        }
        if (_state.value.isPlaying) {
            startOrUpdateService()
        }
    }

    private fun stopServiceInternal() {
        val ctx = appContext ?: return
        runCatching {
            ctx.stopService(Intent(ctx, QBrowseMediaService::class.java))
        }
    }
}

class QBrowseMediaService : Service() {
    companion object {
        const val CHANNEL_ID = "qbrowse_media"
        const val NOTIF_ID = 4401
        const val ACTION_SYNC = "com.qbrowse.android.media.SYNC"
        const val ACTION_PLAY_PAUSE = "com.qbrowse.android.media.PLAY_PAUSE"
        const val ACTION_NEXT = "com.qbrowse.android.media.NEXT"
        const val ACTION_PREV = "com.qbrowse.android.media.PREV"
        const val ACTION_STOP = "com.qbrowse.android.media.STOP"
    }

    private var mediaSession: MediaSession? = null
    private var isForeground = false

    override fun onCreate() {
        super.onCreate()
        ensureChannel()
        MediaPlaybackController.attachService(this)
        mediaSession = MediaSession(this, "QBrowseMediaSession").apply {
            setCallback(
                object : MediaSession.Callback() {
                    override fun onPlay() = MediaPlaybackController.play()
                    override fun onPause() = MediaPlaybackController.pause()
                    override fun onSkipToNext() = MediaPlaybackController.skipNext()
                    override fun onSkipToPrevious() = MediaPlaybackController.skipPrevious()
                    override fun onStop() = MediaPlaybackController.stopPlayback()
                },
            )
            isActive = true
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_PLAY_PAUSE -> MediaPlaybackController.togglePlayPause()
            ACTION_NEXT -> MediaPlaybackController.skipNext()
            ACTION_PREV -> MediaPlaybackController.skipPrevious()
            ACTION_STOP -> {
                MediaPlaybackController.stopPlayback()
                if (!isForeground) {
                    runCatching { promoteToForeground(buildNotification(MediaPlaybackController.state.value)) }
                }
                runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
                isForeground = false
                stopSelf()
                return START_NOT_STICKY
            }
        }
        val st = MediaPlaybackController.state.value
        if (!st.isActive) {
            if (!isForeground) {
                runCatching { promoteToForeground(buildNotification(st)) }
            }
            runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
            isForeground = false
            stopSelf()
            return START_NOT_STICKY
        }
        updateSessionAndNotification(st)
        return START_NOT_STICKY
    }

    fun refreshNotification(st: ActiveMediaState) {
        if (!isForeground) return
        runCatching {
            val nm = getSystemService(NotificationManager::class.java)
            nm?.notify(NOTIF_ID, buildNotification(st))
        }
    }

    private fun promoteToForeground(notif: Notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
        } else {
            startForeground(NOTIF_ID, notif)
        }
        isForeground = true
    }

    override fun onDestroy() {
        MediaPlaybackController.attachService(null)
        isForeground = false
        runCatching {
            mediaSession?.isActive = false
            mediaSession?.release()
        }
        mediaSession = null
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java) ?: return
            if (nm.getNotificationChannel(CHANNEL_ID) == null) {
                nm.createNotificationChannel(
                    NotificationChannel(CHANNEL_ID, "Media Playback", NotificationManager.IMPORTANCE_LOW).apply {
                        setShowBadge(false)
                        setSound(null, null)
                    },
                )
            }
        }
    }

    private fun actionPendingIntent(action: String, reqCode: Int): PendingIntent {
        val intent = Intent(this, QBrowseMediaService::class.java).setAction(action)
        return PendingIntent.getService(
            this,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun updateSessionAndNotification(st: ActiveMediaState) {
        val session = mediaSession ?: return
        session.setMetadata(
            MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, st.title.ifBlank { "QBrowse Media" })
                .putString(MediaMetadata.METADATA_KEY_ARTIST, st.artist.ifBlank { "QBrowse" })
                .build(),
        )
        session.setPlaybackState(
            PlaybackState.Builder()
                .setActions(
                    PlaybackState.ACTION_PLAY or
                        PlaybackState.ACTION_PAUSE or
                        PlaybackState.ACTION_PLAY_PAUSE or
                        PlaybackState.ACTION_SKIP_TO_NEXT or
                        PlaybackState.ACTION_SKIP_TO_PREVIOUS or
                        PlaybackState.ACTION_STOP,
                )
                .setState(
                    if (st.isPlaying) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED,
                    PlaybackState.PLAYBACK_POSITION_UNKNOWN,
                    1.0f,
                )
                .build(),
        )
        runCatching { promoteToForeground(buildNotification(st)) }
    }

    private fun buildNotification(st: ActiveMediaState): Notification {
        val session = mediaSession
        val contentIntent = PendingIntent.getActivity(
            this,
            100,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }

        builder
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(st.title.ifBlank { "QBrowse Media" })
            .setContentText(st.artist.ifBlank { "Playing in background" })
            .setContentIntent(contentIntent)
            .setOngoing(st.isPlaying)
            .setOnlyAlertOnce(true)
            .addAction(
                Notification.Action.Builder(
                    android.R.drawable.ic_media_previous,
                    "Previous",
                    actionPendingIntent(ACTION_PREV, 101),
                ).build(),
            )
            .addAction(
                Notification.Action.Builder(
                    if (st.isPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play,
                    if (st.isPlaying) "Pause" else "Play",
                    actionPendingIntent(ACTION_PLAY_PAUSE, 102),
                ).build(),
            )
            .addAction(
                Notification.Action.Builder(
                    android.R.drawable.ic_media_next,
                    "Next",
                    actionPendingIntent(ACTION_NEXT, 103),
                ).build(),
            )
            .addAction(
                Notification.Action.Builder(
                    android.R.drawable.ic_menu_close_clear_cancel,
                    "Stop",
                    actionPendingIntent(ACTION_STOP, 104),
                ).build(),
            )
        if (session != null) {
            builder.setStyle(
                Notification.MediaStyle()
                    .setMediaSession(session.sessionToken)
                    .setShowActionsInCompactView(0, 1, 2),
            )
        }
        return builder.build()
    }
}
