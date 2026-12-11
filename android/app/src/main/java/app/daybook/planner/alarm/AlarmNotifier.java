package app.daybook.planner.alarm;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import app.daybook.planner.R;

/**
 * Rings an alarm: a notification on a channel that plays the phone's alarm sound at alarm volume,
 * repeating until it is stopped or snoozed, with a full-screen alarm screen on the lock screen.
 */
final class AlarmNotifier {

    // A channel's sound can't change once created, so a new sound means a new channel id.
    static final String CHANNEL = "daybook_alarm_v1";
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

    static void ensureChannel(Context context) {
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Alarms", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Reminders set to ring like an alarm clock");
        channel.setSound(
            alarmSound(context),
            new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
        );
        channel.enableVibration(true);
        channel.setVibrationPattern(VIBRATION);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        channel.enableLights(true);
        channel.setLightColor(ACCENT);
        nm.createNotificationChannel(channel);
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
        ensureChannel(context);
        PendingIntent screen = PendingIntent.getActivity(
            context,
            alarm.id,
            screenIntent(context, alarm),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        Notification.Builder builder = new Notification.Builder(context, CHANNEL)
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
