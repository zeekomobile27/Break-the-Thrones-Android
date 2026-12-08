package com.zeekoltd.breakthethrones

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Source
import org.json.JSONObject
import android.util.Base64
import java.io.File

/** Firebase Auth operations; all game progression stays local until explicitly synced. */
internal object FirebaseAccountRepository {
    data class CloudPlayerProfile(val displayName: String, val avatarKind: String, val avatarResource: String, val avatarBase64: String)
    fun available(context: Context) = FirebaseApp.getApps(context).isNotEmpty()
    private fun auth(context: Context) = FirebaseAuth.getInstance()
    private fun setAuthLanguage(context: Context) {
        val language = if (LanguageManager.currentLang == "en") "en" else "ar"
        auth(context).setLanguageCode(language)
    }
    private fun ensureProfile(context: Context, uid: String, done: (Exception?) -> Unit) {
        val signedIn = currentUser(context)
        if (signedIn?.uid == uid && !signedIn.isAnonymous && signedIn.providerData.any { it.providerId == "password" } && !signedIn.isEmailVerified) { done(null); return }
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
        if (!user.isAnonymous && user.providerData.any { it.providerId == "password" } && !user.isEmailVerified) { done(null); return }
        ensureProfile(context, user.uid, done)
    }

    /** Writes only when the local player name or avatar URI changed since the last confirmed upload. */
    fun syncPlayerProfile(context: Context, identity: String, done: (Exception?) -> Unit) {
        val user = currentUser(context)
        if (user == null || user.uid != identity) { done(IllegalStateException("Account changed before profile sync")); return }
        val profileSessionGeneration = PlayerSaveStorage.identityGeneration(context)
        val prefs = PlayerSaveStorage.forIdentity(context, identity)
        val json = runCatching { JSONObject(prefs.getString("CLOUD_EXPORT_DATA", null).orEmpty()) }.getOrNull()
            ?: run { done(IllegalStateException("Player profile is missing from the local save")); return }
        val displayName = json.optString("PLAYER_NAME").trim().take(32)
        val avatarUri = prefs.getString("PLAYER_CUSTOM_AVATAR", null) ?: json.optString("PLAYER_CUSTOM_AVATAR")
        if (displayName.isBlank()) { done(IllegalStateException("Player name is empty")); return }
        val fingerprint = CloudSnapshotIntegrity.sha256("$displayName\u001f$avatarUri")
        if (prefs.getString("CLOUD_PROFILE_SYNCED_FINGERPRINT", null) == fingerprint &&
            prefs.getLong("CLOUD_PROFILE_OVERRIDE_REVISION", -1L) < 0L) { done(null); return }

        var avatarKind = "default"
        var avatarResource = ""
        var avatarMimeType = ""
        var avatarBase64 = ""
        if (avatarUri.startsWith("android.resource://")) {
            val entry = runCatching {
                val resourceId = android.net.Uri.parse(avatarUri).lastPathSegment?.toIntOrNull() ?: 0
                if (resourceId == 0) "" else context.resources.getResourceEntryName(resourceId)
            }.getOrDefault("")
            val stable = when (entry) { "img_avatar_king" -> "king"; "img_avatar_knight" -> "knight"; "img_avatar_assassin" -> "assassin"; "img_avatar_emperor" -> "emperor"; else -> "" }
            if (stable.isNotBlank()) { avatarKind = "builtin"; avatarResource = stable }
        } else if (avatarUri.startsWith("file:")) {
            val file = runCatching { File(android.net.Uri.parse(avatarUri).path.orEmpty()).canonicalFile }.getOrNull()
            if (file != null && file.parentFile == context.filesDir.canonicalFile && file.name.startsWith("royal_avatar_") && file.isFile && file.length() in 1L..(24L * 1024L)) {
                avatarKind = "custom"
                avatarMimeType = "image/webp"
                avatarBase64 = Base64.encodeToString(file.readBytes(), Base64.NO_WRAP)
            }
        }
        val db = FirebaseFirestore.getInstance()
        val ref = db.collection("users").document(identity).collection("playerProfile").document("current")
        val knownRevision = prefs.getLong("CLOUD_PROFILE_REVISION", 0L)
        db.runTransaction { transaction ->
            val remote = transaction.get(ref)
            if (currentUser(context)?.uid != identity || PlayerSaveStorage.localIdentity(context) != identity ||
                PlayerSaveStorage.identityGeneration(context) != profileSessionGeneration) {
                throw IllegalStateException("Account session changed during profile sync")
            }
            if (remote.exists() && remote.getString("ownerUid") != identity) throw IllegalStateException("Cloud profile owner mismatch")
            val remoteRevision = remote.getLong("profileRevision") ?: 0L
            val approvedRemoteRevision = prefs.getLong("CLOUD_PROFILE_OVERRIDE_REVISION", -1L)
            if (remote.exists() && remoteRevision > knownRevision && remoteRevision != approvedRemoteRevision) throw CloudProfileConflictException(remoteRevision)
            val nextRevision = remoteRevision + 1
            transaction.set(ref, mapOf(
                "schemaVersion" to 1,
                "ownerUid" to identity,
                "profileRevision" to nextRevision,
                "displayName" to displayName,
                "avatarKind" to avatarKind,
                "avatarResource" to avatarResource,
                "avatarMimeType" to avatarMimeType,
                "avatarBase64" to avatarBase64,
                "updatedAt" to FieldValue.serverTimestamp()
            ))
            nextRevision
        }.addOnSuccessListener { revision ->
            if (currentUser(context)?.uid != identity || PlayerSaveStorage.localIdentity(context) != identity ||
                PlayerSaveStorage.identityGeneration(context) != profileSessionGeneration) {
                done(IllegalStateException("Account session changed after profile sync")); return@addOnSuccessListener
            }
            prefs.edit().putLong("CLOUD_PROFILE_REVISION", revision)
                .remove("CLOUD_PROFILE_OVERRIDE_REVISION")
                .putString("CLOUD_PROFILE_SYNCED_FINGERPRINT", fingerprint).commit()
            done(null)
        }.addOnFailureListener(done)
    }

    fun fetchPlayerProfile(context: Context, identity: String, done: (CloudPlayerProfile?, Long, Exception?) -> Unit) {
        val user = currentUser(context)
        if (user == null || user.uid != identity) { done(null, 0L, IllegalStateException("Account changed before profile restore")); return }
        val profileSessionGeneration = PlayerSaveStorage.identityGeneration(context)
        FirebaseFirestore.getInstance().collection("users").document(identity).collection("playerProfile").document("current")
            .get(Source.SERVER).addOnFailureListener { done(null, 0L, it) }.addOnSuccessListener { doc ->
                if (currentUser(context)?.uid != identity || PlayerSaveStorage.localIdentity(context) != identity ||
                    PlayerSaveStorage.identityGeneration(context) != profileSessionGeneration) {
                    done(null, 0L, IllegalStateException("Account session changed during profile restore")); return@addOnSuccessListener
                }
                if (!doc.exists()) { done(null, 0L, null); return@addOnSuccessListener }
                val profile = CloudPlayerProfile(
                    doc.getString("displayName").orEmpty(), doc.getString("avatarKind").orEmpty(),
                    doc.getString("avatarResource").orEmpty(), doc.getString("avatarBase64").orEmpty()
                )
                val revision = doc.getLong("profileRevision") ?: 0L
                if (doc.getLong("schemaVersion") != 1L || doc.getString("ownerUid") != identity || revision < 1L ||
                    profile.displayName.isBlank() || profile.displayName.length > 32 || profile.avatarKind !in setOf("default", "builtin", "custom") ||
                    profile.avatarBase64.length > 32768 || (profile.avatarKind == "custom" && !profile.avatarBase64.startsWith("UklGR"))) {
                    done(null, 0L, IllegalStateException("Cloud profile failed validation"))
                } else done(profile, revision, null)
            }
    }

    class CloudProfileConflictException(val remoteRevision: Long) : Exception("Cloud player profile is newer than this device")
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
    fun signOut(context: Context) {
        val uid = currentUser(context)?.uid
        if (uid != null) {
            CloudSaveRepository.cancelPendingForIdentity(context, uid)
            PlayerSaveStorage.invalidateCurrentSession(context, uid)
        }
        if (available(context)) auth(context).signOut()
    }
    fun deleteAccount(context: Context, done: (Exception?) -> Unit) {
        if (!available(context)) { done(IllegalStateException("Firebase is not configured")); return }
        val user = auth(context).currentUser ?: run { done(IllegalStateException("No signed-in account")); return }
        CloudSaveRepository.cancelPendingForIdentity(context, user.uid)
        PlayerSaveStorage.invalidateCurrentSession(context, user.uid)
        val db = FirebaseFirestore.getInstance()
        val userDoc = db.collection("users").document(user.uid)
        fun deleteSavesAndIdentity() {
            // Query reads are intentionally blocked while deletionPending is true. Delete only
            // the explicitly supported save IDs, which rules allow for the authenticated owner.
            val batch = db.batch()
            listOf("current", "part_00", "part_01", "part_02", "part_03").forEach { saveId ->
                batch.delete(userDoc.collection("saves").document(saveId))
            }
            batch.delete(userDoc.collection("playerProfile").document("current"))
            // Current private profile/avatar data lives under users/{uid}; historical root-level
            // collections are closed by rules and must be removed by an administrator if present.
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
