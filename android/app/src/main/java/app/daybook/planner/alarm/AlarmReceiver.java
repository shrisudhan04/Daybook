package app.daybook.planner.alarm;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import app.daybook.planner.home.TodayWidget;
import java.util.List;

/** Shows a reminder when its time comes, and handles the buttons on its notification. */
public class AlarmReceiver extends BroadcastReceiver {

    static final String ACTION_STOP = "app.daybook.planner.alarm.STOP";
    static final String ACTION_SNOOZE = "app.daybook.planner.alarm.SNOOZE";
    static final String ACTION_DONE = "app.daybook.planner.alarm.DONE";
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
            if (alarm.repeats) clearEarlier(context, alarm);
            AlarmNotifier.show(context, alarm);
        } else if (ACTION_STOP.equals(action)) {
            AlarmNotifier.stop(context, id);
        } else if (ACTION_SNOOZE.equals(action)) {
            snooze(context, AlarmNotifier.fromIntent(intent));
        } else if (ACTION_DONE.equals(action)) {
            done(context, AlarmNotifier.fromIntent(intent));
        }
    }

    /** A repeating reminder that rings again replaces what is still on screen from its last time. */
    private static void clearEarlier(Context context, AlarmStore.Alarm alarm) {
        for (AlarmStore.Alarm old : AlarmStore.shown(context)) {
            if (old.id != alarm.id && old.taskId.equals(alarm.taskId)) AlarmNotifier.stop(context, old.id);
        }
    }

    /** Ticks the task off the way the home-screen widget does: Daybook saves it when it next runs. */
    static void done(Context context, AlarmStore.Alarm alarm) {
        List<AlarmStore.Alarm> all = AlarmStore.load(context);
        all.addAll(AlarmStore.shown(context));
        all.add(alarm);
        // Done with a repeating reminder is done for that day: its other days still ring.
        AlertCanceller.cancel(
            context,
            all.stream().filter((a) -> a.id == alarm.id || (!alarm.repeats && a.taskId.equals(alarm.taskId))).mapToInt((a) -> a.id).distinct().toArray()
        );
        if (!alarm.taskId.isEmpty()) TodayWidget.tick(context, alarm.taskId, true);
    }

    static void snooze(Context context, AlarmStore.Alarm alarm) {
        AlarmNotifier.stop(context, alarm.id);
        AlarmStore.Alarm again = alarm.snoozedUntil(System.currentTimeMillis() + SNOOZE_MS);
        AlarmStore.put(context, again);
        AlarmScheduler.schedule(context, again);
    }
}
