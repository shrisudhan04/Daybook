package app.daybook.planner.alarm;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The alarms Daybook has handed to Android, kept so they can be cancelled, snoozed and restored after a reboot. */
final class AlarmStore {

    static final class Alarm {
        final int id;
        final long at;
        final String title;
        final String body;
        final String taskId;
        /** Set by Snooze on the phone; the app's own schedule doesn't know about it, so it is kept. */
        final boolean snoozed;

        Alarm(int id, long at, String title, String body, String taskId) {
            this(id, at, title, body, taskId, false);
        }

        Alarm(int id, long at, String title, String body, String taskId, boolean snoozed) {
            this.id = id;
            this.at = at;
            this.title = title == null ? "" : title;
            this.body = body == null ? "" : body;
            this.taskId = taskId == null ? "" : taskId;
            this.snoozed = snoozed;
        }

        Alarm snoozedUntil(long when) {
            return new Alarm(id, when, title, body, taskId, true);
        }

        JSONObject toJson() throws JSONException {
            return new JSONObject().put("id", id).put("at", at).put("title", title).put("body", body).put("taskId", taskId).put("snoozed", snoozed);
        }

        static Alarm fromJson(JSONObject o) {
            return new Alarm(o.optInt("id"), o.optLong("at"), o.optString("title"), o.optString("body"), o.optString("taskId"), o.optBoolean("snoozed"));
        }
    }

    private static final String PREFS = "daybook_alarms";
    private static final String KEY = "alarms";
    private static final String SOUND = "sound";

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

    static synchronized List<Alarm> load(Context context) {
        List<Alarm> list = new ArrayList<>();
        try {
            JSONArray array = new JSONArray(prefs(context).getString(KEY, "[]"));
            for (int i = 0; i < array.length(); i++) list.add(Alarm.fromJson(array.getJSONObject(i)));
        } catch (JSONException ignored) {
            // A damaged list is treated as empty; the app sends a fresh one on its next start.
        }
        return list;
    }

    static synchronized void save(Context context, List<Alarm> alarms) {
        JSONArray array = new JSONArray();
        try {
            for (Alarm a : alarms) array.put(a.toJson());
        } catch (JSONException ignored) {}
        prefs(context).edit().putString(KEY, array.toString()).apply();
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
