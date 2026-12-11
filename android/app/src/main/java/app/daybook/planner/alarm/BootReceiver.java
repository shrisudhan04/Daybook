package app.daybook.planner.alarm;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Android forgets scheduled alarms on restart and on app updates; this sets them again. */
public class BootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        long now = System.currentTimeMillis();
        for (AlarmStore.Alarm alarm : AlarmStore.load(context)) {
            if (alarm.at > now) AlarmScheduler.schedule(context, alarm);
            else AlarmStore.remove(context, alarm.id);
        }
    }
}
