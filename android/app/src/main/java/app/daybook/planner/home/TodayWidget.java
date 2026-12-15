package app.daybook.planner.home;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.StrikethroughSpan;
import android.view.View;
import android.widget.RemoteViews;
import app.daybook.planner.MainActivity;
import app.daybook.planner.R;
import app.daybook.planner.alarm.AlertCanceller;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.json.JSONObject;

/**
 * The Today widget: today's tasks (and overdue ones), a tick box on each, and a + for a new task.
 * Ticks are shown at once and saved into Onedesk the next time it runs (see WidgetStore).
 */
public class TodayWidget extends AppWidgetProvider {

    static final String ACTION_TICK = "app.daybook.planner.widget.TICK";
    static final String ACTION_REFRESH = "app.daybook.planner.widget.REFRESH";
    static final String EXTRA_TASK = "taskId";
    static final String EXTRA_DONE = "done";
    /** Set on the + button's intent; HomePlugin opens quick add for it. */
    public static final String EXTRA_ACTION = "daybookAction";
    /** The alarm plugin already opens a task for this extra (alarm/AlarmScheduler.EXTRA_TASK_ID). */
    private static final String EXTRA_OPEN_TASK = "daybookTaskId";

    private static final int HEADER_DP = 44 + 8 + 6;
    private static final int ROW_DP = 38;
    private static final int MORE_DP = 24;

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) render(context, manager, id);
        scheduleMidnight(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        render(context, manager, id);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent.getAction();
        if (ACTION_TICK.equals(action)) {
            String taskId = intent.getStringExtra(EXTRA_TASK);
            if (taskId == null) return;
            tick(context, taskId, intent.getBooleanExtra(EXTRA_DONE, true));
        } else if (ACTION_REFRESH.equals(action)) {
            refresh(context);
        }
    }

    /** Ticks a task, from the widget or a reminder's Done button, for Onedesk to save (see WidgetStore). */
    public static void tick(Context context, String taskId, boolean done) {
        int[] alerts = WidgetStore.tick(context, taskId, done, today());
        if (done) AlertCanceller.cancel(context, alerts);
        refresh(context);
        HomePlugin.widgetTicked();
    }

    /** Redraws every Today widget on the home screen. */
    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, TodayWidget.class));
        for (int id : ids) render(context, manager, id);
        if (ids.length > 0) scheduleMidnight(context);
    }

    private static String today() {
        return LocalDate.now().toString();
    }

    private static String text(JSONObject o, String key) {
        return o.isNull(key) ? "" : o.optString(key, "");
    }

    /** Onedesk's "today's plan" (utils/taskLogic.js todaysPlan): due today, or overdue and still open. */
    static List<JSONObject> todaysTasks(Context context, String today) {
        List<JSONObject> list = new ArrayList<>();
        for (JSONObject t : WidgetStore.tasks(context)) {
            String due = text(t, "dueDate");
            if (due.isEmpty()) continue;
            boolean done = t.optBoolean("done");
            if (due.equals(today) || (due.compareTo(today) < 0 && (!done || today.equals(text(t, "completedDay"))))) list.add(t);
        }
        list.sort((a, b) -> {
            int byDone = Boolean.compare(a.optBoolean("done"), b.optBoolean("done"));
            if (byDone != 0) return byDone;
            int byDue = Long.compare(a.optLong("dueAt", Long.MAX_VALUE), b.optLong("dueAt", Long.MAX_VALUE));
            if (byDue != 0) return byDue;
            int byRank = Integer.compare(a.optInt("rank", 1), b.optInt("rank", 1));
            return byRank != 0 ? byRank : text(a, "title").compareToIgnoreCase(text(b, "title"));
        });
        return list;
    }

    private static PendingIntent openApp(Context context, int requestCode, Intent extras) {
        Intent intent = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (extras != null) intent.putExtras(extras);
        return PendingIntent.getActivity(context, requestCode, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static void render(Context context, AppWidgetManager manager, int widgetId) {
        String today = today();
        List<JSONObject> tasks = todaysTasks(context, today);
        int left = 0;
        for (JSONObject t : tasks) if (!t.optBoolean("done")) left++;

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_today);
        String date = LocalDate.now().format(DateTimeFormatter.ofPattern("EEE, d MMM", Locale.getDefault()));
        String status = tasks.isEmpty() ? "Nothing planned" : left == 0 ? "All done" : left + " left";
        views.setTextViewText(R.id.widget_subtitle, date + "  ·  " + status);
        views.setOnClickPendingIntent(R.id.widget_header, openApp(context, widgetId * 1000, null));
        Intent quickAdd = new Intent().putExtra(EXTRA_ACTION, "quickAdd");
        views.setOnClickPendingIntent(R.id.widget_add, openApp(context, widgetId * 1000 + 1, quickAdd));

        // As many rows as the widget is tall; the rest behind a "+N more" line.
        Bundle options = manager.getAppWidgetOptions(widgetId);
        int height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        if (height <= 0) height = 110;
        int room = Math.max(1, (height - HEADER_DP) / ROW_DP);
        int shown = tasks.size() <= room ? tasks.size() : Math.max(1, (height - HEADER_DP - MORE_DP) / ROW_DP);

        views.removeAllViews(R.id.widget_rows);
        long now = System.currentTimeMillis();
        for (int i = 0; i < shown; i++) {
            views.addView(R.id.widget_rows, row(context, tasks.get(i), widgetId, i, today, now));
        }
        views.setViewVisibility(R.id.widget_empty, tasks.isEmpty() ? View.VISIBLE : View.GONE);
        int hidden = tasks.size() - shown;
        views.setViewVisibility(R.id.widget_more, hidden > 0 ? View.VISIBLE : View.GONE);
        if (hidden > 0) {
            views.setTextViewText(R.id.widget_more, "+" + hidden + " more in Onedesk");
            views.setOnClickPendingIntent(R.id.widget_more, openApp(context, widgetId * 1000 + 2, null));
        }
        manager.updateAppWidget(widgetId, views);
    }

    private static RemoteViews row(Context context, JSONObject task, int widgetId, int index, String today, long now) {
        RemoteViews row = new RemoteViews(context.getPackageName(), R.layout.widget_today_row);
        String id = text(task, "id");
        String title = text(task, "title");
        boolean done = task.optBoolean("done");

        row.setImageViewResource(R.id.row_check, done ? R.drawable.widget_check_done : R.drawable.widget_check_open);
        row.setContentDescription(R.id.row_check, (done ? "Mark not done: " : "Mark done: ") + title);
        if (done) {
            SpannableString struck = new SpannableString(title);
            struck.setSpan(new StrikethroughSpan(), 0, title.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            row.setTextViewText(R.id.row_title_done, struck);
            row.setViewVisibility(R.id.row_title_done, View.VISIBLE);
            row.setViewVisibility(R.id.row_title, View.GONE);
            row.setViewVisibility(R.id.row_prio, View.INVISIBLE);
        } else {
            row.setTextViewText(R.id.row_title, title);
            String priority = text(task, "priority");
            row.setImageViewResource(
                R.id.row_prio,
                "high".equals(priority) ? R.drawable.widget_prio_high : "low".equals(priority) ? R.drawable.widget_prio_low : R.drawable.widget_prio_medium
            );
        }

        String time = text(task, "time");
        boolean overdueDay = text(task, "dueDate").compareTo(today) < 0;
        boolean late = !done && (overdueDay || task.optLong("dueAt", Long.MAX_VALUE) < now);
        String meta = done ? "" : overdueDay ? "Overdue" : time;
        row.setTextViewText(late ? R.id.row_meta_late : R.id.row_meta, meta);
        row.setViewVisibility(R.id.row_meta_late, late ? View.VISIBLE : View.GONE);
        row.setViewVisibility(R.id.row_meta, late ? View.GONE : View.VISIBLE);

        Intent tick = new Intent(context, TodayWidget.class).setAction(ACTION_TICK).putExtra(EXTRA_TASK, id).putExtra(EXTRA_DONE, !done);
        row.setOnClickPendingIntent(
            R.id.row_check,
            PendingIntent.getBroadcast(context, widgetId * 1000 + 100 + index, tick, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT)
        );
        row.setOnClickPendingIntent(R.id.row_body, openApp(context, widgetId * 1000 + 500 + index, new Intent().putExtra(EXTRA_OPEN_TASK, id)));
        return row;
    }

    /** Redraws just after midnight, when "today" changes. */
    private static void scheduleMidnight(Context context) {
        long midnight = LocalDate.now().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli() + 5000;
        Intent intent = new Intent(context, TodayWidget.class).setAction(ACTION_REFRESH);
        PendingIntent pending = PendingIntent.getBroadcast(context, 9, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        context.getSystemService(AlarmManager.class).set(AlarmManager.RTC, midnight, pending);
    }
}
