package com.qbrowse.android.engine

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Rect
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.SparseArray
import android.util.TypedValue
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.Surface
import android.view.SurfaceControl
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import android.view.ViewStructure
import android.view.autofill.AutofillValue
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import android.widget.FrameLayout
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.qbrowse.android.ui.components.LiveGlassRegistry
import org.mozilla.geckoview.Autofill
import org.mozilla.geckoview.BasicSelectionActionDelegate
import org.mozilla.geckoview.GeckoDisplay
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoSession
import java.lang.ref.WeakReference

/**
 * Custom public-API GeckoView host backed by a [SurfaceView].
 * - In [SurfaceMode.LIQUID_GLASS] (`liveGlassRequested == true`): renders Gecko's [SurfaceTexture]
 *   through [DualKawaseGlRenderer] on a dedicated GL thread for true 120 FPS live frosted glass
 *   with zero Compose/HWUI wakeups while scrolling.
 * - In Eco / AMOLED (or on GL fallback): binds the [SurfaceView] directly to [GeckoDisplay]
 *   for zero-copy SurfaceFlinger scanout.
 */
class QBrowseGeckoView(
    context: Context,
    val liveGlassRegistry: LiveGlassRegistry,
) : FrameLayout(context), GeckoDisplay.NewSurfaceProvider {
    companion object {
        private val BASE_BG_COLOR = Color.parseColor("#080B10")
    }

    private val surfaceView = SurfaceView(context).apply {
        layoutParams = LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT,
        )
        setBackgroundColor(BASE_BG_COLOR)
        holder.setFormat(PixelFormat.OPAQUE)
    }

    var session: GeckoSession? = null
        private set

    private var geckoDisplay: GeckoDisplay? = null
    private var glRenderer: DualKawaseGlRenderer? = null
    private var liveGlassRequested = true
    private var glFailed = false
    private var glFirstFrameShown = false
    private var powerSaveMode = false
    private var touchGestureSeq = 0L
    private var lastSelectionHapticMs = 0L
    @Volatile
    private var pageClearColor: Int = BASE_BG_COLOR
    @Volatile
    var lastTouchWindowX: Float = -1f
        private set
    @Volatile
    var lastTouchWindowY: Float = -1f
        private set

    private val vibrator: Vibrator? by lazy {
        runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            }
        }.getOrNull()
    }

    var hapticsEnabled: Boolean = true
    var shouldQueryApzDetail: (() -> Boolean)? = null
    var onApzInputResult: ((handledResult: Int, scrollableDirections: Int, overscrollDirections: Int) -> Unit)? = null

    private var currentSurface: Surface? = null
    private var currentSurfaceControl: SurfaceControl? = null
    private var currentSurfaceGen: Long = 0L
    private var boundDisplaySurface: Surface? = null
    private var boundDisplayW: Int = 0
    private var boundDisplayH: Int = 0
    private var displaySurfaceAttached: Boolean = false
    private var desiredSessionActive: Boolean = false
    private var surfaceUsedByPreviousSession: Boolean = false
    private var pendingGeckoSurfaceRecreate: Boolean = false
    private var surfaceW = 0
    private var surfaceH = 0
    private var windowSurfaceValid = false
    private var windowSurfaceW = 0
    private var windowSurfaceH = 0

    private var lastMaxToolbarHeightPx = 0
    private var lastVerticalClippingPx = 0
    private var lastOriginX = Int.MIN_VALUE
    private var lastOriginY = Int.MIN_VALUE
    private val originScratch = IntArray(2)
    private val mainHandler = Handler(Looper.getMainLooper())

    private var selectionDelegate: BasicSelectionActionDelegate? = findActivity(context)?.let { activity ->
        object : BasicSelectionActionDelegate(activity, true) {
            private var lastSelectedText: String? = null
            private var hadActiveSelection = false

            override fun onShowActionRequest(
                session: GeckoSession,
                selection: GeckoSession.SelectionActionDelegate.Selection,
            ) {
                super.onShowActionRequest(session, selection)
                val text = selection.text
                if (hapticsEnabled && !text.isNullOrEmpty()) {
                    if (!hadActiveSelection) {
                        performSelectionHaptic(isInitial = true)
                    } else if (text != lastSelectedText) {
                        performSelectionHaptic(isInitial = false)
                    }
                    hadActiveSelection = true
                    lastSelectedText = text
                }
            }

            override fun onHideAction(session: GeckoSession, reason: Int) {
                super.onHideAction(session, reason)
                if (reason == GeckoSession.SelectionActionDelegate.HIDE_REASON_NO_SELECTION) {
                    hadActiveSelection = false
                    lastSelectedText = null
                }
            }
        }
    }
    private var autofillSessionRef: WeakReference<Autofill.Session>? = null
    private var onLiveGlStateChanged: ((Boolean) -> Unit)? = null

    private val surfaceCallback = object : SurfaceHolder.Callback {
        override fun surfaceCreated(holder: SurfaceHolder) = Unit

        override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
            if (width <= 0 || height <= 0) return
            windowSurfaceValid = true
            windowSurfaceW = width
            windowSurfaceH = height
            applySurfaceFrameRate(holder.surface)
            surfaceView.getLocationInWindow(originScratch)
            val ox = originScratch[0]
            val oy = originScratch[1]
            if (liveGlassRequested && !glFailed) {
                val renderer = ensureGlRenderer()
                val shouldRecreate = pendingGeckoSurfaceRecreate || surfaceUsedByPreviousSession
                pendingGeckoSurfaceRecreate = false
                renderer.onWindowSurfaceChanged(
                    holder.surface,
                    width,
                    height,
                    ox,
                    oy,
                    forceRecreateGeckoSurface = shouldRecreate,
                )
                notifyLiveGlState()
            } else {
                currentSurface = holder.surface
                currentSurfaceControl = if (Build.VERSION.SDK_INT >= 29) surfaceView.surfaceControl else null
                surfaceW = width
                surfaceH = height
                pushSurfaceInfoToDisplay()
                notifyOriginAndInsets()
            }
        }

        override fun surfaceDestroyed(holder: SurfaceHolder) {
            windowSurfaceValid = false
            windowSurfaceW = 0
            windowSurfaceH = 0
            currentSurface = null
            currentSurfaceControl = null
            boundDisplaySurface = null
            boundDisplayW = 0
            boundDisplayH = 0
            surfaceW = 0
            surfaceH = 0
            // Always pause Gecko's compositor BEFORE destroying the window EGLSurface so
            // Gecko never pushes frames into an unconsumed SurfaceTexture BufferQueue.
            pauseDisplaySurfaceIfAttached()
            val renderer = glRenderer
            if (renderer != null && liveGlassRequested && !glFailed) {
                pendingGeckoSurfaceRecreate = true
                renderer.onWindowSurfaceDestroyed()
            }
        }
    }

    init {
        isFocusable = true
        isFocusableInTouchMode = true
        isHapticFeedbackEnabled = true
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
        descendantFocusability = FOCUS_BLOCK_DESCENDANTS
        setWillNotDraw(false)
        setBackgroundColor(BASE_BG_COLOR)
        addView(surfaceView)
        surfaceView.holder.addCallback(surfaceCallback)

        ViewCompat.setOnApplyWindowInsetsListener(this) { _, insets ->
            val disp = geckoDisplay
            if (disp != null) {
                disp.windowInsetsChanged(insets)
                val safe = insets.getInsets(
                    WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
                )
                disp.safeAreaInsetsChanged(safe.top, safe.right, safe.bottom, safe.left)
            }
            insets
        }
    }

    fun isLiveGlGlassActive(): Boolean = liveGlassRequested && !glFailed && glRenderer?.isReady == true

    fun isDisplaySurfaceAttached(): Boolean = displaySurfaceAttached

    private fun pauseDisplaySurfaceIfAttached(disp: GeckoDisplay? = geckoDisplay) {
        if (disp != null && displaySurfaceAttached) {
            displaySurfaceAttached = false
            runCatching { disp.surfaceDestroyed() }
        }
    }

    fun setDesiredSessionActive(active: Boolean) {
        desiredSessionActive = active
        val sess = session?.takeIf { it.isOpen } ?: return
        val mediaPlaying = com.qbrowse.android.media.MediaPlaybackController.isSessionPlaying(sess)
        if (active) {
            if (displaySurfaceAttached || mediaPlaying) {
                runCatching {
                    sess.setActive(true)
                    sess.setPriorityHint(GeckoSession.PRIORITY_HIGH)
                }
            }
        } else if (!mediaPlaying) {
            runCatching {
                sess.setActive(false)
                sess.setFocused(false)
                sess.setPriorityHint(GeckoSession.PRIORITY_DEFAULT)
            }
        }
    }

    fun setOnLiveGlStateChanged(cb: ((Boolean) -> Unit)?) {
        onLiveGlStateChanged = cb
        cb?.invoke(isLiveGlGlassActive())
    }

    fun setLiveGlassMode(enabled: Boolean) {
        if (enabled == liveGlassRequested && (!enabled || glRenderer != null || glFailed)) {
            return
        }
        liveGlassRequested = enabled
        if (enabled && !glFailed) {
            val renderer = ensureGlRenderer()
            if (windowSurfaceValid && windowSurfaceW > 0 && windowSurfaceH > 0) {
                val surf = surfaceView.holder.surface
                if (surf != null && surf.isValid) {
                    surfaceView.getLocationInWindow(originScratch)
                    renderer.onWindowSurfaceChanged(
                        surf,
                        windowSurfaceW,
                        windowSurfaceH,
                        originScratch[0],
                        originScratch[1],
                    )
                }
            }
        } else {
            val oldRenderer = glRenderer
            glRenderer = null
            oldRenderer?.release()
            glFirstFrameShown = false
            liveGlassRegistry.clearAllActive()
            if (windowSurfaceValid && windowSurfaceW > 0 && windowSurfaceH > 0) {
                val surf = surfaceView.holder.surface
                if (surf != null && surf.isValid) {
                    currentSurface = surf
                    currentSurfaceControl = if (Build.VERSION.SDK_INT >= 29) surfaceView.surfaceControl else null
                    surfaceW = windowSurfaceW
                    surfaceH = windowSurfaceH
                    pushSurfaceInfoToDisplay()
                    notifyOriginAndInsets()
                }
            } else {
                currentSurface = null
                currentSurfaceControl = null
                boundDisplaySurface = null
                boundDisplayW = 0
                boundDisplayH = 0
                surfaceW = 0
                surfaceH = 0
                pauseDisplaySurfaceIfAttached()
            }
        }
        notifyLiveGlState()
    }

    fun applyAdaptiveRefreshRate(isPowerSave: Boolean) {
        powerSaveMode = isPowerSave
        glRenderer?.setLowPowerMode(isPowerSave)
        if (Build.VERSION.SDK_INT >= 35) {
            val category = if (isPowerSave) {
                View.REQUESTED_FRAME_RATE_CATEGORY_NORMAL
            } else {
                View.REQUESTED_FRAME_RATE_CATEGORY_HIGH
            }
            requestedFrameRate = category
            surfaceView.requestedFrameRate = category
        }
        if (windowSurfaceValid) {
            applySurfaceFrameRate(surfaceView.holder.surface)
        }
    }

    fun setPageClearColor(colorInt: Int) {
        pageClearColor = colorInt
        runCatching { session?.takeIf { it.isOpen }?.compositorController?.setClearColor(colorInt) }
        glRenderer?.setClearColor(colorInt)
    }

    fun setSession(newSession: GeckoSession) {
        if (newSession === session) return
        if (!newSession.isOpen) return
        val hadPreviousSession = session != null
        releaseSession()
        session = newSession
        pageClearColor = BASE_BG_COLOR
        glRenderer?.setClearColor(BASE_BG_COLOR)
        runCatching { newSession.compositorController.setClearColor(pageClearColor) }
        runCatching {
            newSession.compositorController.setFirstPaintCallback {
                post {
                    if (!liveGlassRequested || glFailed || glFirstFrameShown) {
                        uncover()
                    }
                }
            }
        }

        val acquired = runCatching { newSession.acquireDisplay() }.getOrNull()
        if (acquired == null) {
            runCatching { newSession.compositorController.setFirstPaintCallback(null) }
            session = null
            return
        }
        geckoDisplay = acquired
        displaySurfaceAttached = false
        boundDisplaySurface = null
        boundDisplayW = 0
        boundDisplayH = 0

        val dm = context.resources.displayMetrics
        val tv = TypedValue()
        val scrollFactor = if (context.theme.resolveAttribute(android.R.attr.listPreferredItemHeight, tv, true)) {
            tv.getDimension(dm)
        } else {
            0.075f * dm.densityDpi
        }
        runCatching {
            newSession.overscrollEdgeEffect.setTheme(context)
            newSession.overscrollEdgeEffect.setInvalidationCallback { postInvalidateOnAnimation() }
        }
        runCatching {
            // Longpress is enabled by default in GeckoView; official GeckoView.setSession() never
            // calls setIsLongpressEnabled(true), which can SIGSEGV in libxul.so when reattaching a
            // warm session whose compositor is paused while mAttached is still true.
            newSession.panZoomController.setScrollFactor(scrollFactor)
        }
        runCatching {
            if (newSession.textInput.view == null) {
                newSession.textInput.setView(this)
            }
            if (newSession.accessibility.view == null) {
                newSession.accessibility.setView(this)
            }
            selectionDelegate?.let {
                if (newSession.selectionActionDelegate == null) {
                    newSession.selectionActionDelegate = it
                }
            }
        }
        if (liveGlassRequested && !glFailed && glRenderer?.isReady == true) {
            if (!windowSurfaceValid) {
                pendingGeckoSurfaceRecreate = true
                currentSurface = null
                currentSurfaceControl = null
            } else if (hadPreviousSession || surfaceUsedByPreviousSession) {
                // Recreate the Gecko SurfaceTexture/Surface/OES texture so the new session never races the old
                // session's compositor disconnecting from the same ANativeWindow BufferQueue.
                pendingGeckoSurfaceRecreate = false
                currentSurface = null
                currentSurfaceControl = null
                glRenderer?.recreateGeckoSurface()
            } else if (currentSurface != null && surfaceW > 0 && surfaceH > 0) {
                pushSurfaceInfoToDisplay()
                notifyOriginAndInsets()
                runCatching {
                    geckoDisplay?.setDynamicToolbarMaxHeight(lastMaxToolbarHeightPx)
                    geckoDisplay?.setVerticalClipping(lastVerticalClippingPx)
                }
            }
        } else if (currentSurface != null && surfaceW > 0 && surfaceH > 0) {
            pushSurfaceInfoToDisplay()
            notifyOriginAndInsets()
            runCatching {
                geckoDisplay?.setDynamicToolbarMaxHeight(lastMaxToolbarHeightPx)
                geckoDisplay?.setVerticalClipping(lastVerticalClippingPx)
            }
        }
        glRenderer?.onSessionSwitched()
        ViewCompat.requestApplyInsets(this)
    }

    fun releaseSession(): GeckoSession? {
        val old = session ?: return null
        val disp = geckoDisplay
        session = null
        geckoDisplay = null
        boundDisplaySurface = null
        boundDisplayW = 0
        boundDisplayH = 0
        if (disp != null) {
            surfaceUsedByPreviousSession = true
        }
        touchGestureSeq++
        // Match GeckoView$Display.release() + GeckoView.releaseSession() teardown order:
        // 1) synchronously pause compositor via surfaceDestroyed() (single-shot if attached)
        // 2) deactivate/unfocus session
        // 3) releaseDisplay()
        // 4) detach callbacks & view references
        pauseDisplaySurfaceIfAttached(disp)
        if (old.isOpen) {
            runCatching { old.setFocused(false) }
            if (!com.qbrowse.android.media.MediaPlaybackController.isSessionPlaying(old)) {
                runCatching {
                    old.setActive(false)
                    old.setPriorityHint(GeckoSession.PRIORITY_DEFAULT)
                }
            }
        }
        if (disp != null) {
            runCatching { old.releaseDisplay(disp) }
        }
        runCatching { old.compositorController.setFirstPaintCallback(null) }
        runCatching { old.overscrollEdgeEffect.setInvalidationCallback(null) }
        runCatching {
            if (old.accessibility.view === this) {
                old.accessibility.setView(null)
            }
        }
        runCatching {
            if (old.textInput.view === this) {
                old.textInput.setView(null)
            }
        }
        runCatching {
            if (selectionDelegate != null && old.selectionActionDelegate === selectionDelegate) {
                old.selectionActionDelegate = null
            }
        }
        return old
    }

    override fun requestNewSurface() {
        mainHandler.post {
            if (liveGlassRequested && !glFailed) {
                glRenderer?.recreateGeckoSurface()
            } else if (windowSurfaceValid && windowSurfaceW > 0 && windowSurfaceH > 0) {
                val surf = surfaceView.holder.surface
                if (surf != null && surf.isValid) {
                    currentSurface = surf
                    currentSurfaceControl = if (Build.VERSION.SDK_INT >= 29) surfaceView.surfaceControl else null
                    surfaceW = windowSurfaceW
                    surfaceH = windowSurfaceH
                    pushSurfaceInfoToDisplay()
                    notifyOriginAndInsets()
                }
            }
        }
    }

    fun setDynamicToolbarMaxHeight(heightPx: Int) {
        val safe = heightPx.coerceAtLeast(0)
        lastMaxToolbarHeightPx = safe
        lastVerticalClippingPx = 0
        geckoDisplay?.let { disp ->
            runCatching {
                disp.setVerticalClipping(0)
                disp.setDynamicToolbarMaxHeight(safe)
            }
        }
    }

    fun setVerticalClipping(clippingPx: Int) {
        lastVerticalClippingPx = clippingPx
        runCatching { geckoDisplay?.setVerticalClipping(clippingPx) }
    }

    fun capturePixels(): GeckoResult<Bitmap> {
        val disp = geckoDisplay
            ?: return GeckoResult.fromException(IllegalStateException("Display not ready"))
        return disp.capturePixels()
    }

    fun refreshWindowOrigin() {
        notifyOriginAndInsets()
    }

    fun requestRedrawAfterResume() {
        if (currentSurface != null && surfaceW > 0 && surfaceH > 0) {
            pushSurfaceInfoToDisplay()
            notifyOriginAndInsets()
        }
        glRenderer?.requestOverlayRedraw()
        if (!liveGlassRequested || glFailed || glFirstFrameShown) {
            uncover()
        }
    }

    fun destroy() {
        releaseSession()
        surfaceView.holder.removeCallback(surfaceCallback)
        onLiveGlStateChanged = null
        onApzInputResult = null
        shouldQueryApzDetail = null
        val renderer = glRenderer
        glRenderer = null
        renderer?.release()
        liveGlassRegistry.clearAllActive()
    }

    override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
        super.onLayout(changed, left, top, right, bottom)
        notifyOriginAndInsets()
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        if (Build.VERSION.SDK_INT >= 35) {
            val category = if (powerSaveMode) {
                View.REQUESTED_FRAME_RATE_CATEGORY_NORMAL
            } else {
                View.REQUESTED_FRAME_RATE_CATEGORY_HIGH
            }
            requestedFrameRate = category
            surfaceView.requestedFrameRate = category
        }
        notifyOriginAndInsets()
        ViewCompat.requestApplyInsets(this)
    }

    override fun onDetachedFromWindow() {
        pauseDisplaySurfaceIfAttached()
        super.onDetachedFromWindow()
    }

    override fun onFocusChanged(gainFocus: Boolean, direction: Int, previouslyFocusedRect: Rect?) {
        super.onFocusChanged(gainFocus, direction, previouslyFocusedRect)
        session?.takeIf { it.isOpen }?.let { runCatching { it.setFocused(gainFocus && hasWindowFocus()) } }
    }

    override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
        super.onWindowFocusChanged(hasWindowFocus)
        session?.takeIf { it.isOpen }?.let { runCatching { it.setFocused(hasWindowFocus && isFocused) } }
    }

    override fun dispatchDraw(canvas: Canvas) {
        super.dispatchDraw(canvas)
        session?.takeIf { it.isOpen }?.let { runCatching { it.overscrollEdgeEffect.draw(canvas) } }
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (event.actionMasked == MotionEvent.ACTION_DOWN || event.actionMasked == MotionEvent.ACTION_UP) {
            lastTouchWindowX = event.rawX
            lastTouchWindowY = event.rawY
        }
        if (event.actionMasked == MotionEvent.ACTION_DOWN) {
            touchGestureSeq++
            requestFocus()
        }
        val sess = session?.takeIf { it.isOpen } ?: return false
        if (!displaySurfaceAttached) return false
        val cb = onApzInputResult
        val queryDetail = cb != null && (shouldQueryApzDetail?.invoke() == true)
        runCatching {
            if (queryDetail) {
                val seq = touchGestureSeq
                sess.panZoomController.onTouchEventForDetailResult(event).accept { detail ->
                    if (detail != null && seq == touchGestureSeq) {
                        onApzInputResult?.invoke(
                            detail.handledResult(),
                            detail.scrollableDirections(),
                            detail.overscrollDirections(),
                        )
                    }
                }
            } else {
                sess.panZoomController.onTouchEvent(event)
            }
        }
        return true
    }

    override fun onGenericMotionEvent(event: MotionEvent): Boolean {
        val sess = session?.takeIf { it.isOpen } ?: return super.onGenericMotionEvent(event)
        if (!displaySurfaceAttached) return super.onGenericMotionEvent(event)
        runCatching { sess.panZoomController.onMotionEvent(event) }
        return true
    }

    override fun getHandler(): Handler =
        runCatching { session?.takeIf { it.isOpen }?.textInput?.getHandler(super.getHandler() ?: mainHandler) }.getOrNull()
            ?: (super.getHandler() ?: mainHandler)

    override fun onCreateInputConnection(outAttrs: EditorInfo): InputConnection? =
        runCatching { session?.takeIf { it.isOpen }?.textInput?.onCreateInputConnection(outAttrs) }.getOrNull()

    override fun onKeyPreIme(keyCode: Int, event: KeyEvent): Boolean =
        super.onKeyPreIme(keyCode, event) || (runCatching { session?.takeIf { it.isOpen }?.textInput?.onKeyPreIme(keyCode, event) }.getOrDefault(false) == true)

    override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean =
        super.onKeyDown(keyCode, event) || (runCatching { session?.takeIf { it.isOpen }?.textInput?.onKeyDown(keyCode, event) }.getOrDefault(false) == true)

    override fun onKeyUp(keyCode: Int, event: KeyEvent): Boolean =
        super.onKeyUp(keyCode, event) || (runCatching { session?.takeIf { it.isOpen }?.textInput?.onKeyUp(keyCode, event) }.getOrDefault(false) == true)

    override fun onKeyLongPress(keyCode: Int, event: KeyEvent): Boolean =
        super.onKeyLongPress(keyCode, event) || (runCatching { session?.takeIf { it.isOpen }?.textInput?.onKeyLongPress(keyCode, event) }.getOrDefault(false) == true)

    override fun onKeyMultiple(keyCode: Int, repeatCount: Int, event: KeyEvent): Boolean =
        super.onKeyMultiple(keyCode, repeatCount, event) ||
            (runCatching { session?.takeIf { it.isOpen }?.textInput?.onKeyMultiple(keyCode, repeatCount, event) }.getOrDefault(false) == true)

    override fun onProvideAutofillVirtualStructure(structure: ViewStructure, flags: Int) {
        val sess = session?.takeIf { it.isOpen } ?: return
        runCatching {
            val af = sess.autofillSession
            autofillSessionRef = WeakReference(af)
            af.fillViewStructure(this, structure, flags)
        }
    }

    override fun autofill(values: SparseArray<AutofillValue>) {
        val af = autofillSessionRef?.get() ?: return
        val textValues = SparseArray<CharSequence>(values.size())
        for (i in 0 until values.size()) {
            val v = values.valueAt(i)
            if (v != null && v.isText) {
                textValues.put(values.keyAt(i), v.textValue)
            }
        }
        af.autofill(textValues)
    }

    private fun ensureGlRenderer(): DualKawaseGlRenderer {
        glRenderer?.let { return it }
        val renderer = DualKawaseGlRenderer(
            registry = liveGlassRegistry,
            onGeckoSurfaceReady = { geckoSurf, w, h, gen ->
                if (!liveGlassRequested || glFailed || !geckoSurf.isValid || gen < currentSurfaceGen) {
                    return@DualKawaseGlRenderer
                }
                currentSurface = geckoSurf
                currentSurfaceControl = null
                currentSurfaceGen = gen
                surfaceW = w
                surfaceH = h
                pushSurfaceInfoToDisplay()
                notifyOriginAndInsets()
                notifyLiveGlState()
            },
            onFirstGeckoFrame = {
                glFirstFrameShown = true
                uncover()
                notifyLiveGlState()
            },
            onGlError = {
                glFailed = true
                val old = glRenderer
                glRenderer = null
                old?.release()
                liveGlassRegistry.clearAllActive()
                if (windowSurfaceValid && windowSurfaceW > 0 && windowSurfaceH > 0) {
                    val surf = surfaceView.holder.surface
                    if (surf != null && surf.isValid) {
                        currentSurface = surf
                        currentSurfaceControl = if (Build.VERSION.SDK_INT >= 29) surfaceView.surfaceControl else null
                        surfaceW = windowSurfaceW
                        surfaceH = windowSurfaceH
                        pushSurfaceInfoToDisplay()
                        notifyOriginAndInsets()
                    }
                }
                notifyLiveGlState()
            },
        )
        glRenderer = renderer
        renderer.setLowPowerMode(powerSaveMode)
        renderer.start()
        return renderer
    }

    private fun pushSurfaceInfoToDisplay() {
        if (liveGlassRequested && !glFailed && !windowSurfaceValid) return
        val sess = session
        if (sess == null || !sess.isOpen) return
        val disp = geckoDisplay ?: return
        val surf = currentSurface ?: return
        if (!surf.isValid || surfaceW <= 0 || surfaceH <= 0) return
        if (boundDisplaySurface === surf && boundDisplayW == surfaceW && boundDisplayH == surfaceH) {
            runCatching {
                disp.setDynamicToolbarMaxHeight(lastMaxToolbarHeightPx)
                disp.setVerticalClipping(lastVerticalClippingPx)
            }
            return
        }
        val builder = GeckoDisplay.SurfaceInfo.Builder(surf)
            .newSurfaceProvider(this)
            .size(surfaceW, surfaceH)
        currentSurfaceControl?.let { builder.surfaceControl(it) }
        runCatching {
            disp.surfaceChanged(builder.build())
            displaySurfaceAttached = true
            boundDisplaySurface = surf
            boundDisplayW = surfaceW
            boundDisplayH = surfaceH
            surfaceUsedByPreviousSession = true
            disp.setDynamicToolbarMaxHeight(lastMaxToolbarHeightPx)
            disp.setVerticalClipping(lastVerticalClippingPx)
            if (desiredSessionActive && sess.isOpen) {
                sess.setActive(true)
                sess.setPriorityHint(GeckoSession.PRIORITY_HIGH)
                if (hasWindowFocus() && isFocused) {
                    sess.setFocused(true)
                }
            }
        }
    }

    private fun notifyOriginAndInsets() {
        surfaceView.getLocationInWindow(originScratch)
        val winX = originScratch[0]
        val winY = originScratch[1]
        glRenderer?.updateSurfaceOrigin(winX, winY)
        val disp = geckoDisplay ?: return
        surfaceView.getLocationOnScreen(originScratch)
        val scrX = originScratch[0]
        val scrY = originScratch[1]
        if (scrX != lastOriginX || scrY != lastOriginY) {
            lastOriginX = scrX
            lastOriginY = scrY
            runCatching { disp.screenOriginChanged(scrX, scrY) }
        }
        val rootInsets = ViewCompat.getRootWindowInsets(this)
        if (rootInsets != null) {
            val safe = rootInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
            )
            runCatching { disp.safeAreaInsetsChanged(safe.top, safe.right, safe.bottom, safe.left) }
        }
    }

    private fun uncover() {
        surfaceView.setBackgroundColor(Color.TRANSPARENT)
    }

    private fun applySurfaceFrameRate(surface: Surface?) {
        if (surface == null || !surface.isValid) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val maxHz = runCatching {
                (display ?: context.display)?.supportedModes?.maxOfOrNull { it.refreshRate }
            }.getOrNull()?.takeIf { it >= 60f } ?: 120f
            val targetRate = if (powerSaveMode) 60f else maxHz
            runCatching {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    surface.setFrameRate(
                        targetRate,
                        Surface.FRAME_RATE_COMPATIBILITY_DEFAULT,
                        Surface.CHANGE_FRAME_RATE_ONLY_IF_SEAMLESS,
                    )
                } else {
                    surface.setFrameRate(
                        targetRate,
                        Surface.FRAME_RATE_COMPATIBILITY_DEFAULT,
                    )
                }
            }
        }
    }

    private fun performSelectionHaptic(isInitial: Boolean) {
        val now = SystemClock.uptimeMillis()
        if (!isInitial && now - lastSelectionHapticMs < 28L) return
        lastSelectionHapticMs = now

        val vib = vibrator
        if (vib != null && vib.hasVibrator() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val primitive = if (isInitial) {
                VibrationEffect.Composition.PRIMITIVE_CLICK
            } else {
                VibrationEffect.Composition.PRIMITIVE_LOW_TICK
            }
            val scale = if (isInitial) 0.72f else 0.42f
            val supported = runCatching { vib.areAllPrimitivesSupported(primitive) }.getOrDefault(false)
            if (supported) {
                val ok = runCatching {
                    val effect = VibrationEffect.startComposition()
                        .addPrimitive(primitive, scale)
                        .compose()
                    vib.vibrate(effect)
                    true
                }.getOrDefault(false)
                if (ok) return
            }
        }
        val fallback = if (isInitial) {
            HapticFeedbackConstants.CONTEXT_CLICK
        } else if (Build.VERSION.SDK_INT >= 34) {
            HapticFeedbackConstants.SEGMENT_FREQUENT_TICK
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            HapticFeedbackConstants.TEXT_HANDLE_MOVE
        } else {
            HapticFeedbackConstants.CLOCK_TICK
        }
        performHapticFeedback(fallback)
    }

    private fun notifyLiveGlState() {
        onLiveGlStateChanged?.invoke(isLiveGlGlassActive())
    }

    private tailrec fun findActivity(ctx: Context): Activity? = when (ctx) {
        is Activity -> ctx
        is ContextWrapper -> findActivity(ctx.baseContext)
        else -> null
    }
}
