package __PACKAGE__

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

// 1x1 home screen widget showing today's month and day. The layout's TextClocks keep the date current.
class DateWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val open = PendingIntent.getActivity(
      context, 0, Intent(context, MainActivity::class.java),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val views = RemoteViews(context.packageName, R.layout.date_widget)
    views.setOnClickPendingIntent(R.id.date_widget, open)
    manager.updateAppWidget(ids, views)
  }
}
