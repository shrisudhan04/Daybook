package app.daybook.planner.home;

import android.content.Context;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import org.json.JSONObject;

/** The next reminder, and the ones after it when the widget is tall enough. */
public class RemindersWidget extends ListWidget {

    @Override
    Content content(Context context, LocalDate today) {
        Content c = new Content();
        c.title = "Next reminder";
        c.empty = "No reminders coming up";
        long now = System.currentTimeMillis();
        for (JSONObject r : WidgetStore.list(context, "reminders")) {
            long at = r.optLong("at");
            if (at <= now) continue;
            if (c.changesAt == 0) c.changesAt = at + 1000;
            ZonedDateTime when = Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault());
            c.rows.add(new Row(text(r, "title"), side(when, today), color(c.rows.isEmpty() ? "blue" : "grey"), text(r, "taskId")));
        }
        return c;
    }

    private static String side(ZonedDateTime when, LocalDate today) {
        String time = when.format(DateTimeFormatter.ofPattern("h:mm a", Locale.ENGLISH));
        LocalDate day = when.toLocalDate();
        if (day.equals(today)) return time;
        if (day.equals(today.plusDays(1))) return "Tomorrow, " + time;
        String pattern = day.isBefore(today.plusDays(7)) ? "EEE" : "MMM d";
        return day.format(DateTimeFormatter.ofPattern(pattern, Locale.ENGLISH)) + ", " + time;
    }

    @Override
    String page() {
        return "/reminders";
    }
}
