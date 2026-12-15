package app.daybook.planner.vault;

import android.app.PendingIntent;
import android.app.assist.AssistStructure;
import android.content.Context;
import android.content.Intent;
import android.content.IntentSender;
import android.os.Build;
import android.os.CancellationSignal;
import android.service.autofill.AutofillService;
import android.service.autofill.FillCallback;
import android.service.autofill.FillContext;
import android.service.autofill.FillRequest;
import android.service.autofill.FillResponse;
import android.service.autofill.SaveCallback;
import android.service.autofill.SaveRequest;
import android.widget.RemoteViews;
import app.daybook.planner.R;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Onedesk as the phone's autofill service (turned on in Android settings, from Passwords). On a login screen, in
 * Chrome or another app, it offers "Fill with Onedesk"; tapping it asks for the fingerprint (FillUnlockActivity),
 * which opens the logins saved for filling (FillStore) and offers those for that site or app.
 */
public class FillService extends AutofillService {

    private static final AtomicInteger REQUESTS = new AtomicInteger(1);

    @Override
    public void onFillRequest(FillRequest request, CancellationSignal cancel, FillCallback callback) {
        try {
            List<FillContext> contexts = request.getFillContexts();
            AssistStructure structure = contexts.get(contexts.size() - 1).getStructure();
            String app = structure.getActivityComponent() == null ? "" : structure.getActivityComponent().getPackageName();
            if (app.equals(getPackageName()) || !FillStore.has(this)) {
                callback.onSuccess(null);
                return;
            }
            FillFields fields = FillFields.find(structure);
            if (fields.isEmpty()) {
                callback.onSuccess(null);
                return;
            }
            Intent unlock = new Intent(this, FillUnlockActivity.class)
                .putExtra(FillUnlockActivity.EXTRA_WEB_DOMAIN, fields.webDomain)
                .putExtra(FillUnlockActivity.EXTRA_APP, app)
                .putExtra(FillUnlockActivity.EXTRA_USERNAMES, fields.usernames.toArray(new android.view.autofill.AutofillId[0]))
                .putExtra(FillUnlockActivity.EXTRA_PASSWORDS, fields.passwords.toArray(new android.view.autofill.AutofillId[0]));
            int flags = PendingIntent.FLAG_CANCEL_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) flags |= PendingIntent.FLAG_MUTABLE;
            IntentSender sender = PendingIntent.getActivity(this, REQUESTS.getAndIncrement(), unlock, flags).getIntentSender();
            String where = fields.webDomain != null ? FillMatch.host(fields.webDomain) : "Your saved logins";
            FillResponse response = new FillResponse.Builder()
                .setAuthentication(fields.all(), sender, item(this, "Fill with Onedesk", where))
                .build();
            callback.onSuccess(response);
        } catch (Exception e) {
            callback.onSuccess(null);
        }
    }

    @Override
    public void onSaveRequest(SaveRequest request, SaveCallback callback) {
        // Onedesk doesn't save logins from other apps: add them in Passwords.
        callback.onSuccess();
    }

    /** One line in the list Android shows under the box. */
    static RemoteViews item(Context context, String title, String detail) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.fill_item);
        views.setTextViewText(R.id.fill_item_title, title);
        views.setTextViewText(R.id.fill_item_detail, detail == null ? "" : detail);
        return views;
    }
}
