package com.zeekoltd.breakthethrones

import kotlin.math.floor

/** World coordinates are canonical 0..999, independently of the camera and server pages. */
internal data class WorldSectorKey(val cx:Int,val cy:Int)
internal fun worldViewportSectors(width:Int,height:Int,pose:WorldCameraPose,limit:Int=12,angled:Boolean=false):List<WorldSectorKey> {
    require(limit in 1..13)
    if(width<=0||height<=0||!pose.x.isFinite()||!pose.y.isFinite()||!pose.zoom.isFinite()||pose.zoom<=0f)return emptyList()
    val projection=WorldProjection(width,height,pose,angled)
    val extent=projection.worldBounds()
    fun sector(v:Float)=floor((v.coerceIn(0f,999f)+.5f)/32f).toInt().coerceIn(0,31)
    val keys=(sector(extent.minY-5f)..sector(extent.maxY+5f)).flatMap{y->(sector(extent.minX-5f)..sector(extent.maxX+5f)).map{x->WorldSectorKey(x,y)}}
    // Separating axes: the inverse world AABB above plus the two screen axes.
    // An angled sector in a viewport corner is skipped if its diamond misses the screen.
    val visible=keys.filter{key->
        val l=key.cx*32f-5.5f;val r=minOf(999f,key.cx*32f+31f)+5.5f
        val t=key.cy*32f-5.5f;val b=minOf(999f,key.cy*32f+31f)+5.5f
        val corners=listOf(projection.screen(l,t),projection.screen(r,t),projection.screen(r,b),projection.screen(l,b))
        corners.maxOf{it.x}>=0f&&corners.minOf{it.x}<=width&&corners.maxOf{it.y}>=0f&&corners.minOf{it.y}<=height
    }
    return visible.sortedWith(compareBy<WorldSectorKey>{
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
    fun expire(key:WorldSectorKey,now:Long){entries[key]?.let{entries[key]=Entry(it.value,now-ttlMs)}}
    fun put(key:WorldSectorKey,value:T,now:Long){
        entries[key]=Entry(value,now)
        while(entries.size>capacity)entries.remove(entries.keys.first())
    }
    fun age(key:WorldSectorKey,now:Long):Long? = entries[key]?.let{if(now>=it.at)now-it.at else null}
    fun get(key:WorldSectorKey,now:Long):T? {
        val e=entries[key]?:return null
        if(now<e.at||now-e.at>=ttlMs)return null
        return e.value
    }
    // A previously confirmed view may be displayed with a visible stale indicator. It is never
    // considered fresh by get() and cannot authorize a command.
    fun lastConfirmed(keys:List<WorldSectorKey>)=keys.mapNotNull{entries[it]?.value}
}


/** Foreground-only read budget: missing pages first, traffic near camera, fair refresh of others.
 * A transient failure cannot block a sector permanently; all timing is monotonic.
 */
internal class WorldViewportReads {
    private val retryAfter=mutableMapOf<WorldSectorKey,Long>()
    private val failures=mutableMapOf<WorldSectorKey,Int>()
    private var lastRequest:Long?=null
    fun reset(){retryAfter.clear();failures.clear()}
    fun degraded(keys:List<WorldSectorKey>)=keys.any{it in failures}
    fun canStart(now:Long)=lastRequest?.let{now-it>=4000L} ?: true
    fun canStartEvent(now:Long)=lastRequest?.let{now-it>=750L} ?: true
    fun allowed(key:WorldSectorKey,now:Long)=now>=(retryAfter[key]?:0L)
    fun next(keys:List<WorldSectorKey>,now:Long,age:(WorldSectorKey)->Long?):WorldSectorKey? {
        retryAfter.keys.retainAll(keys.toSet());failures.keys.retainAll(keys.toSet())
        if(!canStart(now))return null
        val eligible=keys.filter{now>=(retryAfter[it]?:0L)}
        // A failed missing page backs off while other visible sectors are serviced.
        return eligible.firstOrNull{age(it)==null}
            ?:eligible.filter{val limit=if(it==keys.firstOrNull())30_000L else 60_000L;(age(it)?:0L)>=limit}
                .maxByOrNull{(age(it)?:0L)-(if(it==keys.firstOrNull())30_000L else 60_000L)}
    }
    /** Missing sectors are coalesced into at most three per network request.
     * Refresh only one already-known sector to avoid increasing steady-state reads. */
    fun batch(keys:List<WorldSectorKey>,now:Long,age:(WorldSectorKey)->Long?):List<WorldSectorKey> {
        val first=next(keys,now,age) ?: return emptyList()
        if(age(first)!=null)return listOf(first)
        return (listOf(first)+keys.filter{it!=first&&allowed(it,now)&&age(it)==null}).distinct().take(3)
    }
    fun start(now:Long){lastRequest=now}
    fun finish(key:WorldSectorKey,now:Long,success:Boolean){
        if(success){retryAfter.remove(key);failures.remove(key);return}
        val count=((failures[key]?:0)+1).coerceAtMost(4)
        failures[key]=count;retryAfter[key]=now+(5_000L shl (count-1))
    }
}


/** Display only: canonical castle coordinates from loaded sector pages, never a player identity
 * or a claim that a cell is still occupied. Home is rendered separately by WorldSceneView. */
internal fun visibleWorldCastles(sites:List<WorldMapSite>,home:WorldPoint):List<WorldMapSite> =
    sites.asSequence().filter{it.resource=="castle" && it.x in 0..999 && it.y in 0..999 &&
        (it.x.toFloat()!=home.x || it.y.toFloat()!=home.y)}
        .distinctBy{it.x to it.y}
        .sortedWith(compareBy<WorldMapSite>{it.y}.thenBy{it.x}).toList()


// Prefer discovery of unseen tiles while sharing the existing foreground request budget.
internal fun prioritizeWorldRead(full:WorldSectorKey?,traffic:WorldSectorKey?,missing:(WorldSectorKey)->Boolean):WorldSectorKey? =
    full?.takeIf(missing) ?: traffic ?: full

/** A public same-kingdom directory supplements sector details without waiting for
 * every sector. Sector data wins on appearance; no public coordinate authorizes a command. */
internal fun mergeKingdomMapSites(detailed:List<WorldMapSite>,castles:List<WorldMapSite>,home:WorldPoint):List<WorldMapSite> {
    val valid=visibleWorldCastles(castles,home)
    return (detailed+valid).filter{it.x in 0..999&&it.y in 0..999&&
        (it.resource!="castle"||it.x.toFloat()!=home.x||it.y.toFloat()!=home.y)}
        .distinctBy{it.x to it.y}
}

/** Public display data must belong to the exact authoritative session snapshot.
 * Revision/home changes require a normal command-lane reconciliation, never a display merge. */
internal data class WorldDisplayScope(val realm:String,val home:WorldPoint,val revision:Long) {
    init {
        require(Regex("demo-realm-[1-9][0-9]?").matches(realm) && realm.substringAfterLast('-').toInt() in 1..32)
        require(revision>=0 && home.x in 0f..999f && home.y in 0f..999f &&
            home.x==home.x.toInt().toFloat() && home.y==home.y.toInt().toFloat())
    }
}
internal fun acceptWorldDisplay(expected:WorldDisplayScope,actual:WorldDisplayScope,requested:List<WorldSectorKey>,
                                returned:List<WorldSectorKey>):Boolean =
    expected==actual && requested.isNotEmpty() && requested.size<=3 && requested.distinct()==requested &&
        returned==requested


// Keep the visible sectors first; fill the existing bounded cache with nearby pages.
internal fun prefetchWorldSectors(keys:List<WorldSectorKey>,pose:WorldCameraPose):List<WorldSectorKey>{
    val cx=(pose.x+.5f).toInt().coerceIn(0,999)/32
    val cy=(pose.y+.5f).toInt().coerceIn(0,999)/32
    val adjacent=(-1..1).flatMap{dy->(-1..1).map{dx->WorldSectorKey(cx+dx,cy+dy)}}
        .filter{it.cx in 0..31&&it.cy in 0..31}
        .sortedWith(compareBy<WorldSectorKey>{kotlin.math.abs(it.cx-cx)+kotlin.math.abs(it.cy-cy)}.thenBy{it.cy}.thenBy{it.cx})
    return (keys+adjacent).distinct().take(16)
}
