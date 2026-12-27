package com.zeekoltd.breakthethrones

/** UI-local quote fence. The server independently enforces revision, receipt and all rules. */
internal class LiveCityCommandPolicy(private val revision: Long) {
    data class Ticket(val generation: Long, val payload: String, val revision: Long)
    private var generation = 0L
    private var selected: Ticket? = null
    private var confirmed: Ticket? = null
    private var confirmedAt = -1L
    private var submitting = false

    fun select(payload: String?): Ticket? {
        if (submitting) return null
        confirmed = null
        generation++
        selected = payload?.let { Ticket(generation, it, revision) }
        return selected
    }
    fun accepts(ticket: Ticket, quotedRevision: Long, visibleRevision: Long, now: Long): Boolean {
        if (submitting || ticket != selected || quotedRevision != revision || visibleRevision != revision || now < 0) return false
        confirmed = ticket
        confirmedAt = now
        return true
    }
    fun isCurrent(ticket: Ticket): Boolean = !submitting && ticket == selected
    fun ready(visibleRevision: Long, now: Long): Boolean =
        !submitting && confirmed != null && confirmed == selected && visibleRevision == revision &&
            LiveReadPolicy.fresh(confirmedAt, now, QUOTE_TTL_MS)
    fun begin(visibleRevision: Long, now: Long): Ticket? {
        if (!ready(visibleRevision, now)) return null
        submitting = true
        return confirmed
    }
    companion object {
        const val DEBOUNCE_MS = 400L
        const val QUOTE_TTL_MS = 30_000L
    }
}


// Only fixed, already displayed non-purchase rewards use one-step claiming.
// Multi-reward plans, purchases and actions that reserve or consume units still use their own paths.
internal object CityRewardCommandPolicy {
    fun supports(type:String):Boolean = type in setOf(
        "CLAIM_GOAL","CLAIM_WEEKLY","CLAIM_DAILY","CLAIM_SUPPLY","CLAIM_MILESTONE","CLAIM_ROYAL_CHAPTER"
    )
}
