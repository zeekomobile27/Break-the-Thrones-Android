package com.zeekoltd.breakthethrones

import kotlin.math.min
import kotlin.math.atan2
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/** Pure presentation math: no game-state mutations or wall-clock reads. */
internal data class WorldPoint(val x: Float, val y: Float)
internal data class WorldCameraPose(val x: Float, val y: Float, val zoom: Float)
internal object WorldSceneScale {
    const val VIEW_UNITS = 52f
    const val MIN_ZOOM = .55f
    const val MAX_ZOOM = 2.8f
    const val GROUND_Y = .74f
    const val TEXTURE_UNITS = 96f
    const val CASTLE_WIDTH = 9f
    const val SITE_WIDTH = 4.1f
    const val CART_LENGTH = 4.1f
    const val FOOT_ANCHOR = .90f
}
internal data class WorldBounds(val minX: Float, val maxX: Float, val minY: Float, val maxY: Float) {
    fun clamp(p: WorldCameraPose) = WorldCameraPose(p.x.coerceIn(minX, maxX), p.y.coerceIn(minY, maxY), p.zoom.coerceIn(WorldSceneScale.MIN_ZOOM, WorldSceneScale.MAX_ZOOM))
}
internal class WorldProjection(val width: Int, val height: Int, val pose: WorldCameraPose) {
    val factor = min(width, height).coerceAtLeast(1) / WorldSceneScale.VIEW_UNITS * pose.zoom
    val verticalFactor = factor * WorldSceneScale.GROUND_Y
    fun screen(x: Float, y: Float) = WorldPoint(width / 2f + (x - pose.x) * factor, height / 2f + (y - pose.y) * verticalFactor)
    fun world(x: Float, y: Float) = WorldPoint(pose.x + (x - width / 2f) / factor, pose.y + (y - height / 2f) / verticalFactor)
    fun pan(dx: Float, dy: Float, bounds: WorldBounds) = bounds.clamp(pose.copy(x = pose.x - dx / factor, y = pose.y - dy / verticalFactor))
    fun zoomAt(multiplier: Float, focusX: Float, focusY: Float, bounds: WorldBounds, previousFocusX: Float = focusX, previousFocusY: Float = focusY): WorldCameraPose {
        if (!multiplier.isFinite() || multiplier <= 0f || !focusX.isFinite() || !focusY.isFinite() || !previousFocusX.isFinite() || !previousFocusY.isFinite()) return pose
        val anchor = world(previousFocusX, previousFocusY)
        val z = (pose.zoom * multiplier).coerceIn(WorldSceneScale.MIN_ZOOM, WorldSceneScale.MAX_ZOOM)
        val nextFactor = min(width, height).coerceAtLeast(1) / WorldSceneScale.VIEW_UNITS * z
        return bounds.clamp(WorldCameraPose(anchor.x - (focusX - width / 2f) / nextFactor, anchor.y - (focusY - height / 2f) / (nextFactor * WorldSceneScale.GROUND_Y), z))
    }
    /** The texture origin is world (0,0), and both axes use the SAME ground projection as sites. */
    fun groundPixel(x:Float,y:Float,textureWidth:Int,textureHeight:Int):WorldPoint {
        val world=world(x,y)
        return WorldPoint(world.x * textureWidth / WorldSceneScale.TEXTURE_UNITS, world.y * textureHeight / WorldSceneScale.TEXTURE_UNITS)
    }
}
internal data class WorldSpriteRect(val left:Float,val top:Float,val right:Float,val bottom:Float) {
    val width get()=right-left
    val height get()=bottom-top
    fun contains(x:Float,y:Float,pad:Float=0f)=x>=left-pad&&x<=right+pad&&y>=top-pad&&y<=bottom+pad
}
/** Sprite geometry is expressed in world units; only the ground plane is foreshortened. */
internal fun worldSpriteRect(point:WorldPoint,factor:Float,worldWidth:Float,aspect:Float,anchor:Float=WorldSceneScale.FOOT_ANCHOR):WorldSpriteRect {
    val w=worldWidth*factor;val h=w*aspect
    return WorldSpriteRect(point.x-w/2f,point.y-h*anchor,point.x+w/2f,point.y+h*(1f-anchor))
}
internal enum class WorldHeading { N, NE, E, SE, S, SW, W, NW;
    fun opposite()=entries[(ordinal+4)%8]
}
/** Direction from projected travel vector. North is screen up; never rotate the sprite. */
internal fun worldHeading(dx:Float,dy:Float):WorldHeading {
    if(!dx.isFinite()||!dy.isFinite()||(dx==0f&&dy==0f))return WorldHeading.N
    val degrees=Math.toDegrees(atan2(dx.toDouble(),-dy.toDouble()))
    return WorldHeading.entries[((degrees/45.0).roundToInt()+8)%8]
}
/** Normalize directional views by authored long axis, not by forcing equal width. */
internal fun cartWorldWidth(heading:WorldHeading,aspect:Float):Float {
    val length=WorldSceneScale.CART_LENGTH
    val maxAxis=when(heading){WorldHeading.N,WorldHeading.S->length*.86f;WorldHeading.E,WorldHeading.W->length;else->length*.94f}
    return maxAxis / maxOf(1f,aspect)
}
internal fun worldLerp(from:WorldPoint,to:WorldPoint,t:Float)=WorldPoint(from.x+(to.x-from.x)*t.coerceIn(0f,1f),from.y+(to.y-from.y)*t.coerceIn(0f,1f))
internal data class WorldMapSite(val id:String,val x:Int,val y:Int,val resource:String,val visualPoint:WorldPoint=WorldPoint(x.toFloat(),y.toFloat()))
/** Legacy nodes are clustered 2 units apart. Reserve stable display footprints only in preview;
 * production should reserve real footprints when allocating world coordinates. Never mutate node IDs,
 * canonical coordinates, travel times or resource amounts. The renderer uses these anchors for taps and paths.
 */
internal fun layoutLegacyWorldSites(home:WorldPoint,sites:List<WorldMapSite>):List<WorldMapSite>{
    val offsets=(-14..14).flatMap{dy->(-14..14).map{dx->WorldPoint(dx.toFloat(),dy.toFloat())}}
        .sortedWith(compareBy<WorldPoint>{it.x*it.x+it.y*it.y}.thenBy{it.y}.thenBy{it.x})
    val placed=mutableListOf<WorldMapSite>()
    for(site in sites.distinctBy{it.id}.sortedBy{it.id}){
        val point=offsets.asSequence().map{WorldPoint(site.x+it.x,site.y+it.y)}.firstOrNull{q->
            q.x in 2.5f..996.5f && q.y in 6.5f..996.5f &&
                (kotlin.math.abs(q.x-home.x)>=7.2f || kotlin.math.abs(q.y-home.y)>=12f) &&
                placed.none{p->kotlin.math.abs(q.x-p.visualPoint.x)<4.8f && kotlin.math.abs(q.y-p.visualPoint.y)<6.4f}
        } ?: WorldPoint(site.x.toFloat(),site.y.toFloat())
        placed.add(site.copy(visualPoint=point))
    }
    return placed
}
internal data class WorldMapJourney(val target:WorldPoint,val timeline:CaravanTimeline)
internal enum class CaravanPhase { OUTBOUND, GATHERING, RETURNING, COMPLETE }
internal data class CaravanFrame(val phase: CaravanPhase, val position: Float, val phaseRemainingMs: Long, val remainingMs: Long, val totalProgress: Float)
internal class CaravanTimeline(start: Long, arrival: Long, gatheringEnd: Long, finish: Long) {
    val startsAt = start.coerceAtLeast(0L)
    val endsAt = finish.coerceAtLeast(startsAt)
    val arrivesAt = arrival.coerceIn(startsAt, endsAt)
    val gatherEndsAt = gatheringEnd.coerceIn(arrivesAt, endsAt)
    fun at(now: Long): CaravanFrame {
        val t = now.coerceIn(startsAt, endsAt)
        fun ratio(n: Long, d: Long) = (n.toDouble() / d.coerceAtLeast(1L)).coerceIn(0.0, 1.0).toFloat()
        val total = if(t >= endsAt) 1f else ratio(t - startsAt, endsAt - startsAt)
        return when {
            t >= endsAt -> CaravanFrame(CaravanPhase.COMPLETE, 0f, 0L, 0L, total)
            t < arrivesAt -> CaravanFrame(CaravanPhase.OUTBOUND, ratio(t - startsAt, arrivesAt - startsAt), arrivesAt - t, endsAt - t, total)
            t < gatherEndsAt -> CaravanFrame(CaravanPhase.GATHERING, 1f, gatherEndsAt - t, endsAt - t, total)
            else -> CaravanFrame(CaravanPhase.RETURNING, 1f - ratio(t - gatherEndsAt, endsAt - gatherEndsAt), endsAt - t, endsAt - t, total)
        }
    }
}
internal data class HeaderRegion(val left: Int, val top: Int, val width: Int, val height: Int)
internal data class RoyalHeaderRegions(val back: HeaderRegion, val title: HeaderRegion, val help: HeaderRegion, val close: HeaderRegion)
/** Coordinate regions follow the 1280x240 royal artwork fitted without stretching. */
internal fun royalHeaderRegions(width: Int, height: Int): RoyalHeaderRegions {
    val w = min(width.toFloat(), height * (1280f / 240f)).coerceAtLeast(0f)
    val h = w * 240f / 1280f
    val x = (width - w) / 2f
    val y = (height - h) / 2f
    fun region(l: Float, t: Float, r: Float, b: Float): HeaderRegion {
        val a = (x + w * l).roundToLong().toInt(); val c = (x + w * r).roundToLong().toInt()
        val u = (y + h * t).roundToLong().toInt(); val v = (y + h * b).roundToLong().toInt()
        return HeaderRegion(a, u, (c-a).coerceAtLeast(1), (v-u).coerceAtLeast(1))
    }
    return RoyalHeaderRegions(region(0f,0f,.22f,1f), region(.28f,.38f,.72f,.77f), region(.79f,0f,.883f,1f), region(.883f,0f,1f,1f))
}
/** Net gain per hour in the requested resource only, not a conversion between resources. */
internal fun cargoRate(amount: Long, sameResourceCost: Long, durationMs: Long): Double? =
    if(durationMs <= 0L || amount < 0L || sameResourceCost < 0L) null else (amount - sameResourceCost).toDouble() * 3600000.0 / durationMs
