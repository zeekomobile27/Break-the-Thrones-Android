package com.zeekoltd.breakthethrones

import android.content.Context
import android.content.res.Resources
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.view.ViewConfiguration
import android.view.VelocityTracker
import android.os.SystemClock
import java.util.Locale
import kotlin.math.hypot
import kotlin.math.sin
import kotlin.math.cos
import kotlin.math.roundToInt

/** Cache decoded immutable art, avoiding a large re-decode every time a site detail closes. */
private object WorldSceneAssets {
    private val bitmaps=mutableMapOf<Pair<Int,Int>,Bitmap>()
    fun art(resources:Resources,id:Int,sample:Int=1):Bitmap {
        val key=id to sample
        synchronized(bitmaps){bitmaps[key]?.let{return it}}
        val decoded=BitmapFactory.decodeResource(resources,id,BitmapFactory.Options().apply{inScaled=false;inSampleSize=sample;inPreferredConfig=Bitmap.Config.ARGB_8888})
        return synchronized(bitmaps){bitmaps.getOrPut(key){decoded}}
    }
    private val loader=java.util.concurrent.Executors.newSingleThreadExecutor()
    private var started=false
    @Synchronized fun prewarm(resources:Resources){
        if(started)return
        started=true
        loader.execute{
            art(resources,R.drawable.btt_world_flatland)
            listOf(R.drawable.btt_world_scrub_0,R.drawable.btt_world_scrub_1,R.drawable.btt_world_scrub_2,R.drawable.btt_world_scrub_3).forEach{art(resources,it)}
            art(resources,R.drawable.btt_world_castle,2)
        }
    }
}
/** World-space markers, never substitute their visual positions for authoritative tile coordinates. */
internal data class TerritoryMark(val x:Int,val y:Int,val tag:String,val flagLevel:Int,val development:Int=0,val contested:Boolean=false)
internal data class CityMarchMark(val from:WorldPoint,val to:WorldPoint,val depart:Long,val arrive:Long,val returnStart:Long?,val returnEnd:Long?,val incoming:Boolean,val slot:Int=0,val anchorMs:Long?=null,val progressPpm:Int?=null,val rally:Boolean=false,val support:Boolean=false,val stationed:Boolean=false,val unitCount:Long?=null,val troopKind:String?=null,val observed:Boolean=false,val fieldId:String?=null,val fieldKind:String?=null,val fieldPhase:String?=null,val fieldDeadline:Long?=null,val fieldExpires:Long?=null,val ranks:ArmyRanks?=null) {
    // Older city/rally/support records retain home-to-target endpoints.
    // Field and public sighting records instead carry the actual leg endpoints.
    fun isReturning(now:Long):Boolean = returnStart!=null && returnEnd!=null && now>=returnStart
    fun goal(now:Long):WorldPoint = if(isReturning(now))from else to
    fun heading(now:Long):WorldHeading =
        if(isReturning(now)) armyHeadingToward(to,from) else armyHeadingToward(from,to)
    fun deadline(now:Long):Long = fieldDeadline ?: if(isReturning(now)) requireNotNull(returnEnd) else arrive
    private fun fraction(now:Long,start:Long,end:Long):Double =
        ((now-start).toDouble()/(end-start).coerceAtLeast(1L)).coerceIn(0.0,1.0)

    fun progress(now:Long):Float {
        if (stationed) return 1f
        val turn=returnStart
        val end=returnEnd
        if (turn!=null && end!=null) {
            val reached=fraction(turn,depart,arrive)
            val at=if(anchorMs!=null && progressPpm!=null && anchorMs>=turn && anchorMs<end)
                progressPpm.coerceIn(0,1000000)/1000000.0 else null
            // A confirmed turnaround anchor supersedes an estimated position.
            // Before any later anchor, use a continuous visual estimate only.
            val visualTurn=if(at!=null && anchorMs==turn)at else maxOf(reached,at ?: 0.0)
            if(now<turn)return (visualTurn*fraction(now,depart,minOf(turn,arrive))).toFloat()
            if(now>=end)return 0f
            if(at!=null && anchorMs!=null) {
                return (if(now>=anchorMs)at*(1.0-fraction(now,anchorMs,end))
                    else visualTurn+(at-visualTurn)*fraction(now,turn,anchorMs)).toFloat()
            }
            return (visualTurn*(1.0-fraction(now,turn,end))).toFloat()
        }
        return fieldLegProgress(now,depart,arrive,anchorMs,progressPpm)
    }
    fun moving(now:Long):Boolean = !stationed && from!=to && now>=depart &&
        (if(isReturning(now))now<requireNotNull(returnEnd) else now<arrive)
    // A parked or off-screen corps still needs a wakeup at the next real boundary.
    fun nextTransitionDelay(now:Long):Long? =
        listOfNotNull(depart,arrive,returnStart,returnEnd).filter{it>now}.minOrNull()?.minus(now)
}
internal data class WildlifeMark(val x:Int,val y:Int,val type:String,val level:Int,val phase:String,val nextAtMs:Long?=null,val revision:Long=0) {
    init {
        require(x in 0..999 && y in 0..999 && revision>=0L)
        require(type==when(level){1->"WOLF";2->"BOAR";3->"BEAR";else->""})
        require(phase in setOf("AVAILABLE","ENGAGED","RESPAWNING"))
        require(if (phase=="AVAILABLE") nextAtMs==null else nextAtMs!=null && nextAtMs>0L)
    }
}
/** Shared renderer: no local storage, JSON, network, or changes to game rules. */
internal open class WorldSceneView(
    context:Context, private val home:WorldPoint, sites:List<WorldMapSite>,
    private var journeys:List<WorldMapJourney>, private var clock:()->Long,
    private val resourceNames:Map<String,String>, private val onHome:()->Unit,
    private val onSites:(List<String>)->Unit, private val fullRealm:Boolean=false, suppliedIndex:WorldSiteIndex?=null, private val sharedSector:WorldBounds?=null, private val homeAppearance:WorldCastleAppearance?=null, private val continuous:Boolean=false
):View(context) {
    companion object { fun prewarm(resources:Resources)=WorldSceneAssets.prewarm(resources) }
    private data class RenderCart(val journey:WorldMapJourney,val target:WorldPoint,val frame:CaravanFrame,val point:WorldPoint,val motion:MotionPose)
    private data class DrawSite(val site:WorldMapSite,val point:WorldPoint,val bitmap:Bitmap,val box:WorldSpriteRect,val contact:Path)
    private data class RenderCorps(val mark:CityMarchMark,val point:WorldPoint,val box:WorldSpriteRect,val heading:WorldHeading,val bitmap:Bitmap)
    private data class RenderWild(val mark:WildlifeMark,val point:WorldPoint,val box:WorldSpriteRect,val first:Bitmap,val second:Bitmap,val mix:Float)
    private data class MovingLayer(val key:String,val depth:Float,val draw:()->Unit)
    private data class DrawStructure(val structure:LandmarkStructure,val bitmap:Bitmap)
    private data class SceneLayer(val key:String,val depth:Float,val bitmap:Bitmap,val box:WorldSpriteRect,val site:WorldMapSite?=null,val landmark:WorldLandmark?=null,val isHome:Boolean=false)
    private var index=suppliedIndex ?: WorldSiteIndex(sites.distinctBy{it.id})
    private val nodes get()=index.sites
    // Preview keeps the existing loaded sectors; never imply that unloaded places have real content.
    private val bounds=if(continuous)WorldBounds(0f,999f,0f,999f) else sharedSector ?: if(fullRealm)WorldBounds(0f,999f,0f,999f) else WorldBounds(
        ((nodes.minOfOrNull{it.visualPoint.x.toInt()} ?: home.x.toInt())-12).toFloat().coerceIn(0f,home.x),
        ((nodes.maxOfOrNull{it.visualPoint.x.toInt()} ?: home.x.toInt())+12).toFloat().coerceIn(home.x,999f),
        ((nodes.minOfOrNull{it.visualPoint.y.toInt()} ?: home.y.toInt())-12).toFloat().coerceIn(0f,home.y),
        ((nodes.maxOfOrNull{it.visualPoint.y.toInt()} ?: home.y.toInt())+12).toFloat().coerceIn(home.y,999f))
    private var pose=sharedSector?.let{WorldCameraPose((it.minX+it.maxX)/2f,(it.minY+it.maxY)/2f,1.35f)} ?: WorldCameraPose(home.x,home.y,1f)
    private fun inSharedSector(point:WorldPoint):Boolean = continuous || (sharedSector?.let{point.x in (it.minX-.5f)..(it.maxX+.5f)&&point.y in (it.minY-.5f)..(it.maxY+.5f)} ?: true)
    private val renderHome=inSharedSector(home)
    private var ambientEnabled=true
    private var provinceBorders=false
    private var territoryBorders=true
    internal fun updateConfirmedJourneys(next:List<WorldMapJourney>,serverClock:()->Long) {
        clock=serverClock
        if(journeys!=next)journeys=next
        // Reschedule time-based drawing even if only the server clock changed.
        invalidate()
    }
    fun setTerritoryBorders(enabled:Boolean){territoryBorders=enabled;invalidate()}
    private val provincePaint=Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color=0xCC74512B.toInt();style=Paint.Style.STROKE
        strokeWidth=resources.displayMetrics.density*1.5f
        pathEffect=android.graphics.DashPathEffect(floatArrayOf(resources.displayMetrics.density*6f,resources.displayMetrics.density*4f),0f)
    }
    fun setProvinceBorders(enabled:Boolean){provinceBorders=enabled;invalidate()}
    private var cityMarches:List<CityMarchMark> = emptyList()
    private var observedMarches:List<CityMarchMark> = emptyList()
    private var fieldMissions:List<WorldFieldMission> = emptyList()
    private var drawnCorps:List<RenderCorps> = emptyList()
    fun setFieldMissions(items:List<WorldFieldMission>){val next=items.take(3).toList();if(fieldMissions==next)return;fieldMissions=next;ArmyArt.prepare(resources,fieldMissions.map{it.ranks ?: when(it.troopKind){"CAVALRY"->ArmyRanks(0,16,0);"ARCHER"->ArmyRanks(0,0,16);else->ArmyRanks.unknown}}){invalidate()};drawnCorps=emptyList();invalidate()}
    private val marchPaint=Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    fun setCityMarch(mark:CityMarchMark?){setCityMarches(listOfNotNull(mark))}
    fun setCityMarches(marks:List<CityMarchMark>){val next=marks.take(6).toList();if(cityMarches==next)return;cityMarches=next;ArmyArt.prepare(resources,cityMarches.map(::marchRanks)){invalidate()};drawnCorps=emptyList();invalidate()}
    fun setObservedMarches(marks:List<CityMarchMark>){val visible=marks.filter{it.observed}.take(24).toList();if(observedMarches==visible)return;observedMarches=visible;if(observedMarches.isNotEmpty())ArmyArt.prepare(resources,listOf(ArmyRanks.unknown)){invalidate()};drawnCorps=emptyList();invalidate()}
    private fun marchPosition(m:CityMarchMark,now:Long):WorldPoint=worldLerp(m.from,m.to,m.progress(now))
    private fun marchColor(m:CityMarchMark)=if (m.incoming) 0xDDB55534.toInt() else if (m.support) 0xDDB4BA76.toInt() else if (m.rally) 0xDD8BC9B8.toInt() else 0xDDE7B45E.toInt()
    private fun clipSector(canvas:Canvas) {
        if(continuous)return
        sharedSector?.let { sector ->
            val t=projection()
            val low=t.screen(sector.minX-.5f,sector.minY-.5f);val high=t.screen(sector.maxX+.5f,sector.maxY+.5f)
            canvas.clipRect(low.x,low.y,high.x,high.y)
        }
    }
    private fun drawMarchPaths(canvas:Canvas,now:Long){
        val t=projection()
        canvas.save();clipSector(canvas)
        marchPaint.strokeWidth=2f*density
        marchPaint.pathEffect=android.graphics.DashPathEffect(floatArrayOf(5f*density,3f*density),0f)
        for(m in (cityMarches+fieldMissions.mapNotNull{it.mark(now)}).filter { it.moving(now) }) {
            val world=marchPosition(m,now);val goal=m.goal(now)
            val at=t.screen(world.x,world.y);val end=t.screen(goal.x,goal.y)
            marchPaint.color=marchColor(m);canvas.drawLine(at.x,at.y,end.x,end.y,marchPaint)
        }
        marchPaint.pathEffect=null;canvas.restore()
    }
    private fun marchRanks(m:CityMarchMark):ArmyRanks = if(m.observed || m.incoming) ArmyRanks.unknown else m.ranks ?:
        when(m.troopKind){
            "CAVALRY"->ArmyRanks(0,16,0)
            "ARCHER"->ArmyRanks(0,0,16)
            else->ArmyRanks.unknown
        }
    private fun renderCorps(now:Long):List<RenderCorps> {
        val t=projection()
        return (cityMarches+fieldMissions.mapNotNull{it.mark(now)}+observedMarches).mapNotNull { m ->
            if(now<m.depart || m.observed && now>=m.arrive)return@mapNotNull null
            if(m.returnEnd!=null && now>=m.returnEnd) return@mapNotNull null
            val world=marchPosition(m,now)
            if(!inSharedSector(world))return@mapNotNull null
            val at=t.screen(world.x,world.y)
            val heading=t.cameraHeading(m.heading(now))
            val box=worldSpriteRect(at,factor,8.4f,1f,.575f)
            if(box.right<0f || box.left>width || box.bottom<0f || box.top>height)return@mapNotNull null
            val ranks=marchRanks(m)
            val beat=if(m.moving(now)) 1+((now/120L+m.slot)%8).toInt() else 0
            RenderCorps(m,at,box,heading,ArmyArt.frame(resources,ranks,heading,beat) ?: return@mapNotNull null)
        }
    }
    private fun corpsLayerKey(index:Int,mark:RenderCorps)=(when{
        mark.mark.observed -> "corps:0:"
        !mark.mark.incoming && mark.mark.slot==trackedSlot -> "corps:2:"
        else -> "corps:1:"
    })+index
    private fun drawCorps(canvas:Canvas,corps:RenderCorps){
        drawSprite(canvas,corps.bitmap,corps.box)
    }
    private fun drawCorpsLabel(canvas:Canvas,corps:RenderCorps,now:Long){
        val m=corps.mark
        val deadline=m.deadline(now)
        val name=if(m.fieldKind!=null)resourceNames[if(m.fieldKind=="CONTEST")"CONTEST_RESERVE" else m.fieldKind] ?: m.fieldKind else if(m.support)resourceNames["SUPPORT"] ?: "Support" else if(m.rally)resourceNames["RALLY"] ?: "Rally" else resourceNames["MARCH"] ?: "March"
        if(m.observed){
            label(canvas,(resourceNames["OBSERVED"] ?: "Sighted")+" • "+name,corps.point.x,corps.box.top-3f*density,true)
            return
        }
        val status=if(m.fieldPhase!=null)(resourceNames[m.fieldPhase] ?: m.fieldPhase)+(if(now<deadline)" "+time(deadline-now) else "") else if(m.stationed)resourceNames["STATIONED"] ?: "Stationed" else if(now>=deadline)resourceNames["AWAITING"] ?: "Awaiting update" else time(deadline-now)
        val composition=if(!m.incoming && m.unitCount!=null && pose.zoom>=1.55f) " • "+(m.troopKind?.let{resourceNames[it]} ?: resourceNames["MIXED"] ?: "Corps")+" "+m.unitCount else ""
        label(canvas,name+(if(!m.incoming && m.slot>0)" "+m.slot else "")+" • "+status+composition,corps.point.x,corps.box.top-3f*density,true)
    }
    private fun drawProvinceBorders(canvas:Canvas){
        if(!provinceBorders)return
        val projection=projection()
        val area=if(continuous)bounds else sharedSector?:bounds
        val left=area.minX-.5f;val right=area.maxX+.5f;val top=area.minY-.5f;val bottom=area.maxY+.5f
        // Project boundaries through exactly the existing camera transform, never a second scale.
        for(i in 1..3){
            val v=i*250f-.5f
            if(v>=left&&v<=right){val a=projection.screen(v,top);val b=projection.screen(v,bottom);canvas.drawLine(a.x,a.y,b.x,b.y,provincePaint)}
            if(v>=top&&v<=bottom){val a=projection.screen(left,v);val b=projection.screen(right,v);canvas.drawLine(a.x,a.y,b.x,b.y,provincePaint)}
        }
    }
    private var groundClick:((Int,Int)->Unit)?=null
    private var landSelection=false
    private var selectedTile:WorldPoint?=null
    private var territories=emptyList<TerritoryMark>()
    private var creatures=emptyList<WildlifeMark>()
    private val territoryPaint=Paint(Paint.ANTI_ALIAS_FLAG)
    private data class TileMarkerHit(val x:Int,val y:Int,val bounds:RectF,val sprite:Bitmap?=null,val spriteBox:WorldSpriteRect?=null,val depth:Float?=null)
    private val tileMarkerHits=ArrayList<TileMarkerHit>()
    fun onGroundClick(listener:(Int,Int)->Unit){groundClick=listener}
    fun setLandSelection(enabled:Boolean){landSelection=enabled;invalidate()}
    fun setTerritory(items:List<TerritoryMark>,wild:List<WildlifeMark>){territories=items;creatures=wild;tileMarkerHits.clear();invalidate()}
    private fun groundAt(sx:Float,sy:Float):Boolean {
        val listener=groundClick ?: return false
        val world=projection().world(sx,sy)
        val x=world.x.roundToInt();val y=world.y.roundToInt()
        if(x !in 0..999||y !in 0..999)return false
        selectedTile=WorldPoint(x.toFloat(),y.toFloat());invalidate();listener(x,y);return true
    }
    private fun guildColor(tag:String):Int {
        val colors=intArrayOf(0xffa95b38.toInt(),0xff4c8264.toInt(),0xff576a9d.toInt(),0xffb1873f.toInt(),0xff835a97.toInt(),0xff608d8f.toInt())
        return colors[(tag.hashCode() and Int.MAX_VALUE)%colors.size]
    }
    private fun drawTerritoryGround(c:Canvas){
        val p=territoryPaint;val view=projection()
        val owners=territories.associateBy{it.x to it.y}
        val edges=listOf(0 to -1,1 to 0,0 to 1,-1 to 0)
        for(plot in territories){
            val corners=listOf(view.screen(plot.x-.5f,plot.y-.5f),view.screen(plot.x+.5f,plot.y-.5f),
                view.screen(plot.x+.5f,plot.y+.5f),view.screen(plot.x-.5f,plot.y+.5f))
            if(corners.maxOf{it.x}<0f||corners.minOf{it.x}>width||corners.maxOf{it.y}<0f||corners.minOf{it.y}>height)continue
            val color=guildColor(plot.tag);p.color=(color and 0x00ffffff) or 0x50000000
            val shape=Path().apply{moveTo(corners[0].x,corners[0].y);corners.drop(1).forEach{lineTo(it.x,it.y)};close()}
            p.style=Paint.Style.FILL;c.drawPath(shape,p)
            p.color=color;p.style=Paint.Style.STROKE;p.strokeWidth=density*(.85f+plot.development*.25f)
            for(i in corners.indices){
                val (dx,dy)=edges[i]
                if(owners[plot.x+dx to plot.y+dy]?.tag==plot.tag)continue
                val a=corners[i];val b=corners[(i+1)%4];c.drawLine(a.x,a.y,b.x,b.y,p)
            }
            p.style=Paint.Style.FILL
        }
    }
    private fun drawTerritoryMarkers(c:Canvas){
        tileMarkerHits.clear()
        val p=territoryPaint;val view=projection();val d=density
        for(plot in territories.filter{it.flagLevel>0||it.contested}){
            val q=view.screen(plot.x.toFloat(),plot.y.toFloat())
            if(q.x !in (-20*d)..(width+20*d)||q.y !in (-20*d)..(height+40*d))continue
            if(plot.contested){
                p.color=0xe63b3022.toInt();c.drawCircle(q.x,q.y-9*d,11*d,p)
                p.color=0xffefcd7d.toInt();p.style=Paint.Style.STROKE;p.strokeWidth=1.6f*d
                c.drawCircle(q.x,q.y-9*d,11*d,p);p.style=Paint.Style.FILL
                c.drawPath(Path().apply{moveTo(q.x,q.y-16*d);lineTo(q.x+6*d,q.y-9*d);lineTo(q.x,q.y-2*d);lineTo(q.x-6*d,q.y-9*d);close()},p)
                label(c,resourceNames["CONTEST"] ?: "Contest",q.x,q.y-23*d,true)
                tileMarkerHits.add(TileMarkerHit(plot.x,plot.y,RectF(q.x-14*d,q.y-34*d,q.x+14*d,q.y+6*d)))
                continue
            }
            p.color=0xff5e3e24.toInt();p.strokeWidth=2*d;c.drawLine(q.x,q.y,q.x,q.y-26*d,p)
            p.color=guildColor(plot.tag);c.drawPath(Path().apply{moveTo(q.x,q.y-26*d);lineTo(q.x+22*d,q.y-23*d);lineTo(q.x+18*d,q.y-12*d);lineTo(q.x,q.y-15*d);close()},p)
            p.color=0xffe9c477.toInt();p.strokeWidth=d;c.drawLine(q.x,q.y-26*d,q.x+22*d,q.y-23*d,p)
            label(c,plot.tag+" · "+plot.flagLevel,q.x,q.y-30*d,true)
            tileMarkerHits.add(TileMarkerHit(plot.x,plot.y,RectF(q.x-12*d,q.y-40*d,q.x+25*d,q.y+7*d)))
        }
    }
    private fun wildlifeArt(type:String):Pair<Int,Int> = when(type) {
        "WOLF"->R.drawable.btt_world_wild_wolf_0 to R.drawable.btt_world_wild_wolf_1
        "BOAR"->R.drawable.btt_world_wild_boar_0 to R.drawable.btt_world_wild_boar_1
        else->R.drawable.btt_world_wild_bear_0 to R.drawable.btt_world_wild_bear_1
    }
    private fun wildlifeBox(mark:WildlifeMark,q:WorldPoint):WorldSpriteRect =
        worldSpriteRect(q,factor,when(mark.type){"WOLF"->3.3f;"BOAR"->3.8f;else->4.4f},1f,1f)
    private fun renderWild(now:Long):List<RenderWild>{
        val t=projection()
        return creatures.filter{it.phase!="RESPAWNING"}.mapNotNull { mark ->
            val q=t.screen(mark.x.toFloat(),mark.y.toFloat());val box=wildlifeBox(mark,q)
            if(box.right<0f||box.left>width||box.bottom<0f||box.top>height)return@mapNotNull null
            val a=wildlifeArt(mark.type)
            // A deterministic two-pose idle loop; no change to the canonical ground anchor.
            val phase=Math.floorMod(now+worldSeed(mark.x,mark.y,77).toLong(),6000L)
            val mix=when { phase<2500L->0f;phase<3000L->(phase-2500L)/500f;phase<5500L->1f;else->(6000L-phase)/500f }
            RenderWild(mark,q,box,art(a.first),art(a.second),mix)
        }
    }
    private fun drawWild(canvas:Canvas,wild:RenderWild) {
        val box=wild.box
        val dst=RectF(box.left,box.top,box.right,box.bottom)
        val old=marchPaint.alpha
        if(wild.mix<1f){marchPaint.alpha=((1f-wild.mix)*255).roundToInt();canvas.drawBitmap(wild.first,null,dst,marchPaint)}
        if(wild.mix>0f){marchPaint.alpha=(wild.mix*255).roundToInt();canvas.drawBitmap(wild.second,null,dst,marchPaint)}
        marchPaint.alpha=old
    }
    private fun drawWildLabels(canvas:Canvas,wild:List<RenderWild>,now:Long) {
        val t=projection();val d=density
        for(item in wild){
            val m=item.mark
            val title=(resourceNames[m.type] ?: m.type)+" "+m.level
            val status=if(m.phase=="ENGAGED")" • "+(resourceNames["ENGAGED"] ?: "Engaged") else ""
            label(canvas,title+status,item.point.x,item.box.bottom+10*d,true)
            tileMarkerHits.add(TileMarkerHit(m.x,m.y,RectF(item.box.left,item.box.top,item.box.right,item.box.bottom),if(item.mix<.5f)item.first else item.second,item.box,item.point.y))
        }
        for(m in creatures.filter{it.phase=="RESPAWNING"}){
            val q=t.screen(m.x.toFloat(),m.y.toFloat())
            if(q.x !in 0f..width.toFloat() || q.y !in 0f..height.toFloat())continue
            territoryPaint.color=0xC060513B.toInt();canvas.drawCircle(q.x,q.y,6*d,territoryPaint)
            territoryPaint.color=0xFFE5C37C.toInt();territoryPaint.style=Paint.Style.STROKE;territoryPaint.strokeWidth=d
            canvas.drawCircle(q.x,q.y,6*d,territoryPaint);territoryPaint.style=Paint.Style.FILL
            val remaining=(m.nextAtMs ?: now)-now
            val text=if(remaining>0L)(resourceNames["RESPAWNING"] ?: "Respawning")+" "+time(remaining) else resourceNames["AWAITING"] ?: "Awaiting update"
            label(canvas,text,q.x,q.y-12*d,true)
            tileMarkerHits.add(TileMarkerHit(m.x,m.y,RectF(q.x-12*d,q.y-18*d,q.x+12*d,q.y+10*d)))
        }
    }
    private var trackedSlot:Int?=null
    private val trackPaint=Paint(Paint.ANTI_ALIAS_FLAG).apply{style=Paint.Style.STROKE}
    private val trackOval=RectF()
    internal fun availableMarches():List<CityMarchMark>{
        val now=clock()
        return (cityMarches+fieldMissions.mapNotNull{it.mark(now)})
            .filter{it.canTrack(now)}.sortedBy{it.slot}
    }
    internal fun trackingSlot()=trackedSlot
    internal fun trackMarch(slot:Int?):Boolean {
        stopFollow()
        if(slot==null){invalidate();return true}
        val mark=availableMarches().singleOrNull{it.slot==slot} ?: return false
        val at=marchPosition(mark,clock())
        if(!inSharedSector(at))return false
        trackedSlot=slot
        glide=null
        updatePose(bounds.clamp(WorldCameraPose(at.x,at.y,maxOf(1.8f,pose.zoom))))
        invalidate()
        return true
    }
    private fun trackPosition(now:Long){
        val slot=trackedSlot ?: return
        val mark=fieldMissions.firstOrNull{it.slot==slot}?.mark(now)
            ?:cityMarches.firstOrNull{it.slot==slot && !it.incoming}
        if(mark==null || !mark.canTrack(now)){stopFollow();return}
        val at=marchPosition(mark,now)
        if(!inSharedSector(at)){stopFollow();return}
        updatePose(bounds.clamp(pose.copy(x=at.x,y=at.y)))
    }
    private fun drawTrack(canvas:Canvas,corps:RenderCorps,now:Long){
        val m=corps.mark
        if(m.slot!=trackedSlot || !m.canTrack(now))return
        val r=factor*4.35f
        val h=r*WorldSceneScale.GROUND_Y
        val pt=corps.point
        trackOval.set(pt.x-r,pt.y-h,pt.x+r,pt.y+h)
        trackPaint.strokeWidth=3f*density
        trackPaint.color=0x9955371A.toInt()
        canvas.drawOval(trackOval,trackPaint)
        trackPaint.strokeWidth=2f*density
        trackPaint.color=0xFFFFDA7C.toInt()
        canvas.drawArc(trackOval,-90f,360f*m.legProgress(now),false,trackPaint)
    }
    private var glide:CameraGlide?=null
    private var flocks=emptyList<DesertFlock>()
    private var follow=false
    private var selectedJourneyId:String?=null
    private var fieldMarchClick:((String)->Unit)?=null
    fun onFieldMarchClick(listener:(String)->Unit){fieldMarchClick=listener}
    private var marchClick:(()->Unit)?=null
    fun onMarchClick(listener:()->Unit){marchClick=listener}
    private var observedMarchClick:(()->Unit)?=null
    fun onObservedMarchClick(listener:()->Unit){observedMarchClick=listener}
    private var caravanClick:((String)->Unit)?=null
    fun onCaravanClick(listener:(String)->Unit){caravanClick=listener}
    private fun selectedJourney()=journeys.firstOrNull{it.id==selectedJourneyId} ?: journeys.firstOrNull()
    fun selectCaravan(id:String?){stopFollow();selectedJourneyId=id;invalidate()}
    private var followListener:((Boolean)->Unit)?=null
    private var lastFollowAt=0L
    fun setAmbientEnabled(enabled:Boolean){if(ambientEnabled==enabled)return;ambientEnabled=enabled;if(!enabled)glide=null;invalidate()}
    fun setCaravanFollow(enabled:Boolean,listener:((Boolean)->Unit)?=null){
        trackedSlot=null
        followListener=listener ?: followListener
        val journey=selectedJourney();glide=null;follow=enabled&&journey!=null&&journey.timeline.at(clock()).phase!=CaravanPhase.COMPLETE
        if(follow){val j=journey ?: return;val point=index.at(j.target.x.toInt(),j.target.y.toInt())?.visualPoint ?: j.target;val at=worldCaravanFocus(home,point,j.timeline,clock(),continuous);updatePose(bounds.clamp(pose.copy(x=at.x,y=at.y)))}
        followListener?.invoke(follow);invalidate()
    }
    private fun stopFollow(){trackedSlot=null;if(follow){follow=false;followListener?.invoke(false)}}
    private var filter:String?=null
    private var landmarks=emptyList<WorldLandmark>()
    private var landmarkClick:((String)->Unit)?=null
    private var structures=emptyList<DrawStructure>()
    private var plates=emptyList<LandmarkPlate>()
    private val drawnPlates=ArrayList<LandmarkPlate>()
    private var staticLayers=emptyList<SceneLayer>()
    private var focusedLandmarkId:String?=null
    fun focusLandmark(id:String?){focusedLandmarkId=id;invalidateGeometry()}
    fun setLandmarks(items:List<WorldLandmark>,onClick:(String)->Unit){landmarks=items;landmarkClick=onClick;invalidateGeometry()}
    private fun resourceVisible(resource:String)=filter==null||filter==resource
    private fun landmarksVisible()=filter==null||filter=="landmarks"
    private var sectorSwipe: ((SectorDestination) -> Unit)? = null
    private var excessX = 0f
    private var excessY = 0f
    internal fun onSectorSwipe(listener: (SectorDestination) -> Unit) { sectorSwipe = listener }
    private fun dragCamera(dx: Float, dy: Float) {
        val projection = projection()
        val next = projection.pan(dx,dy,bounds)
        if (sectorSwipe != null && !hadMultiple) {
            val extraX = -dx - (next.x - pose.x) * projection.factor
            val extraY = -dy - (next.y - pose.y) * projection.verticalFactor
            excessX = if (kotlin.math.abs(extraX) < .01f || excessX * extraX < 0) extraX else excessX + extraX
            excessY = if (kotlin.math.abs(extraY) < .01f || excessY * extraY < 0) extraY else excessY + extraY
        }
        updatePose(next)
    }
    private var onCameraChanged:((WorldCameraPose,String?)->Unit)?=null
    internal fun restoreCamera(saved:WorldCameraPose?,savedFilter:String?,listener:(WorldCameraPose,String?)->Unit){
        if(saved!=null&&saved.x.isFinite()&&saved.y.isFinite()&&saved.zoom.isFinite())pose=bounds.clamp(saved)
        filter=savedFilter?.takeIf{it in setOf("wheat","iron","gold","landmarks")};onCameraChanged=listener;invalidateGeometry()
    }
    internal fun selectedResource():String?=filter
    internal fun cameraPose():WorldCameraPose=pose
    internal fun centerOn(point:WorldPoint){stopFollow();glide=null;updatePose(bounds.clamp(pose.copy(x=point.x,y=point.y)))}
    internal fun loadedSite(id:String):WorldMapSite?=index.byId(id)
    internal fun visibleSectorKeys():List<WorldSectorKey> = if(width>0&&height>0)worldViewportSectors(width,height,pose,angled=continuous) else emptyList()
    internal fun viewportCoverageLimited()=width>0&&height>0&&worldViewportSectors(width,height,pose,13,continuous).size>12
    /** Replace only display data; the camera, gestures and authoritative journeys survive. */
    internal fun updateViewport(sites:List<WorldMapSite>,plots:List<TerritoryMark>,wild:List<WildlifeMark>){
        if(!continuous)return
        val distinct=sites.distinctBy{it.id}
        if(index.sites==distinct&&territories==plots&&creatures==wild)return
        index=WorldSiteIndex(distinct)
        setTerritory(plots,wild)
        sharedWidthsCache=null
        invalidateGeometry()
    }
    private fun projection()=WorldProjection(width,height,pose,continuous)
    private fun updatePose(next:WorldCameraPose){if(next==pose)return;pose=next;onCameraChanged?.invoke(pose,filter);invalidateGeometry()}
    fun filterResource(resource:String?){if(resource=="landmarks"){stopFollow();glide=null};filter=resource;onCameraChanged?.invoke(pose,filter);invalidateGeometry()}
    fun changeZoom(multiplier:Float){glide=null;updatePose(projection().zoomAt(multiplier,width/2f,height/2f,bounds))}
    fun centerHome(){stopFollow();glide=null;updatePose(bounds.clamp(WorldCameraPose(home.x,home.y,1f)))}

    private val p=Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val density=resources.displayMetrics.density
    private fun art(id:Int,sample:Int=1):Bitmap=WorldSceneAssets.art(resources,id,sample)
    private val terrain=art(R.drawable.btt_world_flatland)
    private val scrub=listOf(R.drawable.btt_world_scrub_0,R.drawable.btt_world_scrub_1,R.drawable.btt_world_scrub_2,R.drawable.btt_world_scrub_3).map{art(it)}
    private val castle=art(if(continuous)R.drawable.btt_world_castle else R.drawable.city_building_castle,2)
    private fun castleArt(appearance:WorldCastleAppearance?)=if(appearance==null)castle else art(CastleSkin.valueOf(appearance.skin).sprite,2)
    private val homeCastle=castleArt(homeAppearance)
    private var sharedWidthsCache:Map<String,Float>?=null
    private val sharedWidths:Map<String,Float> get() {
        sharedWidthsCache?.let{return it}
        val result=if(continuous||sharedSector==null)emptyMap() else sharedSpriteWidths(
            (if(renderHome)listOf(WorldVisualAnchor("home",home,WorldSceneScale.CASTLE_WIDTH,aspect(homeCastle)))else emptyList())+
            nodes.filter{inSharedSector(it.visualPoint)}.map{n->
                WorldVisualAnchor(n.id,n.visualPoint,if(n.resource=="castle")WorldSceneScale.CASTLE_WIDTH else WorldSceneScale.SITE_WIDTH,aspect(bitmapFor(n)))
            })
        sharedWidthsCache=result
        return result
    }
    private val wheat=art(if(continuous)R.drawable.btt_world_wheat else R.drawable.city_building_wheat)
    private val iron=art(if(continuous)R.drawable.btt_world_iron else R.drawable.city_building_iron)
    private val gold=art(if(continuous)R.drawable.btt_world_gold else R.drawable.city_building_gold)
    private val cartAtlasIds=intArrayOf(R.drawable.btt_world_cart_walk_0,R.drawable.btt_world_cart_walk_1,R.drawable.btt_world_cart_walk_2)
    // Decode once on opening an active route, not while it is turning between atlases.
    private val cartAtlases=if(journeys.isNotEmpty())cartAtlasIds.map { art(it) } else emptyList()
    private val sourceRect=Rect()
    private val terrainShader=BitmapShader(terrain,Shader.TileMode.REPEAT,Shader.TileMode.REPEAT)
    private val terrainPaint=Paint(Paint.FILTER_BITMAP_FLAG).apply{shader=terrainShader}
    private val matrix=Matrix()
    private val rect=RectF()
    private var positioned=emptyList<DrawSite>()
    private var groundDetails=emptyList<Pair<Bitmap,WorldSpriteRect>>()
    private var homeContact=Path()
    private val contactPaint=Paint(Paint.ANTI_ALIAS_FLAG).apply{strokeJoin=Paint.Join.ROUND;strokeCap=Paint.Cap.ROUND}
    private var homePoint=WorldPoint(0f,0f)
    private var homeBox=WorldSpriteRect(0f,0f,0f,0f)
    private var targetPoints=emptyMap<String,WorldPoint>()
    private var factor=1f
    private var geometryDirty=true
    private fun invalidateGeometry(){geometryDirty=true;drawnPlates.clear();tileMarkerHits.clear();drawnCorps=emptyList();invalidate()}
    override fun onSizeChanged(w:Int,h:Int,oldw:Int,oldh:Int){super.onSizeChanged(w,h,oldw,oldh);geometryDirty=true;drawnPlates.clear();tileMarkerHits.clear()}
    private fun bitmapFor(site:WorldMapSite)=when(site.resource){"wheat"->wheat;"iron"->iron;"castle"->castleArt(site.appearance);else->gold}
    private fun aspect(b:Bitmap)=b.height.toFloat()/b.width
    private fun prepareGeometry(){
        if(!geometryDirty)return
        geometryDirty=false
        val t=projection();factor=t.factor
        homePoint=t.screen(home.x,home.y)
        homeBox=worldSpriteRect(homePoint,factor,sharedWidths["home"] ?: WorldSceneScale.CASTLE_WIDTH,aspect(homeCastle))
        homeContact=buildContactPath(homeBox,"castle")
        // Use immutable world-space anchors supplied by the source; never shift with zoom.
        val extent=t.worldBounds();val near=WorldPoint(extent.minX,extent.minY);val far=WorldPoint(extent.maxX,extent.maxY)
        flocks=desertFlocks(near.x,near.y,far.x,far.y)
        structures=if(landmarksVisible())landmarkStructures(t,landmarks).mapNotNull{structure->worldLandmarkArt(structure.landmark.id)?.let{DrawStructure(structure,art(it))}} else emptyList()
        plates=landmarkPlates(t,structures.map{it.structure},density,focusedLandmarkId,filter=="landmarks"||(filter==null&&pose.zoom>=1.35f))
        val visible=index.visible(near.x-18f,near.y-30f,far.x+18f,far.y+30f)
        val candidates=visible.filter{inSharedSector(it.visualPoint)}.map{n->
            val point=t.screen(n.visualPoint.x,n.visualPoint.y);val bitmap=bitmapFor(n)
            val width=sharedWidths[n.id] ?: if(n.resource=="castle")WorldSceneScale.CASTLE_WIDTH else WorldSceneScale.SITE_WIDTH
            val box=worldSpriteRect(point,factor,width,aspect(bitmap))
            DrawSite(n,point,bitmap,box,buildContactPath(box,n.resource))
        }.sortedWith(compareBy<DrawSite>{it.point.y}.thenBy{it.site.id})
        // Keep all canonical sites as historical sprites, never replace them with dots.
        positioned=candidates
        staticLayers=((if(renderHome)listOf(SceneLayer("home",homePoint.y,homeCastle,homeBox,isHome=true))else emptyList())+
            positioned.filter{resourceVisible(it.site.resource)}.map{SceneLayer("site:"+it.site.id,it.point.y,it.bitmap,it.box,site=it.site)}+
            structures.map{SceneLayer("landmark:"+it.structure.landmark.id,it.structure.anchor.y,it.bitmap,it.structure.box,landmark=it.structure.landmark)})
            .sortedWith(compareBy<SceneLayer>{it.depth}.thenBy{it.key})
        targetPoints=journeys.associate{j->val target=j.target;val point=index.at(target.x.toInt(),target.y.toInt())?.visualPoint ?: target;j.id to resourceApproach(homePoint,t.screen(point.x,point.y),factor)}
        groundDetails=groundDecorations(near.x,near.y,far.x,far.y,home,visible).filter{d->inSharedSector(d.point)&&landmarks.none{kotlin.math.abs(d.point.x-it.point.x)<5.5f&&kotlin.math.abs(d.point.y-it.point.y)<6.5f}}.map{d->
            val point=t.screen(d.point.x,d.point.y);scrub[d.art] to worldSpriteRect(point,factor,d.size,1f,.55f)
        }
        val origin=t.screen(0f,0f)
        val tx=WorldSceneScale.TEXTURE_UNITS/terrain.width;val ty=WorldSceneScale.TEXTURE_UNITS/terrain.height
        matrix.setValues(floatArrayOf(t.factor*t.cosine*tx,-t.factor*t.sine*ty,origin.x,t.verticalFactor*t.sine*tx,t.verticalFactor*t.cosine*ty,origin.y,0f,0f,1f))
        terrainShader.setLocalMatrix(matrix)
    }
    private fun castleLabel(a:WorldCastleAppearance?):String {
        val title=resourceNames["castle"] ?: "Castle"
        return if(a==null)title else title+" • "+(resourceNames["LEVEL"] ?: "Lv")+" "+a.level+(if(a.hazm>0)" · "+(resourceNames["HAZM"] ?: "Pack")+" "+a.hazm else "")
    }
    private fun drawSprite(c:Canvas,b:Bitmap,box:WorldSpriteRect){
        if(box.right<0f||box.left>width||box.bottom<0f||box.top>height)return
        rect.set(box.left,box.top,box.right,box.bottom);p.alpha=255;c.drawBitmap(b,null,rect,p)
    }
    /** Thin soft-edged contact along the actual visible base. No offset oval beneath buildings. */
    private fun buildContactPath(box:WorldSpriteRect,kind:String):Path {
        val points=contactPolygon(box,kind)
        return Path().apply { moveTo(points.first().x,points.first().y);for(q in points.drop(1))lineTo(q.x,q.y);close() }
    }
    private fun buildingContact(c:Canvas,box:WorldSpriteRect,contactPath:Path){
        if(box.right<0f||box.left>width||box.bottom<0f||box.top>height)return
        contactPaint.style=Paint.Style.STROKE
        contactPaint.strokeWidth=(box.width*.026f).coerceAtLeast(.6f);contactPaint.color=0x15513A22;c.drawPath(contactPath,contactPaint)
        contactPaint.strokeWidth=(box.width*.012f).coerceAtLeast(.4f);contactPaint.color=0x33513A22;c.drawPath(contactPath,contactPaint)
        contactPaint.style=Paint.Style.FILL;contactPaint.color=0x38513A22;c.drawPath(contactPath,contactPaint)
    }
    /** A cart's two small ground contacts stay with the original animation, not the buildings. */
    private fun contactShadow(c:Canvas,point:WorldPoint,worldWidth:Float,worldDepth:Float){
        val w=worldWidth*factor;val h=worldDepth*factor*WorldSceneScale.GROUND_Y
        if(point.x+w<0f||point.x-w>width||point.y+h<0f||point.y-h>height)return
        p.color=0x18533A23;c.drawOval(point.x-w*.37f,point.y-h*.26f,point.x+w*.37f,point.y+h*.26f,p)
    }
    private fun cartShadow(c:Canvas,point:WorldPoint,heading:Int){
        // Map each screen heading back to its ground vector before projection.
        val rad=Math.toRadians(heading*15.0)
        val dx=sin(rad).toFloat();val dy=-cos(rad).toFloat()/WorldSceneScale.GROUND_Y
        val norm=hypot(dx,dy).coerceAtLeast(.001f)
        fun at(offset:Float)=WorldPoint(point.x+dx/norm*factor*offset,point.y+dy/norm*factor*offset*WorldSceneScale.GROUND_Y)
        contactShadow(c,at(-1.15f),1.9f,1.55f)
        contactShadow(c,at(1.15f),1.5f,1.2f)
    }
    private fun drawAnimatedCart(c:Canvas,point:WorldPoint,motion:MotionPose){
        val box=cartMotionRect(point,factor)
        if(box.right<0f||box.left>width||box.bottom<0f||box.top>height)return
        val cell=motionCell(motion.heading,motion.frame);val bitmap=cartAtlases.getOrNull(cell.atlas) ?: return;val size=WorldMotionArt.CELL
        sourceRect.set(cell.column*size,cell.row*size,(cell.column+1)*size,(cell.row+1)*size)
        rect.set(box.left,box.top,box.right,box.bottom);p.alpha=255;c.drawBitmap(bitmap,sourceRect,rect,p)
    }
    private val lifePaint=Paint(Paint.ANTI_ALIAS_FLAG)
    private val birdWing=Path()
    private fun birdShadow(canvas:Canvas,bird:BirdPose,t:WorldProjection){
        val ground=t.screen(bird.ground.x,bird.ground.y);val size=t.factor*bird.span
        if(ground.x !in -size..(width+size)||ground.y !in -size..(height+size))return
        lifePaint.color=0x1851402B;canvas.drawOval(ground.x-size*.42f,ground.y-size*.10f,ground.x+size*.42f,ground.y+size*.10f,lifePaint)
    }
    private fun drawBird(canvas:Canvas,bird:BirdPose,t:WorldProjection){
        val ground=t.screen(bird.ground.x,bird.ground.y)
        val x=ground.x;val y=ground.y-bird.elevation*t.factor*.815f
        val size=t.factor*bird.span
        if(x !in -size..(width+size)||y !in -size..(height+size)||size<2f)return
        canvas.save();canvas.translate(x,y);canvas.rotate(Math.toDegrees(bird.heading.toDouble()).toFloat());canvas.scale(size,size)
        val spread=.31f+.15f*bird.flap
        // Two articulated wings and a tapered body; no bitmap rotation of the approved cart.
        lifePaint.color=0xFF654B33.toInt()
        for(side in listOf(-1f,1f)){
            birdWing.reset();birdWing.moveTo(.11f,0f);birdWing.quadTo(.02f,side*spread*.55f,-.24f,side*spread);birdWing.quadTo(-.18f,side*spread*.45f,-.13f,0f);birdWing.close();canvas.drawPath(birdWing,lifePaint)
        }
        lifePaint.color=0xFF80603E.toInt();canvas.drawOval(-.24f,-.055f,.24f,.055f,lifePaint)
        canvas.restore()
    }
    private fun drawDust(canvas:Canvas,dust:List<DustPose>){
        for(d in dust){val r=d.size;val q=d.ground;if(q.x+r<0||q.x-r>width||q.y+r<0||q.y-r>height)continue
            lifePaint.color=(d.opacity shl 24) or 0x00C8AB75;canvas.drawOval(q.x-r,q.y-r*.36f,q.x+r,q.y+r*.36f,lifePaint)}
    }
    private val drawnLabels=ArrayList<WorldSpriteRect>()
    private fun label(c:Canvas,text:String,cx:Float,cy:Float,avoidOverlap:Boolean=false){
        p.textSize=11f*density;p.textAlign=Paint.Align.CENTER
        val half=p.measureText(text)/2f+5*density
        val px=if(half*2>width)width/2f else cx.coerceIn(half,width-half)
        val bounds=WorldSpriteRect(px-half,cy-13*density,px+half,cy+4*density)
        if(avoidOverlap&&drawnLabels.any{overlaps(it,bounds)}){p.textAlign=Paint.Align.LEFT;return}
        drawnLabels.add(bounds)
        p.color=0xE62A1D12.toInt();c.drawRoundRect(bounds.left,bounds.top,bounds.right,bounds.bottom,4*density,4*density,p)
        p.color=0xFFFFE6AD.toInt();c.drawText(text,px,cy,p);p.textAlign=Paint.Align.LEFT
    }
    private fun opaqueHit(bitmap:Bitmap,box:WorldSpriteRect,x:Float,y:Float):Boolean {
        val pixel=spritePixel(box,x,y,bitmap.width,bitmap.height) ?: return false
        return (bitmap.getPixel(pixel.first,pixel.second) ushr 24)>40
    }
    private fun time(ms:Long):String {val sec=(ms.coerceAtLeast(0L)+999L)/1000L;return String.format(Locale.US,"%02d:%02d:%02d",sec/3600L,sec/60L%60L,sec%60L)}
    private fun renderCarts(now:Long):List<RenderCart> = journeys.mapNotNull{j->
            val target=targetPoints[j.id] ?: return@mapNotNull null
            val frame=j.timeline.at(now)
            if(frame.phase==CaravanPhase.COMPLETE)return@mapNotNull null
            val visual=caravanScenePose(homePoint,target,factor,j.timeline,frame,now)
            if(sharedSector!=null&&!inSharedSector(projection().world(visual.point.x,visual.point.y)))return@mapNotNull null
            RenderCart(j,target,frame,visual.point,visual.motion)
        }
    private fun opaqueCartHit(cart:RenderCart,x:Float,y:Float):Boolean {
        val box=cartMotionRect(cart.point,factor)
        val size=WorldMotionArt.CELL
        val pixel=spritePixel(box,x,y,size,size) ?: return false
        val cell=motionCell(cart.motion.heading,cart.motion.frame)
        val bitmap=cartAtlases.getOrNull(cell.atlas) ?: return false
        return (bitmap.getPixel(cell.column*size+pixel.first,cell.row*size+pixel.second) ushr 24)>40
    }
    private val markerPaint=Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private fun landmarkColor(item:WorldLandmark):Int=when(item.status){LandmarkStatus.ACTIVE->0xFF7CC6FF.toInt();LandmarkStatus.OPEN->0xFFFFD889.toInt();LandmarkStatus.COMPLETE->0xFF9FD69C.toInt();LandmarkStatus.LOCKED->0xFFB3AAA0.toInt()}
    private fun drawLandmarkPlate(c:Canvas,plate:LandmarkPlate,now:Long){
        val item=plate.structure.landmark;val b=plate.box;val d=density;val mp=markerPaint;val color=landmarkColor(item)
        if(drawnLabels.any{overlaps(it,b)})return
        mp.style=Paint.Style.FILL;mp.color=0xF52C2118.toInt();c.drawRoundRect(b.left,b.top,b.right,b.bottom,5*d,5*d,mp)
        mp.style=Paint.Style.STROKE;mp.color=color;mp.strokeWidth=if(item.id==focusedLandmarkId)2*d else d;c.drawRoundRect(b.left,b.top,b.right,b.bottom,5*d,5*d,mp);mp.style=Paint.Style.FILL
        val cx=(b.left+b.right)/2;mp.textAlign=Paint.Align.CENTER
        fun line(text:String,y:Float,size:Float,ink:Int){
            mp.color=ink;mp.textSize=size*d
            val available=b.width-8*d;val measured=mp.measureText(text)
            if(measured>available)mp.textSize*=available/measured
            c.drawText(text,cx,y,mp)
        }
        line(item.name,b.top+11*d,10f,0xFFFFE6AD.toInt())
        line(landmarkStatusText(item,now,::time),b.top+23*d,10f,color)
        landmarkProgress(item,now)?.let{progress->
            val left=b.left+7*d;val right=b.right-7*d;val top=b.bottom-6*d
            mp.color=0xFF524537.toInt();c.drawRoundRect(left,top,right,top+3*d,1.5f*d,1.5f*d,mp)
            mp.color=color;c.drawRoundRect(left,top,left+(right-left)*progress,top+3*d,1.5f*d,1.5f*d,mp)
        }
        drawnLabels.add(b);drawnPlates.add(plate)
    }
    override fun onDraw(canvas:Canvas){
        super.onDraw(canvas);if(width<=0||height<=0)return
        val mono=SystemClock.elapsedRealtime()
        glide?.let{g->updatePose(g.at(mono,bounds));if(g.finished(mono))glide=null}
        val now=clock()
        trackPosition(now)
        if(follow&&mono-lastFollowAt>=33L){
            lastFollowAt=mono
            val j=selectedJourney()
            if(j==null||j.timeline.at(clock()).phase==CaravanPhase.COMPLETE)stopFollow()
            else {val target=index.at(j.target.x.toInt(),j.target.y.toInt())?.visualPoint ?: j.target
                val at=worldCaravanFocus(home,target,j.timeline,clock(),continuous);updatePose(followCamera(projection(),at,bounds))
            }
        }
        prepareGeometry()
        canvas.drawColor(0xFFBFA271.toInt());canvas.drawRect(0f,0f,width.toFloat(),height.toFloat(),terrainPaint)
        if(!continuous)sharedSector?.let{sector->
            val projected=projection();val a=projected.screen(sector.minX-.5f,sector.minY-.5f);val b=projected.screen(sector.maxX+.5f,sector.maxY+.5f)
            val left=a.x.coerceIn(0f,width.toFloat());val right=b.x.coerceIn(0f,width.toFloat())
            val top=a.y.coerceIn(0f,height.toFloat());val bottom=b.y.coerceIn(0f,height.toFloat())
            p.color=if(sectorSwipe!=null)0x55362A1B.toInt() else 0xD82B2018.toInt()
            canvas.drawRect(0f,0f,width.toFloat(),top,p);canvas.drawRect(0f,bottom,width.toFloat(),height.toFloat(),p)
            canvas.drawRect(0f,top,left,bottom,p);canvas.drawRect(right,top,width.toFloat(),bottom,p)
            p.color=0xFFDCB57C.toInt();p.style=Paint.Style.STROKE;p.strokeWidth=density
            canvas.drawRect(a.x,a.y,b.x,b.y,p);p.style=Paint.Style.FILL
        }
        if(territoryBorders)drawTerritoryGround(canvas)
        drawProvinceBorders(canvas)
        selectedTile?.let{tile->
            val t=projection()
            val corners=listOf(t.screen(tile.x-.5f,tile.y-.5f),t.screen(tile.x+.5f,tile.y-.5f),t.screen(tile.x+.5f,tile.y+.5f),t.screen(tile.x-.5f,tile.y+.5f))
            val shape=Path().apply{moveTo(corners[0].x,corners[0].y);corners.drop(1).forEach{lineTo(it.x,it.y)};close()}
            territoryPaint.color=0x50ffd478;territoryPaint.style=Paint.Style.FILL;canvas.drawPath(shape,territoryPaint)
            territoryPaint.color=0xffdbb569.toInt();territoryPaint.strokeWidth=density*1.5f;territoryPaint.style=Paint.Style.STROKE;canvas.drawPath(shape,territoryPaint);territoryPaint.style=Paint.Style.FILL
        }
        for((bitmap,box) in groundDetails)drawSprite(canvas,bitmap,box)
        val carts=renderCarts(now)
        val t=projection()
        val lifeNearby=ambientEnabled&&t.factor*.65f>=3f&&flocks.isNotEmpty()
        val birds=if(lifeNearby)flocks.flatMap{f->(0 until f.birds).map{birdPose(f,it,now)}}.filter{b->
            val ground=t.screen(b.ground.x,b.ground.y);val altitude=b.elevation*t.factor*.815f;val span=t.factor*b.span
            ground.x>=-span&&ground.x<=width+span&&ground.y>=-span&&ground.y-altitude<=height+span
        } else emptyList()
        for(b in birds)birdShadow(canvas,b,t)
        for(cart in carts){
            val target=cart.target;val timeline=cart.journey.timeline;val frame=cart.frame;val cartPoint=cart.point
            if(ambientEnabled)drawDust(canvas,caravanDust(homePoint,target,factor,timeline,now))
            p.color=if(cart.journey.id==selectedJourney()?.id)0x905D462A.toInt() else 0x405D462A
            p.strokeWidth=(factor*.13f).coerceAtLeast(.7f)
            if(frame.phase==CaravanPhase.OUTBOUND)canvas.drawLine(cartPoint.x,cartPoint.y,target.x,target.y,p)
            else if(frame.phase==CaravanPhase.RETURNING){
                var previous=cartPoint
                for(i in 1..16){val next=caravanScenePose(homePoint,target,factor,timeline,frame.copy(position=frame.position*(1f-i/16f)),now).point;canvas.drawLine(previous.x,previous.y,next.x,next.y,p);previous=next}
            }
        }
        if(renderHome)buildingContact(canvas,homeBox,homeContact)
        for(n in positioned)if(resourceVisible(n.site.resource))buildingContact(canvas,n.box,n.contact)
        for(cart in carts)cartShadow(canvas,cart.point,cart.motion.heading)
        // Merge the small sorted cart list with the pre-sorted static scene.
        val corps=renderCorps(now)
        if(trackedSlot!=null)corps.forEach{drawTrack(canvas,it,now)}
        drawnCorps=corps.withIndex().sortedWith(compareBy<IndexedValue<RenderCorps>>{it.value.point.y}.thenBy{corpsLayerKey(it.index,it.value)}).map{it.value}
        val wildlife=renderWild(now)
        drawMarchPaths(canvas,now)
        val moving=(carts.map{cart->MovingLayer("cart:"+cart.journey.id,cart.point.y){drawAnimatedCart(canvas,cart.point,cart.motion)}}+
            corps.mapIndexed{index,mark->MovingLayer(corpsLayerKey(index,mark),mark.point.y){drawCorps(canvas,mark)}}+
            wildlife.map{mark->MovingLayer("wild:"+mark.mark.x+":"+mark.mark.y,mark.point.y){drawWild(canvas,mark)}})
            .sortedWith(compareBy<MovingLayer>{it.depth}.thenBy{it.key})
        var nextMoving=0
        fun drawUntil(y:Float){while(nextMoving<moving.size && moving[nextMoving].depth<y){moving[nextMoving++].draw()}}
        for(layer in staticLayers){drawUntil(layer.depth);drawSprite(canvas,layer.bitmap,layer.box)}
        drawUntil(Float.POSITIVE_INFINITY)
        for(b in birds)drawBird(canvas,b,t)
        // Draw permanent labels first. At close zoom, skip lower-priority labels that would overlap.
        drawnLabels.clear();drawnPlates.clear()
        drawTerritoryMarkers(canvas)
        val focused=if(trackedSlot==null)null else corps.firstOrNull{it.mark.slot==trackedSlot && it.mark.canTrack(now)}
        if(focused!=null)drawCorpsLabel(canvas,focused,now)
        drawWildLabels(canvas,wildlife,now)
        corps.forEach { if(it!==focused)drawCorpsLabel(canvas,it,now) }
        label(canvas,"X: ${pose.x.toInt()}   Y: ${pose.y.toInt()}",width/2f,height-12f*density)
        val selected=carts.firstOrNull{it.journey.id==selectedJourney()?.id} ?: carts.firstOrNull()
        if(selected!=null)label(canvas,"${carts.size} • ${time(selected.frame.remainingMs)}",width/2f,18f*density)
        if(isAttachedToWindow&&isShown&&windowVisibility==VISIBLE){
            val delays=carts.map{cart->
                val box=cartMotionRect(cart.point,factor)
                val visible=box.right>=0f&&box.left<=width&&box.bottom>=0f&&box.top<=height
                val moving=cart.frame.phase!=CaravanPhase.GATHERING||cart.motion.turning
                worldFrameDelay(glide!=null,follow,birds.isNotEmpty(),true,moving,visible,cart.frame.phaseRemainingMs,lifeNearby)
            }.filterNotNull()
            val delay=delays.minOrNull() ?: worldFrameDelay(glide!=null,follow,birds.isNotEmpty(),false,false,false,0L,lifeNearby)
            val landmarkDelay=landmarkStructureDelay(structures.map{it.structure},now)
            val sharedApproach=if(sharedSector!=null&&journeys.any{it.timeline.at(now).phase!=CaravanPhase.COMPLETE})250L else null
            val routes=cityMarches+observedMarches
            val animationDelay=if (corps.any{it.mark.moving(now)}) (if(trackedSlot!=null)50L else 80L) else if(routes.any{it.moving(now)} || fieldMissions.any{now<it.visibleUntilMs}) 500L else null
            val transitionDelay=(routes.mapNotNull{it.nextTransitionDelay(now)}+
                fieldMissions.mapNotNull{m->if(now<m.startsAtMs)m.startsAtMs-now else if(now<m.visibleUntilMs)m.deadline(now)-now else null})
                .filter{it>0L}.minOrNull()
            val marchDelay=listOfNotNull(animationDelay,transitionDelay).minOrNull()
            val wildlifeDelay=if(wildlife.isNotEmpty())125L else if(creatures.any{it.phase=="RESPAWNING" && (it.nextAtMs ?: 0L)>now})500L else null
            val nextDelay=listOfNotNull(delay,landmarkDelay,sharedApproach,marchDelay,wildlifeDelay).minOrNull()
            if(nextDelay!=null)postInvalidateDelayed(nextDelay)
        }
        if(renderHome&&homePoint.x in 0f..width.toFloat()&&homeBox.bottom in 0f..(height-40*density))label(canvas,if(homeAppearance==null)"${home.x.toInt()},${home.y.toInt()}" else castleLabel(homeAppearance),homePoint.x,homeBox.bottom+15*density,true)
        for(plate in plates)drawLandmarkPlate(canvas,plate,now)
        if(pose.zoom>=1.35f)for(n in positioned){
            if((resourceVisible(n.site.resource))&&n.point.x in 0f..width.toFloat()&&n.box.bottom in 32*density..(height-42*density)){
                (if(n.site.resource=="castle")castleLabel(n.site.appearance) else resourceNames[n.site.resource])?.let{label(canvas,it,n.point.x,n.box.bottom+13*density,true)}
            }
        }
        p.color=0xAA382516.toInt();canvas.drawCircle(width-24*density,24*density,19*density,p)
        p.color=0xFFFFD889.toInt();p.strokeWidth=density;canvas.drawLine(width-24*density,10*density,width-24*density,36*density,p);canvas.drawLine(width-37*density,24*density,width-11*density,24*density,p)
        p.textSize=10*density;p.textAlign=Paint.Align.CENTER;canvas.drawText("N",width-24*density,11*density,p);p.textAlign=Paint.Align.LEFT
    }
    override fun onWindowVisibilityChanged(visibility:Int){super.onWindowVisibilityChanged(visibility);if(visibility==VISIBLE)invalidate() else glide=null}
    override fun onDetachedFromWindow(){glide=null;tracker?.recycle();tracker=null;super.onDetachedFromWindow()}
    private var tracker:VelocityTracker?=null
    private var hadMultiple=false
    private var activePointer=-1
    private var lastX=0f;private var lastY=0f;private var downX=0f;private var downY=0f;private var moved=false
    private var focusX=0f;private var focusY=0f
    private val slop=ViewConfiguration.get(context).scaledTouchSlop
    private val scale=ScaleGestureDetector(context,object:ScaleGestureDetector.SimpleOnScaleGestureListener(){
        override fun onScaleBegin(detector:ScaleGestureDetector):Boolean{moved=true;focusX=detector.focusX;focusY=detector.focusY;return true}
        override fun onScale(detector:ScaleGestureDetector):Boolean{
            moved=true;updatePose(projection().zoomAt(detector.scaleFactor,detector.focusX,detector.focusY,bounds,focusX,focusY));focusX=detector.focusX;focusY=detector.focusY;return true
        }
    }).apply{isQuickScaleEnabled=false}
    override fun onTouchEvent(event:MotionEvent):Boolean{
        if(event.actionMasked==MotionEvent.ACTION_DOWN){tracker?.recycle();tracker=VelocityTracker.obtain();hadMultiple=false;glide=null;excessX=0f;excessY=0f}
        tracker?.addMovement(event)
        scale.onTouchEvent(event)
        when(event.actionMasked){
            MotionEvent.ACTION_DOWN->{parent?.requestDisallowInterceptTouchEvent(true);activePointer=event.getPointerId(0);lastX=event.x;lastY=event.y;downX=event.x;downY=event.y;moved=false}
            MotionEvent.ACTION_POINTER_DOWN->{moved=true;hadMultiple=true;stopFollow()}
            MotionEvent.ACTION_MOVE->{val i=event.findPointerIndex(activePointer);if(i>=0){val x=event.getX(i);val y=event.getY(i);if(hypot(x-downX,y-downY)>slop)moved=true;if(moved&&!scale.isInProgress&&event.pointerCount==1){stopFollow();dragCamera(x-lastX,y-lastY)};lastX=x;lastY=y}}
            MotionEvent.ACTION_POINTER_UP->{moved=true;val i=if(event.actionIndex==0)1 else 0;if(i<event.pointerCount){activePointer=event.getPointerId(i);lastX=event.getX(i);lastY=event.getY(i)}}
            MotionEvent.ACTION_UP->{
                parent?.requestDisallowInterceptTouchEvent(false);activePointer=-1
                val destination = if (moved && !hadMultiple && sectorSwipe != null) WorldSectorNavigation.next(bounds,pose,excessX,excessY,48f*density) else null
                if (destination != null) {
                    tracker?.recycle(); tracker=null; glide=null
                    sectorSwipe?.invoke(destination)
                    return true
                }
                if(moved&&!hadMultiple&&(continuous||ambientEnabled)){tracker?.computeCurrentVelocity(1000);glide=tracker?.let{cameraGlide(projection(),it.xVelocity,it.yVelocity,SystemClock.elapsedRealtime())};if(glide!=null)invalidate()}
                tracker?.recycle();tracker=null
                if(!moved){
                    performClick();prepareGeometry()
                    if(landSelection&&groundAt(event.x,event.y))return true
                    val hits=staticLayers.asReversed().filter{opaqueHit(it.bitmap,it.box,event.x,event.y)}
                    val top=hits.firstOrNull()
                    val marker=tileMarkerHits.asReversed().firstOrNull { hit ->
                        hit.bounds.contains(event.x,event.y) && (hit.sprite==null || hit.spriteBox!=null && (hit.depth ?: 0f)>=(top?.depth ?: Float.NEGATIVE_INFINITY) && opaqueHit(hit.sprite,hit.spriteBox,event.x,event.y))
                    }
                    if(marker!=null&&marker.sprite==null&&groundClick!=null){groundClick?.invoke(marker.x,marker.y);return true}
                    // UI plates are interactive only when actually drawn. Transparent pixels of world art are not hits.
                    val plate=landmarkPlateHit(drawnPlates,event.x,event.y)
                    if(plate!=null){landmarkClick?.invoke(plate.id);return true}
                    val hitNow=clock()
                    val corpsHit=drawnCorps.filter { mark ->
                        if(mark.mark.fieldExpires?.let{hitNow>=it}==true || mark.mark.observed && hitNow>=mark.mark.arrive || mark.mark.returnEnd?.let{hitNow>=it}==true)return@filter false
                        opaqueHit(mark.bitmap,mark.box,event.x,event.y)
                    }.lastOrNull()
                    val cartHit=renderCarts(clock()).filter{opaqueCartHit(it,event.x,event.y)}.maxWithOrNull(compareBy<RenderCart>{it.point.y}.thenBy{it.journey.id})
                    val pickedLandmark=top?.landmark
                    when {
                        corpsHit!=null && corpsHit.point.y>=(top?.depth ?: Float.NEGATIVE_INFINITY) && corpsHit.point.y>=(cartHit?.point?.y ?: Float.NEGATIVE_INFINITY) && corpsHit.point.y>(marker?.depth ?: Float.NEGATIVE_INFINITY) && (marchClick!=null||observedMarchClick!=null||fieldMarchClick!=null)->{
                            if(corpsHit.mark.fieldId!=null)fieldMarchClick?.invoke(corpsHit.mark.fieldId) else {
                                if(corpsHit.mark.observed)observedMarchClick?.invoke() else marchClick?.invoke()
                            }
                        }
                        cartHit!=null&&cartHit.point.y>=(top?.depth?:Float.NEGATIVE_INFINITY)&&cartHit.point.y>(marker?.depth ?: Float.NEGATIVE_INFINITY)&&caravanClick!=null->caravanClick?.invoke(cartHit.journey.id)
                        marker!=null&&groundClick!=null->groundClick?.invoke(marker.x,marker.y)
                        pickedLandmark!=null->landmarkClick?.invoke(pickedLandmark.id)
                        top?.isHome==true->onHome()
                        top?.site!=null->onSites(hits.mapNotNull{it.site?.id})
                        else->{
                            val nearest=positioned.filter{resourceVisible(it.site.resource)&&it.box.width<24*density}.minByOrNull{hypot(it.point.x-event.x,it.point.y-event.y)}?.takeIf{hypot(it.point.x-event.x,it.point.y-event.y)<=18f*density}
                            if(nearest!=null)onSites(listOf(nearest.site.id)) else groundAt(event.x,event.y)
                        }
                    }
                }
            }
            MotionEvent.ACTION_CANCEL->{activePointer=-1;tracker?.recycle();tracker=null;glide=null;parent?.requestDisallowInterceptTouchEvent(false);moved=true}
        };return true
    }
    override fun performClick():Boolean{super.performClick();return true}
}
