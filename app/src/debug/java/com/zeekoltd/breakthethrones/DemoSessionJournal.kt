package com.zeekoltd.breakthethrones

import android.content.Context
import org.json.JSONObject
import java.io.IOException

/** Opt-in, private debug emulator session. Never use with real Firebase accounts.
 * Use one client per slot; persistence is synchronous and precedes network mutation.
 */
class DemoSessionJournal(context: Context, private val slot: String) {
    companion object {
        private val ownershipLock = Any()
        private val owners = mutableMapOf<String, Any>()
    }
    // Activity recreation / navigation may overlap. One session can own the journal at a time.
    fun acquire(owner: Any) {
        synchronized(ownershipLock) {
            val current = owners[slot]
            if (current != null && current !== owner) throw IOException("CITY_SESSION_BUSY")
            owners[slot] = owner
        }
    }
    fun assertOwner(owner: Any) {
        synchronized(ownershipLock) {
            if (owners[slot] !== owner) throw IOException("CITY_SESSION_NOT_OWNED")
        }
    }
    fun release(owner: Any) {
        synchronized(ownershipLock) {
            if (owners[slot] === owner) owners.remove(slot)
            Unit
        }
    }
    init { require(slot.matches(Regex("[A-Za-z0-9_-]{1,40}"))) }
    private val prefs = context.applicationContext.getSharedPreferences("btt_demo_session_$slot", Context.MODE_PRIVATE)
    @Synchronized fun read(): JSONObject? = prefs.getString("record", null)?.let { JSONObject(it) }
    @Synchronized fun write(record: JSONObject) {
        if (!prefs.edit().putString("record", record.toString()).commit()) throw IOException("DEMO_JOURNAL_WRITE_FAILED")
    }
    // Explicit cleanup for isolated test accounts only. Never auto-reset on auth or transport failure.
    @Synchronized fun clearForTest() {
        if (!prefs.edit().remove("record").commit()) throw IOException("DEMO_JOURNAL_WRITE_FAILED")
    }
}
