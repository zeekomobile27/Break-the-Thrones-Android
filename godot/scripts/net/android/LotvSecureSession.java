package com.zeekoltd.lotv;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;
import javax.crypto.AEADBadTagException;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Private bearer credential storage; never falls back to plaintext or logs tokens. */
public final class LotvSecureSession {
    private static final String ALIAS = "lotv.auth.godot.v1";
    private static final String PREFS = "lotv_secure_session_godot";
    private LotvSecureSession() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static SecretKey key(boolean create) throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (!store.containsAlias(ALIAS)) {
            if (!create) throw new java.security.UnrecoverableKeyException("Missing key");
            KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            generator.init(new KeyGenParameterSpec.Builder(ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build());
            generator.generateKey();
        }
        return (SecretKey) store.getKey(ALIAS, null);
    }

    public static synchronized boolean storeToken(Context context, String token) {
        if (context == null || token == null || token.isEmpty() || token.length() > 16384) return false;
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key(true));
            byte[] encrypted = cipher.doFinal(token.getBytes(StandardCharsets.UTF_8));
            return prefs(context).edit()
                .putString("iv", Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP))
                .putString("data", Base64.encodeToString(encrypted, Base64.NO_WRAP))
                .commit();
        } catch (Exception ignored) {
            // Retain the previous encrypted session if a write temporarily fails.
            return false;
        }
    }

    // Avoid the Godot 4.8 JNI jboolean-to-integer conversion on the
    // write acknowledgement. The encrypted format and readback are unchanged.
    public static String storeTokenStatus(Context context, String token) {
        return storeToken(context, token) ? "ok" : "failed";
    }

    public static synchronized String readSession(Context context) {
        if (context == null) return "{\"status\":\"unavailable\"}";
        try {
            SharedPreferences preferences = prefs(context);
            String iv = preferences.getString("iv", null);
            String data = preferences.getString("data", null);
            if (iv == null || data == null) return "{\"status\":\"missing\"}";
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(false),
                new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            String token = new String(cipher.doFinal(Base64.decode(data, Base64.NO_WRAP)), StandardCharsets.UTF_8);
            return new JSONObject().put("status","ok").put("token",token).toString();
        } catch (AEADBadTagException | KeyPermanentlyInvalidatedException | java.security.UnrecoverableKeyException invalid) {
            clearToken(context);
            return "{\"status\":\"missing\"}";
        } catch (Exception ignored) {
            return "{\"status\":\"unavailable\"}";
        }
    }

    public static synchronized String loadToken(Context context) {
        if (context == null) return "";
        try {
            SharedPreferences preferences = prefs(context);
            String iv = preferences.getString("iv", null);
            String data = preferences.getString("data", null);
            if (iv == null || data == null) return "";
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(false),
                new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            return new String(cipher.doFinal(Base64.decode(data, Base64.NO_WRAP)), StandardCharsets.UTF_8);
        } catch (Exception ignored) {
            return "";
        }
    }

    public static synchronized void clearToken(Context context) {
        if (context == null) return;
        try {
            prefs(context).edit().clear().commit();
            KeyStore store = KeyStore.getInstance("AndroidKeyStore");
            store.load(null);
            if (store.containsAlias(ALIAS)) store.deleteEntry(ALIAS);
        } catch (Exception ignored) {
            // No token logging, no fallback storage.
        }
    }
}
