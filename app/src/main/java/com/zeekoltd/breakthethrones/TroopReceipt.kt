package com.zeekoltd.breakthethrones

/** Immutable receipt validation for an already settled fictional army. */
internal data class TroopReceiptRow(val key:String,val sent:Long,val wounded:Long)
internal fun validTroopReceipt(rows:List<TroopReceiptRow>,count:Long,wounded:Long,status:String):Boolean{
    if(rows.size>30 || count !in 0..10000 || wounded !in 0..count)return false
    val rate=when(status){"VICTORY"->8L;"DEFEAT"->25L;else->0L}
    val seen=mutableSetOf<String>()
    if(rows.any{!seen.add(it.key) || !Regex("(INFANTRY|CAVALRY|ARCHER):([1-9]|10)").matches(it.key) ||
            it.sent !in 1..10000 || it.wounded!=it.sent*rate/100})return false
    return rows.sumOf{it.sent}==count && rows.sumOf{it.wounded}==wounded
}
