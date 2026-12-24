package com.zeekoltd.breakthethrones

/** A reminder observes a deadline, not a completion or entitlement. No wall-clock time is used. */
internal object OperationReminderPolicy {
    private const val MAX_SAFE = 9_007_199_254_740_991L
    const val MAX_SNAPSHOT_AGE_MS = 120_000L
    const val MAX_LATE_MS = 86_400_000L
    enum class Group { WORK, ARMY, CARAVAN, PROTECTION }
    data class Candidate(val group: Group, val deadlineMs: Long)
    data class Plan(val deadlineMs: Long, val elapsedAtMs: Long, val groups: Set<Group>)

    fun plan(serverMs: Long, receivedElapsedMs: Long, nowElapsedMs: Long, candidates: List<Candidate>): Plan? {
        if (serverMs !in 0..MAX_SAFE || receivedElapsedMs < 0 || nowElapsedMs < receivedElapsedMs ||
            nowElapsedMs - receivedElapsedMs > MAX_SNAPSHOT_AGE_MS || candidates.size > 128) return null
        if (candidates.any { it.deadlineMs !in 0..MAX_SAFE }) return null
        val age = nowElapsedMs - receivedElapsedMs
        val nearest = candidates.filter { it.deadlineMs - serverMs > age }.minOfOrNull { it.deadlineMs } ?: return null
        val offset = nearest - serverMs
        if (receivedElapsedMs > Long.MAX_VALUE - offset) return null
        return Plan(nearest, receivedElapsedMs + offset, candidates.filter { it.deadlineMs == nearest }.map { it.group }.toSet())
    }

    fun matches(activeSession: String?, storedSession: String?, storedToken: String?, deliveredToken: String?): Boolean =
        !activeSession.isNullOrBlank() && activeSession == storedSession &&
            !storedToken.isNullOrBlank() && storedToken == deliveredToken

    fun deliverable(scheduledElapsedMs: Long, nowElapsedMs: Long): Boolean =
        scheduledElapsedMs > 0 && nowElapsedMs >= scheduledElapsedMs && nowElapsedMs - scheduledElapsedMs <= MAX_LATE_MS
}
