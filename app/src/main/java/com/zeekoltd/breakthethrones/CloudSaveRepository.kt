package com.zeekoltd.breakthethrones

import android.content.Context
import android.os.Handler
import android.os.Looper
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Source
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicBoolean

/** Explicit, server-confirmed backup for local simulation progress; not an authoritative game server. */
internal object CloudSaveRepository {
    data class Snapshot(val json: String, val revision: Long, val serverSavedAt: java.util.Date?)
    private const val MAX_BYTES = 700_000
    private const val SCHEMA_VERSION = 1

    fun save(context: Context, done: (Exception?) -> Unit) {
        val settled = AtomicBoolean(false)
        val main = Handler(Looper.getMainLooper())
        val timeout = Runnable { if (settled.compareAndSet(false, true)) done(CloudSavePendingException()) }
        main.postDelayed(timeout, REQUEST_TIMEOUT_MS)
        fun complete(error: Exception?) { main.removeCallbacks(timeout); if (settled.compareAndSet(false, true)) done(error) }
        if (FirebaseApp.getApps(context).isEmpty()) { complete(IllegalStateException("Firebase is not configured")); return }
        val auth = FirebaseAuth.getInstance()
        val user = auth.currentUser ?: run { complete(IllegalStateException("Sign in before cloud save")); return }
        if (user.isAnonymous.not() && user.providerData.any { it.providerId == "password" } && !user.isEmailVerified) {
            complete(IllegalStateException("Verify your email before cloud sync")); return
        }
        val identity = PlayerSaveStorage.localIdentity(context)
        if (identity != user.uid) { complete(IllegalStateException("The active local save does not belong to the signed-in account")); return }
        val prefs = PlayerSaveStorage.forIdentity(context, identity)
        val raw = prefs.getString("CLOUD_EXPORT_DATA", null).orEmpty()
        val blob = runCatching { JSONObject(raw).put("_cloudSchemaVersion", SCHEMA_VERSION).put("_sourceMode", "local_simulation").toString() }.getOrNull()
        if (blob.isNullOrBlank()) { complete(IllegalStateException("Local save is missing or malformed")); return }
        if (blob.toByteArray(Charsets.UTF_8).size > MAX_BYTES) { complete(IllegalStateException("Save exceeds the Firestore safe size limit")); return }
        val localKnown = prefs.getLong("LAST_CLOUD_REVISION", 0L)
        FirebaseAccountRepository.ensureCurrentProfile(context) { profileError ->
            if (profileError != null) { complete(profileError); return@ensureCurrentProfile }
            if (settled.get()) return@ensureCurrentProfile
            val ref = FirebaseFirestore.getInstance().collection("users").document(user.uid).collection("saves").document("current")
            FirebaseFirestore.getInstance().runTransaction { transaction ->
                val remote = transaction.get(ref)
                if (auth.currentUser?.uid != user.uid || PlayerSaveStorage.localIdentity(context) != identity) {
                    throw IllegalStateException("Account changed before cloud save completed")
                }
                if (remote.exists() && remote.getBoolean("deletionPending") == true) throw IllegalStateException("Account deletion is pending")
                val remoteRevision = remote.getLong("revision") ?: 0L
                if (remote.exists() && remoteRevision > localKnown) throw CloudConflictException(remoteRevision)
                val next = remoteRevision + 1
                val record = mapOf(
                    "schemaVersion" to SCHEMA_VERSION,
                    "revision" to next,
                    "sourceMode" to "local_simulation",
                    "ownerUid" to user.uid,
                    "serverSavedAt" to FieldValue.serverTimestamp(),
                    "checksum" to CloudSnapshotIntegrity.sha256(blob),
                    "payload" to mapOf("snapshot" to blob)
                )
                transaction.set(ref, record)
                next
            }.addOnSuccessListener { revision ->
                if (auth.currentUser?.uid != user.uid || PlayerSaveStorage.localIdentity(context) != identity) {
                    complete(IllegalStateException("Cloud save completed for the prior account; local session changed")); return@addOnSuccessListener
                }
                if (!prefs.edit().putLong("LAST_CLOUD_REVISION", revision).commit()) { complete(IllegalStateException("Cloud save succeeded, but its local revision could not be recorded")); return@addOnSuccessListener }
                complete(null)
            }.addOnFailureListener { complete(it) }
        }
    }

    fun restore(context: Context, done: (Snapshot?, Exception?) -> Unit) {
        val settled = AtomicBoolean(false)
        val main = Handler(Looper.getMainLooper())
        val timeout = Runnable { if (settled.compareAndSet(false, true)) done(null, CloudRestoreTimeoutException()) }
        main.postDelayed(timeout, REQUEST_TIMEOUT_MS)
        fun complete(snapshot: Snapshot?, error: Exception?) { main.removeCallbacks(timeout); if (settled.compareAndSet(false, true)) done(snapshot, error) }
        if (FirebaseApp.getApps(context).isEmpty()) { complete(null, IllegalStateException("Firebase is not configured")); return }
        val auth = FirebaseAuth.getInstance()
        val user = auth.currentUser ?: run { complete(null, IllegalStateException("Sign in before cloud restore")); return }
        if (user.isAnonymous.not() && user.providerData.any { it.providerId == "password" } && !user.isEmailVerified) {
            complete(null, IllegalStateException("Verify your email before cloud restore")); return
        }
        val identity = PlayerSaveStorage.localIdentity(context)
        if (identity != user.uid) { complete(null, IllegalStateException("The active local save does not belong to the signed-in account")); return }
        val ref = FirebaseFirestore.getInstance().collection("users").document(user.uid).collection("saves").document("current")
        ref.get(Source.SERVER).addOnFailureListener { complete(null, it) }.addOnSuccessListener { doc ->
            if (auth.currentUser?.uid != user.uid || PlayerSaveStorage.localIdentity(context) != identity) {
                complete(null, IllegalStateException("Account changed during cloud restore")); return@addOnSuccessListener
            }
            if (!doc.exists()) { complete(null, CloudSaveNotFoundException()); return@addOnSuccessListener }
            if (doc.getBoolean("deletionPending") == true) { complete(null, IllegalStateException("Account deletion is pending")); return@addOnSuccessListener }
            val version = doc.getLong("schemaVersion")
            val revision = doc.getLong("revision")
            val owner = doc.getString("ownerUid")
            val source = doc.getString("sourceMode")
            val payload = doc.get("payload") as? Map<*, *>
            val blob = payload?.get("snapshot") as? String
            val checksum = doc.getString("checksum")
            val validEnvelope = version == SCHEMA_VERSION.toLong() && revision != null && revision > 0 && owner == user.uid &&
                source == "local_simulation" && blob != null && checksum?.matches(Regex("[0-9a-f]{64}")) == true
            if (!validEnvelope || !CloudSnapshotIntegrity.isValid(blob.orEmpty(), checksum.orEmpty(), MAX_BYTES) || !validateSnapshot(blob.orEmpty())) {
                complete(null, IllegalStateException("Cloud save failed schema, owner, size, or integrity validation")); return@addOnSuccessListener
            }
            complete(Snapshot(blob!!, revision!!, doc.getTimestamp("serverSavedAt")?.toDate()), null)
        }
    }

    private fun validateSnapshot(blob: String): Boolean = runCatching {
        val json = JSONObject(blob)
        val embeddedSchema = json.optInt("_cloudSchemaVersion", SCHEMA_VERSION)
        val embeddedMode = json.optString("_sourceMode", "local_simulation")
        if (embeddedSchema != SCHEMA_VERSION || embeddedMode != "local_simulation") return@runCatching false
        val name = json.optString("PLAYER_NAME")
        if (name.length > 64 || json.optLong("TOTAL_GOLD", -1) < 0 || json.optLong("TOTAL_IRON", -1) < 0 || json.optLong("TOTAL_WHEAT", -1) < 0) return@runCatching false
        if (json.optInt("PLAYER_LEVEL", -1) !in 1..10_000 || json.optLong("PLAYER_EXP", -1) < 0) return@runCatching false
        true
    }.getOrDefault(false)

    class CloudSaveNotFoundException : Exception("No server cloud save exists for this account")
    class CloudConflictException(val remoteRevision: Long) : Exception("Cloud save is newer than this device")
    class CloudSavePendingException : Exception("Cloud save is still pending server confirmation. Wait and check the server before retrying.")
    class CloudRestoreTimeoutException : Exception("Cloud restore timed out. No local data was changed; retry when the connection is stable.")
    private const val REQUEST_TIMEOUT_MS = 20_000L
}
