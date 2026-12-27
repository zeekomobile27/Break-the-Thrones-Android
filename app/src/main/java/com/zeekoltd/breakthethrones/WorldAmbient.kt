package com.zeekoltd.breakthethrones

import kotlin.math.*

/** Purely decorative, deterministic world-space life. No actions, balances, or persistence. */
internal data class DesertFlock(val x:Int,val y:Int,val anchor:WorldPoint,val phase:Float,val speed:Float,val birds:Int)
internal data class BirdPose(val ground:WorldPoint,val elevation:Float,val heading:Float,val flap:Float,val span:Float)
internal fun desertFlocks(left:Float,top:Float,right:Float,bottom:Float):List<DesertFlock> {
    if(!left.isFinite()||!top.isFinite()||!right.isFinite()||!bottom.isFinite()||left>right||top>bottom||right<0||bottom<0||left>999||top>999)return emptyList()
    val result=ArrayList<DesertFlock>()
    val cell=28f
    fun sector(v:Float)=floor(v.coerceIn(0f,999f)/cell).toInt()
    for(y in sector(top-10f)..sector(bottom+10f))for(x in sector(left-10f)..sector(right+10f)){
        val seed=worldSeed(x,y,522);if(seed%100>=40)continue
        val cx=x*cell+14f;val cy=y*cell+14f
        if(cx !in 10f..989f||cy !in 10f..989f)continue
        result.add(DesertFlock(x,y,WorldPoint(cx,cy),worldSeed(x,y,23)%6283/1000f, .12f+worldSeed(x,y,32)%7/100f,2+seed%2))
    }
    return result
}
internal fun birdPose(flock:DesertFlock,index:Int,nowMs:Long):BirdPose {
    // Modulo complete periods keeps precision stable and motion continuous for long-running servers.
    val period=(2.0*PI/flock.speed*1000).roundToLong().coerceAtLeast(1L)
    val t=(Math.floorMod(nowMs,period).toDouble()/period*2.0*PI+flock.phase-index*.27).toFloat()
    val x=flock.anchor.x+7f*cos(t);val y=flock.anchor.y+5f*sin(t)
    val dx=-7f*sin(t);val dy=5f*cos(t)*WorldSceneScale.GROUND_Y
    val altitude=3.2f+index*.36f+.18f*sin(t*2f)
    val wing=sin((Math.floorMod(nowMs,680L)/680f*2f*PI).toFloat()+index*1.4f)
    return BirdPose(WorldPoint(x,y),altitude,atan2(dy,dx),wing,.65f+index*.08f)
}
internal data class DustPose(val ground:WorldPoint,val size:Float,val opacity:Int)
/** Dust behind a moving cart only. Spawn positions sample its actual past path, not camera pixels. */
internal fun caravanDust(home:WorldPoint,approach:WorldPoint,factor:Float,timeline:CaravanTimeline,now:Long):List<DustPose> {
    if(factor<=0f||!factor.isFinite())return emptyList()
    val current=timeline.at(now)
    if(current.phase==CaravanPhase.GATHERING||current.phase==CaravanPhase.COMPLETE)return emptyList()
    val result=ArrayList<DustPose>(5)
    val tick=Math.floorMod(now,160L)
    for(i in 1..5){
        val age=tick+i*160L;val stamp=now-age
        if(stamp<timeline.startsAt)continue
        val previous=timeline.at(stamp)
        if(previous.phase!=current.phase)continue
        val visual=caravanScenePose(home,approach,factor,timeline,previous,stamp)
        val radians=Math.toRadians(visual.motion.heading*15.0)
        val dx=sin(radians).toFloat();val dy=-cos(radians).toFloat()
        val life=(age/1000f).coerceIn(0f,1f)
        val tail=WorldPoint(visual.point.x-dx*factor*1.4f,visual.point.y-dy*factor*1.4f)
        val drift=sin(i*2.4f)*factor*.15f*life
        result.add(DustPose(WorldPoint(tail.x+drift,tail.y),factor*(.23f+.48f*life),((1f-life)*35f).roundToInt()))
    }
    return result
}
/** Finite-duration camera glide, derived from initial velocity, independent of refresh rate. */
internal data class CameraGlide(val start:WorldCameraPose,val velocityX:Float,val velocityY:Float,val startMs:Long) {
    fun at(now:Long,bounds:WorldBounds):WorldCameraPose {
        val t=((now-startMs).coerceIn(0L,DURATION_MS))/1000f
        val distance=(1f-exp(-5.5f*t))/5.5f
        return bounds.clamp(start.copy(x=start.x+velocityX*distance,y=start.y+velocityY*distance))
    }
    fun finished(now:Long)=now-startMs>=DURATION_MS
    companion object { const val DURATION_MS=800L }
}
internal fun cameraGlide(projection:WorldProjection,vx:Float,vy:Float,now:Long):CameraGlide? {
    if(!vx.isFinite()||!vy.isFinite()||hypot(vx,vy)<80f)return null
    val maxSpeed=projection.factor*80f
    val magnitude=hypot(vx,vy);val scale=min(1f,maxSpeed/magnitude)
    val velocity=projection.world(projection.width/2f-vx*scale,projection.height/2f-vy*scale)
    return CameraGlide(projection.pose,velocity.x-projection.pose.x,velocity.y-projection.pose.y,now)
}

/** Keep the vehicle inside a central safe area without a camera snap. */
internal fun followCamera(projection:WorldProjection,target:WorldPoint,bounds:WorldBounds):WorldCameraPose {
    if(!target.x.isFinite()||!target.y.isFinite())return projection.pose
    val point=projection.screen(target.x,target.y)
    val dx=point.x-projection.width/2f;val dy=point.y-projection.height/2f
    fun excess(v:Float,limit:Float)=v-v.coerceIn(-limit,limit)
    val x=excess(dx,projection.width*.12f)*.24f;val y=excess(dy,projection.height*.12f)*.24f
    if(abs(x)<.12f&&abs(y)<.12f)return projection.pose
    return projection.pan(-x,-y,bounds)
}

/** Off-screen travel still updates its countdown but doesn't demand a 30 fps animation. */
internal fun worldFrameDelay(gliding:Boolean,following:Boolean,lifeVisible:Boolean,active:Boolean,moving:Boolean,cartVisible:Boolean,phaseRemainingMs:Long,lifeNearby:Boolean=false):Long? {
    if(gliding||following||lifeVisible||(active&&moving&&cartVisible))return 33L
    if(!active)return if(lifeNearby)500L else null
    return if(moving)minOf(500L,phaseRemainingMs.coerceAtLeast(33L)) else minOf(250L,(phaseRemainingMs-WorldMotionArt.TURN_MS).coerceAtLeast(33L))
}
