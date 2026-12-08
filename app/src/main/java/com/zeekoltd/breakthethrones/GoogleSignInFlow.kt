package com.zeekoltd.breakthethrones

import android.app.Activity
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialException
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.auth.GoogleAuthProvider
import kotlinx.coroutines.launch

/** Google ID-token access through Credential Manager; tokens are passed to Firebase and never stored. */
internal object GoogleSignInFlow {
    private fun fetchCredential(activity: Activity, done: (com.google.firebase.auth.AuthCredential?, Exception?) -> Unit) {
        if (!FirebaseAccountRepository.available(activity)) { done(null, IllegalStateException("Firebase is not configured")); return }
        val lifecycleOwner = activity as? LifecycleOwner
        if (lifecycleOwner == null || !lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
            done(null, IllegalStateException("Google sign-in requires an active AndroidX lifecycle screen")); return
        }
        val resource = activity.resources.getIdentifier("default_web_client_id", "string", activity.packageName)
        if (resource == 0) { done(null, IllegalStateException("Firebase OAuth client is missing. Check google-services.json and SHA fingerprints.")); return }
        val option = GetGoogleIdOption.Builder().setFilterByAuthorizedAccounts(false)
            .setServerClientId(activity.getString(resource)).setAutoSelectEnabled(false).build()
        val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
        val manager = CredentialManager.create(activity)
        lifecycleOwner.lifecycleScope.launch {
            try {
                val result = manager.getCredential(activity, request)
                val token = GoogleIdTokenCredential.createFrom(result.credential.data).idToken
                done(GoogleAuthProvider.getCredential(token, null), null)
            } catch (e: GetCredentialException) { done(null, e) }
            catch (e: Exception) { done(null, e) }
        }
    }
    fun signIn(activity: Activity, done: (Exception?) -> Unit) {
        fetchCredential(activity) { credential, error ->
            if (error != null || credential == null) done(error ?: IllegalStateException("Google credential was not returned"))
            else FirebaseAccountRepository.googleCredential(activity, credential, done)
        }
    }
    fun reauthenticate(activity: Activity, done: (Exception?) -> Unit) {
        fetchCredential(activity) { credential, error ->
            if (error != null || credential == null) done(error ?: IllegalStateException("Google credential was not returned"))
            else FirebaseAccountRepository.reauthenticate(activity, credential, done)
        }
    }
}
