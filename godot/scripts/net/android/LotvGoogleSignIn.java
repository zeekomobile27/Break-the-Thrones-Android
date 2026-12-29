package com.zeekoltd.lotv;

import android.app.Activity;
import android.os.CancellationSignal;
import android.util.Base64;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.NoCredentialException;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.core.content.ContextCompat;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import org.json.JSONObject;

/** Explicit Google account selection, then Firebase validates the returned OIDC
 * credential. Nothing is logged or persisted here; credentials are consumed once. */
public final class LotvGoogleSignIn {
    private static long generation;
    private static CancellationSignal pending;
    private static String result = "";
    private LotvGoogleSignIn() {}

    public static synchronized boolean begin(Activity activity, String clientId) {
        if (activity == null || clientId == null ||
            !clientId.matches("[0-9]+-[A-Za-z0-9_-]+\\.apps\\.googleusercontent\\.com") || pending != null) return false;
        final long attempt = ++generation;
        final CancellationSignal signal = new CancellationSignal();
        pending = signal;
        result = "";
        final byte[] random = new byte[32];
        new SecureRandom().nextBytes(random);
        final String nonce = Base64.encodeToString(random, Base64.URL_SAFE|Base64.NO_WRAP|Base64.NO_PADDING);
        activity.runOnUiThread(() -> {
            try {
                GetSignInWithGoogleOption option = new GetSignInWithGoogleOption.Builder(clientId)
                    .setNonce(nonce).build();
                GetCredentialRequest request = new GetCredentialRequest.Builder().addCredentialOption(option).build();
                CredentialManager.create(activity).getCredentialAsync(activity, request, signal,
                    ContextCompat.getMainExecutor(activity),
                    new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                        @Override public void onResult(GetCredentialResponse response) {
                            try {
                                Credential credential = response.getCredential();
                                if (!(credential instanceof CustomCredential) ||
                                    !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                                    complete(attempt, "GOOGLE_BAD_CREDENTIAL", null);
                                    return;
                                }
                                String token = GoogleIdTokenCredential.createFrom(credential.getData()).getIdToken();
                                String[] parts = token.split("\\.");
                                if (parts.length != 3 || token.length() > 20000) {
                                    complete(attempt, "GOOGLE_BAD_CREDENTIAL", null);
                                    return;
                                }
                                JSONObject claims = new JSONObject(new String(Base64.decode(parts[1],
                                    Base64.URL_SAFE|Base64.NO_WRAP|Base64.NO_PADDING), StandardCharsets.UTF_8));
                                if (!nonce.equals(claims.optString("nonce"))) {
                                    complete(attempt, "GOOGLE_BAD_CREDENTIAL", null);
                                    return;
                                }
                                complete(attempt, "OK", token);
                            } catch (Exception ignored) { complete(attempt, "GOOGLE_BAD_CREDENTIAL", null); }
                        }
                        @Override public void onError(GetCredentialException e) {
                            complete(attempt, e instanceof GetCredentialCancellationException ? "GOOGLE_CANCELED" :
                                e instanceof NoCredentialException ? "GOOGLE_NO_ACCOUNT" : "GOOGLE_SIGN_IN_FAILED", null);
                        }
                    });
            } catch (Exception ignored) { complete(attempt, "GOOGLE_SIGN_IN_FAILED", null); }
        });
        return true;
    }

    private static synchronized void complete(long attempt, String status, String token) {
        if (attempt != generation) return;
        pending = null;
        try {
            JSONObject data = new JSONObject().put("status", status);
            if (token != null) data.put("idToken", token);
            result = data.toString();
        } catch (Exception ignored) { result = "{\"status\":\"GOOGLE_SIGN_IN_FAILED\"}"; }
    }

    public static synchronized String takeResult() {
        String value = result;
        result = "";
        return value;
    }

    public static synchronized void cancel() {
        ++generation;
        CancellationSignal old = pending;
        pending = null;
        result = "";
        if (old != null) old.cancel();
    }

    public static void clearState(Activity activity) {
        cancel();
        if (activity == null) return;
        activity.runOnUiThread(() -> {
            try {
                CredentialManager.create(activity).clearCredentialStateAsync(new ClearCredentialStateRequest(),
                    new CancellationSignal(), ContextCompat.getMainExecutor(activity),
                    new CredentialManagerCallback<Void, ClearCredentialException>() {
                        @Override public void onResult(Void ignored) {}
                        @Override public void onError(ClearCredentialException ignored) {}
                    });
            } catch (Exception ignored) {}
        });
    }
}