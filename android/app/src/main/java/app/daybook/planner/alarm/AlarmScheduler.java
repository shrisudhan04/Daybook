package app.daybook.planner.alarm;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import app.daybook.planner.MainActivity;

/**
 * Schedules reminders with AlarmManager, on the exact minute even in Doze. Those that ring use
 * setAlarmClock, the same call the Clock app uses: Android shows its alarm icon while one is set.
 * On vivo and iQOO phones all of them do. Those phones freeze apps a few seconds after you leave them
 * and hold back or drop every other kind of timer (seen on an iQOO with Android 15).
 */
final class AlarmScheduler {

    static final String ACTION_FIRE = "app.daybook.planner.alarm.FIRE";
    static final String EXTRA_ID = "alarmId";
    static final String EXTRA_TASK_ID = "daybookTaskId";

    private static final boolean FREEZES_APPS = "vivo".equalsIgnoreCase(Build.MANUFACTURER);

    private AlarmScheduler() {}

    private static PendingIntent fireIntent(Context context, int id, int flags) {
        Intent intent = new Intent(context, AlarmReceiver.class).setAction(ACTION_FIRE).putExtra(EXTRA_ID, id);
        return PendingIntent.getBroadcast(context, id, intent, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    /** What opens when the alarm icon in the status bar or the clock's "next alarm" is tapped. */
    private static PendingIntent showIntent(Context context, AlarmStore.Alarm alarm) {
        Intent intent = new Intent(context, MainActivity.class)
            .putExtra(EXTRA_TASK_ID, alarm.taskId)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, alarm.id, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static boolean canScheduleExact(Context context) {
        AlarmManager am = context.getSystemService(AlarmManager.class);
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms();
    }

    static void schedule(Context context, AlarmStore.Alarm alarm) {
        AlarmManager am = context.getSystemService(AlarmManager.class);
        PendingIntent fire = fireIntent(context, alarm.id, PendingIntent.FLAG_UPDATE_CURRENT);
        try {
            if (canScheduleExact(context) && !alarm.ring && !FREEZES_APPS) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, alarm.at, fire);
            } else if (canScheduleExact(context)) {
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(alarm.at, showIntent(context, alarm)), fire);
            } else {
                // Without the exact-alarm permission Android may run it a little late, but it still comes.
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, alarm.at, fire);
            }
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, alarm.at, fire);
        }
    }

    static void cancel(Context context, int id) {
        PendingIntent fire = fireIntent(context, id, PendingIntent.FLAG_NO_CREATE);
        if (fire != null) {
            context.getSystemService(AlarmManager.class).cancel(fire);
            fire.cancel();
        }
    }
}
