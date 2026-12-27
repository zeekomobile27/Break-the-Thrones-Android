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

/** These character actions have fixed terms displayed in the confirmed hero/gear dossier.
 * Never route purchases, transfers of city resources or a military plan through this path. */
internal object CharacterCommandPolicy {
    fun supports(type:String):Boolean = type in setOf(
        "HERO_XP","RECRUIT_HERO","UPGRADE_HERO","STAR_HERO","HERO_SKILL","EQUIP_HERO",
        "CLAIM_HERO_HONOR","CRAFT_WEAPON","UPGRADE_WEAPON","REFINE_WEAPON","ASSIGN_WEAPON",
        "XP_BOOK","COMMANDER_SKILL"
    )
    fun direct(ruleset:String,type:String,termsKnown:Boolean):Boolean =
        ruleset==CityWorkMath.RULESET && supports(type) && termsKnown
}

internal data class CharacterCombatStats(val health:Long,val attack:Long,val defense:Long)
internal object EquipmentDisplayMath {
    /** Display-only delta: the server owns character stats and the actual gear transfer. */
    fun rating(level:Int,refine:Int):Int? =
        if(level in 1..100 && refine in 0..10)level+refine*5 else null

    fun afterAssignment(stats:CharacterCombatStats,oldRating:Int,newRating:Int):CharacterCombatStats? {
        if(oldRating !in 0..150||newRating !in 0..150)return null
        val base=CharacterCombatStats(stats.health-oldRating*12L,stats.attack-oldRating*3L,stats.defense-oldRating*2L)
        if(base.health !in 1..1_000_000L||base.attack !in 1..1_000_000L||base.defense !in 1..1_000_000L)return null
        return CharacterCombatStats(base.health+newRating*12L,base.attack+newRating*3L,base.defense+newRating*2L)
    }

    fun skillIncrease(total:Int):Int? = if(total in 0..100)minOf(100,total+1) else null
}
