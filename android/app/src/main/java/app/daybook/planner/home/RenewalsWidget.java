package app.daybook.planner.home;

import android.content.Context;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import org.json.JSONObject;

/** What expires or renews, with the days left (src/utils/renewals.js leftLabel and leftTone). */
public class RenewalsWidget extends ListWidget {

    @Override
    Content content(Context context, LocalDate today) {
        Content c = new Content();
        c.title = "Renewals";
        c.empty = "Nothing to renew";
        for (JSONObject r : WidgetStore.list(context, "renewals")) {
            long days;
            try {
                days = ChronoUnit.DAYS.between(today, LocalDate.parse(text(r, "date")));
            } catch (DateTimeParseException e) {
                continue;
            }
            String left = days < 0 ? "Expired" : days == 0 ? "Today" : days == 1 ? "1 day left" : days + " days left";
            c.rows.add(new Row(text(r, "title"), left, color(days <= 7 ? "red" : days <= 30 ? "amber" : days <= 60 ? "blue" : "green"), null));
        }
        return c;
    }

    @Override
    String page() {
        return "/reminders";
    }
}
