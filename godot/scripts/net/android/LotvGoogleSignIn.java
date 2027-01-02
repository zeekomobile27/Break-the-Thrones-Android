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
import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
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

    // JavaClassWrapper 4.8 returns JNI jboolean via the uint8_t Variant
    // constructor, i.e. a GDScript int. Use a String result end-to-end so
    // starting a real picker cannot be mistaken for a bridge error.
    public static synchronized String beginGoogleRequest(Activity activity, String clientId) {
        if (activity == null || activity.isFinishing() || activity.isDestroyed())
            return "GOOGLE_ACTIVITY_UNAVAILABLE";
        if (clientId == null || !clientId.matches("[0-9]+-[A-Za-z0-9_-]+\\.apps\\.googleusercontent\\.com"))
            return "GOOGLE_CONFIG_INVALID";
        if (pending != null) return "GOOGLE_REQUEST_NOT_STARTED";
        final long attempt = ++generation;
        final CancellationSignal signal = new CancellationSignal();
        pending = signal;
        result = "";
        try {
            final byte[] random = new byte[32];
            new SecureRandom().nextBytes(random);
            final String nonce = Base64.encodeToString(random, Base64.URL_SAFE|Base64.NO_WRAP|Base64.NO_PADDING);
            activity.runOnUiThread(() -> requestGoogle(activity, clientId, nonce, signal, attempt, false));
            return "OK";
        } catch (RuntimeException ignored) {
            cancel();
            return "GOOGLE_BRIDGE_CALL_FAILED";
        }
    }

    private static synchronized boolean isActive(long attempt, CancellationSignal signal) {
        return generation == attempt && pending == signal && !signal.isCanceled();
    }

    private static void requestGoogle(Activity activity, String clientId, String nonce,
                                      CancellationSignal signal, long attempt, boolean fallback) {
        if (!isActive(attempt, signal)) return;
        try {
                GetCredentialRequest.Builder builder = new GetCredentialRequest.Builder();
                if (fallback) {
                    // A second, explicit account chooser may work on providers that
                    // return NoCredential for the Google-branded button request.
                    builder.addCredentialOption(new GetGoogleIdOption.Builder()
                        .setServerClientId(clientId).setFilterByAuthorizedAccounts(false)
                        .setAutoSelectEnabled(false).setNonce(nonce).build());
                } else {
                    builder.addCredentialOption(new GetSignInWithGoogleOption.Builder(clientId)
                        .setNonce(nonce).build());
                }
                GetCredentialRequest request = builder.build();
                CredentialManager.create(activity).getCredentialAsync(activity, request, signal,
                    ContextCompat.getMainExecutor(activity),
                    new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                        @Override public void onResult(GetCredentialResponse response) {
                            try {
                                Credential credential = response.getCredential();
                                if (!(credential instanceof CustomCredential) ||
                                    !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                                    complete(attempt, "GOOGLE_CREDENTIAL_TYPE_INVALID", null);
                                    return;
                                }
                                String token;
                                try {
                                    // SDK response bundle parsing is a distinct failure from malformed JWT.
                                    token = GoogleIdTokenCredential.createFrom(credential.getData()).getIdToken();
                                } catch (Exception ignored) {
                                    complete(attempt, "GOOGLE_CREDENTIAL_PARSE_FAILED", null);
                                    return;
                                }
                                String[] parts = token.split("\\.");
                                if (parts.length != 3 || token.length() > 20000) {
                                    complete(attempt, "GOOGLE_BAD_CREDENTIAL", null);
                                    return;
                                }
                                JSONObject claims = new JSONObject(new String(Base64.decode(parts[1],
                                    Base64.URL_SAFE|Base64.NO_WRAP|Base64.NO_PADDING), StandardCharsets.UTF_8));
                                if (!nonce.equals(claims.optString("nonce"))) {
                                    complete(attempt, "GOOGLE_NONCE_MISMATCH", null);
                                    return;
                                }
                                // Google uses the app's server OAuth client as ID-token audience.
                                // Firebase still authoritatively verifies the complete signed token.
                                Object audience = claims.opt("aud");
                                if (!(audience instanceof String) || !clientId.equals(audience)) {
                                    complete(attempt, "GOOGLE_AUDIENCE_MISMATCH", null);
                                    return;
                                }
                                complete(attempt, "OK", token);
                            } catch (Exception ignored) { complete(attempt, "GOOGLE_BAD_CREDENTIAL", null); }
                        }
                        @Override public void onError(GetCredentialException e) {
                            if (e instanceof NoCredentialException && !fallback) {
                                // Do not retry cancellation or provider/configuration failures.
                                requestGoogle(activity, clientId, nonce, signal, attempt, true);
                                return;
                            }
                            String status = "GOOGLE_SIGN_IN_FAILED";
                            if (e instanceof GetCredentialCancellationException) status = "GOOGLE_CANCELED";
                            else if (e instanceof NoCredentialException) status = "GOOGLE_NO_ACCOUNT";
                            else switch (e.getClass().getSimpleName()) {
                                case "GetCredentialProviderConfigurationException":
                                case "GetCredentialUnsupportedException":
                                    status = "GOOGLE_PROVIDER_UNAVAILABLE"; break;
                                case "GetCredentialInterruptedException":
                                    status = "GOOGLE_INTERRUPTED"; break;
                                case "GetCredentialCustomException":
                                    status = "GOOGLE_PROVIDER_CUSTOM_ERROR"; break;
                                case "GetCredentialUnknownException":
                                    status = "GOOGLE_PROVIDER_UNKNOWN_ERROR"; break;
                                default: break;
                            }
                            complete(attempt, status, null);
                        }
                    });
        } catch (Exception ignored) { complete(attempt, "GOOGLE_SIGN_IN_FAILED", null); }
    }

    private static synchronized void complete(long attempt, String status, String token) {
        if (attempt != generation || pending == null) return;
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