package com.zeekoltd.breakthethrones

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Source

/** Firebase Auth operations; all game progression stays local until explicitly synced. */
internal object FirebaseAccountRepository {
    fun available(context: Context) = FirebaseApp.getApps(context).isNotEmpty()
    private fun auth(context: Context) = FirebaseAuth.getInstance()
    private fun setAuthLanguage(context: Context) {
        val language = if (LanguageManager.currentLang == "en") "en" else "ar"
        auth(context).setLanguageCode(language)
    }
    private fun ensureProfile(context: Context, uid: String, done: (Exception?) -> Unit) {
        FirebaseFirestore.getInstance().collection("users").document(uid).get(Source.SERVER)
            .addOnSuccessListener { snap ->
                if (snap.exists() && snap.getString("ownerUid") != uid) done(IllegalStateException("Account profile owner mismatch"))
                else if (snap.exists() && snap.getBoolean("deletionPending") == true) done(IllegalStateException("Account deletion is pending"))
                else if (snap.exists()) done(null) else FirebaseFirestore.getInstance().collection("users").document(uid)
                    .set(mapOf("ownerUid" to uid, "createdAt" to FieldValue.serverTimestamp(), "updatedAt" to FieldValue.serverTimestamp(), "deletionPending" to false))
                    .addOnSuccessListener { done(null) }.addOnFailureListener { done(it) }
            }.addOnFailureListener { done(it) }
    }
    fun guest(context: Context, done: (Exception?) -> Unit) {
        if (!available(context)) { done(IllegalStateException("Firebase is not configured")); return }
        val firebaseAuth = auth(context)
        val current = firebaseAuth.currentUser
        if (current?.isAnonymous == true) { ensureProfile(context, current.uid, done); return }
        if (current != null) { done(IllegalStateException("Sign out of the current account before starting a new guest account")); return }
        firebaseAuth.signInAnonymously().addOnSuccessListener { result ->
            val user = result.user ?: run { done(IllegalStateException("Guest sign-in failed")); return@addOnSuccessListener }
            ensureProfile(context, user.uid, done)
        }.addOnFailureListener(done)
    }
    fun emailSignIn(context: Context, email: String, password: String, done: (Exception?) -> Unit) {
        if (!available(context)) { done(IllegalStateException("Firebase is not configured")); return }
        setAuthLanguage(context)
        auth(context).signInWithEmailAndPassword(email.trim(), password).addOnSuccessListener { result ->
            val user = result.user ?: run { done(IllegalStateException("Sign-in failed")); return@addOnSuccessListener }
            if (user.providerData.any { it.providerId == "password" } && !user.isEmailVerified) {
                user.sendEmailVerification().addOnCompleteListener { task ->
                    ensureProfile(context, user.uid) { profileError ->
                        when { profileError != null -> done(profileError); !task.isSuccessful -> done(task.exception ?: IllegalStateException("Could not send email verification")); else -> done(null) }
                    }
                }
            } else ensureProfile(context, user.uid) { done(null) }
        }.addOnFailureListener(done)
    }
    fun emailCreate(context: Context, email: String, password: String, done: (Exception?) -> Unit) {
        if (!available(context)) { done(IllegalStateException("Firebase is not configured")); return }
        setAuthLanguage(context)
        val current = auth(context).currentUser
        val task = if (current?.isAnonymous == true) current.linkWithCredential(com.google.firebase.auth.EmailAuthProvider.getCredential(email.trim(), password)) else auth(context).createUserWithEmailAndPassword(email.trim(), password)
        task.addOnSuccessListener { result ->
            val created = result.user ?: run { done(IllegalStateException("Account creation failed")); return@addOnSuccessListener }
            created.sendEmailVerification().addOnCompleteListener { verification ->
                ensureProfile(context, created.uid) { profileError ->
                    when { profileError != null -> done(profileError); !verification.isSuccessful -> done(verification.exception ?: IllegalStateException("Could not send email verification")); else -> done(null) }
                }
            }
        }.addOnFailureListener(done)
    }
    fun currentUser(context: Context) = if (available(context)) auth(context).currentUser else null
    fun ensureCurrentProfile(context: Context, done: (Exception?) -> Unit) {
        val user = currentUser(context) ?: run { done(IllegalStateException("No signed-in account")); return }
        ensureProfile(context, user.uid, done)
    }
    fun reauthenticatePassword(context: Context, email: String, password: String, done: (Exception?) -> Unit) {
        val user = currentUser(context) ?: run { done(IllegalStateException("No signed-in account")); return }
        user.reauthenticate(com.google.firebase.auth.EmailAuthProvider.getCredential(email.trim(), password))
            .addOnSuccessListener { done(null) }.addOnFailureListener(done)
    }
    fun reauthenticate(context: Context, credential: com.google.firebase.auth.AuthCredential, done: (Exception?) -> Unit) {
        val user = currentUser(context) ?: run { done(IllegalStateException("No signed-in account")); return }
        user.reauthenticate(credential).addOnSuccessListener { done(null) }.addOnFailureListener(done)
    }
    fun googleCredential(context: Context, credential: com.google.firebase.auth.AuthCredential, done: (Exception?) -> Unit) {
        if (!available(context)) { done(IllegalStateException("Firebase is not configured")); return }
        val current = auth(context).currentUser
        val task = if (current?.isAnonymous == true) current.linkWithCredential(credential) else auth(context).signInWithCredential(credential)
        task.addOnSuccessListener { result -> ensureProfile(context, result.user!!.uid) { done(null) } }.addOnFailureListener(done)
    }
    fun resetPassword(context: Context, email: String, done: (Exception?) -> Unit) {
        if (!available(context)) { done(IllegalStateException("Firebase is not configured")); return }
        setAuthLanguage(context)
        auth(context).sendPasswordResetEmail(email.trim()).addOnSuccessListener { done(null) }.addOnFailureListener(done)
    }
    fun signOut(context: Context) { if (available(context)) auth(context).signOut() }
    fun deleteAccount(context: Context, done: (Exception?) -> Unit) {
        if (!available(context)) { done(IllegalStateException("Firebase is not configured")); return }
        val user = auth(context).currentUser ?: run { done(IllegalStateException("No signed-in account")); return }
        val db = FirebaseFirestore.getInstance()
        val userDoc = db.collection("users").document(user.uid)
        fun deleteSavesAndIdentity() {
            // Query reads are intentionally blocked while deletionPending is true. Delete only
            // the explicitly supported save IDs, which rules allow for the authenticated owner.
            val batch = db.batch()
            listOf("current", "part_00", "part_01", "part_02", "part_03").forEach { saveId ->
                batch.delete(userDoc.collection("saves").document(saveId))
            }
            batch.commit()
                .addOnFailureListener(done)
                .addOnSuccessListener {
                    // The marker blocks stale authenticated devices from recreating this user's save.
                    user.delete()
                        .addOnSuccessListener { done(null) }
                        // Keep the tombstone if Auth deletion needs another identity check. The
                        // same account can retry deletion, while cloud reads/writes remain blocked.
                        .addOnFailureListener(done)
                }
        }
        fun markPendingAndDelete(alreadyPending: Boolean) {
            if (alreadyPending) { deleteSavesAndIdentity(); return }
            userDoc.update(mapOf("deletionPending" to true, "updatedAt" to FieldValue.serverTimestamp()))
                .addOnFailureListener(done)
                .addOnSuccessListener { deleteSavesAndIdentity() }
        }
        userDoc.get()
            .addOnFailureListener(done)
            .addOnSuccessListener { profile ->
                if (profile.exists()) markPendingAndDelete(profile.getBoolean("deletionPending") == true)
                else userDoc.set(mapOf("ownerUid" to user.uid, "createdAt" to FieldValue.serverTimestamp(), "updatedAt" to FieldValue.serverTimestamp(), "deletionPending" to false))
                    .addOnFailureListener(done)
                    .addOnSuccessListener { markPendingAndDelete(false) }
            }
    }

}
