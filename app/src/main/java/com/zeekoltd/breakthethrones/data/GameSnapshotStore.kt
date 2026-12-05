package com.zeekoltd.breakthethrones.data

import android.os.Handler
import android.os.Looper
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Source
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.util.Base64
import java.util.zip.GZIPInputStream
import java.util.zip.GZIPOutputStream
import java.util.concurrent.atomic.AtomicLong
import org.json.JSONObject

/** Private, client-authored snapshot. It contains no competitive authority. */
data class LoadedGameSnapshot(val json: String?, val revision: Long, val legacyMigration: Boolean = false)
enum class CloudSyncStatus { SIGNED_OUT, LOADING, READY, SAVING, SAVED, CONFLICT, FAILED }

/** Session counters count explicit server reads and transaction read/write callbacks. */
object GameSnapshotMetrics {
    val serverReads = AtomicLong(0)
    val transactionReads = AtomicLong(0)
    val confirmedWrites = AtomicLong(0)
    fun resetSession() { serverReads.set(0); transactionReads.set(0); confirmedWrites.set(0) }
}

data class EncodedGameSnapshot(val codec: String, val payload: String)

object GameSnapshotCodec {
    const val MAX_JSON_BYTES = 2 * 1024 * 1024
    const val MAX_FIRESTORE_TEXT = 850_000
    const val CODEC = "gzip+base64-v1"

    fun encode(json: String): EncodedGameSnapshot {
        val raw = json.toByteArray(Charsets.UTF_8)
        require(raw.isNotEmpty() && raw.size <= MAX_JSON_BYTES) { "Snapshot exceeds the supported uncompressed size" }
        val compressed = ByteArrayOutputStream().use { output ->
            GZIPOutputStream(output).use { it.write(raw) }
            output.toByteArray()
        }
        val payload = Base64.getEncoder().encodeToString(compressed)
        require(payload.length <= MAX_FIRESTORE_TEXT) { "Snapshot exceeds the Firestore document budget" }
        return EncodedGameSnapshot(CODEC, payload)
    }

    fun decode(codec: String, payload: String): String {
        require(codec == CODEC && payload.length in 1..MAX_FIRESTORE_TEXT) { "Unsupported or oversized snapshot" }
        val zipped = Base64.getDecoder().decode(payload)
        val out = ByteArrayOutputStream()
        GZIPInputStream(ByteArrayInputStream(zipped)).use { input ->
            val buffer = ByteArray(8192)
            var total = 0
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                total += count
                require(total <= MAX_JSON_BYTES) { "Snapshot expands beyond the permitted size" }
                out.write(buffer, 0, count)
            }
        }
        return out.toByteArray().toString(Charsets.UTF_8)
    }
}

/** Own-account Firestore access; revisions are checked transactionally. */
class GameSnapshotStore(
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(),
    private val auth: FirebaseAuth = FirebaseAuth.getInstance()
) {
    fun load(onComplete: (Result<LoadedGameSnapshot>) -> Unit) {
        val uid = auth.currentUser?.uid
        if (uid == null) { onComplete(Result.failure(IllegalStateException("Login required"))); return }
        db.collection(COLLECTION).document(uid).get(Source.SERVER)
            .addOnSuccessListener { doc ->
                GameSnapshotMetrics.serverReads.incrementAndGet()
                if (!doc.exists()) { onComplete(Result.success(LoadedGameSnapshot(null, 0L))); return@addOnSuccessListener }
                try {
                    val schema = doc.getLong("schemaVersion")?.toInt() ?: error("Missing schema version")
                    require(schema in 1..SCHEMA_VERSION) { "Unsupported save schema $schema" }
                    val revision = doc.getLong("revision") ?: error("Missing revision")
                    require(revision in 1..MAX_REVISION) { "Invalid save revision" }
                    val codec = doc.getString("codec") ?: error("Missing codec")
                    val payload = doc.getString("payload") ?: error("Missing payload")
                    val json = GameSnapshotCodec.decode(codec, payload)
                    require(json.startsWith("{") && json.endsWith("}")) { "Malformed game snapshot" }
                    JSONObject(json)
                    onComplete(Result.success(LoadedGameSnapshot(json, revision)))
                } catch (error: Throwable) { onComplete(Result.failure(error)) }
            }
            .addOnFailureListener { onComplete(Result.failure(it)) }
    }

    fun save(json: String, expectedRevision: Long, expectedUid: String? = null, onComplete: (Result<Long>) -> Unit) {
        val uid = auth.currentUser?.uid
        if (uid == null) { onComplete(Result.failure(IllegalStateException("Login required"))); return }
        if (expectedUid != null && expectedUid != uid) { onComplete(Result.failure(IllegalStateException("The authenticated account changed before saving"))); return }
        if (expectedRevision !in 0..MAX_REVISION) { onComplete(Result.failure(IllegalArgumentException("Invalid revision"))); return }
        val encoded = try { GameSnapshotCodec.encode(json) } catch (error: Throwable) {
            onComplete(Result.failure(error)); return
        }
        val ref = db.collection(COLLECTION).document(uid)
        db.runTransaction { transaction ->
            val doc = transaction.get(ref)
            GameSnapshotMetrics.transactionReads.incrementAndGet()
            val remoteRevision = doc.getLong("revision") ?: 0L
            if (remoteRevision != expectedRevision) return@runTransaction -1L
            val next = remoteRevision + 1L
            transaction.set(ref, mapOf(
                "schemaVersion" to SCHEMA_VERSION,
                "revision" to next,
                "codec" to encoded.codec,
                "payload" to encoded.payload,
                "trust" to "client_noncompetitive",
                "updatedAt" to FieldValue.serverTimestamp()
            ))
            next
        }.addOnSuccessListener { next ->
            if (next > 0L) GameSnapshotMetrics.confirmedWrites.incrementAndGet()
            if (next <= 0L) onComplete(Result.failure(SnapshotConflictException())) else onComplete(Result.success(next))
        }.addOnFailureListener { onComplete(Result.failure(it)) }
    }

    companion object {
        const val COLLECTION = "gameSnapshots"
        const val SCHEMA_VERSION = 2
        const val MAX_REVISION = 1_000_000_000L
    }
}

class SnapshotConflictException : IllegalStateException("The save changed on another device. Reload before saving again.")

/** Coalesces full-state saves per account; each callback belongs only to the snapshot batch it requested. */
object GameSnapshotSync {
    private val main = Handler(Looper.getMainLooper())
    private val store by lazy { GameSnapshotStore() }
    private val sessions = mutableMapOf<String, Session>()
    private val listeners = java.util.concurrent.CopyOnWriteArraySet<(CloudSyncStatus) -> Unit>()
    @Volatile private var activeSession: Session? = null
    @Volatile var status: CloudSyncStatus = CloudSyncStatus.SIGNED_OUT
        private set
    @Volatile var revision: Long = 0L
        private set

    private class SaveBatch(var json: String, val callbacks: MutableList<(Result<Long>) -> Unit> = mutableListOf())
    private class Session(val uid: String, var revision: Long) {
        var status: CloudSyncStatus = CloudSyncStatus.READY
        var pending: SaveBatch? = null
        var writing: Boolean = false
        var suspended: Boolean = false
        var retry: Runnable? = null
    }

    /** Switches the visible session without letting an old callback mutate the new one. */
    fun initialize(userId: String, currentRevision: Long) {
        require(userId.isNotBlank() && currentRevision >= 0L)
        main.post {
            val session = sessions.getOrPut(userId) { Session(userId, currentRevision) }
            if (session.status == CloudSyncStatus.CONFLICT && !session.writing) {
                session.pending?.callbacks?.forEach { it(Result.failure(SnapshotConflictException())) }
                session.pending = null
                session.revision = currentRevision
                session.status = CloudSyncStatus.READY
            } else if (!session.writing && session.pending == null) session.revision = currentRevision
            activeSession = session
            publish(session, if (session.pending != null) CloudSyncStatus.FAILED else session.status)
            if (session.pending != null && !session.writing) scheduleFlush(session, 0L)
        }
    }

    fun markLoading() = main.post { setVisibleStatus(CloudSyncStatus.LOADING) }

    /** Called by settings UI; pending data is retained in memory after transient failures. */
    fun retryPending() = main.post {
        val session = activeSession ?: return@post
        if (session.pending != null && !session.writing && session.status != CloudSyncStatus.CONFLICT) {
            session.status = CloudSyncStatus.SAVING
            syncVisibleState(session)
            scheduleFlush(session, 0L)
        }
    }

    /** Stops new writes and waits for any transaction to settle before deleting the account. */
    fun suspendForAccountDeletion(userId: String, onComplete: (Result<Unit>) -> Unit) = main.post {
        val session = sessions[userId]
        if (session == null) { onComplete(Result.success(Unit)); return@post }
        session.suspended = true
        val deadline = android.os.SystemClock.uptimeMillis() + DELETE_WAIT_TIMEOUT_MS
        lateinit var waiter: Runnable
        waiter = Runnable {
            if (!session.writing) { onComplete(Result.success(Unit)); return@Runnable }
            if (android.os.SystemClock.uptimeMillis() >= deadline) {
                session.suspended = false
                onComplete(Result.failure(IllegalStateException("A cloud save is still pending; account deletion was paused")))
                return@Runnable
            }
            main.postDelayed(waiter, DELETE_WAIT_POLL_MS)
        }
        waiter.run()
    }

    fun resumeAfterDeletionFailure(userId: String) = main.post { sessions[userId]?.suspended = false }

    /** Call only after both owner documents and the Firebase Auth identity were deleted. */
    fun forgetDeletedAccount(userId: String) = main.post {
        val session = sessions.remove(userId) ?: return@post
        session.retry?.let(main::removeCallbacks)
        session.pending?.callbacks?.forEach { it(Result.failure(IllegalStateException("Account was deleted"))) }
        if (activeSession === session) {
            activeSession = null
            setVisibleStatus(CloudSyncStatus.SIGNED_OUT)
        }
    }

    /** Status observer returns a removal function to avoid retaining a dismissed dialog. */
    fun observe(listener: (CloudSyncStatus) -> Unit): () -> Unit {
        listeners.add(listener)
        main.post { if (listeners.contains(listener)) listener(status) }
        return { listeners.remove(listener) }
    }

    fun enqueue(json: String, expectedUid: String? = null, onComplete: ((Result<Long>) -> Unit)? = null) {
        main.post {
            val session = activeSession
            if (session == null || (expectedUid != null && expectedUid != session.uid)) {
                onComplete?.invoke(Result.failure(IllegalStateException("Save request belongs to a different or signed-out account")))
                return@post
            }
            if (session.suspended) {
                onComplete?.invoke(Result.failure(IllegalStateException("Account deletion is in progress")))
                return@post
            }
            if (session.status == CloudSyncStatus.CONFLICT) {
                val queued = session.pending ?: SaveBatch(json).also { session.pending = it }
                queued.json = json
                onComplete?.let(queued.callbacks::add)
                syncVisibleState(session)
                return@post
            }
            val batch = session.pending
            if (batch == null) session.pending = SaveBatch(json).also { onComplete?.let(it.callbacks::add) }
            else { batch.json = json; onComplete?.let(batch.callbacks::add) }
            session.status = CloudSyncStatus.SAVING
            syncVisibleState(session)
            if (!session.writing) scheduleFlush(session, DEBOUNCE_MS)
        }
    }

    private fun scheduleFlush(session: Session, delay: Long) {
        session.retry?.let(main::removeCallbacks)
        val task = Runnable { flushPending(session) }
        session.retry = task
        main.postDelayed(task, delay)
    }

    private fun flushPending(session: Session) {
        if (session.writing) return
        val batch = session.pending ?: return
        session.pending = null
        session.retry = null
        session.writing = true
        val expected = session.revision
        store.save(batch.json, expected, session.uid) { result ->
            main.post {
                session.writing = false
                result.onSuccess { newRevision ->
                    session.revision = newRevision
                    batch.callbacks.forEach { it(Result.success(newRevision)) }
                    session.status = if (session.pending == null) CloudSyncStatus.SAVED else CloudSyncStatus.SAVING
                }.onFailure { error ->
                    // Preserve the newest full snapshot for an explicit retry. Do not tell
                    // callbacks for this batch that a later/older write was confirmed.
                    if (session.pending == null) session.pending = SaveBatch(batch.json)
                    batch.callbacks.forEach { it(Result.failure(error)) }
                    session.status = if (error is SnapshotConflictException) CloudSyncStatus.CONFLICT else CloudSyncStatus.FAILED
                }
                syncVisibleState(session)
                if (session.pending != null && session.status == CloudSyncStatus.SAVING) scheduleFlush(session, DEBOUNCE_MS)
            }
        }
    }

    private fun publish(session: Session, visibleStatus: CloudSyncStatus) {
        session.status = visibleStatus
        syncVisibleState(session)
    }

    private fun syncVisibleState(session: Session) {
        if (activeSession !== session) return
        revision = session.revision
        setVisibleStatus(session.status)
    }

    private fun setVisibleStatus(value: CloudSyncStatus) {
        status = value
        listeners.forEach { listener -> runCatching { listener(value) } }
    }

    private const val DEBOUNCE_MS = 600L
    private const val DELETE_WAIT_TIMEOUT_MS = 30_000L
    private const val DELETE_WAIT_POLL_MS = 150L
}
