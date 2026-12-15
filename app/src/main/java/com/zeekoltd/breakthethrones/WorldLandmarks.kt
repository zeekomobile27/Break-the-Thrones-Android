package com.zeekoltd.breakthethrones

import kotlin.math.abs

/** Local atlas display coordinates only; never sent as action parameters or persisted as world truth. */
internal enum class LandmarkStatus { LOCKED, OPEN, ACTIVE, COMPLETE }
internal data class WorldLandmark(val id:String,val point:WorldPoint,val name:String,val art:Int,val status:LandmarkStatus,val statusLabel:String,val endsAt:Long=0L,val awaitingLabel:String=statusLabel,val startsAt:Long=-1L)
internal data class LandmarkMarker(val landmark:WorldLandmark,val box:WorldSpriteRect,val anchor:WorldPoint)
private val landmarkOffsets=linkedMapOf(
    "MOON_GARDEN" to WorldPoint(-18f,-24f), "CRYSTAL_CAVE" to WorldPoint(19f,23f),
    "PHOENIX_LIBRARY" to WorldPoint(30f,-33f), "DRAGON_SANCTUARY" to WorldPoint(-36f,34f),
    "STAR_TEMPLE" to WorldPoint(-48f,-49f), "CROWN_ARCHIVE" to WorldPoint(50f,48f),
    "CELESTIAL_GATE" to WorldPoint(62f,-60f), "ETERNAL_ATLAS" to WorldPoint(-64f,61f))
/** Fixed assignment order, independent of status, filter, catalogue ordering and camera. */
internal fun landmarkAnchors(home:WorldPoint,index:WorldSiteIndex):Map<String,WorldPoint> {
    val result=linkedMapOf<String,WorldPoint>()
    val offsets=(-24..24 step 2).flatMap{y->(-24..24 step 2).map{x->WorldPoint(x.toFloat(),y.toFloat())}}
        .sortedWith(compareBy<WorldPoint>{it.x*it.x+it.y*it.y}.thenBy{it.y}.thenBy{it.x})
    for((id,offset) in landmarkOffsets){
        val preferred=WorldPoint((home.x+offset.x).coerceIn(12f,987f),(home.y+offset.y).coerceIn(18f,987f))
        val point=offsets.asSequence().map{WorldPoint(preferred.x+it.x,preferred.y+it.y)}.firstOrNull{p->
            p.x in 12f..987f&&p.y in 18f..987f&&
            (abs(p.x-home.x)>=13f||abs(p.y-home.y)>=20f)&&
            result.values.none{abs(p.x-it.x)<14f&&abs(p.y-it.y)<22f}&&
            index.visible(p.x-6f,p.y-9f,p.x+6f,p.y+9f).isEmpty()
        } ?: continue
        result[id]=point
    }
    return result
}
/** Screen-space badges are an explicit map overlay, not world sprites. Shared bounds for draw/tap. */
internal fun landmarkMarkers(projection:WorldProjection,landmarks:List<WorldLandmark>,density:Float,focusedId:String?=null):List<LandmarkMarker> {
    val d=density.coerceAtLeast(.5f);val w=projection.width.toFloat();val h=projection.height.toFloat()
    if(w<100*d||h<120*d)return emptyList()
    val size=(projection.factor*8f).coerceIn(48*d,72*d)
    val markers=mutableListOf<LandmarkMarker>()
    // Active landmarks receive priority if labels would collide at the farthest zoom.
    val ordered=orderedLandmarks(landmarks,focusedId)
    for(site in ordered){
        val p=projection.screen(site.point.x,site.point.y)
        val box=WorldSpriteRect(p.x-size/2,p.y-size-9*d,p.x+size/2,p.y-9*d)
        val reserved=WorldSpriteRect(box.left-4*d,box.top-4*d,box.right+4*d,p.y+4*d)
        if(reserved.left<4*d||reserved.right>w-4*d||reserved.top<46*d||reserved.bottom>h-38*d)continue
        if(markers.any{overlaps(reserved,WorldSpriteRect(it.box.left-4*d,it.box.top-4*d,it.box.right+4*d,it.anchor.y+4*d))})continue
        markers.add(LandmarkMarker(site,box,p))
    }
    return markers
}
internal fun landmarkHit(markers:List<LandmarkMarker>,x:Float,y:Float):WorldLandmark? = markers.lastOrNull{it.box.contains(x,y)}?.landmark
internal fun landmarkRemaining(end:Long,now:Long):Long = if(end<=now)0L else end-now

/** The chosen landmark must remain visible even when higher-status neighbors overlap it. */
internal fun orderedLandmarks(items:List<WorldLandmark>,focusedId:String?=null):List<WorldLandmark> = items.distinctBy{it.id}.sortedWith(
    compareBy<WorldLandmark>{if(it.id==focusedId) -1 else when(it.status){LandmarkStatus.ACTIVE->0;LandmarkStatus.OPEN->1;LandmarkStatus.COMPLETE->2;LandmarkStatus.LOCKED->3}}.thenBy{it.id})
internal fun landmarkStatusText(item:WorldLandmark,now:Long,format:(Long)->String):String =
    if(item.status!=LandmarkStatus.ACTIVE || item.endsAt<=0L)item.statusLabel
    else if(now>=item.endsAt)item.awaitingLabel else format(landmarkRemaining(item.endsAt,now))
internal fun landmarkRefreshDelay(items:List<LandmarkMarker>,now:Long):Long? = items.asSequence().map{it.landmark}
    .filter{it.status==LandmarkStatus.ACTIVE&&it.endsAt>now}.map{landmarkRemaining(it.endsAt,now).coerceIn(1L,1000L)}.minOrNull()

/** World-space scale and ground anchor match the 35.45 degree authored camera.
 * Transparent padding is intentional; one rectangle drives drawing and alpha hit testing. */
internal const val LANDMARK_WORLD_WIDTH=10f
internal const val LANDMARK_GROUND_ANCHOR=.72f
internal data class LandmarkStructure(val landmark:WorldLandmark,val anchor:WorldPoint,val box:WorldSpriteRect)
internal data class LandmarkPlate(val structure:LandmarkStructure,val box:WorldSpriteRect)
internal fun landmarkStructures(projection:WorldProjection,items:List<WorldLandmark>):List<LandmarkStructure> =
    items.distinctBy{it.id}.map{item->
        val p=projection.screen(item.point.x,item.point.y)
        LandmarkStructure(item,p,worldSpriteRect(p,projection.factor,LANDMARK_WORLD_WIDTH,1f,LANDMARK_GROUND_ANCHOR))
    }.filter{it.box.right>=0f&&it.box.left<=projection.width&&it.box.bottom>=0f&&it.box.top<=projection.height}
    .sortedWith(compareBy<LandmarkStructure>{it.anchor.y}.thenBy{it.landmark.id})
internal fun landmarkPlates(projection:WorldProjection,structures:List<LandmarkStructure>,density:Float,focusedId:String?,showAll:Boolean):List<LandmarkPlate>{
    val d=density.coerceAtLeast(.5f);val w=projection.width.toFloat();val h=projection.height.toFloat()
    if(w<116*d||h<130*d)return emptyList()
    val byId=structures.associateBy{it.landmark.id};val result=mutableListOf<LandmarkPlate>()
    for(item in orderedLandmarks(structures.map{it.landmark},focusedId)){
        if(!showAll&&item.status!=LandmarkStatus.ACTIVE&&item.id!=focusedId)continue
        val s=byId[item.id] ?: continue
        val half=54*d;val bottom=s.box.bottom+4*d
        val x=s.anchor.x.coerceIn(half+4*d,w-half-4*d)
        // A clipped building may still be visible, but never attach a floating label to an offscreen anchor.
        if(s.anchor.x !in 0f..w||bottom<40*d||bottom+33*d>h-27*d)continue
        val b=WorldSpriteRect(x-half,bottom,x+half,bottom+33*d)
        if(result.any{overlaps(b,it.box)})continue
        if(structures.any{other->other.landmark.id!=item.id&&overlaps(b,other.box)})continue
        result.add(LandmarkPlate(s,b))
    }
    return result
}
internal fun landmarkPlateHit(plates:List<LandmarkPlate>,x:Float,y:Float):WorldLandmark?=plates.lastOrNull{it.box.contains(x,y)}?.structure?.landmark
internal fun landmarkProgress(item:WorldLandmark,now:Long):Float? {
    if(item.status==LandmarkStatus.COMPLETE)return 1f
    if(item.status!=LandmarkStatus.ACTIVE||item.startsAt<0L||item.endsAt<=item.startsAt)return null
    return ((now.coerceIn(item.startsAt,item.endsAt)-item.startsAt).toDouble()/(item.endsAt-item.startsAt)).toFloat()
}
/** Refresh only visible active structures; expiry never changes authoritative status. */
internal fun landmarkStructureDelay(items:List<LandmarkStructure>,now:Long):Long?=items.asSequence().map{it.landmark}
    .filter{it.status==LandmarkStatus.ACTIVE&&it.endsAt>now}.map{landmarkRemaining(it.endsAt,now).coerceIn(1L,1000L)}.minOrNull()

/** Overview coordinates are view-only. Local mode preserves the same visual positions as the scene. */
internal data class AtlasWindow(val left:Float,val top:Float,val span:Float){
    fun normalized(point:WorldPoint):WorldPoint? {
        if(point.x !in left..left+span||point.y !in top..top+span)return null
        return WorldPoint((point.x-left)/span,(point.y-top)/span)
    }
    fun world(u:Float,v:Float):WorldPoint=WorldPoint(left+u.coerceIn(0f,1f)*span,top+v.coerceIn(0f,1f)*span)
}
internal fun atlasWindow(home:WorldPoint,local:Boolean):AtlasWindow {
    if(!local)return AtlasWindow(0f,0f,999f)
    val span=192f
    return AtlasWindow((home.x-span/2).coerceIn(0f,999f-span),(home.y-span/2).coerceIn(0f,999f-span),span)
}
