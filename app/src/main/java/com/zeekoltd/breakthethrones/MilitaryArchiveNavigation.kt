package com.zeekoltd.breakthethrones

/** Only an explicit matching historical realm makes a coordinate navigable. */
internal fun canLocateMilitaryReport(reportRealm:String?,currentRealm:String?,hasTarget:Boolean):Boolean =
    hasTarget && reportRealm!=null && currentRealm!=null && reportRealm==currentRealm

internal data class ArchivePage(val index:Int,val total:Int,val from:Int,val until:Int)
internal fun archivePage(size:Int,requested:Int,pageSize:Int):ArchivePage {
    require(size>=0 && pageSize>0)
    val total=if(size==0)1 else (size-1)/pageSize+1
    val index=requested.coerceIn(0,total-1)
    val from=index*pageSize
    return ArchivePage(index,total,from,minOf(size,from+minOf(pageSize,size-from)))
}
/** An exact dossier reference overrides status/category filters, including archived mail. */
internal fun militaryMailMatches(reference:String?,selectedReference:String?,militaryOnly:Boolean,status:String,statusFilter:Int,legacyMilitary:Boolean=false):Boolean {
    if(selectedReference!=null)return reference==selectedReference
    if(militaryOnly && reference==null && !legacyMilitary)return false
    return when(statusFilter){1->status=="UNREAD";2->status=="ARCHIVED";else->status!="ARCHIVED"}
}
