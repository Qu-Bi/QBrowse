package com.qbrowse.android.ui

import android.content.Context
import android.os.Build
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.HapticFeedbackConstants
import android.view.View
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.platform.LocalView

val LocalHapticsEnabled = staticCompositionLocalOf { true }

/**
 * Flagship linear-motor haptic controller.
 * Uses Android 11+ [VibrationEffect.Composition] primitives when supported by the device
 * (e.g. Samsung S-series, Pixel, OnePlus), with tuned [HapticFeedbackConstants] fallback
 * on older APIs. Strictly gated on [enabled].
 */
class QBrowseHapticController(
    private val view: View,
    private val enabled: Boolean,
) {
    private val vibrator: Vibrator? by lazy {
        runCatching {
            val ctx = view.context
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                (ctx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                ctx.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            }
        }.getOrNull()
    }

    private var lastLightTickMs = 0L

    private fun vibrateComposition(
        fallbackConstant: Int,
        build: (VibrationEffect.Composition) -> Unit,
        vararg requiredPrimitives: Int,
    ): Boolean {
        if (!enabled) return false
        val vib = vibrator
        if (vib != null && vib.hasVibrator() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val supported = runCatching {
                requiredPrimitives.isEmpty() || vib.areAllPrimitivesSupported(*requiredPrimitives)
            }.getOrDefault(false)
            if (supported) {
                val ok = runCatching {
                    val comp = VibrationEffect.startComposition()
                    build(comp)
                    vib.vibrate(comp.compose())
                    true
                }.getOrDefault(false)
                if (ok) return true
            }
        }
        return runCatching { view.performHapticFeedback(fallbackConstant) }.getOrDefault(false)
    }

    fun tap() {
        if (!enabled) return
        vibrateComposition(
            fallbackConstant = HapticFeedbackConstants.CLOCK_TICK,
            build = { it.addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.48f) },
            VibrationEffect.Composition.PRIMITIVE_LOW_TICK,
        )
    }

    fun lightTick() {
        if (!enabled) return
        val now = SystemClock.uptimeMillis()
        if (now - lastLightTickMs < 22L) return
        lastLightTickMs = now
        val fallback = if (Build.VERSION.SDK_INT >= 34) {
            HapticFeedbackConstants.SEGMENT_FREQUENT_TICK
        } else {
            HapticFeedbackConstants.CLOCK_TICK
        }
        vibrateComposition(
            fallbackConstant = fallback,
            build = { it.addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.30f) },
            VibrationEffect.Composition.PRIMITIVE_LOW_TICK,
        )
    }

    fun segmentSwitch() {
        if (!enabled) return
        val fallback = if (Build.VERSION.SDK_INT >= 34) {
            HapticFeedbackConstants.SEGMENT_TICK
        } else {
            HapticFeedbackConstants.CLOCK_TICK
        }
        vibrateComposition(
            fallbackConstant = fallback,
            build = { it.addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.65f) },
            VibrationEffect.Composition.PRIMITIVE_TICK,
        )
    }

    fun pillSnap() {
        if (!enabled) return
        vibrateComposition(
            fallbackConstant = HapticFeedbackConstants.CONTEXT_CLICK,
            build = { it.addPrimitive(VibrationEffect.Composition.PRIMITIVE_CLICK, 0.72f) },
            VibrationEffect.Composition.PRIMITIVE_CLICK,
        )
    }

    fun sheetOpen() {
        if (!enabled) return
        vibrateComposition(
            fallbackConstant = HapticFeedbackConstants.CONTEXT_CLICK,
            build = {
                it.addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.42f)
                it.addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.58f, 26)
            },
            VibrationEffect.Composition.PRIMITIVE_LOW_TICK,
            VibrationEffect.Composition.PRIMITIVE_TICK,
        )
    }

    fun confirm() {
        if (!enabled) return
        val fallback = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            HapticFeedbackConstants.CONFIRM
        } else {
            HapticFeedbackConstants.CONTEXT_CLICK
        }
        vibrateComposition(
            fallbackConstant = fallback,
            build = {
                it.addPrimitive(VibrationEffect.Composition.PRIMITIVE_CLICK, 0.62f)
                it.addPrimitive(VibrationEffect.Composition.PRIMITIVE_CLICK, 0.85f, 42)
            },
            VibrationEffect.Composition.PRIMITIVE_CLICK,
        )
    }

    fun reject() {
        if (!enabled) return
        val fallback = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            HapticFeedbackConstants.REJECT
        } else {
            HapticFeedbackConstants.LONG_PRESS
        }
        vibrateComposition(
            fallbackConstant = fallback,
            build = {
                it.addPrimitive(VibrationEffect.Composition.PRIMITIVE_THUD, 0.72f)
                it.addPrimitive(VibrationEffect.Composition.PRIMITIVE_THUD, 0.88f, 52)
            },
            VibrationEffect.Composition.PRIMITIVE_THUD,
        )
    }

    fun longPress() {
        if (!enabled) return
        vibrateComposition(
            fallbackConstant = HapticFeedbackConstants.LONG_PRESS,
            build = { it.addPrimitive(VibrationEffect.Composition.PRIMITIVE_CLICK, 0.92f) },
            VibrationEffect.Composition.PRIMITIVE_CLICK,
        )
    }

    fun edgeBump() {
        if (!enabled) return
        val fallback = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            HapticFeedbackConstants.GESTURE_END
        } else {
            HapticFeedbackConstants.CONTEXT_CLICK
        }
        vibrateComposition(
            fallbackConstant = fallback,
            build = { it.addPrimitive(VibrationEffect.Composition.PRIMITIVE_THUD, 0.62f) },
            VibrationEffect.Composition.PRIMITIVE_THUD,
        )
    }
}

@Composable
fun rememberQBrowseHaptics(): QBrowseHapticController {
    val view = LocalView.current
    val enabled = LocalHapticsEnabled.current
    return remember(view, enabled) {
        QBrowseHapticController(view, enabled)
    }
}
