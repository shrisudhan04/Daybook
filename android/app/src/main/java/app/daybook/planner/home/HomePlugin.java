package app.daybook.planner.home;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.text.TextUtils;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.lang.ref.WeakReference;
import java.time.LocalDate;

/**
 * OnedeskHome: Onedesk's home-screen widget and "Share to Onedesk".
 * Events to the web app: launchAction ({action: 'quickAdd'}), shared ({text, subject}) and
 * widgetTicked (ticks are waiting: call takeWidgetTicks).
 */
@CapacitorPlugin(name = "DaybookHome")
public class HomePlugin extends Plugin {

    private static WeakReference<HomePlugin> live = new WeakReference<>(null);

    @Override
    public void load() {
        live = new WeakReference<>(this);
        handleOnNewIntent(getActivity().getIntent());
    }

    static void widgetTicked() {
        HomePlugin plugin = live.get();
        if (plugin != null) plugin.notifyListeners("widgetTicked", new JSObject());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (intent == null) return;
        if ("quickAdd".equals(intent.getStringExtra(TodayWidget.EXTRA_ACTION))) {
            intent.removeExtra(TodayWidget.EXTRA_ACTION);
            JSObject data = new JSObject();
            data.put("action", "quickAdd");
            notifyListeners("launchAction", data, true);
            return;
        }

        String text = null;
        String subject = null;
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            CharSequence shared = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            text = shared == null ? null : shared.toString();
            subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        } else if (Intent.ACTION_PROCESS_TEXT.equals(intent.getAction())) {
            CharSequence selected = intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT);
            text = selected == null ? null : selected.toString();
        }
        if (TextUtils.isEmpty(text) && TextUtils.isEmpty(subject)) return;
        // Handled once: a screen rotation or a return to the app must not offer it again.
        intent.setAction(Intent.ACTION_MAIN);
        intent.removeExtra(Intent.EXTRA_TEXT);
        intent.removeExtra(Intent.EXTRA_PROCESS_TEXT);
        JSObject data = new JSObject();
        data.put("text", text == null ? "" : text);
        data.put("subject", subject == null ? "" : subject);
        notifyListeners("shared", data, true);
    }

    /** The tasks the widget may need for today and the coming week, from the app. */
    @PluginMethod
    public void setWidgetTasks(PluginCall call) {
        JSArray tasks = call.getArray("tasks", new JSArray());
        WidgetStore.saveTasks(getContext(), tasks, LocalDate.now().toString());
        TodayWidget.refresh(getContext());
        call.resolve();
    }

    /** Asks the launcher to put the Today widget on the home screen (it shows its own prompt). */
    @PluginMethod
    public void pinWidget(PluginCall call) {
        AppWidgetManager manager = AppWidgetManager.getInstance(getContext());
        boolean asked = manager.isRequestPinAppWidgetSupported()
            && manager.requestPinAppWidget(new ComponentName(getContext(), TodayWidget.class), null, null);
        JSObject result = new JSObject();
        result.put("asked", asked);
        call.resolve(result);
    }

    /** Ticks made on the widget since the app last asked, for the app to save. */
    @PluginMethod
    public void takeWidgetTicks(PluginCall call) {
        JSObject result = new JSObject();
        result.put("ticks", WidgetStore.takePending(getContext()));
        call.resolve(result);
    }
}
