package com.zeekoltd.breakthethrones

import kotlin.math.floor
import kotlin.math.abs

/** Immutable spatial index for the shared renderer. Coordinates are display anchors, never action parameters. */
internal class WorldSiteIndex(val sites:List<WorldMapSite>) {
    private fun cell(v:Float)=floor(v/32f).toInt()
    private val buckets=sites.groupBy{cell(it.visualPoint.x) to cell(it.visualPoint.y)}
    private val canonical=sites.associateBy{it.x to it.y}
    private val ids=sites.associateBy{it.id}
    fun at(x:Int,y:Int)=canonical[x to y]
    fun byId(id:String)=ids[id]
    fun visible(left:Float,top:Float,right:Float,bottom:Float):List<WorldMapSite> {
        if(!listOf(left,top,right,bottom).all{it.isFinite()}||left>right||top>bottom)return emptyList()
        if(right<0f||bottom<0f||left>999f||top>999f)return emptyList()
        val result=ArrayList<WorldMapSite>()
        for(y in cell(top.coerceAtLeast(0f))..cell(bottom.coerceAtMost(999f)))
            for(x in cell(left.coerceAtLeast(0f))..cell(right.coerceAtMost(999f)))
                for(site in buckets[x to y].orEmpty())if(site.visualPoint.x in left..right&&site.visualPoint.y in top..bottom)result.add(site)
        return result
    }
}

/** Keep approved nearby anchors, then lay out the remaining canonical atlas without moving them.
 * Spatial buckets make this bounded even for the full realm. This remains preview-only compensation. */
internal fun fullPreviewAtlas(home:WorldPoint,nearby:List<WorldMapSite>,catalog:List<WorldMapSite>):WorldSiteIndex {
    val placed=layoutLegacyWorldSites(home,nearby).toMutableList()
    val ids=placed.map{it.id}.toHashSet()
    val occupied=HashMap<Pair<Int,Int>,MutableList<WorldPoint>>()
    fun cell(v:Float)=floor(v/16f).toInt()
    fun insert(p:WorldPoint){occupied.getOrPut(cell(p.x) to cell(p.y)){mutableListOf()}.add(p)}
    placed.forEach{insert(it.visualPoint)}
    fun fits(p:WorldPoint):Boolean {
        if(p.x !in 2.5f..996.5f||p.y !in 6.5f..996.5f)return false
        if(abs(p.x-home.x)<7.2f&&abs(p.y-home.y)<14.4f)return false
        for(y in cell(p.y)-1..cell(p.y)+1)for(x in cell(p.x)-1..cell(p.x)+1)
            if(occupied[x to y].orEmpty().any{abs(it.x-p.x)<7f&&abs(it.y-p.y)<10f})return false
        return true
    }
    val offsets=(-22..22).flatMap{dy->(-22..22).map{dx->WorldPoint(dx.toFloat(),dy.toFloat())}}.sortedWith(compareBy<WorldPoint>{it.x*it.x+it.y*it.y}.thenBy{it.y}.thenBy{it.x})
    for(s in catalog.sortedBy{it.id}) {
        if(!ids.add(s.id))continue
        val salt=s.id.hashCode();val sx=s.x/32*32;val sy=s.y/32*32
        val preferred=WorldPoint((sx+5+worldSeed(s.x,s.y,salt)%23).toFloat().coerceIn(2.5f,996.5f),(sy+7+worldSeed(s.y,s.x,salt xor 71)%19).toFloat().coerceIn(6.5f,996.5f))
        val point=offsets.asSequence().map{WorldPoint(preferred.x+it.x,preferred.y+it.y)}.firstOrNull(::fits)
            ?: offsets.asSequence().map{WorldPoint(s.x+it.x,s.y+it.y)}.firstOrNull(::fits)
            ?: WorldPoint(s.x.toFloat(),s.y.toFloat())
        insert(point);placed.add(s.copy(visualPoint=point))
    }
    return WorldSiteIndex(placed.toList())
}
internal fun parseWorldCoordinate(text:String):Int? = text.trim().map { ch ->
    when(ch){in '٠'..'٩' -> '0'+(ch-'٠');in '۰'..'۹' -> '0'+(ch-'۰');else->ch}
}.joinToString("").takeIf{it.length in 1..3&&it.all{ch->ch in '0'..'9'}}?.toIntOrNull()?.takeIf{it in 0..999}

/** Focus the camera on the same visual position used by the scene, not the target's center. */
internal fun worldCaravanFocus(home:WorldPoint,target:WorldPoint,timeline:CaravanTimeline,now:Long,angled:Boolean=false):WorldPoint {
    val projection=WorldProjection(480,800,WorldCameraPose(home.x,home.y,1f),angled)
    val origin=projection.screen(home.x,home.y)
    val approach=resourceApproach(origin,projection.screen(target.x,target.y),projection.factor)
    val point=caravanScenePose(origin,approach,projection.factor,timeline,timeline.at(now),now).point
    return projection.world(point.x,point.y)
}
