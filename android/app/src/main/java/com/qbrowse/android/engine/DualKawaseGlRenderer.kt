package com.qbrowse.android.engine

import android.graphics.SurfaceTexture
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLSurface
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.opengl.Matrix
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.os.Process
import android.util.Log
import android.view.Choreographer
import android.view.Surface
import com.qbrowse.android.ui.components.LiveGlassRegistry
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * Dedicated on-demand GLES 2.0/3.0 renderer driving a [android.view.SurfaceView] with
 * zero-CPU-copy GeckoView [SurfaceTexture] sampling and a 1/4-res Dual-Kawase blur pyramid.
 * Renders only when Gecko delivers a frame or [LiveGlassRegistry] changes (0% idle wakeups).
 */
class DualKawaseGlRenderer(
    private val registry: LiveGlassRegistry,
    private val onGeckoSurfaceReady: (surface: Surface, width: Int, height: Int, generation: Long) -> Unit,
    private val onFirstGeckoFrame: () -> Unit,
    private val onGlError: () -> Unit,
) {
    companion object {
        private const val TAG = "DualKawaseGlRenderer"
        private const val MAX_REGIONS = LiveGlassRegistry.MAX_REGIONS

        private val QUAD_VERTS = floatArrayOf(
            -1f, -1f, 0f, 0f,
            1f, -1f, 1f, 0f,
            -1f, 1f, 0f, 1f,
            1f, 1f, 1f, 1f,
        )

        private const val VERT_STANDARD = """
            #version 100
            attribute vec2 aPos;
            attribute vec2 aUv;
            varying vec2 vUv;
            void main() {
                vUv = aUv;
                gl_Position = vec4(aPos, 0.0, 1.0);
            }
        """

        private const val FRAG_OES_DOWN = """
            #version 100
            #extension GL_OES_EGL_image_external : require
            precision mediump float;
            uniform samplerExternalOES uTex;
            uniform mat4 uTexMatrix;
            uniform vec2 uHalfPixel;
            varying vec2 vUv;
            vec2 toOesUv(vec2 baseUv) {
                vec2 clamped = clamp(baseUv, vec2(0.001), vec2(0.999));
                return (uTexMatrix * vec4(clamped, 0.0, 1.0)).xy;
            }
            void main() {
                vec3 sum = texture2D(uTex, toOesUv(vUv)).rgb * 4.0;
                sum += texture2D(uTex, toOesUv(vUv - uHalfPixel)).rgb;
                sum += texture2D(uTex, toOesUv(vUv + uHalfPixel)).rgb;
                sum += texture2D(uTex, toOesUv(vUv + vec2(uHalfPixel.x, -uHalfPixel.y))).rgb;
                sum += texture2D(uTex, toOesUv(vUv - vec2(uHalfPixel.x, -uHalfPixel.y))).rgb;
                gl_FragColor = vec4(sum * 0.125, 1.0);
            }
        """

        private const val FRAG_KAWASE_DOWN = """
            #version 100
            precision mediump float;
            uniform sampler2D uTex;
            uniform vec2 uHalfPixel;
            varying vec2 vUv;
            void main() {
                vec3 sum = texture2D(uTex, vUv).rgb * 4.0;
                sum += texture2D(uTex, vUv - uHalfPixel).rgb;
                sum += texture2D(uTex, vUv + uHalfPixel).rgb;
                sum += texture2D(uTex, vUv + vec2(uHalfPixel.x, -uHalfPixel.y)).rgb;
                sum += texture2D(uTex, vUv - vec2(uHalfPixel.x, -uHalfPixel.y)).rgb;
                gl_FragColor = vec4(sum * 0.125, 1.0);
            }
        """

        private const val FRAG_KAWASE_UP = """
            #version 100
            precision mediump float;
            uniform sampler2D uTex;
            uniform vec2 uHalfPixel;
            varying vec2 vUv;
            void main() {
                vec2 hp = uHalfPixel;
                vec3 sum = texture2D(uTex, vUv + vec2(-hp.x * 2.0, 0.0)).rgb;
                sum += texture2D(uTex, vUv + vec2(-hp.x, hp.y)).rgb * 2.0;
                sum += texture2D(uTex, vUv + vec2(0.0, hp.y * 2.0)).rgb;
                sum += texture2D(uTex, vUv + vec2(hp.x, hp.y)).rgb * 2.0;
                sum += texture2D(uTex, vUv + vec2(hp.x * 2.0, 0.0)).rgb;
                sum += texture2D(uTex, vUv + vec2(hp.x, -hp.y)).rgb * 2.0;
                sum += texture2D(uTex, vUv + vec2(0.0, -hp.y * 2.0)).rgb;
                sum += texture2D(uTex, vUv + vec2(-hp.x, -hp.y)).rgb * 2.0;
                gl_FragColor = vec4(sum * (1.0 / 12.0), 1.0);
            }
        """

        private const val FRAG_COMPOSITE = """
            #version 100
            #extension GL_OES_EGL_image_external : require
            precision highp float;
            uniform samplerExternalOES uSharpTex;
            uniform sampler2D uBlurTex;
            uniform mat4 uTexMatrix;
            uniform vec2 uViewportSize;
            uniform float uHasGeckoFrame;
            uniform int uRegionCount;
            uniform vec4 uRect0;
            uniform vec4 uRect1;
            uniform vec4 uRect2;
            uniform vec4 uRect3;
            uniform vec4 uRect4;
            uniform vec4 uRect5;
            uniform vec4 uRad0;
            uniform vec4 uRad1;
            uniform vec4 uRad2;
            uniform vec4 uRad3;
            uniform vec4 uRad4;
            uniform vec4 uRad5;
            uniform vec2 uParam0;
            uniform vec2 uParam1;
            uniform vec2 uParam2;
            uniform vec2 uParam3;
            uniform vec2 uParam4;
            uniform vec2 uParam5;
            uniform float uTintOpacity;
            uniform vec3 uClearColor;
            varying vec2 vUv;

            float sdRoundedBox4(vec2 p, vec2 b, vec4 r) {
                vec2 rSide = (p.x > 0.0) ? r.xy : r.zw;
                float radius = (p.y > 0.0) ? rSide.y : rSide.x;
                vec2 q = abs(p) - b + vec2(radius);
                return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - radius;
            }

            void evalRegion(
                vec2 fragTopLeft,
                vec4 rect,
                vec4 rad,
                vec2 param,
                inout float bestCov,
                inout float activeVFrac,
                inout float activeTintScale
            ) {
                vec2 p = fragTopLeft - rect.xy;
                float d = sdRoundedBox4(p, rect.zw, rad);
                float cov = clamp(0.5 - d, 0.0, 1.0) * param.x;
                if (cov > bestCov) {
                    bestCov = cov;
                    activeVFrac = clamp((fragTopLeft.y - (rect.y - rect.w)) / max(rect.w * 2.0, 1.0), 0.0, 1.0);
                    activeTintScale = param.y;
                }
            }

            void main() {
                if (uHasGeckoFrame < 0.5) {
                    gl_FragColor = vec4(uClearColor, 1.0);
                    return;
                }
                vec2 sharpUv = (uTexMatrix * vec4(vUv, 0.0, 1.0)).xy;
                vec3 sharp = texture2D(uSharpTex, sharpUv).rgb;
                if (uRegionCount <= 0) {
                    gl_FragColor = vec4(sharp, 1.0);
                    return;
                }
                vec2 fragTopLeft = vec2(gl_FragCoord.x, uViewportSize.y - gl_FragCoord.y);
                float bestCov = 0.0;
                float activeVFrac = 0.0;
                float activeTintScale = 1.0;

                if (uRegionCount > 0) evalRegion(fragTopLeft, uRect0, uRad0, uParam0, bestCov, activeVFrac, activeTintScale);
                if (uRegionCount > 1) evalRegion(fragTopLeft, uRect1, uRad1, uParam1, bestCov, activeVFrac, activeTintScale);
                if (uRegionCount > 2) evalRegion(fragTopLeft, uRect2, uRad2, uParam2, bestCov, activeVFrac, activeTintScale);
                if (uRegionCount > 3) evalRegion(fragTopLeft, uRect3, uRad3, uParam3, bestCov, activeVFrac, activeTintScale);
                if (uRegionCount > 4) evalRegion(fragTopLeft, uRect4, uRad4, uParam4, bestCov, activeVFrac, activeTintScale);
                if (uRegionCount > 5) evalRegion(fragTopLeft, uRect5, uRad5, uParam5, bestCov, activeVFrac, activeTintScale);

                if (bestCov <= 0.002) {
                    gl_FragColor = vec4(sharp, 1.0);
                    return;
                }

                vec3 blurred = texture2D(uBlurTex, vUv).rgb;
                float luma = dot(blurred, vec3(0.299, 0.587, 0.114));
                vec3 vibrant = clamp(mix(vec3(luma), blurred, 1.22), 0.0, 1.0);
                float brightBoost = clamp(luma - 0.35, 0.0, 0.65) * 0.56;
                float tintMix = clamp((uTintOpacity * 0.84 + brightBoost) * activeTintScale, 0.18, 0.86);
                vec3 baseDark = mix(vec3(0.055, 0.067, 0.094), vec3(0.031, 0.039, 0.063), activeVFrac);
                vec3 glass = mix(vibrant, baseDark, tintMix);
                gl_FragColor = vec4(mix(sharp, glass, bestCov), 1.0);
            }
        """
    }

    private val glThread = HandlerThread("QBrowse-GL", Process.THREAD_PRIORITY_DISPLAY)
    private lateinit var glHandler: Handler
    private val mainHandler = Handler(Looper.getMainLooper())
    private val started = AtomicBoolean(false)
    private val released = AtomicBoolean(false)

    @Volatile
    var isReady: Boolean = false
        private set

    private val geckoFramePending = AtomicBoolean(false)
    private val immediateFramePosted = AtomicBoolean(false)
    private val overlayDirty = AtomicBoolean(false)
    private val blurDirty = AtomicBoolean(true)
    private var blurTexValid = false
    private val frameScheduled = AtomicBoolean(false)
    @Volatile
    private var clearR = 0.031f
    @Volatile
    private var clearG = 0.043f
    @Volatile
    private var clearB = 0.063f
    @Volatile
    private var lowPowerMode = false
    private var lastBlurRebuildNs = 0L
    private val blurSettleScheduled = AtomicBoolean(false)
    private val blurSettleRunnable = Runnable {
        blurSettleScheduled.set(false)
        if (!released.get()) {
            blurDirty.set(true)
            scheduleFrame()
        }
    }

    fun setLowPowerMode(enabled: Boolean) {
        lowPowerMode = enabled
    }

    fun setClearColor(colorInt: Int) {
        clearR = android.graphics.Color.red(colorInt) / 255f
        clearG = android.graphics.Color.green(colorInt) / 255f
        clearB = android.graphics.Color.blue(colorInt) / 255f
        overlayDirty.set(true)
        if (!hasGeckoFrame) scheduleFrame()
    }

    @Volatile
    private var surfaceOriginX = 0f

    @Volatile
    private var surfaceOriginY = 0f

    private var viewportW = 0
    private var viewportH = 0
    private var halfW = 0
    private var halfH = 0
    private var quarterW = 0
    private var quarterH = 0

    private var hasGeckoFrame = false
    private var notifiedFirstFrame = false

    private var eglDisplay: EGLDisplay = EGL14.EGL_NO_DISPLAY
    private var eglConfig: EGLConfig? = null
    private var eglContext: EGLContext = EGL14.EGL_NO_CONTEXT
    private var pbufferSurface: EGLSurface = EGL14.EGL_NO_SURFACE
    private var windowSurface: EGLSurface = EGL14.EGL_NO_SURFACE

    private var oesTexId = 0
    private var geckoSurfaceTexture: SurfaceTexture? = null
    private var geckoSurface: Surface? = null
    private val surfaceGeneration = AtomicLong(0L)
    private data class RetiredGeckoSurface(
        val surface: Surface?,
        val surfaceTexture: SurfaceTexture?,
        val oesTexId: Int,
    )
    private val retiredSurfaces = mutableListOf<RetiredGeckoSurface>()

    fun currentSurfaceGeneration(): Long = surfaceGeneration.get()

    private var fboHalf = 0
    private var texHalf = 0
    private var fboQuarter = 0
    private var texQuarter = 0
    private var fboOut = 0
    private var texOut = 0

    private var oesDownProgram = 0
    private var oesDownPosLoc = -1
    private var oesDownUvLoc = -1
    private var oesDownTexLoc = -1
    private var oesDownMatLoc = -1
    private var oesDownHalfPxLoc = -1

    private var kawaseDownProgram = 0
    private var kawaseDownPosLoc = -1
    private var kawaseDownUvLoc = -1
    private var kawaseDownTexLoc = -1
    private var kawaseDownHalfPxLoc = -1

    private var kawaseUpProgram = 0
    private var kawaseUpPosLoc = -1
    private var kawaseUpUvLoc = -1
    private var kawaseUpTexLoc = -1
    private var kawaseUpHalfPxLoc = -1

    private var compositeProgram = 0
    private var compPosLoc = -1
    private var compUvLoc = -1
    private var compSharpTexLoc = -1
    private var compBlurTexLoc = -1
    private var compMatLoc = -1
    private var compViewportLoc = -1
    private var compHasFrameLoc = -1
    private var compCountLoc = -1
    private val compRectLocs = IntArray(MAX_REGIONS) { -1 }
    private val compRadLocs = IntArray(MAX_REGIONS) { -1 }
    private val compParamLocs = IntArray(MAX_REGIONS) { -1 }
    private var compTintLoc = -1
    private var compClearColorLoc = -1

    private var choreographer: Choreographer? = null
    private val frameCallback = Choreographer.FrameCallback {
        frameScheduled.set(false)
        if (!released.get()) {
            renderFrame()
        }
    }

    private val texMatrix = FloatArray(16).apply { Matrix.setIdentityM(this, 0) }
    private val snapRects = FloatArray(MAX_REGIONS * 4)
    private val snapRadii = FloatArray(MAX_REGIONS * 4)
    private val snapParams = FloatArray(MAX_REGIONS * 2)

    private val quadBuffer: FloatBuffer = ByteBuffer
        .allocateDirect(QUAD_VERTS.size * 4)
        .order(ByteOrder.nativeOrder())
        .asFloatBuffer()
        .apply {
            put(QUAD_VERTS)
            position(0)
        }

    fun start() {
        if (!started.compareAndSet(false, true)) return
        glThread.start()
        glHandler = Handler(glThread.looper)
        glHandler.post { initGl() }
    }

    fun onWindowSurfaceChanged(
        surface: Surface,
        width: Int,
        height: Int,
        originX: Int,
        originY: Int,
        forceRecreateGeckoSurface: Boolean = false,
    ) {
        if (released.get() || width <= 0 || height <= 0) return
        start()
        glHandler.post {
            if (released.get() || !surface.isValid) return@post
            surfaceOriginX = originX.toFloat()
            surfaceOriginY = originY.toFloat()
            viewportW = width
            viewportH = height
            if (!isReady) {
                initGl()
                if (!isReady) return@post
            }
            if (windowSurface != EGL14.EGL_NO_SURFACE) {
                EGL14.eglMakeCurrent(eglDisplay, pbufferSurface, pbufferSurface, eglContext)
                EGL14.eglDestroySurface(eglDisplay, windowSurface)
                windowSurface = EGL14.EGL_NO_SURFACE
            }
            if (!surface.isValid) return@post
            val cfg = eglConfig ?: return@post
            val ws = EGL14.eglCreateWindowSurface(eglDisplay, cfg, surface, intArrayOf(EGL14.EGL_NONE), 0)
            if (ws == null || ws == EGL14.EGL_NO_SURFACE) {
                failGl("eglCreateWindowSurface failed: ${EGL14.eglGetError()}")
                return@post
            }
            windowSurface = ws
            if (!EGL14.eglMakeCurrent(eglDisplay, windowSurface, windowSurface, eglContext)) {
                failGl("eglMakeCurrent(windowSurface) failed: ${EGL14.eglGetError()}")
                return@post
            }
            allocateFbos(width, height)
            blurDirty.set(true)
            overlayDirty.set(true)
            val existingSurf = geckoSurface
            val needFresh = forceRecreateGeckoSurface || existingSurf == null || !existingSurf.isValid
            if (needFresh) {
                val oldSurface = geckoSurface
                val oldSt = geckoSurfaceTexture
                val oldTexId = oesTexId
                geckoSurface = null
                geckoSurfaceTexture = null
                oesTexId = 0
                scheduleRetireGeckoSurface(oldSurface, oldSt, oldTexId)
                hasGeckoFrame = false
                blurTexValid = false
                val newTexId = createFreshOesTexture()
                val st = SurfaceTexture(newTexId)
                st.setDefaultBufferSize(width, height)
                val gen = surfaceGeneration.incrementAndGet()
                st.setOnFrameAvailableListener(
                    {
                        if (!released.get() && surfaceGeneration.get() == gen) {
                            geckoFramePending.set(true)
                            scheduleImmediateGeckoFrame()
                        }
                    },
                    glHandler,
                )
                val newSurf = Surface(st)
                oesTexId = newTexId
                geckoSurfaceTexture = st
                geckoSurface = newSurf
                mainHandler.post {
                    if (!released.get() && surfaceGeneration.get() == gen && newSurf.isValid) {
                        onGeckoSurfaceReady(newSurf, width, height, gen)
                    }
                }
            } else {
                geckoSurfaceTexture?.setDefaultBufferSize(width, height)
                val gs = existingSurf
                val gen = surfaceGeneration.get()
                mainHandler.post {
                    if (!released.get() && surfaceGeneration.get() == gen && gs.isValid) {
                        onGeckoSurfaceReady(gs, width, height, gen)
                    }
                }
            }
            scheduleFrame()
        }
    }

    fun onWindowSurfaceDestroyed() {
        if (!started.get() || released.get()) return
        // Invalidate any in-flight mainHandler onGeckoSurfaceReady callback posted before destroy.
        surfaceGeneration.incrementAndGet()
        geckoFramePending.set(false)
        val latch = CountDownLatch(1)
        val posted = glHandler.post {
            try {
                if (frameScheduled.getAndSet(false)) {
                    choreographer?.removeFrameCallback(frameCallback)
                }
                if (blurSettleScheduled.getAndSet(false)) {
                    glHandler.removeCallbacks(blurSettleRunnable)
                }
                if (windowSurface != EGL14.EGL_NO_SURFACE && eglDisplay != EGL14.EGL_NO_DISPLAY) {
                    EGL14.eglMakeCurrent(eglDisplay, pbufferSurface, pbufferSurface, eglContext)
                    EGL14.eglDestroySurface(eglDisplay, windowSurface)
                    windowSurface = EGL14.EGL_NO_SURFACE
                }
            } catch (t: Throwable) {
                Log.w(TAG, "Error destroying window EGLSurface", t)
            } finally {
                latch.countDown()
            }
        }
        if (posted) {
            runCatching { latch.await(400L, TimeUnit.MILLISECONDS) }
        }
    }

    fun updateSurfaceOrigin(originX: Int, originY: Int) {
        val ox = originX.toFloat()
        val oy = originY.toFloat()
        if (surfaceOriginX != ox || surfaceOriginY != oy) {
            surfaceOriginX = ox
            surfaceOriginY = oy
            overlayDirty.set(true)
            scheduleFrame()
        }
    }

    fun requestOverlayRedraw() {
        if (released.get() || !started.get()) return
        overlayDirty.set(true)
        scheduleFrame()
    }

    fun onSessionSwitched() {
        if (released.get() || !started.get()) return
        blurDirty.set(true)
        overlayDirty.set(true)
        scheduleFrame()
    }

    private fun createFreshOesTexture(): Int {
        val texIds = IntArray(1)
        GLES20.glGenTextures(1, texIds, 0)
        val id = texIds[0]
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, id)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
        return id
    }

    private fun releaseRetiredEntry(entry: RetiredGeckoSurface) {
        runCatching { entry.surfaceTexture?.setOnFrameAvailableListener(null) }
        runCatching { entry.surface?.release() }
        runCatching { entry.surfaceTexture?.release() }
        if (entry.oesTexId != 0 && eglDisplay != EGL14.EGL_NO_DISPLAY && eglContext != EGL14.EGL_NO_CONTEXT) {
            runCatching {
                val surf = if (windowSurface != EGL14.EGL_NO_SURFACE) windowSurface else pbufferSurface
                if (surf != EGL14.EGL_NO_SURFACE) {
                    EGL14.eglMakeCurrent(eglDisplay, surf, surf, eglContext)
                }
                GLES20.glDeleteTextures(1, intArrayOf(entry.oesTexId), 0)
            }
        }
    }

    private fun scheduleRetireGeckoSurface(
        oldSurface: Surface?,
        oldSt: SurfaceTexture?,
        oldTexId: Int,
        delayMs: Long = 450L,
    ) {
        if (oldSurface == null && oldSt == null && oldTexId == 0) return
        runCatching { oldSt?.setOnFrameAvailableListener(null) }
        val entry = RetiredGeckoSurface(oldSurface, oldSt, oldTexId)
        retiredSurfaces.add(entry)
        glHandler.postDelayed(
            {
                if (released.get()) return@postDelayed
                if (retiredSurfaces.remove(entry)) {
                    releaseRetiredEntry(entry)
                }
            },
            delayMs,
        )
    }

    fun recreateGeckoSurface() {
        if (released.get() || !started.get()) return
        glHandler.post {
            if (released.get() || !isReady) return@post
            if (eglDisplay != EGL14.EGL_NO_DISPLAY && eglContext != EGL14.EGL_NO_CONTEXT) {
                val targetSurf = if (windowSurface != EGL14.EGL_NO_SURFACE) windowSurface else pbufferSurface
                if (targetSurf != EGL14.EGL_NO_SURFACE) {
                    EGL14.eglMakeCurrent(eglDisplay, targetSurf, targetSurf, eglContext)
                }
            }
            val oldSurface = geckoSurface
            val oldSt = geckoSurfaceTexture
            val oldTexId = oesTexId
            geckoSurface = null
            geckoSurfaceTexture = null
            oesTexId = 0
            scheduleRetireGeckoSurface(oldSurface, oldSt, oldTexId)

            hasGeckoFrame = false
            blurTexValid = false
            blurDirty.set(true)
            overlayDirty.set(true)
            if (viewportW > 0 && viewportH > 0) {
                val newTexId = createFreshOesTexture()
                val st = SurfaceTexture(newTexId)
                st.setDefaultBufferSize(viewportW, viewportH)
                val gen = surfaceGeneration.incrementAndGet()
                st.setOnFrameAvailableListener(
                    {
                        if (!released.get() && surfaceGeneration.get() == gen) {
                            geckoFramePending.set(true)
                            scheduleImmediateGeckoFrame()
                        }
                    },
                    glHandler,
                )
                val newSurf = Surface(st)
                oesTexId = newTexId
                geckoSurfaceTexture = st
                geckoSurface = newSurf
                val w = viewportW
                val h = viewportH
                if (windowSurface != EGL14.EGL_NO_SURFACE) {
                    mainHandler.post {
                        if (!released.get() && surfaceGeneration.get() == gen && newSurf.isValid) {
                            onGeckoSurfaceReady(newSurf, w, h, gen)
                        }
                    }
                }
            }
            scheduleFrame()
        }
    }

    fun release() {
        if (!released.compareAndSet(false, true)) return
        registry.setOnChangedListener(null)
        if (!started.get()) return
        val latch = CountDownLatch(1)
        val posted = glHandler.post {
            try {
                cleanupGlLocked()
            } finally {
                latch.countDown()
            }
        }
        if (posted) {
            runCatching { latch.await(500L, TimeUnit.MILLISECONDS) }
        }
        glThread.quitSafely()
    }

    private fun scheduleImmediateGeckoFrame() {
        if (released.get() || !started.get()) return
        if (!immediateFramePosted.compareAndSet(false, true)) return
        glHandler.post {
            immediateFramePosted.set(false)
            if (!released.get() && isReady && windowSurface != EGL14.EGL_NO_SURFACE) {
                renderFrame()
            }
        }
    }

    private fun scheduleFrame() {
        if (released.get() || !started.get()) return
        if (!frameScheduled.compareAndSet(false, true)) return
        glHandler.post {
            if (released.get() || !isReady || windowSurface == EGL14.EGL_NO_SURFACE) {
                frameScheduled.set(false)
                return@post
            }
            val ch = choreographer ?: Choreographer.getInstance().also { choreographer = it }
            ch.postFrameCallback(frameCallback)
        }
    }

    private fun initGl() {
        if (isReady || released.get()) return
        try {
            val display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
            if (display == EGL14.EGL_NO_DISPLAY) {
                failGl("EGL_NO_DISPLAY")
                return
            }
            val versions = IntArray(2)
            if (!EGL14.eglInitialize(display, versions, 0, versions, 1)) {
                failGl("eglInitialize failed")
                return
            }
            eglDisplay = display

            val attribList = intArrayOf(
                EGL14.EGL_RED_SIZE, 8,
                EGL14.EGL_GREEN_SIZE, 8,
                EGL14.EGL_BLUE_SIZE, 8,
                EGL14.EGL_ALPHA_SIZE, 8,
                EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
                EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT or EGL14.EGL_PBUFFER_BIT,
                EGL14.EGL_NONE,
            )
            val configs = arrayOfNulls<EGLConfig>(1)
            val numConfigs = IntArray(1)
            if (!EGL14.eglChooseConfig(display, attribList, 0, configs, 0, 1, numConfigs, 0) ||
                numConfigs[0] <= 0 || configs[0] == null
            ) {
                failGl("eglChooseConfig failed")
                return
            }
            val cfg = configs[0]!!
            eglConfig = cfg

            var ctx = EGL14.eglCreateContext(
                display,
                cfg,
                EGL14.EGL_NO_CONTEXT,
                intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 3, EGL14.EGL_NONE),
                0,
            )
            if (ctx == null || ctx == EGL14.EGL_NO_CONTEXT) {
                ctx = EGL14.eglCreateContext(
                    display,
                    cfg,
                    EGL14.EGL_NO_CONTEXT,
                    intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE),
                    0,
                )
            }
            if (ctx == null || ctx == EGL14.EGL_NO_CONTEXT) {
                failGl("eglCreateContext failed")
                return
            }
            eglContext = ctx

            val pb = EGL14.eglCreatePbufferSurface(
                display,
                cfg,
                intArrayOf(EGL14.EGL_WIDTH, 1, EGL14.EGL_HEIGHT, 1, EGL14.EGL_NONE),
                0,
            )
            if (pb == null || pb == EGL14.EGL_NO_SURFACE) {
                failGl("eglCreatePbufferSurface failed")
                return
            }
            pbufferSurface = pb
            if (!EGL14.eglMakeCurrent(display, pb, pb, ctx)) {
                failGl("eglMakeCurrent(pbuffer) failed")
                return
            }

            GLES20.glDisable(GLES20.GL_DEPTH_TEST)
            GLES20.glDisable(GLES20.GL_BLEND)
            GLES20.glDisable(GLES20.GL_SCISSOR_TEST)
            GLES20.glDisable(GLES20.GL_CULL_FACE)
            blurTexValid = false

            oesDownProgram = linkProgram(VERT_STANDARD, FRAG_OES_DOWN)
            oesDownPosLoc = GLES20.glGetAttribLocation(oesDownProgram, "aPos")
            oesDownUvLoc = GLES20.glGetAttribLocation(oesDownProgram, "aUv")
            oesDownTexLoc = GLES20.glGetUniformLocation(oesDownProgram, "uTex")
            oesDownMatLoc = GLES20.glGetUniformLocation(oesDownProgram, "uTexMatrix")
            oesDownHalfPxLoc = GLES20.glGetUniformLocation(oesDownProgram, "uHalfPixel")

            kawaseDownProgram = linkProgram(VERT_STANDARD, FRAG_KAWASE_DOWN)
            kawaseDownPosLoc = GLES20.glGetAttribLocation(kawaseDownProgram, "aPos")
            kawaseDownUvLoc = GLES20.glGetAttribLocation(kawaseDownProgram, "aUv")
            kawaseDownTexLoc = GLES20.glGetUniformLocation(kawaseDownProgram, "uTex")
            kawaseDownHalfPxLoc = GLES20.glGetUniformLocation(kawaseDownProgram, "uHalfPixel")

            kawaseUpProgram = linkProgram(VERT_STANDARD, FRAG_KAWASE_UP)
            kawaseUpPosLoc = GLES20.glGetAttribLocation(kawaseUpProgram, "aPos")
            kawaseUpUvLoc = GLES20.glGetAttribLocation(kawaseUpProgram, "aUv")
            kawaseUpTexLoc = GLES20.glGetUniformLocation(kawaseUpProgram, "uTex")
            kawaseUpHalfPxLoc = GLES20.glGetUniformLocation(kawaseUpProgram, "uHalfPixel")

            compositeProgram = linkProgram(VERT_STANDARD, FRAG_COMPOSITE)
            compPosLoc = GLES20.glGetAttribLocation(compositeProgram, "aPos")
            compUvLoc = GLES20.glGetAttribLocation(compositeProgram, "aUv")
            compSharpTexLoc = GLES20.glGetUniformLocation(compositeProgram, "uSharpTex")
            compBlurTexLoc = GLES20.glGetUniformLocation(compositeProgram, "uBlurTex")
            compMatLoc = GLES20.glGetUniformLocation(compositeProgram, "uTexMatrix")
            compViewportLoc = GLES20.glGetUniformLocation(compositeProgram, "uViewportSize")
            compHasFrameLoc = GLES20.glGetUniformLocation(compositeProgram, "uHasGeckoFrame")
            compCountLoc = GLES20.glGetUniformLocation(compositeProgram, "uRegionCount")
            for (i in 0 until MAX_REGIONS) {
                compRectLocs[i] = GLES20.glGetUniformLocation(compositeProgram, "uRect$i")
                compRadLocs[i] = GLES20.glGetUniformLocation(compositeProgram, "uRad$i")
                compParamLocs[i] = GLES20.glGetUniformLocation(compositeProgram, "uParam$i")
            }
            compTintLoc = GLES20.glGetUniformLocation(compositeProgram, "uTintOpacity")
            compClearColorLoc = GLES20.glGetUniformLocation(compositeProgram, "uClearColor")

            oesTexId = createFreshOesTexture()

            val st = SurfaceTexture(oesTexId)
            val gen = surfaceGeneration.incrementAndGet()
            st.setOnFrameAvailableListener(
                {
                    if (!released.get() && surfaceGeneration.get() == gen) {
                        geckoFramePending.set(true)
                        scheduleFrame()
                    }
                },
                glHandler,
            )
            geckoSurfaceTexture = st
            geckoSurface = Surface(st)
            choreographer = Choreographer.getInstance()

            registry.setOnChangedListener { blurChanged ->
                if (blurChanged) blurDirty.set(true)
                overlayDirty.set(true)
                scheduleFrame()
            }
            isReady = true
        } catch (t: Throwable) {
            failGl("initGl error: ${t.message}", t)
        }
    }

    private fun renderFrame() {
        if (released.get() || !isReady || windowSurface == EGL14.EGL_NO_SURFACE || viewportW <= 0 || viewportH <= 0) return
        if (!EGL14.eglMakeCurrent(eglDisplay, windowSurface, windowSurface, eglContext)) {
            return
        }
        val activeTexId = oesTexId
        val activeSt = geckoSurfaceTexture
        if (activeTexId == 0 || activeSt == null) {
            return
        }

        val gotNewFrame = geckoFramePending.getAndSet(false)
        val explicitBlurDirty = blurDirty.getAndSet(false)
        val minBlurIntervalNs = if (lowPowerMode) 40_000_000L else 28_000_000L
        if (explicitBlurDirty || !blurTexValid) {
            blurTexValid = false
        } else if (gotNewFrame) {
            val nowNs = System.nanoTime()
            if (nowNs - lastBlurRebuildNs >= minBlurIntervalNs) {
                blurTexValid = false
            } else if (blurSettleScheduled.compareAndSet(false, true)) {
                glHandler.postDelayed(blurSettleRunnable, if (lowPowerMode) 40L else 22L)
            }
        }
        overlayDirty.set(false)

        if (gotNewFrame) {
            val st = geckoSurfaceTexture
            if (st != null) {
                runCatching {
                    st.updateTexImage()
                    st.getTransformMatrix(texMatrix)
                    hasGeckoFrame = true
                    if (!notifiedFirstFrame) {
                        notifiedFirstFrame = true
                        mainHandler.post {
                            if (!released.get()) onFirstGeckoFrame()
                        }
                    }
                }
            }
        }

        val regionCount = registry.snapshotInto(
            snapRects,
            snapRadii,
            snapParams,
            surfaceOriginX,
            surfaceOriginY,
            viewportW.toFloat(),
            viewportH.toFloat(),
        )

        if (hasGeckoFrame && regionCount > 0 && !blurTexValid && fboHalf != 0 && fboQuarter != 0 && fboOut != 0) {
            val blurDp = registry.blurRadiusDp.coerceIn(6f, 36f)
            val spread = (blurDp / 13.5f).coerceIn(0.45f, 2.5f)

            // Pass 1: OES -> fboHalf (1/4 res)
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fboHalf)
            GLES20.glViewport(0, 0, halfW, halfH)
            GLES20.glUseProgram(oesDownProgram)
            GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
            GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, oesTexId)
            GLES20.glUniform1i(oesDownTexLoc, 0)
            GLES20.glUniformMatrix4fv(oesDownMatLoc, 1, false, texMatrix, 0)
            GLES20.glUniform2f(oesDownHalfPxLoc, 2.0f / viewportW.toFloat(), 2.0f / viewportH.toFloat())
            drawQuad(oesDownPosLoc, oesDownUvLoc)

            // Pass 2: fboHalf -> fboQuarter (1/8 res)
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fboQuarter)
            GLES20.glViewport(0, 0, quarterW, quarterH)
            GLES20.glUseProgram(kawaseDownProgram)
            GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texHalf)
            GLES20.glUniform1i(kawaseDownTexLoc, 0)
            GLES20.glUniform2f(kawaseDownHalfPxLoc, 1.25f * spread / halfW.toFloat(), 1.25f * spread / halfH.toFloat())
            drawQuad(kawaseDownPosLoc, kawaseDownUvLoc)

            // Pass 3: fboQuarter -> fboOut (1/4 res)
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fboOut)
            GLES20.glViewport(0, 0, halfW, halfH)
            GLES20.glUseProgram(kawaseUpProgram)
            GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texQuarter)
            GLES20.glUniform1i(kawaseUpTexLoc, 0)
            GLES20.glUniform2f(kawaseUpHalfPxLoc, 1.35f * spread / quarterW.toFloat(), 1.35f * spread / quarterH.toFloat())
            drawQuad(kawaseUpPosLoc, kawaseUpUvLoc)

            blurTexValid = true
            lastBlurRebuildNs = System.nanoTime()
            if (blurSettleScheduled.getAndSet(false)) {
                glHandler.removeCallbacks(blurSettleRunnable)
            }
        }

        // Final pass: composite crisp webpage + SDF rounded frosted glass regions onto SurfaceView
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
        GLES20.glViewport(0, 0, viewportW, viewportH)
        GLES20.glUseProgram(compositeProgram)

        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, oesTexId)
        GLES20.glUniform1i(compSharpTexLoc, 0)

        GLES20.glActiveTexture(GLES20.GL_TEXTURE1)
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texOut)
        GLES20.glUniform1i(compBlurTexLoc, 1)

        GLES20.glUniformMatrix4fv(compMatLoc, 1, false, texMatrix, 0)
        GLES20.glUniform2f(compViewportLoc, viewportW.toFloat(), viewportH.toFloat())
        GLES20.glUniform1f(compHasFrameLoc, if (hasGeckoFrame) 1f else 0f)
        GLES20.glUniform1i(compCountLoc, regionCount)
        for (i in 0 until regionCount) {
            val rBase = i * 4
            GLES20.glUniform4f(
                compRectLocs[i],
                snapRects[rBase],
                snapRects[rBase + 1],
                snapRects[rBase + 2],
                snapRects[rBase + 3],
            )
            GLES20.glUniform4f(
                compRadLocs[i],
                snapRadii[rBase],
                snapRadii[rBase + 1],
                snapRadii[rBase + 2],
                snapRadii[rBase + 3],
            )
            val pBase = i * 2
            GLES20.glUniform2f(
                compParamLocs[i],
                snapParams[pBase],
                snapParams[pBase + 1],
            )
        }
        GLES20.glUniform1f(compTintLoc, registry.tintOpacity.coerceIn(0.22f, 0.85f))
        GLES20.glUniform3f(compClearColorLoc, clearR, clearG, clearB)
        drawQuad(compPosLoc, compUvLoc)

        runCatching { EGL14.eglSwapBuffers(eglDisplay, windowSurface) }

        if (geckoFramePending.get() || overlayDirty.get() || blurDirty.get()) {
            scheduleFrame()
        }
    }

    private fun drawQuad(posLoc: Int, uvLoc: Int) {
        quadBuffer.position(0)
        GLES20.glEnableVertexAttribArray(posLoc)
        GLES20.glVertexAttribPointer(posLoc, 2, GLES20.GL_FLOAT, false, 16, quadBuffer)
        quadBuffer.position(2)
        GLES20.glEnableVertexAttribArray(uvLoc)
        GLES20.glVertexAttribPointer(uvLoc, 2, GLES20.GL_FLOAT, false, 16, quadBuffer)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
        GLES20.glDisableVertexAttribArray(posLoc)
        GLES20.glDisableVertexAttribArray(uvLoc)
    }

    private fun allocateFbos(width: Int, height: Int) {
        val targetHalfW = (width / 4).coerceAtLeast(64)
        val targetHalfH = (height / 4).coerceAtLeast(64)
        val targetQuarterW = (width / 8).coerceAtLeast(32)
        val targetQuarterH = (height / 8).coerceAtLeast(32)
        if (targetHalfW == halfW && targetHalfH == halfH && fboHalf != 0 && fboQuarter != 0 && fboOut != 0) {
            return
        }
        deleteFbos()
        halfW = targetHalfW
        halfH = targetHalfH
        quarterW = targetQuarterW
        quarterH = targetQuarterH
        val h = createFbo(halfW, halfH)
        fboHalf = h.first
        texHalf = h.second
        val q = createFbo(quarterW, quarterH)
        fboQuarter = q.first
        texQuarter = q.second
        val o = createFbo(halfW, halfH)
        fboOut = o.first
        texOut = o.second
        blurTexValid = false
    }

    private fun createFbo(w: Int, h: Int): Pair<Int, Int> {
        val tex = IntArray(1)
        GLES20.glGenTextures(1, tex, 0)
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, tex[0])
        GLES20.glTexImage2D(
            GLES20.GL_TEXTURE_2D,
            0,
            GLES20.GL_RGBA,
            w,
            h,
            0,
            GLES20.GL_RGBA,
            GLES20.GL_UNSIGNED_BYTE,
            null,
        )
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)

        val fbo = IntArray(1)
        GLES20.glGenFramebuffers(1, fbo, 0)
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fbo[0])
        GLES20.glFramebufferTexture2D(
            GLES20.GL_FRAMEBUFFER,
            GLES20.GL_COLOR_ATTACHMENT0,
            GLES20.GL_TEXTURE_2D,
            tex[0],
            0,
        )
        val status = GLES20.glCheckFramebufferStatus(GLES20.GL_FRAMEBUFFER)
        if (status != GLES20.GL_FRAMEBUFFER_COMPLETE) {
            Log.w(TAG, "Framebuffer incomplete for ${w}x${h}: status=0x${status.toString(16)}")
        }
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
        return fbo[0] to tex[0]
    }

    private fun deleteFbos() {
        blurTexValid = false
        val fbos = intArrayOf(fboHalf, fboQuarter, fboOut)
        val texs = intArrayOf(texHalf, texQuarter, texOut)
        for (id in fbos) {
            if (id != 0) GLES20.glDeleteFramebuffers(1, intArrayOf(id), 0)
        }
        for (id in texs) {
            if (id != 0) GLES20.glDeleteTextures(1, intArrayOf(id), 0)
        }
        fboHalf = 0
        texHalf = 0
        fboQuarter = 0
        texQuarter = 0
        fboOut = 0
        texOut = 0
        halfW = 0
        halfH = 0
        quarterW = 0
        quarterH = 0
    }

    private fun linkProgram(vertSrc: String, fragSrc: String): Int {
        val vs = compileShader(GLES20.GL_VERTEX_SHADER, vertSrc)
        val fs = compileShader(GLES20.GL_FRAGMENT_SHADER, fragSrc)
        val prog = GLES20.glCreateProgram()
        GLES20.glAttachShader(prog, vs)
        GLES20.glAttachShader(prog, fs)
        GLES20.glLinkProgram(prog)
        GLES20.glDeleteShader(vs)
        GLES20.glDeleteShader(fs)
        val status = IntArray(1)
        GLES20.glGetProgramiv(prog, GLES20.GL_LINK_STATUS, status, 0)
        if (status[0] == 0) {
            val log = GLES20.glGetProgramInfoLog(prog)
            GLES20.glDeleteProgram(prog)
            throw IllegalStateException("Program link failed: $log")
        }
        return prog
    }

    private fun compileShader(type: Int, src: String): Int {
        val shader = GLES20.glCreateShader(type)
        GLES20.glShaderSource(shader, src.trimIndent().trim())
        GLES20.glCompileShader(shader)
        val status = IntArray(1)
        GLES20.glGetShaderiv(shader, GLES20.GL_COMPILE_STATUS, status, 0)
        if (status[0] == 0) {
            val log = GLES20.glGetShaderInfoLog(shader)
            GLES20.glDeleteShader(shader)
            throw IllegalStateException("Shader compile failed: $log")
        }
        return shader
    }

    private fun failGl(msg: String, t: Throwable? = null) {
        Log.e(TAG, msg, t)
        cleanupGlLocked()
        isReady = false
        mainHandler.post {
            if (!released.get()) onGlError()
        }
    }

    private fun cleanupGlLocked() {
        if (frameScheduled.getAndSet(false)) {
            runCatching { choreographer?.removeFrameCallback(frameCallback) }
        }
        if (blurSettleScheduled.getAndSet(false) && started.get()) {
            runCatching { glHandler.removeCallbacks(blurSettleRunnable) }
        }
        choreographer = null
        if (eglDisplay != EGL14.EGL_NO_DISPLAY && eglContext != EGL14.EGL_NO_CONTEXT) {
            runCatching {
                val surf = if (pbufferSurface != EGL14.EGL_NO_SURFACE) pbufferSurface else EGL14.EGL_NO_SURFACE
                EGL14.eglMakeCurrent(eglDisplay, surf, surf, eglContext)
                deleteFbos()
                if (oesDownProgram != 0) GLES20.glDeleteProgram(oesDownProgram)
                if (kawaseDownProgram != 0) GLES20.glDeleteProgram(kawaseDownProgram)
                if (kawaseUpProgram != 0) GLES20.glDeleteProgram(kawaseUpProgram)
                if (compositeProgram != 0) GLES20.glDeleteProgram(compositeProgram)
                if (oesTexId != 0) GLES20.glDeleteTextures(1, intArrayOf(oesTexId), 0)
            }
        }
        val pendingRetired = retiredSurfaces.toList()
        retiredSurfaces.clear()
        pendingRetired.forEach { releaseRetiredEntry(it) }
        oesDownProgram = 0
        kawaseDownProgram = 0
        kawaseUpProgram = 0
        compositeProgram = 0
        oesTexId = 0
        hasGeckoFrame = false
        notifiedFirstFrame = false
        runCatching { geckoSurface?.release() }
        geckoSurface = null
        runCatching { geckoSurfaceTexture?.setOnFrameAvailableListener(null) }
        runCatching { geckoSurfaceTexture?.release() }
        geckoSurfaceTexture = null

        if (eglDisplay != EGL14.EGL_NO_DISPLAY) {
            runCatching {
                EGL14.eglMakeCurrent(eglDisplay, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
                if (windowSurface != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(eglDisplay, windowSurface)
                if (pbufferSurface != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(eglDisplay, pbufferSurface)
                if (eglContext != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(eglDisplay, eglContext)
                EGL14.eglTerminate(eglDisplay)
            }
        }
        windowSurface = EGL14.EGL_NO_SURFACE
        pbufferSurface = EGL14.EGL_NO_SURFACE
        eglContext = EGL14.EGL_NO_CONTEXT
        eglDisplay = EGL14.EGL_NO_DISPLAY
        eglConfig = null
        isReady = false
    }
}
