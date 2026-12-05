package com.zeekoltd.breakthethrones.data

import android.util.Base64
import com.google.firebase.auth.AuthCredential
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.SetOptions

/** Client-authored, bounded, noncompetitive progress. It must never feed rankings or PvP. */
data class PlayerProgress(
    val schemaVersion: Int,
    val revision: Long,
    val gold: Long,
    val iron: Long,
    val wheat: Long,
    val level: Int,
    val tutorialStep: Int
)

enum class SaveStatus { SAVED, CONFLICT, INVALID }

data class PublicPlayerProfile(val displayName: String, val avatarId: String)
private val SAFE_AVATAR_IDS = setOf("default", "king", "knight", "assassin", "emperor")

class AuthRepository(private val auth: FirebaseAuth = FirebaseAuth.getInstance()) {
    fun currentUid(): String? = auth.currentUser?.uid
    fun isAnonymous(): Boolean = auth.currentUser?.isAnonymous == true
    fun signInGuest(onComplete: (Result<String>) -> Unit) {
        auth.signInAnonymously().addOnSuccessListener { result ->
            val uid = result.user?.uid
            if (uid == null) onComplete(Result.failure(IllegalStateException("Firebase returned no user id")))
            else onComplete(Result.success(uid))
        }.addOnFailureListener { onComplete(Result.failure(it)) }
    }
    fun linkGuestToCredential(credential: AuthCredential, onComplete: (Result<String>) -> Unit) {
        val user = auth.currentUser
        if (user == null) { onComplete(Result.failure(IllegalStateException("Sign in before linking progress"))); return }
        user.linkWithCredential(credential).addOnSuccessListener { result ->
            val uid = result.user?.uid
            if (uid == null) onComplete(Result.failure(IllegalStateException("Firebase returned no linked user id")))
            else onComplete(Result.success(uid))
        }.addOnFailureListener { onComplete(Result.failure(it)) }
    }
    /** Links the current guest in-place. A provider collision is returned to the UI without switching accounts. */
    fun authenticateWithGoogle(idToken: String, onComplete: (Result<String>) -> Unit) {
        if (idToken.isBlank()) { onComplete(Result.failure(IllegalArgumentException("Empty Google ID token"))); return }
        val credential = GoogleAuthProvider.getCredential(idToken, null)
        val current = auth.currentUser
        val task = if (current?.isAnonymous == true) current.linkWithCredential(credential)
            else if (current == null) auth.signInWithCredential(credential)
            else {
                onComplete(Result.failure(IllegalStateException("A permanent account is already active")))
                return
            }
        task.addOnSuccessListener { result ->
            val uid = result.user?.uid
            if (uid.isNullOrBlank()) onComplete(Result.failure(IllegalStateException("Firebase returned no user id")))
            else onComplete(Result.success(uid))
        }.addOnFailureListener { onComplete(Result.failure(it)) }
    }
    fun signOut() = auth.signOut()
}

class PlayerStateRepository(private val db: FirebaseFirestore = FirebaseFirestore.getInstance(), private val auth: AuthRepository = AuthRepository()) {
    fun load(onComplete: (Result<PlayerProgress?>) -> Unit) {
        val uid = auth.currentUid()
        if (uid == null) { onComplete(Result.failure(IllegalStateException("Authentication required"))); return }
        db.collection("playerSaves").document(uid).get()
            .addOnSuccessListener { doc ->
                if (!doc.exists()) { onComplete(Result.success(null)); return@addOnSuccessListener }
                try {
                    onComplete(Result.success(PlayerProgress(
                        schemaVersion = doc.getLong("schemaVersion")!!.toInt(),
                        revision = doc.getLong("revision")!!,
                        gold = doc.getLong("gold")!!,
                        iron = doc.getLong("iron")!!,
                        wheat = doc.getLong("wheat")!!,
                        level = doc.getLong("level")!!.toInt(),
                        tutorialStep = doc.getLong("tutorialStep")!!.toInt()
                    )))
                } catch (e: Exception) { onComplete(Result.failure(e)) }
            }.addOnFailureListener { onComplete(Result.failure(it)) }
    }

    /** Optimistic revision check protects against silently overwriting another device's save. */
    fun save(progress: PlayerProgress, onComplete: (SaveStatus, Throwable?) -> Unit) {
        val uid = auth.currentUid()
        if (uid == null) { onComplete(SaveStatus.INVALID, IllegalStateException("Authentication required")); return }
        if (!valid(progress)) { onComplete(SaveStatus.INVALID, null); return }
        val ref = db.collection("playerSaves").document(uid)
        db.runTransaction { tx ->
            val current = tx.get(ref)
            val remoteRevision = current.getLong("revision") ?: 0L
            if (remoteRevision != progress.revision - 1L) return@runTransaction false
            tx.set(ref, mapOf(
                "schemaVersion" to progress.schemaVersion,
                "revision" to progress.revision,
                "gold" to progress.gold,
                "iron" to progress.iron,
                "wheat" to progress.wheat,
                "level" to progress.level,
                "tutorialStep" to progress.tutorialStep,
                "updatedAt" to FieldValue.serverTimestamp(),
                "trust" to "client_noncompetitive"
            ))
            true
        }.addOnSuccessListener { saved -> onComplete(if (saved) SaveStatus.SAVED else SaveStatus.CONFLICT, null) }
            .addOnFailureListener { onComplete(SaveStatus.INVALID, it) }
    }

    private fun valid(s: PlayerProgress) = s.schemaVersion == 1 && s.revision in 1..1_000_000_000L &&
        s.gold in 0..1_000_000_000L && s.iron in 0..1_000_000_000L && s.wheat in 0..1_000_000_000L &&
        s.level in 1..1000 && s.tutorialStep in 0..100
}

class AuthenticatedGameRepository(
    val auth: AuthRepository = AuthRepository(),
    val playerState: PlayerStateRepository = PlayerStateRepository(auth = auth),
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance()
) {
    fun publishProfile(profile: PublicPlayerProfile, onComplete: (Result<Unit>) -> Unit) {
        val uid = auth.currentUid()
        if (uid == null) { onComplete(Result.failure(IllegalStateException("Authentication required"))); return }
        val safeName = "Ruler-${uid.takeLast(6)}"
        if (profile.displayName != safeName || profile.avatarId !in SAFE_AVATAR_IDS) {
            onComplete(Result.failure(IllegalArgumentException("Public profiles use a generated name and an in-app avatar id"))); return
        }
        db.collection("publicProfiles").document(uid).set(mapOf(
            "schemaVersion" to 1,
            "displayName" to safeName,
            "avatarId" to profile.avatarId,
            "updatedAt" to FieldValue.serverTimestamp()
        ), SetOptions.merge()).addOnSuccessListener { onComplete(Result.success(Unit)) }
            .addOnFailureListener { onComplete(Result.failure(it)) }
    }

    /** Store only compressed WebP Base64 in a private, owner-scoped document until moderation exists. */
    fun publishWebpAvatar(base64: String, onComplete: (Result<Unit>) -> Unit) {
        val uid = auth.currentUid()
        val payload = base64.removePrefix("data:image/webp;base64,")
        val bytes = try { Base64.decode(payload, Base64.DEFAULT) } catch (e: Exception) {
            onComplete(Result.failure(e)); return
        }
        if (uid == null || payload.length !in 16..32_768 || bytes.size !in 12..24_576 ||
            bytes.size < 12 || bytes[0] != 'R'.code.toByte() || bytes[1] != 'I'.code.toByte() ||
            bytes[2] != 'F'.code.toByte() || bytes[3] != 'F'.code.toByte() ||
            bytes[8] != 'W'.code.toByte() || bytes[9] != 'E'.code.toByte() ||
            bytes[10] != 'B'.code.toByte() || bytes[11] != 'P'.code.toByte()) {
            onComplete(Result.failure(IllegalArgumentException("Avatar must be a valid, small WebP image"))); return
        }
        db.collection("playerAvatars").document(uid).set(mapOf(
            "mimeType" to "image/webp", "base64" to payload, "updatedAt" to FieldValue.serverTimestamp()
        ), SetOptions.merge()).addOnSuccessListener { onComplete(Result.success(Unit)) }
            .addOnFailureListener { onComplete(Result.failure(it)) }
    }
}

/** A facade for UI/view-model use; competitive and trusted reward operations stay unavailable. */
class GameRepository(private val remote: AuthenticatedGameRepository = AuthenticatedGameRepository()) {
    fun signInGuest(onComplete: (Result<String>) -> Unit) = remote.auth.signInGuest(onComplete)
    fun loadNonCompetitiveProgress(onComplete: (Result<PlayerProgress?>) -> Unit) = remote.playerState.load(onComplete)
    fun saveNonCompetitiveProgress(progress: PlayerProgress, onComplete: (SaveStatus, Throwable?) -> Unit) =
        remote.playerState.save(progress, onComplete)
    fun publishPublicProfile(profile: PublicPlayerProfile, onComplete: (Result<Unit>) -> Unit) =
        remote.publishProfile(profile, onComplete)
    fun publishWebpAvatar(base64: String, onComplete: (Result<Unit>) -> Unit) =
        remote.publishWebpAvatar(base64, onComplete)
}

/** Deliberately no client-side method can claim an authoritative or competitive reward. */
class RewardRepository {
    fun claimTrustedReward(onComplete: (Result<Unit>) -> Unit) =
        onComplete(Result.failure(IllegalStateException("Trusted reward claims require an enabled server function")))
}

data class PlayerPage(
    val players: List<Pair<String, PublicPlayerProfile>>,
    val nextCursor: com.google.firebase.firestore.DocumentSnapshot?
)

/** Pagination fetches profile cards only; avatars remain private until moderation is implemented. */
class PlayerDirectoryRepository(
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(),
    private val auth: AuthRepository = AuthRepository()
) {
    fun ensureGeneratedProfile(avatarId: String = "default", onComplete: (Result<Unit>) -> Unit) {
        val uid = auth.currentUid()
        if (uid == null) { onComplete(Result.failure(IllegalStateException("Authentication required"))); return }
        val profile = PublicPlayerProfile("Ruler-${uid.takeLast(6)}", avatarId.takeIf { it in SAFE_AVATAR_IDS } ?: "default")
        val ref = db.collection("publicProfiles").document(uid)
        ref.get().addOnSuccessListener { doc ->
            if (doc.exists()) onComplete(Result.success(Unit))
            else AuthenticatedGameRepository(db = db, auth = auth).publishProfile(profile, onComplete)
        }.addOnFailureListener { onComplete(Result.failure(it)) }
    }

    fun nextPage(after: com.google.firebase.firestore.DocumentSnapshot?, limit: Long = 20,
                 onComplete: (Result<PlayerPage>) -> Unit) {
        if (auth.currentUid() == null) { onComplete(Result.failure(IllegalStateException("Authentication required"))); return }
        val safeLimit = limit.coerceIn(1, 30)
        var query = db.collection("publicProfiles").orderBy("displayName")
            .limit(safeLimit)
        if (after != null) query = query.startAfter(after)
        query.get().addOnSuccessListener { page ->
            try {
                val profiles = page.documents.map { doc ->
                    doc.id to PublicPlayerProfile(doc.getString("displayName") ?: "", doc.getString("avatarId") ?: "default")
                }
                onComplete(Result.success(PlayerPage(profiles, page.documents.lastOrNull())))
            } catch (e: Exception) { onComplete(Result.failure(e)) }
        }.addOnFailureListener { onComplete(Result.failure(it)) }
    }

    fun loadAvatar(uid: String, onComplete: (Result<String?>) -> Unit) {
        val currentUid = auth.currentUid()
        if (currentUid == null) { onComplete(Result.failure(IllegalStateException("Authentication required"))); return }
        if (uid != currentUid) { onComplete(Result.failure(IllegalStateException("Custom avatars are private until moderation is implemented"))); return }
        if (uid.isBlank() || uid.length > 128) { onComplete(Result.failure(IllegalArgumentException("Invalid player id"))); return }
        db.collection("playerAvatars").document(uid).get().addOnSuccessListener { doc ->
            onComplete(Result.success(doc.getString("base64")))
        }.addOnFailureListener { onComplete(Result.failure(it)) }
    }

}

/** PvP outcomes and tournament state are disabled until a trusted Cloud Functions path is enabled. */
class MatchRepository {
    val competitiveMatchesEnabled: Boolean = false
    fun submitResult(onComplete: (Result<Unit>) -> Unit) =
        onComplete(Result.failure(IllegalStateException("Competitive results are disabled until server verification is deployed")))
}
