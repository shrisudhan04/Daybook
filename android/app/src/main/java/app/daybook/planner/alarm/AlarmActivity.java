package app.daybook.planner.alarm;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import app.daybook.planner.R;
import java.text.DateFormat;
import java.util.Date;

/** The full-screen alarm, shown over the lock screen in Onedesk's fonts and theme. */
public class AlarmActivity extends Activity {

    static final String ACTION_CLOSE = "app.daybook.planner.alarm.CLOSE";

    // Onedesk's colours (src/styles/tokens.css), light or dark: see pickColours.
    private int bg;
    private int surface;
    private int border;
    private int text;
    private int text2;
    private int accent;
    private int onAccent;
    private int high;
    private int medium;
    private int low;

    private AlarmStore.Alarm alarm;

    private final BroadcastReceiver closer = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (alarm == null || intent.getIntExtra(AlarmScheduler.EXTRA_ID, 0) == alarm.id) finish();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        pickColours();
        alarm = AlarmNotifier.fromIntent(getIntent());
        setContentView(build());

        IntentFilter filter = new IntentFilter(ACTION_CLOSE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) registerReceiver(closer, filter, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(closer, filter);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        alarm = AlarmNotifier.fromIntent(intent);
        setContentView(build());
    }

    @Override
    protected void onDestroy() {
        unregisterReceiver(closer);
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        // Back leaves the alarm ringing in the notification shade rather than silencing it by accident.
        moveTaskToBack(true);
    }

    private void pickColours() {
        String theme = AlarmStore.theme(this);
        int night = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        boolean dark = "dark".equals(theme) || (!"light".equals(theme) && night == Configuration.UI_MODE_NIGHT_YES);
        bg = dark ? 0xFF0D1220 : 0xFFEEF1F5;
        surface = dark ? 0xFF141A2A : 0xFFFFFFFF;
        border = dark ? 0xFF36415E : 0xFFC3CAD6;
        text = dark ? 0xFFE5E9F3 : 0xFF182034;
        text2 = dark ? 0xFFA8B1C5 : 0xFF4A5468;
        accent = dark ? 0xFF7F97F8 : 0xFF2F55D4;
        onAccent = dark ? 0xFF0D1220 : 0xFFFFFFFF;
        high = dark ? 0xFFF2766D : 0xFFC4372F;
        medium = dark ? 0xFFF0B43C : 0xFF8A5F00;
        low = dark ? 0xFF8EA3C2 : 0xFF55657C;
        getWindow().setStatusBarColor(bg);
        getWindow().setNavigationBarColor(bg);
        getWindow().getDecorView().setSystemUiVisibility(
            dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        );
    }

    private int priorityColour() {
        return "high".equals(alarm.priority) ? high : "medium".equals(alarm.priority) ? medium : "low".equals(alarm.priority) ? low : accent;
    }

    private int dp(float value) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics());
    }

    private TextView label(String value, float sp, int color, Typeface font) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        view.setTextColor(color);
        view.setGravity(Gravity.CENTER);
        view.setTypeface(font);
        return view;
    }

    private GradientDrawable pill(int fill, int stroke) {
        GradientDrawable shape = new GradientDrawable();
        shape.setCornerRadius(dp(14));
        shape.setColor(fill);
        if (stroke != 0) shape.setStroke(dp(1), stroke);
        return shape;
    }

    private Button button(String label, int fill, int textColor, int stroke, View.OnClickListener onClick) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        b.setTextColor(textColor);
        b.setTypeface(CardText.uiStrong(this));
        b.setBackground(pill(fill, stroke));
        b.setStateListAnimator(null);
        b.setOnClickListener(onClick);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(58));
        lp.topMargin = dp(12);
        b.setLayoutParams(lp);
        return b;
    }

    private View build() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setBackgroundColor(bg);
        root.setPadding(dp(28), dp(72), dp(28), dp(40));

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.ic_notification_large);
        root.addView(logo, new LinearLayout.LayoutParams(dp(64), dp(64)));

        TextView name = label("Onedesk alarm", 15, accent, CardText.uiStrong(this));
        name.setPadding(0, dp(14), 0, 0);
        root.addView(name);

        TextView clock = label(DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date()), 60, text, CardText.display(this));
        clock.setPadding(0, dp(8), 0, dp(8));
        root.addView(clock);

        // The same card as the reminders: the priority as a coloured edge, then the task.
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.HORIZONTAL);
        card.setBackground(pill(surface, border));
        card.setClipToOutline(true);
        View edge = new View(this);
        edge.setBackgroundColor(priorityColour());
        card.addView(edge, new LinearLayout.LayoutParams(dp(6), LinearLayout.LayoutParams.MATCH_PARENT));
        LinearLayout words = new LinearLayout(this);
        words.setOrientation(LinearLayout.VERTICAL);
        words.setPadding(dp(18), dp(20), dp(20), dp(20));
        card.addView(words, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
        TextView title = label(TextUtils.isEmpty(alarm.title) ? "Reminder" : alarm.title, 24, text, CardText.display(this));
        title.setGravity(Gravity.START);
        title.setMaxLines(4);
        title.setEllipsize(TextUtils.TruncateAt.END);
        words.addView(title);
        String priority = ReminderCard.priorityLabel(alarm.priority);
        if (!priority.isEmpty()) {
            TextView view = label(priority, 15, priorityColour(), CardText.uiStrong(this));
            view.setGravity(Gravity.START);
            view.setPadding(0, dp(8), 0, 0);
            words.addView(view);
        }
        if (!TextUtils.isEmpty(alarm.body)) {
            TextView body = label(alarm.body, 16, text2, CardText.ui(this));
            body.setGravity(Gravity.START);
            body.setPadding(0, dp(4), 0, 0);
            words.addView(body);
        }
        LinearLayout.LayoutParams cardLp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        cardLp.topMargin = dp(16);
        root.addView(card, cardLp);

        View spacer = new View(this);
        root.addView(spacer, new LinearLayout.LayoutParams(1, 0, 1f));

        root.addView(button("Stop", accent, onAccent, 0, (v) -> {
            AlarmNotifier.stop(this, alarm.id);
            finish();
        }));
        root.addView(button("Snooze 10 min", Color.TRANSPARENT, text, border, (v) -> {
            AlarmReceiver.snooze(this, alarm);
            finish();
        }));
        LinearLayout row = new LinearLayout(this);
        Button done = button("Done", Color.TRANSPARENT, text, border, (v) -> {
            AlarmReceiver.done(this, alarm);
            finish();
        });
        Button open = button("Open task", Color.TRANSPARENT, accent, 0, (v) -> {
            AlarmNotifier.stop(this, alarm.id);
            startActivity(AlarmNotifier.openIntent(this, alarm));
            finish();
        });
        for (Button b : new Button[] { done, open }) {
            LinearLayout.LayoutParams half = new LinearLayout.LayoutParams(0, dp(58), 1f);
            half.topMargin = dp(12);
            if (b == open) half.setMarginStart(dp(12));
            row.addView(b, half);
        }
        root.addView(row);
        return root;
    }
}
