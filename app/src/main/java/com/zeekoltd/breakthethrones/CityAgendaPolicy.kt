package com.zeekoltd.breakthethrones

internal object CityAgendaPolicy {
    const val SHARED_IDLE_MS=45_000L
    const val RETRY_GAP_MS=5_000L
    /** Local monotonic clock schedules reads only; authoritative timestamps determine outcomes. */
    fun shouldSync(elapsed:Long,scheduled:Long,lastAttempt:Long,due:Boolean,resumed:Boolean):Boolean {
        require(elapsed>=0L && scheduled>=0L)
        if(lastAttempt>=0L && elapsed-lastAttempt<RETRY_GAP_MS)return false
        return due || resumed || elapsed>=scheduled
    }
}
internal data class KingdomFocus(val realm:String,val x:Int,val y:Int) {
    init{
        require(Regex("demo-realm-[1-9][0-9]?").matches(realm) && realm.substringAfterLast("-").toInt() in 1..32)
        require(x in 0..999 && y in 0..999)
    }
    fun matches(currentRealm:String?)=realm==currentRealm
}
