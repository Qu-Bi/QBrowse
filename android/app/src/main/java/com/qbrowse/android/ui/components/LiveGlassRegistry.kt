package com.qbrowse.android.ui.components

import kotlin.math.abs

/**
 * Lightweight, zero-allocation slot table that passes Compose overlay bounds,
 * 4-corner radii, alpha, and tint scale directly to [DualKawaseGlRenderer]
 * without triggering Compose recompositions.
 */
class LiveGlassRegistry {
    companion object {
        const val MAX_REGIONS = 6
        private const val GEOM_EPS = 0.25f
        private const val ALPHA_EPS = 0.005f
    }

    private val lock = Any()
    private val inUse = BooleanArray(MAX_REGIONS)
    private val active = BooleanArray(MAX_REGIONS)
    private val left = FloatArray(MAX_REGIONS)
    private val top = FloatArray(MAX_REGIONS)
    private val right = FloatArray(MAX_REGIONS)
    private val bottom = FloatArray(MAX_REGIONS)
    private val rTR = FloatArray(MAX_REGIONS)
    private val rBR = FloatArray(MAX_REGIONS)
    private val rTL = FloatArray(MAX_REGIONS)
    private val rBL = FloatArray(MAX_REGIONS)
    private val alpha = FloatArray(MAX_REGIONS)
    private val tintScale = FloatArray(MAX_REGIONS) { 1f }

    @Volatile
    var blurRadiusDp: Float = 22f
        private set

    @Volatile
    var tintOpacity: Float = 0.46f
        private set

    @Volatile
    private var onChanged: ((blurChanged: Boolean) -> Unit)? = null

    fun setOnChangedListener(listener: ((blurChanged: Boolean) -> Unit)?) {
        onChanged = listener
    }

    fun acquireSlot(): Int {
        synchronized(lock) {
            for (i in 0 until MAX_REGIONS) {
                if (!inUse[i]) {
                    inUse[i] = true
                    active[i] = false
                    return i
                }
            }
            return -1
        }
    }

    fun releaseSlot(slotId: Int) {
        if (slotId !in 0 until MAX_REGIONS) return
        val wasActive: Boolean
        synchronized(lock) {
            wasActive = active[slotId]
            inUse[slotId] = false
            active[slotId] = false
        }
        if (wasActive) {
            onChanged?.invoke(false)
        }
    }

    fun deactivateSlot(slotId: Int) {
        if (slotId !in 0 until MAX_REGIONS) return
        val wasActive: Boolean
        synchronized(lock) {
            wasActive = active[slotId]
            active[slotId] = false
        }
        if (wasActive) {
            onChanged?.invoke(false)
        }
    }

    fun updateSlot(
        slotId: Int,
        leftPx: Float,
        topPx: Float,
        rightPx: Float,
        bottomPx: Float,
        rTopRightPx: Float,
        rBottomRightPx: Float,
        rTopLeftPx: Float,
        rBottomLeftPx: Float,
        alphaVal: Float = 1f,
        tintScaleVal: Float = 1f,
    ) {
        if (slotId !in 0 until MAX_REGIONS) return
        val changed: Boolean
        synchronized(lock) {
            changed = !active[slotId] ||
                abs(left[slotId] - leftPx) > GEOM_EPS ||
                abs(top[slotId] - topPx) > GEOM_EPS ||
                abs(right[slotId] - rightPx) > GEOM_EPS ||
                abs(bottom[slotId] - bottomPx) > GEOM_EPS ||
                abs(rTR[slotId] - rTopRightPx) > GEOM_EPS ||
                abs(rBR[slotId] - rBottomRightPx) > GEOM_EPS ||
                abs(rTL[slotId] - rTopLeftPx) > GEOM_EPS ||
                abs(rBL[slotId] - rBottomLeftPx) > GEOM_EPS ||
                abs(alpha[slotId] - alphaVal) > ALPHA_EPS ||
                abs(tintScale[slotId] - tintScaleVal) > ALPHA_EPS
            if (changed) {
                active[slotId] = true
                left[slotId] = leftPx
                top[slotId] = topPx
                right[slotId] = rightPx
                bottom[slotId] = bottomPx
                rTR[slotId] = rTopRightPx
                rBR[slotId] = rBottomRightPx
                rTL[slotId] = rTopLeftPx
                rBL[slotId] = rBottomLeftPx
                alpha[slotId] = alphaVal
                tintScale[slotId] = tintScaleVal
            }
        }
        if (changed) {
            onChanged?.invoke(false)
        }
    }

    fun clearAllActive() {
        var anyActive = false
        synchronized(lock) {
            for (i in 0 until MAX_REGIONS) {
                if (active[i]) {
                    active[i] = false
                    anyActive = true
                }
            }
        }
        if (anyActive) {
            onChanged?.invoke(false)
        }
    }

    fun updateStyle(newBlurRadiusDp: Float, newTintOpacity: Float) {
        val blurChanged = abs(blurRadiusDp - newBlurRadiusDp) > GEOM_EPS
        val tintChanged = abs(tintOpacity - newTintOpacity) > ALPHA_EPS
        if (!blurChanged && !tintChanged) return
        blurRadiusDp = newBlurRadiusDp
        tintOpacity = newTintOpacity
        onChanged?.invoke(blurChanged)
    }

    /**
     * Copies active on-screen glass regions into caller-owned uniform buffers in
     * surface-local top-left coordinates. Returns the region count (0..MAX_REGIONS).
     */
    fun snapshotInto(
        outRects: FloatArray,
        outRadii: FloatArray,
        outParams: FloatArray,
        originX: Float,
        originY: Float,
        viewportW: Float,
        viewportH: Float,
    ): Int {
        var count = 0
        synchronized(lock) {
            for (i in 0 until MAX_REGIONS) {
                if (!active[i]) continue
                val a = alpha[i]
                if (a <= 0.01f) continue
                val l = left[i] - originX
                val t = top[i] - originY
                val r = right[i] - originX
                val b = bottom[i] - originY
                val w = r - l
                val h = b - t
                if (w < 2f || h < 2f) continue
                if (r <= 0f || l >= viewportW || b <= 0f || t >= viewportH) continue
                val cx = (l + r) * 0.5f
                val cy = (t + b) * 0.5f
                val halfW = w * 0.5f
                val halfH = h * 0.5f
                val maxR = minOf(halfW, halfH).coerceAtLeast(0f)

                val rBase = count * 4
                outRects[rBase] = cx
                outRects[rBase + 1] = cy
                outRects[rBase + 2] = halfW
                outRects[rBase + 3] = halfH

                outRadii[rBase] = rTR[i].coerceIn(0f, maxR)
                outRadii[rBase + 1] = rBR[i].coerceIn(0f, maxR)
                outRadii[rBase + 2] = rTL[i].coerceIn(0f, maxR)
                outRadii[rBase + 3] = rBL[i].coerceIn(0f, maxR)

                val pBase = count * 2
                outParams[pBase] = a.coerceIn(0f, 1f)
                outParams[pBase + 1] = tintScale[i].coerceIn(0f, 2f)
                count += 1
            }
        }
        return count
    }
}
