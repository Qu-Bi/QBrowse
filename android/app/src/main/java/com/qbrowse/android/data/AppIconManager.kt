package com.qbrowse.android.data

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import com.qbrowse.android.model.AppIconStyle

object AppIconManager {
    @Volatile
    private var pendingStyle: AppIconStyle? = null

    fun scheduleIconChange(style: AppIconStyle) {
        pendingStyle = style
    }

    fun applyPendingIconIfNeeded(context: Context) {
        val style = pendingStyle ?: return
        pendingStyle = null
        applyIcon(context, style)
    }

    fun applyIcon(context: Context, style: AppIconStyle) {
        val pm = context.packageManager
        val pkg = context.packageName
        val targetComponent = ComponentName(pkg, "$pkg${style.aliasClass}")
        runCatching {
            if (pm.getComponentEnabledSetting(targetComponent) != PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
                pm.setComponentEnabledSetting(
                    targetComponent,
                    PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                    PackageManager.DONT_KILL_APP,
                )
            }
        }
        AppIconStyle.entries.forEach { entry ->
            if (entry == style) return@forEach
            val component = ComponentName(pkg, "$pkg${entry.aliasClass}")
            runCatching {
                if (pm.getComponentEnabledSetting(component) != PackageManager.COMPONENT_ENABLED_STATE_DISABLED) {
                    pm.setComponentEnabledSetting(
                        component,
                        PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                        PackageManager.DONT_KILL_APP,
                    )
                }
            }
        }
    }
}
