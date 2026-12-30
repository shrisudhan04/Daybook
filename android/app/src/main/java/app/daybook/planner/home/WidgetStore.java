package app.daybook.planner.home;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * What the widgets show, and the ticks made on it that Onedesk has not applied yet.
 * The app sends the tasks (src/hooks/useHomeScreen.js); ticks wait here until it next runs.
 */
final class WidgetStore {

    private static final String PREFS = "daybook_widget";
    private static final String TASKS = "tasks";
    private static final String PENDING = "pending";
    private static final String LIST = "list_";

    private WidgetStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONArray read(Context context, String key) {
        try {
            return new JSONArray(prefs(context).getString(key, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    static synchronized List<JSONObject> tasks(Context context) {
        return objects(read(context, TASKS));
    }

    /** What a list widget shows: "reminders", "renewals", "log" or "logRows". */
    static synchronized List<JSONObject> list(Context context, String name) {
        return objects(read(context, LIST + name));
    }

    static synchronized void saveList(Context context, String name, JSONArray rows) {
        prefs(context).edit().putString(LIST + name, rows.toString()).apply();
    }

    private static List<JSONObject> objects(JSONArray array) {
        List<JSONObject> list = new ArrayList<>();
        for (int i = 0; i < array.length(); i++) {
            JSONObject o = array.optJSONObject(i);
            if (o != null) list.add(o);
        }
        return list;
    }

    /** Saves the app's list, with any ticks it has not picked up yet laid on top. */
    static synchronized void saveTasks(Context context, JSONArray tasks, String today) {
        JSONArray pending = read(context, PENDING);
        for (int i = 0; i < pending.length(); i++) {
            JSONObject tick = pending.optJSONObject(i);
            if (tick != null) mark(tasks, tick.optString("taskId"), tick.optBoolean("done"), today);
        }
        prefs(context).edit().putString(TASKS, tasks.toString()).apply();
    }

    /** A tick on the widget: shown at once, and queued for the app. Returns the task's alert ids. */
    static synchronized int[] tick(Context context, String taskId, boolean done, String today) {
        JSONArray tasks = read(context, TASKS);
        JSONObject task = mark(tasks, taskId, done, today);
        prefs(context).edit().putString(TASKS, tasks.toString()).apply();

        JSONArray pending = read(context, PENDING);
        JSONArray next = new JSONArray();
        for (int i = 0; i < pending.length(); i++) {
            JSONObject o = pending.optJSONObject(i);
            if (o != null && !taskId.equals(o.optString("taskId"))) next.put(o);
        }
        try {
            next.put(new JSONObject().put("taskId", taskId).put("done", done).put("at", System.currentTimeMillis()));
        } catch (JSONException ignored) {
            // Cannot happen with these values.
        }
        prefs(context).edit().putString(PENDING, next.toString()).apply();

        JSONArray ids = task == null ? null : task.optJSONArray("alertIds");
        int[] result = new int[ids == null ? 0 : ids.length()];
        for (int i = 0; i < result.length; i++) result[i] = ids.optInt(i);
        return result;
    }

    /** Hands the queued ticks to the app and forgets them. */
    static synchronized JSONArray takePending(Context context) {
        JSONArray pending = read(context, PENDING);
        prefs(context).edit().putString(PENDING, "[]").apply();
        return pending;
    }

    private static JSONObject mark(JSONArray tasks, String taskId, boolean done, String today) {
        for (int i = 0; i < tasks.length(); i++) {
            JSONObject o = tasks.optJSONObject(i);
            if (o == null || !taskId.equals(o.optString("id"))) continue;
            try {
                o.put("done", done);
                o.put("completedDay", done ? today : JSONObject.NULL);
            } catch (JSONException ignored) {
                // Cannot happen with these values.
            }
            return o;
        }
        return null;
    }
}
