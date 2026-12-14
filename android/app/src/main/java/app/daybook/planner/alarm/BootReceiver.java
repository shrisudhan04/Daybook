package app.daybook.planner.alarm;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Android forgets what was scheduled on restart and on app updates; this sets it again. */
public class BootReceiver extends BroadcastReceiver {

    private static final long DAY_MS = 24 * 60 * 60 * 1000L;

    @Override
    public void onReceive(Context context, Intent intent) {
        long now = System.currentTimeMillis();
        for (AlarmStore.Alarm alarm : AlarmStore.load(context)) {
            if (alarm.at > now) {
                AlarmScheduler.schedule(context, alarm);
                continue;
            }
            AlarmStore.remove(context, alarm.id);
            // It was due while the phone was off: say so now, without ringing.
            if (now - alarm.at < DAY_MS) {
                AlarmStore.addShown(context, alarm);
                AlarmNotifier.remind(context, alarm);
            }
        }
    }
}
