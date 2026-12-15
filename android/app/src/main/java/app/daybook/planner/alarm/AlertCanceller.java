package app.daybook.planner.alarm;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/**
 * Cancels a task's reminders without the app running: used when the task is ticked off on the
 * home-screen widget. Covers both Onedesk's alarms and the plain notifications that the
 * local-notifications plugin set (matched the way that plugin cancels its own).
 */
public final class AlertCanceller {

    private static final String PUBLISHER = "com.capacitorjs.plugins.localnotifications.TimedNotificationPublisher";

    private AlertCanceller() {}

    public static void cancel(Context context, int[] alertIds) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        NotificationManager shown = context.getSystemService(NotificationManager.class);
        for (int id : alertIds) {
            if (AlarmStore.find(context, id) != null) {
                AlarmScheduler.cancel(context, id);
                AlarmStore.remove(context, id);
            }
            AlarmNotifier.stop(context, id);

            Intent intent = new Intent().setComponent(new ComponentName(context, PUBLISHER));
            int flags = PendingIntent.FLAG_NO_CREATE;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) flags |= PendingIntent.FLAG_MUTABLE;
            PendingIntent pending = PendingIntent.getBroadcast(context, id, intent, flags);
            if (pending != null) {
                alarms.cancel(pending);
                pending.cancel();
            }
            shown.cancel(id);
        }
    }
}
