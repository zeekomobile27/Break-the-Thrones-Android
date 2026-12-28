package com.zeekoltd.breakthethrones

/** Process-only display state. No disk saves, writes, or local game calculations.
 * All publications come from the authenticated LIVE gateway, never the UI. */
internal object LiveGameMemory {
    internal class Scope(val uid: String)
    internal data class Display(val scope: Scope, val snapshot: StrategySnapshot?, val pending: Boolean)
    @Volatile private var current: Display? = null

    @Synchronized fun begin(uid: String): Scope =
        Scope(uid).also { current = Display(it, null, true) }
    @Synchronized fun clear() { current = null }
    @Synchronized fun publish(scope: Scope, snapshot: StrategySnapshot) {
        val old = current ?: return
        if (old.scope !== scope || snapshot.revision < (old.snapshot?.revision ?: -1L)) return
        current = old.copy(snapshot = snapshot)
    }
    @Synchronized fun pending(scope: Scope, value: Boolean) {
        val old = current ?: return
        if (old.scope === scope) current = old.copy(pending = value)
    }
    @Synchronized fun invalidateSnapshot(scope: Scope) {
        val old = current ?: return
        if (old.scope === scope) current = old.copy(snapshot = null, pending = true)
    }
    fun read(uid: String?): Display? = current?.takeIf { uid != null && it.scope.uid == uid }
}
