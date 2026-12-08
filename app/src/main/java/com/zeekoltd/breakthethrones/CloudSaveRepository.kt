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
    data class Snapshot(
        val json: String,
        val revision: Long,
        val serverSavedAt: java.util.Date?,
        val playerProfile: FirebaseAccountRepository.CloudPlayerProfile? = null,
        val profileRevision: Long = 0L,
        val hasProgress: Boolean = true
    )
    private const val MAX_BYTES = 700_000
    private const val SCHEMA_VERSION = 1
    const val AUTO_SAVE_INTERVAL_MS = 15 * 60 * 1000L
    private const val DIRTY_KEY = "CLOUD_AUTO_DIRTY"
    private const val DIRTY_VERSION_KEY = "CLOUD_AUTO_DIRTY_VERSION"
    private const val LAST_SYNC_KEY = "CLOUD_AUTO_LAST_SYNC_MS"
    private const val SCHEDULED_KEY = "CLOUD_AUTO_SCHEDULED"
    private val autoHandler = Handler(Looper.getMainLooper())
    private var scheduledIdentity: String? = null
    private var scheduledContext: Context? = null
    private var autoSaveRunning = false
    private val remoteChecksInFlight = mutableSetOf<String>()
    private val saveLock = Any()
    private val savesInFlight = mutableSetOf<String>()
    private val restoresInFlight = mutableSetOf<String>()
    private val queuedSaveCallbacks = mutableMapOf<String, MutableList<(Exception?) -> Unit>>()
    private val identityEpochs = mutableMapOf<String, Long>()

    /** Called only after the local encrypted save is committed. Dirty state survives process death. */
    fun noteLocalSave(context: Context, identity: String) {
        val prefs = PlayerSaveStorage.forIdentity(context, identity)
        val fingerprint = localProgressFingerprint(prefs)
        val editor = prefs.edit().putString("CLOUD_AUTO_LAST_LOCAL_FINGERPRINT", fingerprint)
        if (prefs.getString("CLOUD_AUTO_LAST_LOCAL_FINGERPRINT", null) != fingerprint) {
            editor.putBoolean(DIRTY_KEY, true)
                .putLong(DIRTY_VERSION_KEY, prefs.getLong(DIRTY_VERSION_KEY, 0L) + 1L)
                .remove("CLOUD_AUTO_LAST_ERROR")
        }
        editor.commit()
        if (prefs.getBoolean(DIRTY_KEY, false)) scheduleIfSignedIn(context, identity)
    }

    /** Flushes an overdue dirty save when the game returns to the foreground. */
    fun onForeground(context: Context) {
        val identity = PlayerSaveStorage.localIdentity(context)
        val prefs = PlayerSaveStorage.forIdentity(context, identity)
        if (isSignedInOwner(context, identity) && !remoteStateConfirmed(prefs, identity)) {
            val started = synchronized(remoteChecksInFlight) { remoteChecksInFlight.add(identity) }
            if (!started) return
            // A successful server read is required before any queued local write. If a remote
            // snapshot exists, leave it untouched for the startup/manual conflict resolver.
            restore(context) { snapshot, error ->
                synchronized(remoteChecksInFlight) { remoteChecksInFlight.remove(identity) }
                if (snapshot != null && !snapshot.hasProgress) {
                    if (prefs.getBoolean(DIRTY_KEY, false)) scheduleIfSignedIn(context, identity)
                } else if (snapshot == null && error is CloudSaveNotFoundException) {
                    prefs.edit().putString(REMOTE_CHECKED_UID_KEY, identity).commit()
                    scheduleIfSignedIn(context, identity)
                }
            }
            return
        }
        scheduleIfSignedIn(context, identity)
    }

    /** Makes a best-effort save when the game leaves the foreground, if the cadence is due. */
    fun onBackground(context: Context) {
        val identity = PlayerSaveStorage.localIdentity(context)
        val prefs = PlayerSaveStorage.forIdentity(context, identity)
        if (prefs.getBoolean(DIRTY_KEY, false) && isSignedInOwner(context, identity) && isDue(prefs)) {
            runAutoSave(context, identity)
        }
    }

    fun markLocalProgressForUpload(context: Context, identity: String) {
        val prefs = PlayerSaveStorage.forIdentity(context, identity)
        if (!prefs.getBoolean(DIRTY_KEY, false)) prefs.edit()
            .putBoolean(DIRTY_KEY, true)
            .putLong(DIRTY_VERSION_KEY, prefs.getLong(DIRTY_VERSION_KEY, 0L) + 1L)
            .commit()
        scheduleIfSignedIn(context, identity)
    }

    fun markSnapshotRestored(context: Context, identity: String) {
        val prefs = PlayerSaveStorage.forIdentity(context, identity)
        prefs.edit().putBoolean(DIRTY_KEY, false).putBoolean(SCHEDULED_KEY, false)
            .putLong(LAST_SYNC_KEY, System.currentTimeMillis())
            .putString("CLOUD_AUTO_LAST_LOCAL_FINGERPRINT", localProgressFingerprint(prefs)).commit()
        if (scheduledIdentity == identity) {
            autoHandler.removeCallbacks(autoSaveRunnable)
            scheduledIdentity = null
            scheduledContext = null
        }
    }

    private const val REMOTE_CHECKED_UID_KEY = "CLOUD_REMOTE_CHECKED_UID"
    private fun remoteStateConfirmed(prefs: android.content.SharedPreferences, identity: String) = prefs.getString(REMOTE_CHECKED_UID_KEY, null) == identity

    fun allowLocalProgressAfterConflict(context: Context, identity: String, remoteRevision: Long, remoteProfileRevision: Long) {
        if (PlayerSaveStorage.localIdentity(context) != identity || FirebaseAuth.getInstance().currentUser?.uid != identity) return
        PlayerSaveStorage.forIdentity(context, identity).edit()
            .putLong("CLOUD_CONFLICT_OVERRIDE_REVISION", remoteRevision)
            .putLong("CLOUD_PROFILE_OVERRIDE_REVISION", remoteProfileRevision)
            .commit()
    }

    fun cancelPendingForIdentity(context: Context, identity: String) {
        synchronized(saveLock) { identityEpochs[identity] = (identityEpochs[identity] ?: 0L) + 1L }
        if (scheduledIdentity == identity) {
            autoHandler.removeCallbacks(autoSaveRunnable)
            scheduledIdentity = null
            scheduledContext = null
        }
        PlayerSaveStorage.forIdentity(context, identity).edit().putBoolean(SCHEDULED_KEY, false).apply()
    }

    private fun localProgressFingerprint(prefs: android.content.SharedPreferences): String {
        val json = runCatching { JSONObject(prefs.getString("CLOUD_EXPORT_DATA", null).orEmpty()) }.getOrNull() ?: JSONObject()
        json.remove("LAST_LOGIN_TIME")
        json.remove("LAST_ELAPSED_TIME")
        val avatarUri = prefs.getString("PLAYER_CUSTOM_AVATAR", json.optString("PLAYER_CUSTOM_AVATAR"))
        return CloudSnapshotIntegrity.sha256(json.toString() + "\u001f" + avatarUri.orEmpty())
    }

    private fun scheduleIfSignedIn(context: Context, identity: String) {
        val prefs = PlayerSaveStorage.forIdentity(context, identity)
        if (!prefs.getBoolean(DIRTY_KEY, false) || !isSignedInOwner(context, identity) || !remoteStateConfirmed(prefs, identity)) return
        if (scheduledIdentity == identity && prefs.getBoolean(SCHEDULED_KEY, false)) return
        scheduledIdentity?.let { old ->
            PlayerSaveStorage.forIdentity(context, old).edit().putBoolean(SCHEDULED_KEY, false).apply()
        }
        scheduledIdentity = identity
        scheduledContext = context.applicationContext
        prefs.edit().putBoolean(SCHEDULED_KEY, true).apply()
        val last = prefs.getLong(LAST_SYNC_KEY, 0L)
        val delay = if (last <= 0L) AUTO_SAVE_INTERVAL_MS else (AUTO_SAVE_INTERVAL_MS - (System.currentTimeMillis() - last)).coerceAtLeast(0L)
        autoHandler.removeCallbacks(autoSaveRunnable)
        autoHandler.postDelayed(autoSaveRunnable, delay)
    }

    private val autoSaveRunnable = Runnable {
        val context = scheduledContext
        val identity = scheduledIdentity
        if (context != null && identity != null) runAutoSave(context, identity)
    }

    private fun runAutoSave(context: Context, identity: String) {
        if (autoSaveRunning) return
        val prefs = PlayerSaveStorage.forIdentity(context, identity)
        if (!prefs.getBoolean(DIRTY_KEY, false) || !isSignedInOwner(context, identity) || !remoteStateConfirmed(prefs, identity)) return
        autoSaveRunning = true
        prefs.edit().putBoolean(SCHEDULED_KEY, false).apply()
        save(context) { error ->
            autoSaveRunning = false
            if (error != null) {
                // Keep the local save and retry at a low rate; network/rule failures never erase it.
                prefs.edit().putString("CLOUD_AUTO_LAST_ERROR", error.localizedMessage ?: "Cloud sync failed").apply()
                if (isSignedInOwner(context, identity)) {
                    scheduledIdentity = identity
                    scheduledContext = context.applicationContext
                    prefs.edit().putBoolean(SCHEDULED_KEY, true).apply()
                    autoHandler.removeCallbacks(autoSaveRunnable)
                    autoHandler.postDelayed(autoSaveRunnable, AUTO_SAVE_INTERVAL_MS)
                }
            } else if (prefs.getBoolean(DIRTY_KEY, false)) {
                // A local save landed while this upload was in flight. Clear any stale queued
                // marker before scheduling the next bounded attempt.
                prefs.edit().putBoolean(SCHEDULED_KEY, false).apply()
                scheduleIfSignedIn(context, identity)
            }
        }
    }

    private fun isDue(prefs: android.content.SharedPreferences): Boolean {
        val last = prefs.getLong(LAST_SYNC_KEY, 0L)
        return last <= 0L || System.currentTimeMillis() - last >= AUTO_SAVE_INTERVAL_MS
    }

    private fun isSignedInOwner(context: Context, identity: String): Boolean {
        if (FirebaseApp.getApps(context).isEmpty()) return false
        return FirebaseAuth.getInstance().currentUser?.uid == identity
    }

    private fun recordCloudSuccess(context: Context, identity: String, capturedDirtyVersion: Long) {
        val prefs = PlayerSaveStorage.forIdentity(context, identity)
        val editor = prefs.edit().putLong(LAST_SYNC_KEY, System.currentTimeMillis()).remove("CLOUD_AUTO_LAST_ERROR")
        if (prefs.getLong(DIRTY_VERSION_KEY, 0L) == capturedDirtyVersion) {
            editor.putBoolean(DIRTY_KEY, false).putBoolean(SCHEDULED_KEY, false)
        }
        editor.commit()
    }

    fun save(context: Context, done: (Exception?) -> Unit) {
        if (FirebaseApp.getApps(context).isEmpty()) { done(IllegalStateException("Firebase is not configured")); return }
        val auth = FirebaseAuth.getInstance()
        val user = auth.currentUser ?: run { done(IllegalStateException("Sign in before cloud save")); return }
        val uid = user.uid
        val operationEpoch = synchronized(saveLock) { identityEpochs[uid] ?: 0L }
        var blockedByRestore = false
        val queued = synchronized(saveLock) {
            when {
                uid in restoresInFlight -> { blockedByRestore = true; false }
                uid in savesInFlight -> { queuedSaveCallbacks.getOrPut(uid) { mutableListOf() }.add(done); true }
                else -> { savesInFlight.add(uid); false }
            }
        }
        if (blockedByRestore) { done(IllegalStateException("Cloud restore is in progress for this account; the local dirty state is retained")); return }
        if (queued) return
        val settled = AtomicBoolean(false)
        val main = Handler(Looper.getMainLooper())
        var timeout: Runnable? = null
        fun complete(error: Exception?) {
            timeout?.let(main::removeCallbacks)
            if (!settled.compareAndSet(false, true)) return
            val waiters = synchronized(saveLock) {
                savesInFlight.remove(uid)
                queuedSaveCallbacks.remove(uid).orEmpty().toList()
            }
            done(error)
            waiters.forEach { runCatching { it(error) } }
        }
        timeout = Runnable { complete(CloudSavePendingException()) }
        main.postDelayed(timeout!!, REQUEST_TIMEOUT_MS)
        if (user.isAnonymous.not() && user.providerData.any { it.providerId == "password" } && !user.isEmailVerified) {
            complete(IllegalStateException("Verify your email before cloud sync")); return
        }
        val identity = PlayerSaveStorage.localIdentity(context)
        if (identity != user.uid) { complete(IllegalStateException("The active local save does not belong to the signed-in account")); return }
        val prefs = PlayerSaveStorage.forIdentity(context, identity)
        if (!remoteStateConfirmed(prefs, identity)) { complete(IllegalStateException("Cloud state has not been confirmed by Source.SERVER; local progress is retained and upload is paused to prevent overwriting a cloud save")); return }
        val capturedDirtyVersion = prefs.getLong(DIRTY_VERSION_KEY, 0L)
        val raw = prefs.getString("CLOUD_EXPORT_DATA", null).orEmpty()
        val blob = runCatching { JSONObject(raw).put("_cloudSchemaVersion", SCHEMA_VERSION).put("_sourceMode", "local_simulation").toString() }.getOrNull()
        if (blob.isNullOrBlank()) { complete(IllegalStateException("Local save is missing or malformed")); return }
        if (blob.toByteArray(Charsets.UTF_8).size > MAX_BYTES) { complete(IllegalStateException("Save exceeds the Firestore safe size limit")); return }
        val localKnown = prefs.getLong("LAST_CLOUD_REVISION", 0L)
        FirebaseAccountRepository.ensureCurrentProfile(context) { profileError ->
            if (profileError != null) { complete(profileError); return@ensureCurrentProfile }
            if (settled.get()) return@ensureCurrentProfile
            FirebaseAccountRepository.syncPlayerProfile(context, identity) { profileError ->
            if (profileError != null) { complete(profileError); return@syncPlayerProfile }
            if (settled.get()) return@syncPlayerProfile
            val ref = FirebaseFirestore.getInstance().collection("users").document(user.uid).collection("saves").document("current")
            FirebaseFirestore.getInstance().runTransaction { transaction ->
                val remote = transaction.get(ref)
                if (auth.currentUser?.uid != user.uid || PlayerSaveStorage.localIdentity(context) != identity ||
                    synchronized(saveLock) { (identityEpochs[uid] ?: 0L) != operationEpoch }) {
                    throw IllegalStateException("Account or identity session changed before cloud save completed")
                }
                if (remote.exists() && remote.getBoolean("deletionPending") == true) throw IllegalStateException("Account deletion is pending")
                val remoteRevision = remote.getLong("revision") ?: 0L
                val approvedRemoteRevision = prefs.getLong("CLOUD_CONFLICT_OVERRIDE_REVISION", -1L)
                if (remote.exists() && remoteRevision > localKnown && remoteRevision != approvedRemoteRevision) throw CloudConflictException(remoteRevision)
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
                if (auth.currentUser?.uid != user.uid || PlayerSaveStorage.localIdentity(context) != identity ||
                    synchronized(saveLock) { (identityEpochs[uid] ?: 0L) != operationEpoch }) {
                    complete(IllegalStateException("Cloud save completed for the prior account or session")); return@addOnSuccessListener
                }
                if (!prefs.edit().putLong("LAST_CLOUD_REVISION", revision).remove("CLOUD_CONFLICT_OVERRIDE_REVISION").commit()) { complete(IllegalStateException("Cloud save succeeded, but its local revision could not be recorded")); return@addOnSuccessListener }
                recordCloudSuccess(context, identity, capturedDirtyVersion)
                complete(null)
            }.addOnFailureListener { complete(it) }
            }
        }
    }

    fun restore(context: Context, done: (Snapshot?, Exception?) -> Unit) {
        val settled = AtomicBoolean(false)
        val main = Handler(Looper.getMainLooper())
        var restoreUid: String? = null
        var timeout: Runnable? = null
        fun complete(snapshot: Snapshot?, error: Exception?) {
            timeout?.let(main::removeCallbacks)
            if (!settled.compareAndSet(false, true)) return
            restoreUid?.let { uid -> synchronized(saveLock) { restoresInFlight.remove(uid) } }
            done(snapshot, error)
        }
        timeout = Runnable { complete(null, CloudRestoreTimeoutException()) }
        main.postDelayed(timeout!!, REQUEST_TIMEOUT_MS)
        if (FirebaseApp.getApps(context).isEmpty()) { complete(null, IllegalStateException("Firebase is not configured")); return }
        val auth = FirebaseAuth.getInstance()
        val user = auth.currentUser ?: run { complete(null, IllegalStateException("Sign in before cloud restore")); return }
        restoreUid = user.uid
        val restoreStarted = synchronized(saveLock) {
            if (user.uid in savesInFlight || user.uid in restoresInFlight) false
            else { restoresInFlight.add(user.uid); true }
        }
        if (!restoreStarted) { restoreUid = null; complete(null, IllegalStateException("A cloud save or restore is already running for this account")); return }
        if (user.isAnonymous.not() && user.providerData.any { it.providerId == "password" } && !user.isEmailVerified) {
            complete(null, IllegalStateException("Verify your email before cloud restore")); return
        }
        val identity = PlayerSaveStorage.localIdentity(context)
        if (identity != user.uid) { complete(null, IllegalStateException("The active local save does not belong to the signed-in account")); return }
        val identityGeneration = PlayerSaveStorage.identityGeneration(context)
        val ref = FirebaseFirestore.getInstance().collection("users").document(user.uid).collection("saves").document("current")
        ref.get(Source.SERVER).addOnFailureListener { complete(null, it) }.addOnSuccessListener { doc ->
            if (auth.currentUser?.uid != user.uid || PlayerSaveStorage.localIdentity(context) != identity ||
                PlayerSaveStorage.identityGeneration(context) != identityGeneration) {
                complete(null, IllegalStateException("Account or session changed during cloud restore")); return@addOnSuccessListener
            }
            if (!doc.exists()) {
                FirebaseAccountRepository.fetchPlayerProfile(context, identity) { profile, profileRevision, profileError ->
                    if (profileError != null) { complete(null, profileError); return@fetchPlayerProfile }
                    if (auth.currentUser?.uid != user.uid || PlayerSaveStorage.localIdentity(context) != identity ||
                        PlayerSaveStorage.identityGeneration(context) != identityGeneration) {
                        complete(null, IllegalStateException("Account or session changed during profile restore")); return@fetchPlayerProfile
                    }
                    PlayerSaveStorage.forIdentity(context, identity).edit().putString(REMOTE_CHECKED_UID_KEY, identity).commit()
                    complete(Snapshot("{}", 0L, null, profile, profileRevision, hasProgress = false), null)
                }
                return@addOnSuccessListener
            }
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
            FirebaseAccountRepository.fetchPlayerProfile(context, identity) { playerProfile, profileRevision, profileError ->
                if (profileError != null) complete(null, profileError)
                else { PlayerSaveStorage.forIdentity(context, identity).edit().putString(REMOTE_CHECKED_UID_KEY, identity).commit(); complete(Snapshot(blob!!, revision!!, doc.getTimestamp("serverSavedAt")?.toDate(), playerProfile, profileRevision), null) }
            }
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
