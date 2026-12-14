package app.daybook.planner.alarm;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The reminders and alarms Daybook has handed to Android, kept so they can be cancelled, snoozed and restored after a reboot. */
final class AlarmStore {

    static final class Alarm {
        final int id;
        final long at;
        final String title;
        final String body;
        final String taskId;
        /** Set by Snooze on the phone; the app's own schedule doesn't know about it, so it is kept. */
        final boolean snoozed;
        /** Rings like an alarm clock; otherwise it is a normal notification. */
        final boolean ring;
        /** 'reminder' or 'deadline' */
        final String kind;
        /** What it is, next to the app's name: "Reminder", "Alarm", "Due in 1 hour". */
        final String label;
        /** 'high', 'medium', 'low', or "" */
        final String priority;
        /** One of the days of a repeating reminder; its other days are alarms of their own. */
        final boolean repeats;

        private Alarm(JSONObject o, long at, boolean snoozed) {
            this.id = o.optInt("id");
            this.at = at;
            this.title = o.optString("title");
            this.body = o.optString("body");
            this.taskId = o.optString("taskId");
            this.snoozed = snoozed;
            // Versions before 1.8.3 stored only alarms, without these.
            this.ring = o.optBoolean("ring", true);
            this.kind = o.optString("kind", "reminder");
            this.label = o.optString("label", "Alarm");
            this.priority = o.optString("priority");
            this.repeats = o.optBoolean("repeats");
        }

        Alarm snoozedUntil(long when) {
            return new Alarm(toJson(), when, true);
        }

        JSONObject toJson() {
            try {
                return new JSONObject()
                    .put("id", id)
                    .put("at", at)
                    .put("title", title)
                    .put("body", body)
                    .put("taskId", taskId)
                    .put("snoozed", snoozed)
                    .put("ring", ring)
                    .put("kind", kind)
                    .put("label", label)
                    .put("priority", priority)
                    .put("repeats", repeats);
            } catch (JSONException e) {
                throw new IllegalStateException(e); // cannot happen with these values
            }
        }

        static Alarm fromJson(JSONObject o) {
            return new Alarm(o, o.optLong("at"), o.optBoolean("snoozed"));
        }
    }

    private static final String PREFS = "daybook_alarms";
    private static final String KEY = "alarms";
    private static final String SHOWN = "shown";
    private static final String SOUND = "sound";
    private static final String THEME = "theme";

    private AlarmStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** The address of the sound picked for alarms, or "" for the phone's own. */
    static String sound(Context context) {
        return prefs(context).getString(SOUND, "");
    }

    static void setSound(Context context, String uri) {
        prefs(context).edit().putString(SOUND, uri).apply();
    }

    /** The theme chosen in Daybook: 'system', 'light' or 'dark'. */
    static String theme(Context context) {
        return prefs(context).getString(THEME, "system");
    }

    static void setTheme(Context context, String theme) {
        prefs(context).edit().putString(THEME, theme).apply();
    }

    static synchronized List<Alarm> load(Context context) {
        return read(context, KEY);
    }

    private static List<Alarm> read(Context context, String key) {
        List<Alarm> list = new ArrayList<>();
        try {
            JSONArray array = new JSONArray(prefs(context).getString(key, "[]"));
            for (int i = 0; i < array.length(); i++) list.add(Alarm.fromJson(array.getJSONObject(i)));
        } catch (JSONException ignored) {
            // A damaged list is treated as empty; the app sends a fresh one on its next start.
        }
        return list;
    }

    static synchronized void save(Context context, List<Alarm> alarms) {
        write(context, KEY, alarms);
    }

    private static void write(Context context, String key, List<Alarm> alarms) {
        JSONArray array = new JSONArray();
        for (Alarm a : alarms) array.put(a.toJson());
        prefs(context).edit().putString(key, array.toString()).apply();
    }

    /** What has been shown lately and may still be on screen, newest last. */
    static synchronized List<Alarm> shown(Context context) {
        return read(context, SHOWN);
    }

    static synchronized void addShown(Context context, Alarm alarm) {
        List<Alarm> list = shown(context);
        list.removeIf((a) -> a.id == alarm.id);
        list.add(alarm);
        write(context, SHOWN, list.subList(Math.max(0, list.size() - 50), list.size()));
    }

    static synchronized void removeShown(Context context, int id) {
        List<Alarm> list = shown(context);
        if (list.removeIf((a) -> a.id == id)) write(context, SHOWN, list);
    }

    static synchronized Alarm find(Context context, int id) {
        for (Alarm a : load(context)) if (a.id == id) return a;
        return null;
    }

    static synchronized void put(Context context, Alarm alarm) {
        List<Alarm> list = load(context);
        list.removeIf((a) -> a.id == alarm.id);
        list.add(alarm);
        save(context, list);
    }

    static synchronized void remove(Context context, int id) {
        List<Alarm> list = load(context);
        list.removeIf((a) -> a.id == id);
        save(context, list);
    }
}
