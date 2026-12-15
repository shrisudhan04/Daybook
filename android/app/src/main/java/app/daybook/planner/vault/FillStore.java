package app.daybook.planner.vault;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.spec.MGF1ParameterSpec;
import java.security.spec.X509EncodedKeySpec;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.OAEPParameterSpec;
import javax.crypto.spec.PSource;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONArray;

/**
 * The logins that Onedesk fills in other apps and in Chrome (FillService), kept scrambled on the phone.
 *
 * They are scrambled with a new random key each time they are saved; that key is locked with a key pair that lives
 * in the Android Keystore. Anyone can lock with it, so Onedesk can save without asking, but unlocking only works
 * right after a fingerprint (or, on Android 11 and later, the phone's screen lock) check, and the pair is lost when
 * fingerprints are added or removed. Nothing is kept unscrambled.
 */
public final class FillStore {

    static final String KEY_ALIAS = "onedesk_fill";
    private static final String PREFS = "onedesk_fill";
    private static final OAEPParameterSpec OAEP = new OAEPParameterSpec(
        "SHA-256",
        "MGF1",
        MGF1ParameterSpec.SHA1,
        PSource.PSpecified.DEFAULT
    );

    private FillStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static KeyStore keyStore() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        return store;
    }

    /** The checks that can open the store: a strong fingerprint or face, and the screen lock where Android allows it. */
    static int authenticators() {
        int strong = androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            return strong | androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL;
        }
        return strong;
    }

    private static PublicKey publicKey() throws Exception {
        KeyStore store = keyStore();
        if (!store.containsAlias(KEY_ALIAS)) {
            KeyGenParameterSpec.Builder spec = new KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
            )
                .setKeySize(2048)
                .setDigests(KeyProperties.DIGEST_SHA256, KeyProperties.DIGEST_SHA1)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_RSA_OAEP)
                .setUserAuthenticationRequired(true)
                .setInvalidatedByBiometricEnrollment(true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                spec.setUserAuthenticationParameters(
                    0,
                    KeyProperties.AUTH_BIOMETRIC_STRONG | KeyProperties.AUTH_DEVICE_CREDENTIAL
                );
            } else {
                spec.setUserAuthenticationValidityDurationSeconds(-1);
            }
            KeyPairGenerator generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA, "AndroidKeyStore");
            generator.initialize(spec.build());
            generator.generateKeyPair();
        }
        // A copy of the public key outside the Keystore, so locking needs no check.
        byte[] encoded = store.getCertificate(KEY_ALIAS).getPublicKey().getEncoded();
        return KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(encoded));
    }

    /** Saves the logins (a JSON array of {name, url, username, password}), replacing what was there. */
    public static void save(Context context, JSONArray logins) throws Exception {
        byte[] key = new byte[32];
        new SecureRandom().nextBytes(key);
        byte[] iv = new byte[12];
        new SecureRandom().nextBytes(iv);
        Cipher data = Cipher.getInstance("AES/GCM/NoPadding");
        data.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
        byte[] sealed = data.doFinal(logins.toString().getBytes(StandardCharsets.UTF_8));
        Cipher wrap = Cipher.getInstance("RSA/ECB/OAEPWithSHA-256AndMGF1Padding");
        wrap.init(Cipher.ENCRYPT_MODE, publicKey(), OAEP);
        byte[] wrapped = wrap.doFinal(key);
        java.util.Arrays.fill(key, (byte) 0);
        prefs(context)
            .edit()
            .putString("key", Base64.encodeToString(wrapped, Base64.NO_WRAP))
            .putString("iv", Base64.encodeToString(iv, Base64.NO_WRAP))
            .putString("data", Base64.encodeToString(sealed, Base64.NO_WRAP))
            .putInt("count", logins.length())
            .apply();
    }

    /** True when logins are saved for filling. */
    public static boolean has(Context context) {
        try {
            return prefs(context).contains("data") && keyStore().containsAlias(KEY_ALIAS);
        } catch (Exception e) {
            return false;
        }
    }

    /** Removes the saved logins and the key pair. */
    public static void clear(Context context) {
        prefs(context).edit().clear().apply();
        try {
            keyStore().deleteEntry(KEY_ALIAS);
        } catch (Exception ignored) {
            // nothing to remove
        }
    }

    /**
     * The cipher to hand to the fingerprint check. Throws KeyPermanentlyInvalidatedException when fingerprints
     * changed since the logins were saved.
     */
    public static Cipher unlockCipher() throws Exception {
        PrivateKey key = (PrivateKey) keyStore().getKey(KEY_ALIAS, null);
        if (key == null) throw new IllegalStateException("No logins saved for filling.");
        Cipher cipher = Cipher.getInstance("RSA/ECB/OAEPWithSHA-256AndMGF1Padding");
        cipher.init(Cipher.DECRYPT_MODE, key, OAEP);
        return cipher;
    }

    /** The logins, with the cipher the fingerprint check unlocked. */
    public static JSONArray open(Context context, Cipher unlocked) throws Exception {
        SharedPreferences p = prefs(context);
        byte[] key = unlocked.doFinal(Base64.decode(p.getString("key", ""), Base64.NO_WRAP));
        try {
            Cipher data = Cipher.getInstance("AES/GCM/NoPadding");
            data.init(
                Cipher.DECRYPT_MODE,
                new SecretKeySpec(key, "AES"),
                new GCMParameterSpec(128, Base64.decode(p.getString("iv", ""), Base64.NO_WRAP))
            );
            byte[] plain = data.doFinal(Base64.decode(p.getString("data", ""), Base64.NO_WRAP));
            return new JSONArray(new String(plain, StandardCharsets.UTF_8));
        } finally {
            java.util.Arrays.fill(key, (byte) 0);
        }
    }
}
