package app.daybook.planner.vault;

import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ActivityNotFoundException;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.PersistableBundle;
import android.provider.Settings;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.view.WindowManager;
import android.view.autofill.AutofillManager;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * OnedeskVault: the phone side of Passwords (src/platform/vault.js).
 *
 * Fingerprint unlock keeps the vault key scrambled by a key that lives in the Android Keystore and only works
 * right after a strong fingerprint or face check; it is lost when fingerprints are added or removed. Also blocks
 * screenshots while Passwords are open, and copies passwords marked as sensitive so the phone hides their preview.
 */
@CapacitorPlugin(name = "DaybookVault")
public class VaultPlugin extends Plugin {

    private static final String KEY_ALIAS = "onedesk_vault";
    private static final String PREFS = "onedesk_vault";
    private static final int STRONG = BiometricManager.Authenticators.BIOMETRIC_STRONG;

    private interface CipherStep {
        void run(Cipher cipher) throws Exception;
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static KeyStore keyStore() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        return store;
    }

    private static SecretKey newKey() throws Exception {
        KeyGenParameterSpec.Builder spec = new KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            spec.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG);
        } else {
            spec.setUserAuthenticationValidityDurationSeconds(-1);
        }
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(spec.build());
        return generator.generateKey();
    }

    private void forget() {
        try {
            keyStore().deleteEntry(KEY_ALIAS);
        } catch (Exception ignored) {
            // nothing to delete
        }
        prefs().edit().clear().apply();
    }

    @PluginMethod
    public void available(PluginCall call) {
        JSObject out = new JSObject();
        out.put("available", BiometricManager.from(getContext()).canAuthenticate(STRONG) == BiometricManager.BIOMETRIC_SUCCESS);
        call.resolve(out);
    }

    @PluginMethod
    public void isOn(PluginCall call) {
        boolean on = false;
        try {
            on = prefs().contains("data") && keyStore().containsAlias(KEY_ALIAS);
        } catch (Exception ignored) {
            // treated as off
        }
        JSObject out = new JSObject();
        out.put("on", on);
        call.resolve(out);
    }

    /** {key: base64}: scrambles the vault key after one fingerprint check. */
    @PluginMethod
    public void enable(PluginCall call) {
        String key = call.getString("key");
        if (key == null || key.isEmpty()) {
            call.reject("No key to keep.");
            return;
        }
        byte[] plain = Base64.decode(key, Base64.NO_WRAP);
        try {
            forget();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, newKey());
            ask(call, cipher, "Turn on fingerprint unlock", (done) -> {
                byte[] data = done.doFinal(plain);
                prefs()
                    .edit()
                    .putString("iv", Base64.encodeToString(done.getIV(), Base64.NO_WRAP))
                    .putString("data", Base64.encodeToString(data, Base64.NO_WRAP))
                    .apply();
                call.resolve();
            });
        } catch (Exception e) {
            forget();
            call.reject("Couldn't turn on fingerprint unlock.", "FAILED", e);
        }
    }

    /** Resolves {key: base64} after a fingerprint check. */
    @PluginMethod
    public void unlock(PluginCall call) {
        String iv = prefs().getString("iv", null);
        String data = prefs().getString("data", null);
        if (iv == null || data == null) {
            call.reject("Fingerprint unlock is off.", "OFF");
            return;
        }
        try {
            SecretKey key = (SecretKey) keyStore().getKey(KEY_ALIAS, null);
            if (key == null) {
                forget();
                call.reject("Fingerprint unlock is off.", "OFF");
                return;
            }
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            ask(call, cipher, "Unlock Passwords", (done) -> {
                byte[] plain = done.doFinal(Base64.decode(data, Base64.NO_WRAP));
                JSObject out = new JSObject();
                out.put("key", Base64.encodeToString(plain, Base64.NO_WRAP));
                call.resolve(out);
            });
        } catch (KeyPermanentlyInvalidatedException e) {
            forget();
            call.reject("Fingerprints changed.", "CHANGED");
        } catch (Exception e) {
            call.reject("Couldn't unlock with your fingerprint.", "FAILED", e);
        }
    }

    @PluginMethod
    public void disable(PluginCall call) {
        forget();
        call.resolve();
    }

    private void ask(PluginCall call, Cipher cipher, String title, CipherStep step) {
        FragmentActivity activity = getActivity();
        activity.runOnUiThread(() -> {
            BiometricPrompt prompt = new BiometricPrompt(
                activity,
                ContextCompat.getMainExecutor(getContext()),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        try {
                            BiometricPrompt.CryptoObject crypto = result.getCryptoObject();
                            step.run(crypto != null && crypto.getCipher() != null ? crypto.getCipher() : cipher);
                        } catch (Exception e) {
                            call.reject("Couldn't use your fingerprint.", "FAILED", e);
                        }
                    }

                    @Override
                    public void onAuthenticationError(int code, @NonNull CharSequence message) {
                        boolean cancelled = code == BiometricPrompt.ERROR_NEGATIVE_BUTTON
                            || code == BiometricPrompt.ERROR_USER_CANCELED
                            || code == BiometricPrompt.ERROR_CANCELED;
                        call.reject(message.toString(), cancelled ? "CANCELLED" : "FAILED");
                    }
                }
            );
            BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(title)
                .setSubtitle("Onedesk Passwords")
                .setNegativeButtonText("Use master password")
                .setAllowedAuthenticators(STRONG)
                .build();
            prompt.authenticate(info, new BiometricPrompt.CryptoObject(cipher));
        });
    }

    // Filling logins in Chrome and other apps (FillService).

    /** {supported, enabled, saved}: whether the phone can, Onedesk is the chosen autofill service, logins are kept. */
    @PluginMethod
    public void fillStatus(PluginCall call) {
        JSObject out = new JSObject();
        boolean supported = false;
        boolean enabled = false;
        try {
            AutofillManager autofill = getContext().getSystemService(AutofillManager.class);
            supported = autofill != null && autofill.isAutofillSupported();
            enabled = supported && autofill.hasEnabledAutofillServices();
        } catch (Exception ignored) {
            // treated as not supported
        }
        out.put("supported", supported);
        out.put("enabled", enabled);
        out.put("saved", FillStore.has(getContext()));
        call.resolve(out);
    }

    /** Opens Android's choice of autofill service, with Onedesk offered; the phone's settings where that isn't there. */
    @PluginMethod
    public void openFillSettings(PluginCall call) {
        JSObject out = new JSObject();
        try {
            Intent ask = new Intent(Settings.ACTION_REQUEST_SET_AUTOFILL_SERVICE)
                .setData(Uri.parse("package:" + getContext().getPackageName()));
            getActivity().startActivity(ask);
            out.put("opened", "choice");
        } catch (ActivityNotFoundException e) {
            getActivity().startActivity(new Intent(Settings.ACTION_SETTINGS));
            out.put("opened", "settings");
        }
        call.resolve(out);
    }

    /** {logins: [{name, url, username, password}]}: keeps them scrambled for filling, replacing the ones before. */
    @PluginMethod
    public void setFillLogins(PluginCall call) {
        JSArray logins = call.getArray("logins");
        if (logins == null) {
            call.reject("No logins.");
            return;
        }
        new Thread(() -> {
            try {
                FillStore.save(getContext(), logins);
                call.resolve();
            } catch (Exception e) {
                call.reject("Couldn't keep the logins for filling.", "FAILED", e);
            }
        }).start();
    }

    @PluginMethod
    public void clearFillLogins(PluginCall call) {
        FillStore.clear(getContext());
        call.resolve();
    }

    /** {on}: no screenshots, screen recording or recent-apps preview while on. */
    @PluginMethod
    public void setSecure(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            call.resolve();
        });
    }

    private ClipboardManager clipboard() {
        return (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
    }

    /** {text, sensitive}: a sensitive copy shows no preview on the phone. */
    @PluginMethod
    public void copy(PluginCall call) {
        String text = call.getString("text", "");
        boolean sensitive = Boolean.TRUE.equals(call.getBoolean("sensitive", false));
        getActivity().runOnUiThread(() -> {
            ClipData clip = ClipData.newPlainText(sensitive ? "Password" : "Onedesk", text);
            if (sensitive) {
                PersistableBundle extras = new PersistableBundle();
                extras.putBoolean(
                    Build.VERSION.SDK_INT >= 33 ? ClipDescription.EXTRA_IS_SENSITIVE : "android.content.extra.IS_SENSITIVE",
                    true
                );
                clip.getDescription().setExtras(extras);
            }
            clipboard().setPrimaryClip(clip);
            call.resolve();
        });
    }

    /** {text}: clears the clipboard if it still holds that text (or can't be read to tell). */
    @PluginMethod
    public void clearCopy(PluginCall call) {
        String text = call.getString("text", "");
        getActivity().runOnUiThread(() -> {
            ClipboardManager board = clipboard();
            ClipData now = board.getPrimaryClip();
            boolean ours = now == null
                || now.getItemCount() == 0
                || text.contentEquals(String.valueOf(now.getItemAt(0).coerceToText(getContext())));
            if (ours) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) board.clearPrimaryClip();
                else board.setPrimaryClip(ClipData.newPlainText("", ""));
            }
            call.resolve();
        });
    }
}
