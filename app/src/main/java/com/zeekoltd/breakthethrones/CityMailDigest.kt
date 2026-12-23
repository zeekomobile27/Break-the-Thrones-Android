package com.zeekoltd.breakthethrones

/** A compact read-only view of the retained server inbox. Never a reward source. */
internal data class CityMailDigest(
    val realm: String, val playerRevision: Long, val mailboxRevision: Long,
    val unread: Int, val archived: Int, val retained: Int, val receivedAt: Long
) {
    fun validFor(realm: String?, revision: Long, elapsed: Long): Boolean =
        this.realm == realm && playerRevision == revision && elapsed >= receivedAt &&
            elapsed - receivedAt < MAX_AGE_MS

    companion object {
        const val MIN_READ_GAP_MS = 30_000L
        const val MAX_AGE_MS = 90_000L
        fun shouldRead(elapsed: Long, lastAttempt: Long): Boolean =
            lastAttempt < 0L || elapsed - lastAttempt >= MIN_READ_GAP_MS

        fun parse(raw: Map<String, Any?>, realm: String, revision: Long, serverMs: Long, elapsed: Long): CityMailDigest {
            fun integer(key: String, max: Long = 9_007_199_254_740_991L): Long {
                val n = raw[key]
                require(n is Number)
                val v = n.toLong()
                require(v in 0..max && n.toDouble() == v.toDouble())
                return v
            }
            require(raw.keys == setOf("realm", "playerRevision", "serverTimeMs", "revision", "unread", "archived", "retained"))
            require(raw["realm"] == realm && integer("playerRevision") == revision)
            require(integer("serverTimeMs") >= serverMs && elapsed >= 0L)
            val unread = integer("unread", 120).toInt()
            val archived = integer("archived", 120).toInt()
            val retained = integer("retained", 120).toInt()
            require(unread + archived <= retained)
            return CityMailDigest(realm, revision, integer("revision"), unread, archived, retained, elapsed)
        }
    }
}
