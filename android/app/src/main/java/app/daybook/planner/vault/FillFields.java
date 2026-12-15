package app.daybook.planner.vault;

import android.app.assist.AssistStructure;
import android.text.InputType;
import android.util.Pair;
import android.view.View;
import android.view.ViewStructure;
import android.view.autofill.AutofillId;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * The username and password boxes on a screen or web page that Android asks Onedesk to fill. A box that asks for
 * "username or email" counts as a username box, and gets the login's username (often the email address).
 */
final class FillFields {

    private static final Pattern USERNAME = Pattern.compile(
        "user|e-?mail|login|identifier|account|signin|sign_in|phone or|mobile or"
    );
    private static final Pattern NOT_A_LOGIN = Pattern.compile("search|query|otp|one-time|one_time|captcha|coupon|promo");

    final List<AutofillId> usernames = new ArrayList<>();
    final List<AutofillId> passwords = new ArrayList<>();
    String webDomain;

    /** Plain text boxes in screen order, for finding the username box next to a password box that has no hints. */
    private final List<AutofillId> textBoxes = new ArrayList<>();
    private int firstPasswordAt = -1;

    boolean isEmpty() {
        return usernames.isEmpty() && passwords.isEmpty();
    }

    AutofillId[] all() {
        List<AutofillId> ids = new ArrayList<>(usernames);
        ids.addAll(passwords);
        return ids.toArray(new AutofillId[0]);
    }

    static FillFields find(AssistStructure structure) {
        FillFields fields = new FillFields();
        for (int i = 0; i < structure.getWindowNodeCount(); i++) {
            fields.walk(structure.getWindowNodeAt(i).getRootViewNode());
        }
        // A password box with no username box marked: the text box just before it is the username.
        if (!fields.passwords.isEmpty() && fields.usernames.isEmpty() && fields.firstPasswordAt > 0) {
            fields.usernames.add(fields.textBoxes.get(fields.firstPasswordAt - 1));
        }
        return fields;
    }

    private void walk(AssistStructure.ViewNode node) {
        if (node == null) return;
        if (webDomain == null && node.getWebDomain() != null && !node.getWebDomain().isEmpty()) {
            webDomain = node.getWebDomain();
        }
        if (node.getVisibility() == View.VISIBLE) look(node);
        for (int i = 0; i < node.getChildCount(); i++) walk(node.getChildAt(i));
    }

    private void look(AssistStructure.ViewNode node) {
        AutofillId id = node.getAutofillId();
        if (id == null || node.getAutofillType() != View.AUTOFILL_TYPE_TEXT) return;

        StringBuilder words = new StringBuilder();
        String htmlType = "";
        String autocomplete = "";
        ViewStructure.HtmlInfo html = node.getHtmlInfo();
        if (html != null && html.getAttributes() != null) {
            if (!"input".equalsIgnoreCase(html.getTag())) return;
            for (Pair<String, String> a : html.getAttributes()) {
                String name = a.first == null ? "" : a.first.toLowerCase(Locale.ROOT);
                String value = a.second == null ? "" : a.second.toLowerCase(Locale.ROOT);
                if (name.equals("type")) htmlType = value;
                else if (name.equals("autocomplete")) autocomplete = value;
                else if (name.equals("name") || name.equals("id") || name.equals("placeholder") || name.equals("aria-label")) {
                    words.append(' ').append(value);
                }
            }
        }
        if (htmlType.equals("hidden") || htmlType.equals("checkbox") || htmlType.equals("radio") || htmlType.equals("submit")) return;
        String[] hints = node.getAutofillHints();
        if (hints != null) for (String h : hints) words.append(' ').append(h.toLowerCase(Locale.ROOT));
        if (node.getIdEntry() != null) words.append(' ').append(node.getIdEntry().toLowerCase(Locale.ROOT));
        if (node.getHint() != null) words.append(' ').append(node.getHint().toLowerCase(Locale.ROOT));
        String text = words.toString();
        if (NOT_A_LOGIN.matcher(text).find() || autocomplete.contains("one-time-code")) return;

        int type = node.getInputType();
        int variation = type & InputType.TYPE_MASK_VARIATION;
        boolean textClass = (type & InputType.TYPE_MASK_CLASS) == InputType.TYPE_CLASS_TEXT;
        boolean password = htmlType.equals("password")
            || autocomplete.contains("password")
            || text.contains("password")
            || (textClass
                && (variation == InputType.TYPE_TEXT_VARIATION_PASSWORD
                    || variation == InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD
                    || variation == InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD));
        if (password) {
            if (firstPasswordAt < 0) firstPasswordAt = textBoxes.size();
            passwords.add(id);
            return;
        }
        boolean username = htmlType.equals("email")
            || autocomplete.contains("username")
            || autocomplete.contains("email")
            || USERNAME.matcher(text).find()
            || (textClass
                && (variation == InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
                    || variation == InputType.TYPE_TEXT_VARIATION_WEB_EMAIL_ADDRESS));
        if (username) usernames.add(id);
        if (htmlType.isEmpty() || htmlType.equals("text") || htmlType.equals("email") || htmlType.equals("tel")) textBoxes.add(id);
    }
}
