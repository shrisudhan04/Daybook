package app.daybook.planner.alarm;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import app.daybook.planner.R;
import java.io.IOException;

/**
 * Rings an alarm: a notification on a channel that plays the phone's alarm sound at alarm volume,
 * repeating until it is stopped or snoozed, with a full-screen alarm screen on the lock screen.
 */
final class AlarmNotifier {

    // A channel's sound can't change once created, so a new sound means a new channel id.
    private static final String DEFAULT_CHANNEL = "daybook_alarm_v1";
    private static final String CHOSEN_CHANNEL = "daybook_alarm_sound_";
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

    /** The alarm's details travel with every intent about it, so Stop and Snooze work after it has left the store. */
    static Intent withAlarm(Intent intent, AlarmStore.Alarm alarm) {
        return intent
            .putExtra(AlarmScheduler.EXTRA_ID, alarm.id)
            .putExtra("title", alarm.title)
            .putExtra("body", alarm.body)
            .putExtra(AlarmScheduler.EXTRA_TASK_ID, alarm.taskId);
    }

    static AlarmStore.Alarm fromIntent(Intent intent) {
        return new AlarmStore.Alarm(
            intent.getIntExtra(AlarmScheduler.EXTRA_ID, 0),
            0,
            intent.getStringExtra("title"),
            intent.getStringExtra("body"),
            intent.getStringExtra(AlarmScheduler.EXTRA_TASK_ID)
        );
    }

    static Intent screenIntent(Context context, AlarmStore.Alarm alarm) {
        return withAlarm(new Intent(context, AlarmActivity.class), alarm)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
    }

    private static PendingIntent action(Context context, String action, AlarmStore.Alarm alarm) {
        Intent intent = withAlarm(new Intent(context, AlarmReceiver.class).setAction(action), alarm);
        return PendingIntent.getBroadcast(context, alarm.id, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void ring(Context context, AlarmStore.Alarm alarm) {
        String channel = ensureChannel(context);
        PendingIntent screen = PendingIntent.getActivity(
            context,
            alarm.id,
            screenIntent(context, alarm),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        Notification.Builder builder = new Notification.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_stat_daybook)
            .setLargeIcon(BitmapFactory.decodeResource(context.getResources(), R.drawable.ic_notification_large))
            .setColor(ACCENT)
            .setContentTitle(alarm.title)
            .setContentText(alarm.body)
            .setSubText("Alarm")
            .setCategory(Notification.CATEGORY_ALARM)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setShowWhen(true)
            .setTimeoutAfter(RING_FOR_MS)
            .setContentIntent(screen)
            .setFullScreenIntent(screen, true)
            .addAction(new Notification.Action.Builder(null, "Snooze 10 min", action(context, AlarmReceiver.ACTION_SNOOZE, alarm)).build())
            .addAction(new Notification.Action.Builder(null, "Stop", action(context, AlarmReceiver.ACTION_STOP, alarm)).build());
        Notification notification = builder.build();
        // Keep playing the sound until the alarm is stopped, like an alarm clock.
        notification.flags |= Notification.FLAG_INSISTENT;
        context.getSystemService(NotificationManager.class).notify(alarm.id, notification);
    }

    static void stop(Context context, int id) {
        context.getSystemService(NotificationManager.class).cancel(id);
        context.sendBroadcast(new Intent(AlarmActivity.ACTION_CLOSE).setPackage(context.getPackageName()).putExtra(AlarmScheduler.EXTRA_ID, id));
    }
}
