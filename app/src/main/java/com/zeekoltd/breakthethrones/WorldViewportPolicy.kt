package com.zeekoltd.breakthethrones

import kotlin.math.floor

/** World coordinates are canonical 0..999, independently of the camera and server pages. */
internal data class WorldSectorKey(val cx:Int,val cy:Int)
internal fun worldViewportSectors(width:Int,height:Int,pose:WorldCameraPose,limit:Int=12):List<WorldSectorKey> {
    require(limit in 1..13)
    if(width<=0||height<=0||!pose.x.isFinite()||!pose.y.isFinite()||!pose.zoom.isFinite()||pose.zoom<=0f)return emptyList()
    val p=WorldProjection(width,height,pose)
    val a=p.world(0f,0f);val b=p.world(width.toFloat(),height.toFloat())
    fun sector(v:Float)=floor((v.coerceIn(0f,999f)+.5f)/32f).toInt().coerceIn(0,31)
    val keys=(sector(a.y-5f)..sector(b.y+5f)).flatMap{y->(sector(a.x-5f)..sector(b.x+5f)).map{x->WorldSectorKey(x,y)}}
    return keys.sortedWith(compareBy<WorldSectorKey>{
        val dx=it.cx*32+15.5f-pose.x;val dy=it.cy*32+15.5f-pose.y
        dx*dx+dy*dy
    }.thenBy{it.cy}.thenBy{it.cx}).take(limit)
}

/** Bounded, session-only display cache. It cannot approve commands or modify player data. */
internal class WorldViewportCache<T>(private val capacity:Int=16, private val ttlMs:Long=90_000L) {
    private data class Entry<T>(val value:T,val at:Long)
    private val entries=LinkedHashMap<WorldSectorKey,Entry<T>>(16,.75f,true)
    init { require(capacity in 1..32 && ttlMs>0) }
    fun clear()=entries.clear()
    fun put(key:WorldSectorKey,value:T,now:Long){
        entries[key]=Entry(value,now)
        while(entries.size>capacity)entries.remove(entries.keys.first())
    }
    fun get(key:WorldSectorKey,now:Long):T? {
        val e=entries[key]?:return null
        if(now<e.at||now-e.at>=ttlMs)return null
        return e.value
    }
    // A previously confirmed view may be displayed with a visible stale indicator. It is never
    // considered fresh by get() and cannot authorize a command.
    fun lastConfirmed(keys:List<WorldSectorKey>)=keys.mapNotNull{entries[it]?.value}
}
