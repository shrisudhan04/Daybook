package app.daybook.planner.alarm;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Rings an alarm when its time comes, and handles Stop and Snooze from the notification. */
public class AlarmReceiver extends BroadcastReceiver {

    static final String ACTION_STOP = "app.daybook.planner.alarm.STOP";
    static final String ACTION_SNOOZE = "app.daybook.planner.alarm.SNOOZE";
    static final long SNOOZE_MS = 10 * 60 * 1000L;

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        int id = intent.getIntExtra(AlarmScheduler.EXTRA_ID, 0);
        if (action == null || id == 0) return;

        if (AlarmScheduler.ACTION_FIRE.equals(action)) {
            AlarmStore.Alarm alarm = AlarmStore.find(context, id);
            if (alarm == null) return; // cancelled since it was scheduled
            AlarmStore.remove(context, id);
            AlarmNotifier.ring(context, alarm);
        } else if (ACTION_STOP.equals(action)) {
            AlarmNotifier.stop(context, id);
        } else if (ACTION_SNOOZE.equals(action)) {
            snooze(context, AlarmNotifier.fromIntent(intent));
        }
    }

    static void snooze(Context context, AlarmStore.Alarm alarm) {
        AlarmNotifier.stop(context, alarm.id);
        AlarmStore.Alarm again = alarm.snoozedUntil(System.currentTimeMillis() + SNOOZE_MS);
        AlarmStore.put(context, again);
        AlarmScheduler.schedule(context, again);
    }
}
