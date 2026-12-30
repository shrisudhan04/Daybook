package app.daybook.planner.home;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import app.daybook.planner.MainActivity;
import app.daybook.planner.R;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

/**
 * A widget with a heading and a few rows: the next reminders, renewals and today's Logbook rows. What they show comes
 * from Onedesk (src/utils/homeScreen.js, kept by WidgetStore); times and days left are worked out here, so they stay
 * right while Onedesk is closed.
 */
abstract class ListWidget extends AppWidgetProvider {

    static final String ACTION_REFRESH = "app.daybook.planner.widget.LIST_REFRESH";
    private static final int HEADER_DP = 8 + 40 + 6;
    private static final int ROW_DP = 34;
    private static final int MORE_DP = 24;

    /** One line: a coloured dot, what it is, and when (or its status) on the right. */
    static final class Row {
        final String text;
        final String side;
        final int color;
        final String taskId;

        Row(String text, String side, int color, String taskId) {
            this.text = text;
            this.side = side;
            this.color = color;
            this.taskId = taskId;
        }
    }

    static final class Content {
        String title;
        String about = "";
        String empty = "";
        final List<Row> rows = new ArrayList<>();
        /** When something here is over before midnight, and it has to be drawn again; 0 for never. */
        long changesAt = 0;
    }

    abstract Content content(Context context, LocalDate today);

    /** The page of Onedesk it opens. */
    abstract String page();

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        draw(context, manager, ids);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        draw(context, manager, new int[] { id });
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (ACTION_REFRESH.equals(intent.getAction())) refresh(context);
    }

    /** Redraws the ones of this kind on the home screen. */
    void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        draw(context, manager, manager.getAppWidgetIds(new ComponentName(context, getClass())));
    }

    static void refreshAll(Context context) {
        new RemindersWidget().refresh(context);
        new RenewalsWidget().refresh(context);
        new LogWidget().refresh(context);
    }

    private void draw(Context context, AppWidgetManager manager, int[] ids) {
        if (ids.length == 0) return;
        Content content = content(context, LocalDate.now());
        for (int id : ids) manager.updateAppWidget(id, views(context, manager, id, content));
        // Drawn again at midnight, or once the next reminder has gone off.
        long midnight = LocalDate.now().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli() + 5000;
        long at = content.changesAt > 0 ? Math.min(midnight, content.changesAt) : midnight;
        PendingIntent again = PendingIntent.getBroadcast(
            context, 10, new Intent(context, getClass()).setAction(ACTION_REFRESH), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        // An ordinary alarm may come up to an hour late, and a reminder that has gone off would stay on the widget.
        boolean exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms();
        if (at < midnight && exact) alarms.setExact(AlarmManager.RTC, at, again);
        else alarms.set(AlarmManager.RTC, at, again);
    }

    private PendingIntent open(Context context, int requestCode, String taskId) {
        Intent intent = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (taskId == null) intent.putExtra(TodayWidget.EXTRA_ACTION, "open:" + page());
        else intent.putExtra(TodayWidget.EXTRA_OPEN_TASK, taskId);
        return PendingIntent.getActivity(context, requestCode, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private RemoteViews views(Context context, AppWidgetManager manager, int id, Content content) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_list);
        views.setTextViewText(R.id.list_title, content.title);
        views.setTextViewText(R.id.list_about, content.about);
        views.setOnClickPendingIntent(android.R.id.background, open(context, id * 1000, null));

        // As many rows as the widget is tall; how many more there are goes on the last line.
        int height = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        if (height <= 0) height = 110;
        int size = content.rows.size();
        int room = Math.max(1, (height - HEADER_DP) / ROW_DP);
        int shown = size <= room ? size : Math.max(1, (height - HEADER_DP - MORE_DP) / ROW_DP);
        views.removeAllViews(R.id.list_rows);
        for (int i = 0; i < shown; i++) {
            Row row = content.rows.get(i);
            RemoteViews line = new RemoteViews(context.getPackageName(), R.layout.widget_list_row);
            line.setInt(R.id.list_dot, "setColorFilter", row.color);
            line.setTextViewText(R.id.list_text, row.text);
            line.setTextViewText(R.id.list_side, row.side);
            line.setOnClickPendingIntent(R.id.list_row, open(context, id * 1000 + 1 + i, row.taskId));
            views.addView(R.id.list_rows, line);
        }
        views.setViewVisibility(R.id.list_empty, size == 0 ? View.VISIBLE : View.GONE);
        views.setTextViewText(R.id.list_empty, content.empty);
        // Only said where there is room for it.
        boolean more = size > shown && height >= HEADER_DP + shown * ROW_DP + MORE_DP;
        views.setViewVisibility(R.id.list_more, more ? View.VISIBLE : View.GONE);
        views.setTextViewText(R.id.list_more, "+" + (size - shown) + " more");
        return views;
    }

    static String text(JSONObject o, String key) {
        return o.isNull(key) ? "" : o.optString(key, "");
    }

    /** Onedesk's colours (src/styles/tokens.css), in a shade that reads on both the light and the dark widget. */
    static int color(String tone) {
        switch (tone) {
            case "green": return Color.parseColor("#2F9E62");
            case "amber": return Color.parseColor("#D08A00");
            case "red": return Color.parseColor("#DD5145");
            case "purple": return Color.parseColor("#8A70DB");
            case "teal": return Color.parseColor("#17968F");
            case "orange": return Color.parseColor("#DE7032");
            case "pink": return Color.parseColor("#D4568F");
            case "blue": return Color.parseColor("#4C73E6");
            default: return Color.parseColor("#8691A5");
        }
    }
}
