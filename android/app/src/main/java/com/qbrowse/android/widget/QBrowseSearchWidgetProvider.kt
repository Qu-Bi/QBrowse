package com.qbrowse.android.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import com.qbrowse.android.MainActivity
import com.qbrowse.android.R

class QBrowseSearchWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray,
    ) {
        appWidgetIds.forEach { widgetId ->
            val views = RemoteViews(context.packageName, R.layout.widget_qbrowse_search)
            views.setOnClickPendingIntent(
                R.id.widget_search_area,
                createActionPendingIntent(context, ACTION_OPEN_OMNIBOX, 101),
            )
            views.setOnClickPendingIntent(
                R.id.widget_btn_qr,
                createActionPendingIntent(context, ACTION_SCAN_QR, 102),
            )
            views.setOnClickPendingIntent(
                R.id.widget_btn_ghost,
                createActionPendingIntent(context, ACTION_NEW_GHOST_TAB, 103),
            )
            views.setOnClickPendingIntent(
                R.id.widget_btn_tor,
                createActionPendingIntent(context, ACTION_NEW_TOR_TAB, 104),
            )
            appWidgetManager.updateAppWidget(widgetId, views)
        }
    }

    companion object {
        const val EXTRA_QBROWSE_ACTION = "com.qbrowse.android.EXTRA_ACTION"
        const val ACTION_OPEN_OMNIBOX = "open_omnibox"
        const val ACTION_NEW_TAB = "new_tab"
        const val ACTION_NEW_GHOST_TAB = "new_ghost_tab"
        const val ACTION_NEW_TOR_TAB = "new_tor_tab"
        const val ACTION_SCAN_QR = "scan_qr"

        fun createActionPendingIntent(context: Context, action: String, requestCode: Int): PendingIntent {
            val intent = Intent(context, MainActivity::class.java).apply {
                this.action = Intent.ACTION_MAIN
                putExtra(EXTRA_QBROWSE_ACTION, action)
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
            return PendingIntent.getActivity(
                context,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
        }
    }
}
