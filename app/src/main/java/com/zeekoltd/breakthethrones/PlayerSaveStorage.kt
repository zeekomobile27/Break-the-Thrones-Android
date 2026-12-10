package com.zeekoltd.breakthethrones

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth

/** Keeps each signed-in identity in a different local preference file; the original file is migrated once. */
internal object PlayerSaveStorage {
    private const val SETTINGS = "MobsOfGlorySettings"
    private const val LEGACY = "MobsOfGlorySave"
    fun localIdentity(context: Context): String {
        val saved = context.getSharedPreferences(SETTINGS, Context.MODE_PRIVATE).getString("ACTIVE_SAVE_IDENTITY", null)
        if (!saved.isNullOrBlank()) return saved
        val uid = if (FirebaseApp.getApps(context).isNotEmpty()) FirebaseAuth.getInstance().currentUser?.uid else null
        val identity = uid?.takeIf { it.isNotBlank() } ?: localGuestIdentity(context)
        activateIdentity(context, identity)
        return identity
    }
    fun activateIdentity(context: Context, identity: String): Boolean {
        val settings = context.getSharedPreferences(SETTINGS, Context.MODE_PRIVATE)
        val oldIdentity = settings.getString("ACTIVE_SAVE_IDENTITY", null)
        if (!oldIdentity.isNullOrBlank() && oldIdentity != identity) CloudSaveRepository.cancelPendingForIdentity(context, oldIdentity)
        val editor = settings.edit().putString("ACTIVE_SAVE_IDENTITY", identity)
        if (oldIdentity != identity) editor.putLong("ACTIVE_SAVE_GENERATION", settings.getLong("ACTIVE_SAVE_GENERATION", 0L) + 1L)
        return editor.commit()
    }
    fun identityGeneration(context: Context): Long = context.getSharedPreferences(SETTINGS, Context.MODE_PRIVATE).getLong("ACTIVE_SAVE_GENERATION", 0L)
    fun invalidateCurrentSession(context: Context, identity: String) {
        val settings = context.getSharedPreferences(SETTINGS, Context.MODE_PRIVATE)
        if (settings.getString("ACTIVE_SAVE_IDENTITY", null) == identity) {
            settings.edit().putLong("ACTIVE_SAVE_GENERATION", settings.getLong("ACTIVE_SAVE_GENERATION", 0L) + 1L).commit()
        }
    }
    fun activateCurrentSession(context: Context): String {
        val uid = if (FirebaseApp.getApps(context).isNotEmpty()) FirebaseAuth.getInstance().currentUser?.uid else null
        val identity = uid?.takeIf { it.isNotBlank() } ?: localGuestIdentity(context)
        activateIdentity(context, identity)
        return identity
    }
    fun localGuestIdentity(context: Context): String {
        val settings = context.getSharedPreferences(SETTINGS, Context.MODE_PRIVATE)
        var local = settings.getString("LOCAL_PLAYER_ID", null)
        if (local.isNullOrBlank()) {
            local = "guest_" + java.util.UUID.randomUUID().toString()
            settings.edit().putString("LOCAL_PLAYER_ID", local).commit()
        }
        return local
    }
    // Keep old anonymous progress on-device when upgrading from the previous release.
    fun convertLegacyAnonymous(context: Context) {
        val user = FirebaseAccountRepository.currentUser(context) ?: return
        if (!user.isAnonymous) return
        val old = user.uid
        migrateLegacyOnce(context, old)
        var guest = localGuestIdentity(context)
        if (hasProgress(context, old)) {
            if (hasProgress(context, guest)) {
                guest = "guest_" + java.util.UUID.randomUUID()
            }
            if (!copySave(context, old, guest)) return
            context.getSharedPreferences(SETTINGS, Context.MODE_PRIVATE).edit().putString("LOCAL_PLAYER_ID", guest).commit()
        }
        FirebaseAccountRepository.signOut(context)
        activateIdentity(context, guest)
    }
    fun recordGuestForGoogle(context: Context, oldIdentity: String, uid: String) {
        if (oldIdentity == uid || oldIdentity != localGuestIdentity(context) || !hasProgress(context, oldIdentity)) return
        forIdentity(context, uid).edit().putString("PENDING_LOCAL_GUEST", oldIdentity).commit()
    }
    fun importPendingGuest(context: Context, uid: String): Boolean {
        val target = forIdentity(context, uid)
        val guest = target.getString("PENDING_LOCAL_GUEST", null) ?: return true
        if (hasProgress(context, uid)) { target.edit().remove("PENDING_LOCAL_GUEST").commit(); return true }
        if (!hasProgress(context, guest) || !copySave(context, guest, uid)) return false
        // Retain the source as a backup but do not transfer it again to another account.
        val settings = context.getSharedPreferences(SETTINGS, Context.MODE_PRIVATE)
        if (settings.getString("LOCAL_PLAYER_ID", null) == guest) {
            settings.edit().putString("LOCAL_PLAYER_ID", "guest_" + java.util.UUID.randomUUID()).commit()
        }
        target.edit().remove("PENDING_LOCAL_GUEST").commit()
        return true
    }
    fun prefs(context: Context) = forIdentity(context, localIdentity(context))
    fun forIdentity(context: Context, identity: String) = context.getSharedPreferences("BTT_Save_" + identity.replace(Regex("[^A-Za-z0-9_-]"), "_"), Context.MODE_PRIVATE)
    fun hasProgress(context: Context, identity: String): Boolean = !forIdentity(context, identity).getString("SECURE_SAVE_DATA", "").isNullOrBlank()
    fun copySave(context: Context, fromIdentity: String, toIdentity: String): Boolean {
        if (fromIdentity == toIdentity) return true
        val source = forIdentity(context, fromIdentity)
        val target = forIdentity(context, toIdentity)
        if (!target.getString("SECURE_SAVE_DATA", "").isNullOrBlank()) return false
        val targetBefore = target.all
        val sourceAvatarUri = source.getString("PLAYER_CUSTOM_AVATAR", null)
        var copiedAvatarUri = sourceAvatarUri
        var copiedAvatarFile: java.io.File? = null
        runCatching {
            val uri = android.net.Uri.parse(sourceAvatarUri.orEmpty())
            if (uri.scheme == "file") {
                val input = java.io.File(uri.path ?: "").canonicalFile
                if (input.parentFile == context.filesDir.canonicalFile && input.name.startsWith("royal_avatar_") && input.isFile && input.length() <= 24 * 1024) {
                    val extension = input.extension.takeIf { it.isNotBlank() }?.let { ".$it" }.orEmpty()
                    val copy = java.io.File(context.filesDir, "royal_avatar_${java.util.UUID.randomUUID()}$extension")
                    input.copyTo(copy, overwrite = false)
                    copiedAvatarFile = copy
                    copiedAvatarUri = android.net.Uri.fromFile(copy).toString()
                } else copiedAvatarUri = ""
            } else if (sourceAvatarUri != null && uri.scheme != "android.resource") copiedAvatarUri = ""
        }.onFailure { copiedAvatarUri = "" }
        val snapshot = source.all.filterKeys { !it.startsWith("CLOUD_") && it != "LAST_CLOUD_REVISION" && it != "SAVE_MIGRATED" && it != "PLAYER_CUSTOM_AVATAR" }
        if (snapshot.isEmpty()) { copiedAvatarFile?.delete(); return false }
        val edit = target.edit()
        snapshot.forEach { (k, v) -> when (v) {
            is String -> edit.putString(k, v); is Int -> edit.putInt(k, v); is Long -> edit.putLong(k, v)
            is Boolean -> edit.putBoolean(k, v); is Float -> edit.putFloat(k, v); is Set<*> -> edit.putStringSet(k, v.filterIsInstance<String>().toSet())
        } }
        edit.putBoolean("SAVE_MIGRATED", true)
        if (!edit.commit() || !GameState.rewriteCopiedAvatar(context, toIdentity, copiedAvatarUri)) {
            val rollback = target.edit().clear()
            targetBefore.forEach { (k, v) -> when (v) {
                is String -> rollback.putString(k, v); is Int -> rollback.putInt(k, v); is Long -> rollback.putLong(k, v)
                is Boolean -> rollback.putBoolean(k, v); is Float -> rollback.putFloat(k, v); is Set<*> -> rollback.putStringSet(k, v.filterIsInstance<String>().toSet())
            } }
            rollback.commit()
            copiedAvatarFile?.delete()
            return false
        }
        return true
    }
    fun deleteLocalIdentity(context: Context, identity: String, avatarUri: String?): Boolean {
        val target = forIdentity(context, identity)
        var avatarDeleted = true
        runCatching {
            val parsed = android.net.Uri.parse(avatarUri.orEmpty())
            if (parsed.scheme == "file") {
                val avatar = java.io.File(parsed.path ?: "").canonicalFile
                val root = context.filesDir.canonicalFile
                if (avatar.parentFile == root && avatar.name.startsWith("royal_avatar_")) avatarDeleted = !avatar.exists() || avatar.delete()
            }
        }
        val cleared = target.edit().clear().commit()
        val settings = context.getSharedPreferences(SETTINGS, Context.MODE_PRIVATE)
        if (settings.getString("ACTIVE_SAVE_IDENTITY", null) == identity) settings.edit().remove("ACTIVE_SAVE_IDENTITY").commit()
        if (settings.getString("LEGACY_SAVE_OWNER", null) == identity) {
            context.getSharedPreferences(LEGACY, Context.MODE_PRIVATE).edit().clear().commit()
            settings.edit().remove("LEGACY_SAVE_OWNER").commit()
        }
        return cleared && avatarDeleted
    }
    fun migrateLegacyOnce(context: Context, identity: String) {
        val target = forIdentity(context, identity)
        if (target.contains("SAVE_MIGRATED")) return
        val old = context.getSharedPreferences(LEGACY, Context.MODE_PRIVATE)
        val settings = context.getSharedPreferences(SETTINGS, Context.MODE_PRIVATE)
        val claimed = settings.getString("LEGACY_SAVE_OWNER", null)
        if (claimed == null && old.all.isNotEmpty()) {
            val e = target.edit()
            old.all.forEach { (k, v) -> when (v) {
                is String -> e.putString(k, v); is Int -> e.putInt(k, v); is Long -> e.putLong(k, v)
                is Boolean -> e.putBoolean(k, v); is Float -> e.putFloat(k, v); is Set<*> -> e.putStringSet(k, v.filterIsInstance<String>().toSet())
            } }
            if (e.putBoolean("SAVE_MIGRATED", true).commit()) settings.edit().putString("LEGACY_SAVE_OWNER", identity).commit()
        } else target.edit().putBoolean("SAVE_MIGRATED", true).commit()
    }
}
