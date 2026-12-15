package app.daybook.planner.vault;

import android.content.Intent;
import android.os.Bundle;
import android.os.Parcelable;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.service.autofill.Dataset;
import android.service.autofill.FillResponse;
import android.view.autofill.AutofillId;
import android.view.autofill.AutofillManager;
import android.view.autofill.AutofillValue;
import android.widget.Toast;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import java.util.ArrayList;
import java.util.List;
import javax.crypto.Cipher;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Opened by "Fill with Onedesk": asks for the fingerprint (or the screen lock), opens the logins saved for filling,
 * and hands Android the ones for the site or app, to pick from. Nothing is shown of its own.
 */
public class FillUnlockActivity extends FragmentActivity {

    static final String EXTRA_WEB_DOMAIN = "onedesk.webDomain";
    static final String EXTRA_APP = "onedesk.app";
    static final String EXTRA_USERNAMES = "onedesk.usernames";
    static final String EXTRA_PASSWORDS = "onedesk.passwords";

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        Cipher cipher;
        try {
            cipher = FillStore.unlockCipher();
        } catch (KeyPermanentlyInvalidatedException e) {
            FillStore.clear(this);
            stop("Your fingerprints changed. Open Passwords in Onedesk once to fill logins again.");
            return;
        } catch (Exception e) {
            stop("Open Passwords in Onedesk once to fill logins.");
            return;
        }
        String webDomain = getIntent().getStringExtra(EXTRA_WEB_DOMAIN);
        int allowed = FillStore.authenticators();
        BiometricPrompt.PromptInfo.Builder info = new BiometricPrompt.PromptInfo.Builder()
            .setTitle("Fill with Onedesk")
            .setSubtitle(webDomain != null ? FillMatch.host(webDomain) : "Your saved logins")
            .setAllowedAuthenticators(allowed);
        if ((allowed & BiometricManager.Authenticators.DEVICE_CREDENTIAL) == 0) info.setNegativeButtonText("Cancel");
        BiometricPrompt prompt = new BiometricPrompt(
            this,
            ContextCompat.getMainExecutor(this),
            new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                    BiometricPrompt.CryptoObject crypto = result.getCryptoObject();
                    fill(crypto != null && crypto.getCipher() != null ? crypto.getCipher() : cipher);
                }

                @Override
                public void onAuthenticationError(int code, @NonNull CharSequence message) {
                    stop(null);
                }
            }
        );
        prompt.authenticate(info.build(), new BiometricPrompt.CryptoObject(cipher));
    }

    private void fill(Cipher unlocked) {
        try {
            JSONArray saved = FillStore.open(this, unlocked);
            List<FillMatch.Login> logins = new ArrayList<>();
            for (int i = 0; i < saved.length(); i++) {
                JSONObject o = saved.getJSONObject(i);
                logins.add(new FillMatch.Login(o.optString("name"), o.optString("url"), o.optString("username"), o.optString("password")));
            }
            Intent in = getIntent();
            String webDomain = in.getStringExtra(EXTRA_WEB_DOMAIN);
            String app = in.getStringExtra(EXTRA_APP);
            AutofillId[] usernames = ids(in.getParcelableArrayExtra(EXTRA_USERNAMES));
            AutofillId[] passwords = ids(in.getParcelableArrayExtra(EXTRA_PASSWORDS));

            FillResponse.Builder response = new FillResponse.Builder();
            int offered = 0;
            for (FillMatch.Login login : FillMatch.choose(logins, webDomain, app)) {
                String detail = login.username.isEmpty() ? "No username" : login.username;
                Dataset.Builder dataset = new Dataset.Builder(FillService.item(this, login.name, detail));
                boolean any = false;
                if (!login.username.isEmpty()) {
                    for (AutofillId id : usernames) {
                        dataset.setValue(id, AutofillValue.forText(login.username));
                        any = true;
                    }
                }
                if (!login.password.isEmpty()) {
                    for (AutofillId id : passwords) {
                        dataset.setValue(id, AutofillValue.forText(login.password));
                        any = true;
                    }
                }
                if (!any) continue;
                response.addDataset(dataset.build());
                offered++;
            }
            if (offered == 0) {
                stop("No saved login can fill this.");
                return;
            }
            Intent reply = new Intent().putExtra(AutofillManager.EXTRA_AUTHENTICATION_RESULT, response.build());
            setResult(RESULT_OK, reply);
            finish();
        } catch (Exception e) {
            stop("Couldn't open your logins.");
        }
    }

    private static AutofillId[] ids(Parcelable[] parcels) {
        if (parcels == null) return new AutofillId[0];
        AutofillId[] out = new AutofillId[parcels.length];
        for (int i = 0; i < parcels.length; i++) out[i] = (AutofillId) parcels[i];
        return out;
    }

    private void stop(String message) {
        if (message != null) Toast.makeText(this, message, Toast.LENGTH_LONG).show();
        setResult(RESULT_CANCELED);
        finish();
    }
}
