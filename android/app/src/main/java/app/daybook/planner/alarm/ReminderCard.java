package app.daybook.planner.alarm;

import android.app.PendingIntent;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Typeface;
import android.util.DisplayMetrics;
import android.view.View;
import android.widget.RemoteViews;
import app.daybook.planner.R;

/** Onedesk's reminder card inside a notification: the priority as a coloured edge, the title, and its buttons. */
final class ReminderCard {

    static final class Action {

        final String label;
        final PendingIntent intent;

        Action(String label, PendingIntent intent) {
            this.label = label;
            this.intent = intent;
        }
    }

    private static final int[] BUTTONS = { R.id.card_first, R.id.card_second, R.id.card_third };
    /** What Android keeps for itself beside the card: the notification's margins and its arrow. */
    private static final int OUTSIDE_DP = 104;

    private ReminderCard() {}

    static String priorityLabel(String priority) {
        switch (priority) {
            case "high":
                return "High priority";
            case "medium":
                return "Medium priority";
            case "low":
                return "Low priority";
            default:
                return "";
        }
    }

    private static int edge(String priority) {
        switch (priority) {
            case "high":
                return R.drawable.card_edge_high;
            case "medium":
                return R.drawable.card_edge_medium;
            case "low":
                return R.drawable.card_edge_low;
            default:
                return R.drawable.card_edge_accent;
        }
    }

    private static int priorityView(String priority) {
        return "high".equals(priority) ? R.id.card_priority_high : "low".equals(priority) ? R.id.card_priority_low : R.id.card_priority_medium;
    }

    private static void words(RemoteViews views, int id, Bitmap picture, String text) {
        views.setImageViewBitmap(id, picture);
        views.setContentDescription(id, text); // what a screen reader says
        views.setViewVisibility(id, View.VISIBLE);
    }

    /** The folded card: title and details on one line each. */
    static RemoteViews folded(Context context, AlarmStore.Alarm alarm) {
        return build(context, R.layout.reminder_card, alarm, 16, 1);
    }

    /** The opened card with up to three buttons, the first one filled. */
    static RemoteViews open(Context context, AlarmStore.Alarm alarm, int titleLines, Action... actions) {
        RemoteViews views = build(context, R.layout.reminder_card_open, alarm, 18, titleLines);
        Typeface font = CardText.uiStrong(context);
        for (int i = 0; i < actions.length && i < BUTTONS.length; i++) {
            words(views, BUTTONS[i], CardText.draw(context, actions[i].label, font, 13, room(context), 1), actions[i].label);
            views.setOnClickPendingIntent(BUTTONS[i], actions[i].intent);
        }
        return views;
    }

    private static int room(Context context) {
        DisplayMetrics screen = context.getResources().getDisplayMetrics();
        // The narrow side, so the card also fits after the phone is turned.
        return Math.round(Math.min(screen.widthPixels, screen.heightPixels) - OUTSIDE_DP * screen.density);
    }

    private static RemoteViews build(Context context, int layout, AlarmStore.Alarm alarm, float titleSp, int titleLines) {
        RemoteViews views = new RemoteViews(context.getPackageName(), layout);
        int room = room(context);
        views.setImageViewResource(R.id.card_edge, edge(alarm.priority));
        String title = alarm.title.trim().isEmpty() ? "Reminder" : alarm.title.trim();
        words(views, R.id.card_title, CardText.draw(context, title, CardText.display(context), titleSp, room, titleLines), title);

        String priority = priorityLabel(alarm.priority);
        int left = room;
        if (!priority.isEmpty()) {
            Bitmap picture = CardText.draw(context, priority, CardText.uiStrong(context), 13, room, 1);
            words(views, priorityView(alarm.priority), picture, priority);
            left -= picture.getWidth();
        }
        String body = alarm.body.trim();
        if (body.isEmpty()) {
            views.setViewVisibility(R.id.card_body, View.GONE);
        } else {
            // The no-break space keeps its width at the start of the picture.
            String shown = priority.isEmpty() ? body : " · " + body;
            words(views, R.id.card_body, CardText.draw(context, shown, CardText.ui(context), 13, left, 1), body);
        }
        return views;
    }
}
