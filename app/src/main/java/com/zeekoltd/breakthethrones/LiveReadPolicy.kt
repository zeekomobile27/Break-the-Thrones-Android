package com.zeekoltd.breakthethrones

/** Monotonic, bounded display/session metadata reuse. Never authorizes an action. */
internal object LiveReadPolicy {
    fun fresh(received: Long, now: Long, ttl: Long): Boolean =
        received >= 0 && now >= received && ttl > 0 && now - received < ttl
}

/** These public tile choices already carry server-calculated cost, troops and target
 * token. This policy never authorizes a write: the server repeats all checks. */
internal object WorldTileDispatchPolicy {
    fun supports(type:String):Boolean = type in setOf(
        "START_CITY_MARCH","SEND_REINFORCEMENT","STATION_REINFORCEMENT","OPEN_RALLY"
    )
    fun fresh(revision:Long,currentRevision:Long?,realm:String,currentRealm:String?,
              quotedAt:Long,serverNow:Long,blocked:Boolean):Boolean =
        !blocked && revision>=0L && currentRevision==revision &&
            realm.isNotBlank() && realm==currentRealm && quotedAt>0L && serverNow>0L &&
            serverNow-quotedAt in -3_000L..30_000L
}

/** Per-session monotonic notification cursor. A returning observer sees only changes
 * after its own cursor, while the maximum revision survives a mail-only event. */
internal class LiveNoticeClock {
    data class Catchup(val sequence:Long,val revision:Long?,val mail:Boolean,val profile:Boolean)
    private var sequence=0L
    private var mailSequence=0L
    private var profileSequence=0L
    private var latestRevision:Long?=null
    fun record(revision:Long?,mail:Boolean,profile:Boolean){
        sequence++
        revision?.let{latestRevision=maxOf(latestRevision?:0L,it)}
        if(mail)mailSequence=sequence
        if(profile)profileSequence=sequence
    }
    fun after(previous:Long):Catchup? =
        if(previous>=sequence)null
        else Catchup(sequence,latestRevision,mailSequence>previous,profileSequence>previous)
}

internal fun worldReconnectDelay(failures:Int):Long =
    (3_000L shl (failures-1).coerceIn(0,4)).coerceAtMost(30_000L)
