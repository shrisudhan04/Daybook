package app.daybook.planner.update;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import java.net.URISyntaxException;
import java.util.Locale;

/**
 * Payment apps open from the Razorpay checkout (webview_intent): it asks for upi://pay… (or a UPI app's own
 * scheme, or an intent:// link). Onedesk's WebView can't open those itself, so they go to the phone's apps here.
 * Web addresses are left to the WebView as before.
 */
final class PaymentLinks {

    private PaymentLinks() {}

    /** True when the link was a payment app's and was handled here; null for everything else. */
    static Boolean open(Context context, Uri url) {
        String scheme = url.getScheme() == null ? "" : url.getScheme().toLowerCase(Locale.ROOT);
        switch (scheme) {
            case "http":
            case "https":
            case "data":
            case "blob":
            case "about":
            case "javascript":
            case "file":
            case "capacitor":
                return null;
            case "intent":
                return openIntentLink(context, url.toString());
            default:
                // upi://, and the UPI apps' own schemes (tez://, phonepe://, paytmmp://, …).
                try {
                    context.startActivity(new Intent(Intent.ACTION_VIEW, url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                } catch (ActivityNotFoundException none) {
                    // No app on this phone takes it; the checkout still offers UPI ID and QR.
                }
                return true;
        }
    }

    private static Boolean openIntentLink(Context context, String link) {
        Intent intent;
        try {
            intent = Intent.parseUri(link, Intent.URI_INTENT_SCHEME);
        } catch (URISyntaxException bad) {
            return true;
        }
        // Only open an app; never let a page reach this app's own screens or other apps' private ones.
        intent.addCategory(Intent.CATEGORY_BROWSABLE);
        intent.setComponent(null);
        intent.setSelector(null);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            context.startActivity(intent);
        } catch (ActivityNotFoundException none) {
            String fallback = intent.getStringExtra("browser_fallback_url");
            if (fallback != null && fallback.startsWith("https://")) {
                try {
                    context.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(fallback)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                } catch (ActivityNotFoundException ignored) {
                    // Nothing to open it with.
                }
            }
        }
        return true;
    }
}
