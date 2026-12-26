package com.zeekoltd.breakthethrones

/** Monotonic, bounded display/session metadata reuse. Never authorizes an action. */
internal object LiveReadPolicy {
    fun fresh(received: Long, now: Long, ttl: Long): Boolean =
        received >= 0 && now >= received && ttl > 0 && now - received < ttl
}
