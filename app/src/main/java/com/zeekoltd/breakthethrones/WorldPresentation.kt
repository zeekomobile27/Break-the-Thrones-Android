package com.zeekoltd.breakthethrones

import kotlin.math.min
import kotlin.math.atan2
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/** Pure presentation math: no game-state mutations or wall-clock reads. */
internal data class WorldPoint(val x: Float, val y: Float)
internal data class WorldCameraPose(val x: Float, val y: Float, val zoom: Float)
internal object WorldSceneScale {
    const val VIEW_UNITS = 48f
    const val MIN_ZOOM = .55f
    const val MAX_ZOOM = 2.8f
    // Orthographic ground foreshortening: sin(35.45°), same as the cart render.
    const val GROUND_Y = .58f
    const val TEXTURE_UNITS = 48f
    const val CASTLE_WIDTH = 9f
    const val SITE_WIDTH = 4.1f
    const val CART_LENGTH = 4.1f
    const val FOOT_ANCHOR = .90f
}
internal data class WorldBounds(val minX: Float, val maxX: Float, val minY: Float, val maxY: Float) {
    fun clamp(p: WorldCameraPose) = WorldCameraPose(p.x.coerceIn(minX, maxX), p.y.coerceIn(minY, maxY), p.zoom.coerceIn(WorldSceneScale.MIN_ZOOM, WorldSceneScale.MAX_ZOOM))
}
internal class WorldProjection(val width: Int, val height: Int, val pose: WorldCameraPose, val angled:Boolean=false) {
    val factor = min(width, height).coerceAtLeast(1) / WorldSceneScale.VIEW_UNITS * pose.zoom
    val verticalFactor = factor * WorldSceneScale.GROUND_Y
    val cosine = if(angled) .70710678f else 1f
    val sine = if(angled) .70710678f else 0f
    fun screen(x: Float, y: Float):WorldPoint {
        val dx=x-pose.x;val dy=y-pose.y
        return WorldPoint(width/2f+(cosine*dx-sine*dy)*factor,height/2f+(sine*dx+cosine*dy)*verticalFactor)
    }
    fun world(x: Float, y: Float):WorldPoint {
        val dx=(x-width/2f)/factor;val dy=(y-height/2f)/verticalFactor
        return WorldPoint(pose.x+cosine*dx+sine*dy,pose.y-sine*dx+cosine*dy)
    }
    fun worldBounds():WorldBounds {
        val corners=listOf(world(0f,0f),world(width.toFloat(),0f),world(0f,height.toFloat()),world(width.toFloat(),height.toFloat()))
        return WorldBounds(corners.minOf{it.x},corners.maxOf{it.x},corners.minOf{it.y},corners.maxOf{it.y})
    }
    fun cameraHeading(heading:WorldHeading)=WorldHeading.entries[(heading.ordinal+(if(angled)2 else 0))%16]
    fun pan(dx: Float, dy: Float, bounds: WorldBounds):WorldCameraPose {
        val center=world(width/2f-dx,height/2f-dy)
        return bounds.clamp(pose.copy(x=center.x,y=center.y))
    }
    fun zoomAt(multiplier: Float, focusX: Float, focusY: Float, bounds: WorldBounds, previousFocusX: Float = focusX, previousFocusY: Float = focusY): WorldCameraPose {
        if (!multiplier.isFinite() || multiplier <= 0f || !focusX.isFinite() || !focusY.isFinite() || !previousFocusX.isFinite() || !previousFocusY.isFinite()) return pose
        val anchor = world(previousFocusX, previousFocusY)
        val z = (pose.zoom * multiplier).coerceIn(WorldSceneScale.MIN_ZOOM, WorldSceneScale.MAX_ZOOM)
        val next = WorldProjection(width,height,pose.copy(zoom=z),angled).world(focusX,focusY)
        return bounds.clamp(WorldCameraPose(pose.x+anchor.x-next.x,pose.y+anchor.y-next.y,z))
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
/** A canonical anchor may shrink proportionally, but must never move or disappear. */
internal data class WorldVisualAnchor(val id:String,val point:WorldPoint,val width:Float,val aspect:Float)
internal fun sharedSpriteWidths(anchors:List<WorldVisualAnchor>):Map<String,Float> {
    require(anchors.map{it.id}.distinct().size==anchors.size)
    require(anchors.all{it.width>0f && it.aspect>0f && it.point.x.isFinite() && it.point.y.isFinite()})
    val scales=FloatArray(anchors.size){1f}
    for(i in anchors.indices) for(j in i+1 until anchors.size){
        val a=anchors[i];val b=anchors[j]
        val dx=kotlin.math.abs(a.point.x-b.point.x)
        val dy=kotlin.math.abs(a.point.y-b.point.y)*WorldSceneScale.GROUND_Y
        val upper=if(a.point.y<=b.point.y)a else b
        val lower=if(a.point.y<=b.point.y)b else a
        val vertical=upper.width*upper.aspect*(1f-WorldSceneScale.FOOT_ANCHOR)+lower.width*lower.aspect*WorldSceneScale.FOOT_ANCHOR
        val separation=maxOf(dx/((a.width+b.width)/2f),dy/vertical)
        // Keep a little breathing room between sprites at every zoom. For malformed
        // coincident input, do not produce zero-sized bitmaps; server snapshots reject it.
        val scale=(separation*.88f).coerceIn(.001f,1f)
        scales[i]=minOf(scales[i],scale);scales[j]=minOf(scales[j],scale)
    }
    return anchors.mapIndexed{i,a->a.id to a.width*scales[i]}.toMap()
}
/** Map a touch to the exact bitmap pixel. Transparent sprite corners are not occupied. */
internal fun spritePixel(box:WorldSpriteRect,x:Float,y:Float,w:Int,h:Int):Pair<Int,Int>? {
    if(w<=0||h<=0||box.width<=0f||box.height<=0f||!x.isFinite()||!y.isFinite()||!box.contains(x,y))return null
    return ((x-box.left)/box.width*w).toInt().coerceIn(0,w-1) to ((y-box.top)/box.height*h).toInt().coerceIn(0,h-1)
}
internal fun overlaps(a:WorldSpriteRect,b:WorldSpriteRect):Boolean=a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top
internal enum class WorldHeading { N, NNE, NE, ENE, E, ESE, SE, SSE, S, SSW, SW, WSW, W, WNW, NW, NNW;
    fun opposite()=entries[(ordinal+8)%16]
    val mirrored:Boolean get()=ordinal>8
    val halfBearing:Int get()=minOf(ordinal,16-ordinal)
    val artColumn:Int get()=(halfBearing+1)/2
}
/** Direction from projected travel vector. North is screen up; never rotate the sprite. */
internal fun worldHeading(dx:Float,dy:Float):WorldHeading {
    if(!dx.isFinite()||!dy.isFinite()||(dx==0f&&dy==0f))return WorldHeading.N
    val degrees=Math.toDegrees(atan2(dx.toDouble(),-dy.toDouble()))
    return WorldHeading.entries[((degrees/22.5).roundToInt()+16)%16]
}
/** Army ranks and their art share world axes. The camera projects those axes once,
 * so neither zoom nor perspective compression can alter a formation's heading.
 * A reservation with no geographic displacement has a neutral presentation. */
internal fun armyHeadingToward(origin:WorldPoint,goal:WorldPoint):WorldHeading =
    if(origin==goal)WorldHeading.S else worldHeading(goal.x-origin.x,goal.y-origin.y)

/** Normalize directional views by authored long axis, not by forcing equal width. */
internal fun cartWorldWidth(heading:WorldHeading,aspect:Float):Float {
    val length=WorldSceneScale.CART_LENGTH
    val maxAxis=when(heading){WorldHeading.N,WorldHeading.S->length*.86f;WorldHeading.E,WorldHeading.W->length;else->length*.94f}
    return maxAxis / maxOf(1f,aspect)
}
/** Animated atlas: 24 projected headings, 8 walking frames and one planted idle pose. */
internal object WorldMotionArt {
    const val DIRECTIONS = 24
    const val WALK_FRAMES = 8
    const val IDLE_FRAME = 8
    const val CELL = 160
    const val ROWS = 8
    const val FRAME_MS = 100L
    const val TURN_MS = 1200L
    const val FRAME_WORLD_WIDTH = 5.5f
    const val GROUND_ANCHOR = .69f
}
internal fun motionHeading(dx:Float,dy:Float):Int {
    if (!dx.isFinite() || !dy.isFinite() || (dx==0f && dy==0f)) return 0
    val degrees = Math.toDegrees(atan2(dx.toDouble(),-dy.toDouble()))
    return ((degrees / 15.0).roundToInt() + WorldMotionArt.DIRECTIONS) % WorldMotionArt.DIRECTIONS
}
internal data class MotionCell(val atlas:Int,val column:Int,val row:Int)
internal fun motionCell(heading:Int,frame:Int):MotionCell {
    val h=((heading % WorldMotionArt.DIRECTIONS)+WorldMotionArt.DIRECTIONS)%WorldMotionArt.DIRECTIONS
    return MotionCell(h/WorldMotionArt.ROWS,frame.coerceIn(0,WorldMotionArt.IDLE_FRAME),h%WorldMotionArt.ROWS)
}
internal data class MotionPose(val heading:Int,val frame:Int,val turning:Boolean)
/** A real gait runs on elapsed time; stopped cart has planted hooves. Turn through the intermediate
 * headings before return. No sprite rotation, scaling per direction, or position changes here. */
internal fun caravanMotionPose(timeline:CaravanTimeline,frame:CaravanFrame,now:Long,outward:Int):MotionPose {
    val h=((outward%24)+24)%24
    return when(frame.phase) {
        CaravanPhase.OUTBOUND -> MotionPose(h,(((now-timeline.startsAt).coerceAtLeast(0L)/WorldMotionArt.FRAME_MS)%WorldMotionArt.WALK_FRAMES).toInt(),false)
        CaravanPhase.RETURNING -> MotionPose((h+12)%24,(((now-timeline.gatherEndsAt).coerceAtLeast(0L)/WorldMotionArt.FRAME_MS)%WorldMotionArt.WALK_FRAMES).toInt(),false)
        CaravanPhase.GATHERING -> {
            val duration=minOf(WorldMotionArt.TURN_MS,timeline.gatherEndsAt-timeline.arrivesAt).coerceAtLeast(1L)
            val left=frame.phaseRemainingMs
            val turning=left<=duration
            val step=if(turning) (((duration-left).coerceAtLeast(0L)*12L)/duration).toInt().coerceIn(0,11) else 0
            MotionPose((h+step)%24,if (turning) (((duration-left).coerceAtLeast(0L)/WorldMotionArt.FRAME_MS)%WorldMotionArt.WALK_FRAMES).toInt() else WorldMotionArt.IDLE_FRAME,turning)
        }
        CaravanPhase.COMPLETE -> MotionPose((h+12)%24,WorldMotionArt.IDLE_FRAME,false)
    }
}
internal fun cartMotionRect(point:WorldPoint,factor:Float)=worldSpriteRect(point,factor,WorldMotionArt.FRAME_WORLD_WIDTH,1f,WorldMotionArt.GROUND_ANCHOR)
/** A stable approach point at the edge of a resource footprint, not inside the building. */
internal fun resourceApproach(home:WorldPoint,target:WorldPoint,factor:Float):WorldPoint {
    val dx=home.x-target.x;val dy=(home.y-target.y)/WorldSceneScale.GROUND_Y
    val distance=kotlin.math.hypot(dx,dy)
    if(distance<=.001f || factor<=0f)return target
    val radius=minOf(distance*.45f,WorldSceneScale.SITE_WIDTH*1.20f*factor)
    return WorldPoint(target.x+dx/distance*radius,target.y+dy/distance*radius*WorldSceneScale.GROUND_Y)
}
internal data class VisualCaravanPose(val point:WorldPoint,val motion:MotionPose)
/** Visual-only turn and return lane. Ground-space curve and its projected tangent use the same
 * foreshortening as the scenery. The engine's stored times, resources and coordinates stay unchanged. */
internal fun caravanScenePose(home:WorldPoint,approach:WorldPoint,factor:Float,timeline:CaravanTimeline,frame:CaravanFrame,now:Long):VisualCaravanPose {
    val dy=(approach.y-home.y)/WorldSceneScale.GROUND_Y;val dx=approach.x-home.x
    val length=kotlin.math.hypot(dx,dy)
    val outward=motionHeading(approach.x-home.x,approach.y-home.y)
    val base=caravanMotionPose(timeline,frame,now,outward)
    if(length<=.001f || factor<=0f)return VisualCaravanPose(home,base)
    val ux=dx/length;val uy=dy/length;val vx=-uy;val vy=ux
    val radius=minOf(1.4f*factor,length*.16f)
    fun offset(p:WorldPoint,along:Float,lateral:Float)=WorldPoint(p.x+ux*along+vx*lateral,p.y+(uy*along+vy*lateral)*WorldSceneScale.GROUND_Y)
    fun heading(along:Float,lateral:Float)=motionHeading(ux*along+vx*lateral,(uy*along+vy*lateral)*WorldSceneScale.GROUND_Y)
    return when(frame.phase){
        CaravanPhase.OUTBOUND -> VisualCaravanPose(worldLerp(home,approach,frame.position),base)
        CaravanPhase.GATHERING -> if(!base.turning)VisualCaravanPose(approach,base) else {
            val duration=minOf(WorldMotionArt.TURN_MS,timeline.gatherEndsAt-timeline.arrivesAt).coerceAtLeast(1L)
            val fraction=((duration-frame.phaseRemainingMs).toDouble()/duration).coerceIn(0.0,1.0)
            val angle=fraction*Math.PI;val sin=kotlin.math.sin(angle).toFloat();val cos=kotlin.math.cos(angle).toFloat()
            VisualCaravanPose(offset(approach,radius*sin,radius*(1f-cos)),base.copy(heading=heading(cos,sin)))
        }
        CaravanPhase.RETURNING -> {
            val q=frame.position.coerceIn(0f,1f);val eased=q*q*(3f-2f*q);val derivative=6f*q*(1f-q)
            VisualCaravanPose(offset(worldLerp(home,approach,q),0f,2f*radius*eased),base.copy(heading=heading(-length,-2f*radius*derivative)))
        }
        CaravanPhase.COMPLETE -> VisualCaravanPose(home,base)
    }
}
internal fun worldLerp(from:WorldPoint,to:WorldPoint,t:Float)=WorldPoint(from.x+(to.x-from.x)*t.coerceIn(0f,1f),from.y+(to.y-from.y)*t.coerceIn(0f,1f))
/** Optional public appearance from the persisted server projection, never a guessed level. */
internal data class WorldCastleAppearance(val level:Int,val skin:String,val hazm:Int=0) {
    init {
        require(level in 1..30 && hazm in 0..10 && (hazm==0 || level==30))
        require(skin in setOf("DEFAULT","AMETHYST","EMERALD","INFERNO","LUNAR","COSMIC"))
    }
}
internal data class WorldMapSite(val id:String,val x:Int,val y:Int,val resource:String,val visualPoint:WorldPoint=WorldPoint(x.toFloat(),y.toFloat()),val appearance:WorldCastleAppearance?=null)
/** Legacy nodes are clustered 2 units apart. Reserve stable display footprints only in preview;
 * production should reserve real footprints when allocating world coordinates. Never mutate node IDs,
 * canonical coordinates, travel times or resource amounts. The renderer uses these anchors for taps and paths.
 */
/** Stable world-space seed, independent of camera, resource filter and draw order. */
internal fun worldSeed(x:Int,y:Int,salt:Int):Int {
    var h=x*73856093 xor y*19349663 xor salt*83492791
    h=h xor (h ushr 16);h*=0x45d9f3b;h=h xor (h ushr 16)
    return h and Int.MAX_VALUE
}
internal fun layoutLegacyWorldSites(home:WorldPoint,sites:List<WorldMapSite>):List<WorldMapSite>{
    val placed=mutableListOf<WorldMapSite>()
    val offsets=(-22..22).flatMap{dy->(-22..22).map{dx->WorldPoint(dx.toFloat(),dy.toFloat())}}
        .sortedWith(compareBy<WorldPoint>{it.x*it.x+it.y*it.y}.thenBy{it.y}.thenBy{it.x})
    for(site in sites.distinctBy{it.id}.sortedBy{it.id}){
        // Scatter the three legacy nodes within their sector instead of drawing identical triples.
        val sx=site.x/32*32;val sy=site.y/32*32;val salt=site.id.hashCode()
        val preferred=WorldPoint((sx+5+worldSeed(site.x,site.y,salt)%23).toFloat().coerceIn(2.5f,996.5f),(sy+7+worldSeed(site.y,site.x,salt xor 71)%19).toFloat().coerceIn(6.5f,996.5f))
        fun fits(q:WorldPoint)=q.x in 2.5f..996.5f && q.y in 6.5f..996.5f &&
            (kotlin.math.abs(q.x-home.x)>=7.2f || kotlin.math.abs(q.y-home.y)>=14.4f) &&
            placed.none{p->kotlin.math.abs(q.x-p.visualPoint.x)<7.0f && kotlin.math.abs(q.y-p.visualPoint.y)<10.0f}
        val point=offsets.asSequence().map{WorldPoint(preferred.x+it.x,preferred.y+it.y)}.firstOrNull(::fits)
            ?: offsets.asSequence().map{WorldPoint(site.x+it.x,site.y+it.y)}.firstOrNull(::fits)
            ?: WorldPoint(site.x.toFloat(),site.y.toFloat())
        placed.add(site.copy(visualPoint=point))
    }
    return placed
}
/** Normalized base silhouettes traced against the four existing city illustrations.
 * The contact polygon belongs to the sprite rectangle, not a freestanding ellipse. */
internal fun groundFootprint(kind:String):List<WorldPoint> = when(kind){
    "castle" -> listOf(WorldPoint(.02f,.78f),WorldPoint(.15f,.70f),WorldPoint(.50f,.61f),WorldPoint(.85f,.70f),WorldPoint(.98f,.78f),WorldPoint(.86f,.86f),WorldPoint(.66f,.96f),WorldPoint(.60f,.993f),WorldPoint(.39f,.993f),WorldPoint(.17f,.90f))
    "wheat" -> listOf(WorldPoint(.015f,.73f),WorldPoint(.49f,.53f),WorldPoint(.985f,.72f),WorldPoint(.50f,.991f))
    "iron" -> listOf(WorldPoint(.015f,.77f),WorldPoint(.49f,.56f),WorldPoint(.985f,.77f),WorldPoint(.49f,.99f))
    else -> listOf(WorldPoint(.015f,.76f),WorldPoint(.49f,.55f),WorldPoint(.985f,.76f),WorldPoint(.50f,.99f))
}
internal fun contactPolygon(box:WorldSpriteRect,kind:String):List<WorldPoint> = groundFootprint(kind).map{WorldPoint(box.left+it.x*box.width,box.top+it.y*box.height)}
internal data class GroundDecoration(val point:WorldPoint,val art:Int,val size:Float)
/** Sparse details are fixed to the ground; exclude footprints even when a resource filter hides them. */
internal fun groundDecorations(left:Float,top:Float,right:Float,bottom:Float,home:WorldPoint,sites:List<WorldMapSite>):List<GroundDecoration>{
    val cell=9f
    fun index(v:Float)=kotlin.math.floor(v/cell).toInt().coerceIn(-1,112)
    val result=mutableListOf<GroundDecoration>()
    for(y in index(top-4f)..index(bottom+4f))for(x in index(left-4f)..index(right+4f)){
        val h=worldSeed(x,y,5020);if(h%100>=36)continue
        val p=WorldPoint(x*cell+1.5f+worldSeed(x,y,12)%600/100f,y*cell+1.5f+worldSeed(x,y,21)%600/100f)
        if(p.x !in 0f..999f || p.y !in 0f..999f)continue
        if(kotlin.math.abs(p.x-home.x)<8f&&kotlin.math.abs(p.y-home.y)<13f)continue
        if(sites.any{kotlin.math.abs(p.x-it.visualPoint.x)<4.2f&&kotlin.math.abs(p.y-it.visualPoint.y)<6.8f})continue
        result.add(GroundDecoration(p,worldSeed(x,y,33)%4,1.2f+worldSeed(x,y,52)%80/100f))
    }
    return result
}
internal data class WorldMapJourney(val target:WorldPoint,val timeline:CaravanTimeline,val id:String="")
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
