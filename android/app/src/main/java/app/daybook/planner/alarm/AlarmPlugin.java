package app.daybook.planner.alarm;

import android.app.NotificationManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.text.TextUtils;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * DaybookAlarm: reminders that ring like an alarm clock. The web app sends the full list of
 * upcoming alarms (src/platform/alerts.js); this replaces whatever was scheduled before.
 */
@CapacitorPlugin(name = "DaybookAlarm")
public class AlarmPlugin extends Plugin {

    @Override
    public void load() {
        AlarmNotifier.ensureChannel(getContext());
        handleOnNewIntent(getActivity().getIntent());
    }

    /** A tap on "Open task" (or the alarm icon) reaches the app as an alarmOpened event. */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (intent == null) return;
        String taskId = intent.getStringExtra(AlarmScheduler.EXTRA_TASK_ID);
        if (TextUtils.isEmpty(taskId)) return;
        intent.removeExtra(AlarmScheduler.EXTRA_TASK_ID);
        JSObject data = new JSObject();
        data.put("taskId", taskId);
        notifyListeners("alarmOpened", data, true);
    }

    @PluginMethod
    public void schedule(PluginCall call) {
        JSArray array = call.getArray("alarms", new JSArray());
        List<AlarmStore.Alarm> next = new ArrayList<>();
        Set<Integer> ids = new HashSet<>();
        try {
            for (int i = 0; i < array.length(); i++) {
                JSONObject o = array.getJSONObject(i);
                AlarmStore.Alarm a = new AlarmStore.Alarm(o.getInt("id"), o.getLong("at"), o.optString("title"), o.optString("body"), o.optString("taskId"));
                next.add(a);
                ids.add(a.id);
            }
        } catch (JSONException e) {
            call.reject("Invalid alarm list: " + e.getMessage());
            return;
        }

        long now = System.currentTimeMillis();
        for (AlarmStore.Alarm old : AlarmStore.load(getContext())) {
            // A snooze set on the phone stays until it rings, unless the app sends that alarm again.
            if (old.snoozed && old.at > now && !ids.contains(old.id)) next.add(old);
            else if (!ids.contains(old.id)) AlarmScheduler.cancel(getContext(), old.id);
        }
        AlarmStore.save(getContext(), next);
        for (AlarmStore.Alarm a : next) AlarmScheduler.schedule(getContext(), a);
        call.resolve();
    }

    /** Whether alarms can ring on the exact minute, and over the lock screen. */
    @PluginMethod
    public void status(PluginCall call) {
        JSObject result = new JSObject();
        result.put("exact", AlarmScheduler.canScheduleExact(getContext()));
        boolean fullScreen = true;
        if (Build.VERSION.SDK_INT >= 34) {
            fullScreen = getContext().getSystemService(NotificationManager.class).canUseFullScreenIntent();
        }
        result.put("fullScreen", fullScreen);
        call.resolve(result);
    }

    /** Opens Android's "Full-screen notifications" setting for Daybook (Android 14 and later). */
    @PluginMethod
    public void openFullScreenSettings(PluginCall call) {
        Intent intent = Build.VERSION.SDK_INT >= 34
            ? new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT)
            : new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
        if (Build.VERSION.SDK_INT >= 34) intent.setData(Uri.parse("package:" + getContext().getPackageName()));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }
}
