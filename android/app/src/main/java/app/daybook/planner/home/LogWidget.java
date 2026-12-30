package app.daybook.planner.home;

import android.content.Context;
import java.time.LocalDate;
import java.util.List;
import org.json.JSONObject;

/** Today's rows of the Logbook, with their status. */
public class LogWidget extends ListWidget {

    @Override
    Content content(Context context, LocalDate today) {
        Content c = new Content();
        List<JSONObject> logs = WidgetStore.list(context, "log");
        JSONObject log = logs.isEmpty() ? null : logs.get(0);
        c.title = log == null ? "Logbook" : text(log, "title");
        c.empty = log == null ? "Open Onedesk to start a Logbook" : "Nothing logged today";
        if (log == null) return c;
        String day = today.toString();
        for (JSONObject r : WidgetStore.list(context, "logRows")) {
            if (day.equals(text(r, "day"))) c.rows.add(new Row(text(r, "text"), text(r, "status"), color(text(r, "tone")), null));
        }
        int size = c.rows.size();
        if (size > 0) c.about = size == 1 ? "1 row today" : size + " rows today";
        return c;
    }

    @Override
    String page() {
        return "/modules";
    }
}
