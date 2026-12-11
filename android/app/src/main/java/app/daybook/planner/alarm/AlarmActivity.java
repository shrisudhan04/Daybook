package app.daybook.planner.alarm;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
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
import app.daybook.planner.MainActivity;
import app.daybook.planner.R;
import java.text.DateFormat;
import java.util.Date;

/** The full-screen alarm, shown over the lock screen in Daybook's dark colours. */
public class AlarmActivity extends Activity {

    static final String ACTION_CLOSE = "app.daybook.planner.alarm.CLOSE";

    // Daybook's dark theme (src/styles/tokens.css).
    private static final int BG = 0xFF0D1220;
    private static final int SURFACE = 0xFF141A2A;
    private static final int BORDER = 0xFF36415E;
    private static final int TEXT = 0xFFE5E9F3;
    private static final int TEXT_2 = 0xFFA8B1C5;
    private static final int ACCENT = 0xFF7F97F8;
    private static final int ON_ACCENT = 0xFF0D1220;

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
        getWindow().setStatusBarColor(BG);
        getWindow().setNavigationBarColor(BG);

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

    private int dp(float value) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics());
    }

    private TextView text(String value, float sp, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        view.setTextColor(color);
        view.setGravity(Gravity.CENTER);
        view.setTypeface(Typeface.create(bold ? "sans-serif-medium" : "sans-serif", Typeface.NORMAL));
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
        b.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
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
        root.setBackgroundColor(BG);
        root.setPadding(dp(28), dp(72), dp(28), dp(40));

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.ic_notification_large);
        root.addView(logo, new LinearLayout.LayoutParams(dp(64), dp(64)));

        TextView label = text("Daybook alarm", 15, ACCENT, true);
        label.setPadding(0, dp(14), 0, 0);
        root.addView(label);

        TextView clock = text(DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date()), 64, TEXT, false);
        clock.setPadding(0, dp(8), 0, dp(8));
        root.addView(clock);

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setBackground(pill(SURFACE, BORDER));
        card.setPadding(dp(20), dp(20), dp(20), dp(20));
        TextView title = text(TextUtils.isEmpty(alarm.title) ? "Reminder" : alarm.title, 24, TEXT, true);
        title.setMaxLines(4);
        title.setEllipsize(TextUtils.TruncateAt.END);
        card.addView(title);
        if (!TextUtils.isEmpty(alarm.body)) {
            TextView body = text(alarm.body, 16, TEXT_2, false);
            body.setPadding(0, dp(6), 0, 0);
            card.addView(body);
        }
        LinearLayout.LayoutParams cardLp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        cardLp.topMargin = dp(16);
        root.addView(card, cardLp);

        View spacer = new View(this);
        root.addView(spacer, new LinearLayout.LayoutParams(1, 0, 1f));

        root.addView(button("Stop", ACCENT, ON_ACCENT, 0, (v) -> {
            AlarmNotifier.stop(this, alarm.id);
            finish();
        }));
        root.addView(button("Snooze 10 min", Color.TRANSPARENT, TEXT, BORDER, (v) -> {
            AlarmReceiver.snooze(this, alarm);
            finish();
        }));
        root.addView(button("Open task", Color.TRANSPARENT, ACCENT, 0, (v) -> {
            AlarmNotifier.stop(this, alarm.id);
            startActivity(
                new Intent(this, MainActivity.class)
                    .putExtra(AlarmScheduler.EXTRA_TASK_ID, alarm.taskId)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            );
            finish();
        }));
        return root;
    }
}
