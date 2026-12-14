package app.daybook.planner.alarm;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import app.daybook.planner.MainActivity;
import app.daybook.planner.R;
import java.io.IOException;
import java.util.Set;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Shows reminders as Daybook's card (ReminderCard). One set to ring is on a channel that plays the
 * phone's alarm sound at alarm volume, repeating until it is stopped or snoozed, with a full-screen
 * alarm screen on the lock screen.
 */
final class AlarmNotifier {

    // A channel's sound can't change once created, so a new sound means a new channel id.
    private static final String DEFAULT_CHANNEL = "daybook_alarm_v1";
    private static final String CHOSEN_CHANNEL = "daybook_alarm_sound_";
    // The same id as before 1.8.3, so the phone keeps what was set for it.
    private static final String REMINDERS = "reminders";
    private static final String ACTION_OPEN = "app.daybook.planner.alarm.OPEN";
    private static final String EXTRA_ALARM = "alarm";
    static final int ACCENT = 0xFF2F55D4;
    static final long RING_FOR_MS = 10 * 60 * 1000L;
    private static final long[] VIBRATION = { 0, 800, 600, 800, 600, 800 };

    private AlarmNotifier() {}

    static Uri alarmSound(Context context) {
        Uri uri = null;
        try {
            uri = RingtoneManager.getActualDefaultRingtoneUri(context, RingtoneManager.TYPE_ALARM);
        } catch (RuntimeException ignored) {
            // Some phones refuse to say; fall back to the system default below.
        }
        if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        return uri;
    }

    static final AudioAttributes AS_ALARM = new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ALARM)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build();

    /** The sound picked in Settings, or null for the phone's own, also when the picked one has gone from the phone. */
    static Uri chosenSound(Context context) {
        String id = AlarmStore.sound(context);
        if (id.isEmpty()) return null;
        Uri uri = Uri.parse(id);
        try (AssetFileDescriptor file = context.getContentResolver().openAssetFileDescriptor(uri, "r")) {
            return file == null ? null : uri;
        } catch (IOException | RuntimeException e) {
            return null;
        }
    }

    /** Makes sure there is a channel with the right sound, removes those for other sounds, and returns its id. */
    static String ensureChannel(Context context) {
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        Uri chosen = chosenSound(context);
        String id = chosen == null ? DEFAULT_CHANNEL : CHOSEN_CHANNEL + Integer.toHexString(chosen.toString().hashCode());
        for (NotificationChannel other : nm.getNotificationChannels()) {
            boolean alarm = other.getId().equals(DEFAULT_CHANNEL) || other.getId().startsWith(CHOSEN_CHANNEL);
            if (alarm && !other.getId().equals(id)) nm.deleteNotificationChannel(other.getId());
        }
        if (nm.getNotificationChannel(id) != null) return id;
        NotificationChannel channel = new NotificationChannel(id, "Alarms", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Reminders set to ring like an alarm clock");
        channel.setSound(chosen == null ? alarmSound(context) : chosen, AS_ALARM);
        channel.enableVibration(true);
        channel.setVibrationPattern(VIBRATION);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        channel.enableLights(true);
        channel.setLightColor(ACCENT);
        nm.createNotificationChannel(channel);
        return id;
    }

    static void ensureReminderChannel(Context context) {
        NotificationChannel channel = new NotificationChannel(REMINDERS, "Reminders and deadlines", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Task reminders and due-soon warnings");
        channel.enableVibration(true);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        channel.enableLights(true);
        channel.setLightColor(ACCENT);
        context.getSystemService(NotificationManager.class).createNotificationChannel(channel);
    }

    /** The alarm's details travel with every intent about it, so its buttons work after it has left the store. */
    static Intent withAlarm(Intent intent, AlarmStore.Alarm alarm) {
        return intent.putExtra(AlarmScheduler.EXTRA_ID, alarm.id).putExtra(EXTRA_ALARM, alarm.toJson().toString());
    }

    static AlarmStore.Alarm fromIntent(Intent intent) {
        String json = intent.getStringExtra(EXTRA_ALARM);
        try {
            return AlarmStore.Alarm.fromJson(new JSONObject(json == null ? "{}" : json));
        } catch (JSONException e) {
            return AlarmStore.Alarm.fromJson(new JSONObject());
        }
    }

    static Intent screenIntent(Context context, AlarmStore.Alarm alarm) {
        return withAlarm(new Intent(context, AlarmActivity.class), alarm)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
    }

    /** Opens the task in Daybook (AlarmPlugin.handleOnNewIntent), which also takes the notification away. */
    static Intent openIntent(Context context, AlarmStore.Alarm alarm) {
        return new Intent(context, MainActivity.class)
            .setAction(ACTION_OPEN)
            .putExtra(AlarmScheduler.EXTRA_ID, alarm.id)
            .putExtra(AlarmScheduler.EXTRA_TASK_ID, alarm.taskId)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    }

    private static PendingIntent activity(Context context, AlarmStore.Alarm alarm, Intent intent) {
        return PendingIntent.getActivity(context, alarm.id, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static ReminderCard.Action action(Context context, String label, String action, AlarmStore.Alarm alarm) {
        Intent intent = withAlarm(new Intent(context, AlarmReceiver.class).setAction(action), alarm);
        return new ReminderCard.Action(
            label,
            PendingIntent.getBroadcast(context, alarm.id, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
        );
    }

    static void show(Context context, AlarmStore.Alarm alarm) {
        AlarmStore.addShown(context, alarm);
        if (alarm.ring) ring(context, alarm);
        else remind(context, alarm);
    }

    private static Notification.Builder card(Context context, String channel, AlarmStore.Alarm alarm, ReminderCard.Action... actions) {
        return new Notification.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_stat_daybook)
            .setColor(ACCENT)
            // Not on the card itself: for watches, and for phones that list notifications as plain text.
            .setContentTitle(alarm.title)
            .setContentText(alarm.body)
            .setSubText(alarm.label)
            .setShowWhen(true)
            .setStyle(new Notification.DecoratedCustomViewStyle())
            .setCustomContentView(ReminderCard.folded(context, alarm))
            .setCustomBigContentView(ReminderCard.open(context, alarm, 3, actions))
            // Popping up over another app, there is only room for one line of the title.
            .setCustomHeadsUpContentView(ReminderCard.open(context, alarm, 1, actions));
    }

    /** A normal reminder or deadline warning. Also used for alarms that were due while the phone was off. */
    static void remind(Context context, AlarmStore.Alarm alarm) {
        ensureReminderChannel(context);
        ReminderCard.Action[] actions = {};
        if (!alarm.taskId.isEmpty()) {
            ReminderCard.Action done = action(context, "Done", AlarmReceiver.ACTION_DONE, alarm);
            ReminderCard.Action open = new ReminderCard.Action("Open", activity(context, alarm, openIntent(context, alarm)));
            actions = "deadline".equals(alarm.kind)
                ? new ReminderCard.Action[] { done, open }
                : new ReminderCard.Action[] { done, action(context, "Snooze 10 min", AlarmReceiver.ACTION_SNOOZE, alarm), open };
        }
        Notification notification = card(context, REMINDERS, alarm, actions)
            .setCategory(Notification.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setContentIntent(activity(context, alarm, openIntent(context, alarm)))
            .build();
        context.getSystemService(NotificationManager.class).notify(alarm.id, notification);
    }

    private static void ring(Context context, AlarmStore.Alarm alarm) {
        PendingIntent screen = activity(context, alarm, screenIntent(context, alarm));
        Notification notification = card(
            context,
            ensureChannel(context),
            alarm,
            action(context, "Stop", AlarmReceiver.ACTION_STOP, alarm),
            action(context, "Snooze 10 min", AlarmReceiver.ACTION_SNOOZE, alarm),
            action(context, "Done", AlarmReceiver.ACTION_DONE, alarm)
        )
            .setCategory(Notification.CATEGORY_ALARM)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setTimeoutAfter(RING_FOR_MS)
            .setContentIntent(screen)
            .setFullScreenIntent(screen, true)
            .build();
        // Keep playing the sound until the alarm is stopped, like an alarm clock.
        notification.flags |= Notification.FLAG_INSISTENT;
        context.getSystemService(NotificationManager.class).notify(alarm.id, notification);
    }

    /** Takes away what is still on screen about tasks that are no longer open, or whose reminder was moved. */
    static void clearExcept(Context context, Set<String> openTasks, Set<Integer> scheduled) {
        for (AlarmStore.Alarm alarm : AlarmStore.shown(context)) {
            if (!openTasks.contains(alarm.taskId) || scheduled.contains(alarm.id)) stop(context, alarm.id);
        }
    }

    static void stop(Context context, int id) {
        AlarmStore.removeShown(context, id);
        context.getSystemService(NotificationManager.class).cancel(id);
        context.sendBroadcast(new Intent(AlarmActivity.ACTION_CLOSE).setPackage(context.getPackageName()).putExtra(AlarmScheduler.EXTRA_ID, id));
    }
}
