package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.view.ViewConfiguration
import org.json.JSONObject
import java.util.Locale
import kotlin.math.hypot

/** Local atlas: stable world projection, focus-preserving zoom, bounded camera and live timeline. */
class OfflineWorldMap(context: Context, home: JSONObject, nodes: List<JSONObject>, expedition: JSONObject?, private val clock: () -> Long = { System.currentTimeMillis() }, private val onSites: (List<String>) -> Unit = {}) : View(context) {
    private data class Site(val id: String, val x: Int, val y: Int, val resource: String)
    private data class PositionedSite(val site: Site, val point: WorldPoint)
    private val hx = home.optInt("x",500).coerceIn(0,999)
    private val hy = home.optInt("y",500).coerceIn(0,999)
    private val sites = nodes.mapNotNull { n ->
        val id=n.optString("id"); val x=n.optInt("x",-1); val y=n.optInt("y",-1)
        if(id.isNotBlank() && x in 0..999 && y in 0..999 && n.optString("resource") in setOf("wheat","iron","gold")) Site(id,x,y,n.optString("resource")) else null
    }.distinctBy { it.id }
    private val groups = sites.groupBy { (it.x/32) to (it.y/32) }.values.map { it.sortedBy { site -> site.id } }
    private val bounds = WorldBounds(
        ((sites.minOfOrNull { it.x } ?: hx)-12).coerceIn(0,hx).toFloat(),
        ((sites.maxOfOrNull { it.x } ?: hx)+12).coerceIn(hx,999).toFloat(),
        ((sites.minOfOrNull { it.y } ?: hy)-12).coerceIn(0,hy).toFloat(),
        ((sites.maxOfOrNull { it.y } ?: hy)+12).coerceIn(hy,999).toFloat())
    private var pose=WorldCameraPose(hx.toFloat(),hy.toFloat(),1f)
    private var onCameraChanged: ((WorldCameraPose,String?) -> Unit)? = null
    private var filter: String? = null
    internal fun restoreCamera(saved: WorldCameraPose?, savedFilter:String?, listener:(WorldCameraPose,String?)->Unit) {
        if(saved!=null)pose=bounds.clamp(saved)
        filter=savedFilter?.takeIf { it in setOf("wheat","iron","gold") }
        onCameraChanged=listener
        invalidateGeometry()
    }
    internal fun selectedResource(): String? = filter
    private fun updatePose(next: WorldCameraPose) {
        if(next==pose)return
        pose=next;onCameraChanged?.invoke(pose,filter);invalidateGeometry()
    }
    private fun projection() = WorldProjection(width,height,pose)
    fun filterResource(resource:String?) { filter=resource;onCameraChanged?.invoke(pose,filter);invalidate() }
    fun changeZoom(multiplier:Float) { updatePose(projection().zoomAt(multiplier,width/2f,height/2f,bounds)) }
    fun centerHome() { updatePose(WorldCameraPose(hx.toFloat(),hy.toFloat(),1f)) }
    private val destination=expedition?.let { e -> val x=e.optInt("x",-1);val y=e.optInt("y",-1);if(x in 0..999&&y in 0..999)x to y else null }
    private val timeline=expedition?.let { e -> CaravanTimeline(e.optLong("startsAtMs"),e.optLong("arrivesAtMs"),e.optLong("gatherEndsAtMs",e.optLong("arrivesAtMs")+60000L),e.optLong("endsAtMs")) }
    private val p=Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val density=resources.displayMetrics.density
    private fun art(id:Int,sample:Int=2):Bitmap=BitmapFactory.decodeResource(resources,id,BitmapFactory.Options().apply{inSampleSize=sample;inScaled=false})
    private val terrain=art(R.drawable.bg_battlefield_1)
    private val castle=art(R.drawable.city_building_castle,4)
    private val wheat=art(R.drawable.img_node_wheat,2)
    private val iron=art(R.drawable.img_node_iron,2)
    private val gold=art(R.drawable.img_node_gold,2)
    private val outbound=art(R.drawable.ic_legion_gather_go,2)
    private val returning=art(R.drawable.ic_legion_gather_back,2)
    private val terrainShader=BitmapShader(terrain,Shader.TileMode.MIRROR,Shader.TileMode.MIRROR)
    private val terrainPaint=Paint(Paint.FILTER_BITMAP_FLAG).apply{shader=terrainShader}
    private val matrix=Matrix()
    private val rect=RectF()
    private var positioned=emptyList<PositionedSite>()
    private var homePoint=WorldPoint(0f,0f)
    private var iconSize=0f
    private var castleSize=0f
    private var geometryDirty=true
    private fun invalidateGeometry(){geometryDirty=true;invalidate()}
    override fun onSizeChanged(w:Int,h:Int,oldw:Int,oldh:Int){super.onSizeChanged(w,h,oldw,oldh);geometryDirty=true}
    private fun prepareGeometry(){
        if(!geometryDirty)return
        geometryDirty=false
        val transform=projection();iconSize=(transform.factor*5f).coerceIn(20f*density,48f*density)
        castleSize=(transform.factor*12f).coerceIn(46f*density,92f*density)
        homePoint=transform.screen(hx.toFloat(),hy.toFloat())
        positioned=groups.flatMap { group ->
            val spread=(iconSize*1.04f-2f*transform.factor).coerceAtLeast(0f)
            group.mapIndexed { i,n -> val point=transform.screen(n.x.toFloat(),n.y.toFloat());PositionedSite(n,point.copy(x=point.x+(i-(group.size-1)/2f)*spread)) }
        }.sortedBy{it.point.y}
        // World origin determines texture position; the same transform drives scenery, sprites and taps.
        val tileScale=(transform.factor*140f/terrain.width).coerceAtLeast(.01f)
        val origin=transform.screen(hx.toFloat(),hy.toFloat())
        matrix.setScale(tileScale,tileScale);matrix.postTranslate(origin.x-terrain.width*tileScale/2f,origin.y-terrain.height*tileScale/2f);terrainShader.setLocalMatrix(matrix)
    }
    private fun sprite(c:Canvas,b:Bitmap,point:WorldPoint,size:Float,anchor:Float=.72f){
        val h=size*b.height.toFloat()/b.width
        if(point.x < -size || point.x > width+size || point.y < -h || point.y > height+h)return
        rect.set(point.x-size/2f,point.y-h*anchor,point.x+size/2f,point.y+h*(1f-anchor))
        p.alpha=255;c.drawBitmap(b,null,rect,p)
    }
    private fun label(c:Canvas,text:String,cx:Float,cy:Float){
        p.textSize=11f*density;p.textAlign=Paint.Align.CENTER
        val half=p.measureText(text)/2f+5*density
        val px=if(half*2>width)width/2f else cx.coerceIn(half,width-half)
        p.color=0xE62A1D12.toInt();c.drawRoundRect(px-half,cy-13*density,px+half,cy+4*density,4*density,4*density,p)
        p.color=0xFFFFE6AD.toInt();c.drawText(text,px,cy,p);p.textAlign=Paint.Align.LEFT
    }
    private fun time(ms:Long):String {val sec=(ms.coerceAtLeast(0L)+999L)/1000L;return String.format(Locale.US,"%02d:%02d:%02d",sec/3600L,sec/60L%60L,sec%60L)}
    private fun resourceArt(key:String)=when(key){"wheat"->wheat;"iron"->iron;else->gold}
    override fun onDraw(canvas:Canvas){
        super.onDraw(canvas);if(width<=0||height<=0)return
        prepareGeometry()
        canvas.drawColor(0xFF796B40.toInt());canvas.drawRect(0f,0f,width.toFloat(),height.toFloat(),terrainPaint)
        val frame=timeline?.at(clock())
        val target=destination?.let{ (tx,ty) -> positioned.firstOrNull{it.site.x==tx&&it.site.y==ty}?.point ?: projection().screen(tx.toFloat(),ty.toFloat()) }
        if(frame!=null&&frame.phase!=CaravanPhase.COMPLETE&&target!=null){
            p.color=0xCC5C381B.toInt();p.strokeWidth=3.2f*density;canvas.drawLine(homePoint.x,homePoint.y,target.x,target.y,p)
            p.color=0xFFFFDE91.toInt();p.strokeWidth=1.4f*density;canvas.drawLine(homePoint.x,homePoint.y,target.x,target.y,p)
        }
        // Painter's order by ground Y. Keep the castle in the same scene ordering as resource sites.
        var castleDrawn=false
        for(n in positioned){
            if(!castleDrawn&&homePoint.y<=n.point.y){sprite(canvas,castle,homePoint,castleSize);castleDrawn=true}
            if(filter==null||n.site.resource==filter)sprite(canvas,resourceArt(n.site.resource),n.point,iconSize)
        }
        if(!castleDrawn)sprite(canvas,castle,homePoint,castleSize)
        if(homePoint.x in 0f..width.toFloat()&&homePoint.y in 0f..height.toFloat())label(canvas,"$hx,$hy",homePoint.x,homePoint.y+castleSize*.32f)
        if(frame!=null&&frame.phase!=CaravanPhase.COMPLETE&&target!=null){
            val point=WorldPoint(homePoint.x+(target.x-homePoint.x)*frame.position,homePoint.y+(target.y-homePoint.y)*frame.position)
            val moving=frame.phase!=CaravanPhase.GATHERING
            // The two approved sprites remain upright; never rotate or stretch a perspective sprite.
            sprite(canvas,if(frame.phase==CaravanPhase.RETURNING)returning else outbound,point,42f*density,.60f)
            if(!moving){
                p.color=0xCC302519.toInt();canvas.drawCircle(point.x,point.y+12*density,10*density,p)
                p.color=0xFFFFDA88.toInt();canvas.drawCircle(point.x,point.y+12*density,7*density,p)
            }
            label(canvas,time(frame.remainingMs),width/2f,18f*density)
            if(isAttachedToWindow&&isShown&&windowVisibility==VISIBLE)postInvalidateDelayed(if(moving)33L else 250L)
        }
        p.color=0xAA382516.toInt();canvas.drawCircle(width-24*density,24*density,19*density,p)
        p.color=0xFFFFD889.toInt();p.strokeWidth=density;canvas.drawLine(width-24*density,10*density,width-24*density,36*density,p);canvas.drawLine(width-37*density,24*density,width-11*density,24*density,p)
        p.textSize=10*density;p.textAlign=Paint.Align.CENTER;canvas.drawText("N",width-24*density,11*density,p);p.textAlign=Paint.Align.LEFT
    }
    override fun onWindowVisibilityChanged(visibility:Int){super.onWindowVisibilityChanged(visibility);if(visibility==VISIBLE)invalidate()}
    private var activePointer=-1
    private var lastX=0f;private var lastY=0f;private var downX=0f;private var downY=0f;private var moved=false
    private var focusX=0f;private var focusY=0f
    private val slop=ViewConfiguration.get(context).scaledTouchSlop
    private val scale=ScaleGestureDetector(context,object:ScaleGestureDetector.SimpleOnScaleGestureListener(){
        override fun onScaleBegin(detector:ScaleGestureDetector):Boolean{moved=true;focusX=detector.focusX;focusY=detector.focusY;return true}
        override fun onScale(detector:ScaleGestureDetector):Boolean{
            moved=true
            updatePose(projection().zoomAt(detector.scaleFactor,detector.focusX,detector.focusY,bounds,focusX,focusY))
            focusX=detector.focusX;focusY=detector.focusY;return true
        }
    })
    override fun onTouchEvent(event:MotionEvent):Boolean{
        scale.onTouchEvent(event)
        when(event.actionMasked){
            MotionEvent.ACTION_DOWN->{parent?.requestDisallowInterceptTouchEvent(true);activePointer=event.getPointerId(0);lastX=event.x;lastY=event.y;downX=event.x;downY=event.y;moved=false}
            MotionEvent.ACTION_POINTER_DOWN->moved=true
            MotionEvent.ACTION_MOVE->{
                val i=event.findPointerIndex(activePointer)
                if(i>=0){val x=event.getX(i);val y=event.getY(i);if(hypot(x-downX,y-downY)>slop)moved=true
                    if(moved&&!scale.isInProgress&&event.pointerCount==1)updatePose(projection().pan(x-lastX,y-lastY,bounds))
                    lastX=x;lastY=y}
            }
            MotionEvent.ACTION_POINTER_UP->{moved=true;val i=if(event.actionIndex==0)1 else 0;if(i<event.pointerCount){activePointer=event.getPointerId(i);lastX=event.getX(i);lastY=event.getY(i)}}
            MotionEvent.ACTION_UP->{
                parent?.requestDisallowInterceptTouchEvent(false);activePointer=-1
                if(!moved){performClick();prepareGeometry()
                    val visible=positioned.filter{filter==null||it.site.resource==filter}
                    // Hit-test the same rectangle used to draw each sprite, not just its ground anchor.
                    // The last drawn object wins if two sprites overlap.
                    val hit=visible.lastOrNull { n->
                        val bitmap=resourceArt(n.site.resource);val h=iconSize*bitmap.height.toFloat()/bitmap.width
                        val pad=4f*density
                        event.x>=n.point.x-iconSize/2f-pad && event.x<=n.point.x+iconSize/2f+pad && event.y>=n.point.y-h*.72f-pad && event.y<=n.point.y+h*.28f+pad
                    }
                    val nearest=hit?:visible.minByOrNull{hypot(it.point.x-event.x,it.point.y-event.y)}?.takeIf{hypot(it.point.x-event.x,it.point.y-event.y)<=24f*density}
                    if(nearest!=null)onSites(listOf(nearest.site.id))
                }
            }
            MotionEvent.ACTION_CANCEL->{activePointer=-1;parent?.requestDisallowInterceptTouchEvent(false);moved=true}
        };return true
    }
    override fun performClick():Boolean{super.performClick();return true}
}
