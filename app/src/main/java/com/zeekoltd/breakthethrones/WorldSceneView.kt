package com.zeekoltd.breakthethrones

import android.content.Context
import android.content.res.Resources
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.view.ViewConfiguration
import java.util.Locale
import kotlin.math.hypot
import kotlin.math.sin
import kotlin.math.cos

/** Cache decoded immutable art, avoiding a large re-decode every time a site detail closes. */
private object WorldSceneAssets {
    private val bitmaps=mutableMapOf<Int,Bitmap>()
    @Synchronized fun art(resources:Resources,id:Int):Bitmap=bitmaps.getOrPut(id){BitmapFactory.decodeResource(resources,id,BitmapFactory.Options().apply{inScaled=false})}
}
/** Shared renderer: no local storage, JSON, network, or changes to game rules. */
internal open class WorldSceneView(
    context:Context, private val home:WorldPoint, sites:List<WorldMapSite>,
    private val journey:WorldMapJourney?, private val clock:()->Long,
    private val onSites:(List<String>)->Unit
):View(context) {
    private data class DrawSite(val site:WorldMapSite,val point:WorldPoint,val bitmap:Bitmap,val box:WorldSpriteRect)
    private val nodes=sites.distinctBy{it.id}
    // Preview keeps the existing loaded sectors; never imply that unloaded places have real content.
    private val bounds=WorldBounds(
        ((nodes.minOfOrNull{it.visualPoint.x.toInt()} ?: home.x.toInt())-12).toFloat().coerceIn(0f,home.x),
        ((nodes.maxOfOrNull{it.visualPoint.x.toInt()} ?: home.x.toInt())+12).toFloat().coerceIn(home.x,999f),
        ((nodes.minOfOrNull{it.visualPoint.y.toInt()} ?: home.y.toInt())-12).toFloat().coerceIn(0f,home.y),
        ((nodes.maxOfOrNull{it.visualPoint.y.toInt()} ?: home.y.toInt())+12).toFloat().coerceIn(home.y,999f))
    private var pose=WorldCameraPose(home.x,home.y,1f)
    private var filter:String?=null
    private var onCameraChanged:((WorldCameraPose,String?)->Unit)?=null
    internal fun restoreCamera(saved:WorldCameraPose?,savedFilter:String?,listener:(WorldCameraPose,String?)->Unit){
        if(saved!=null&&saved.x.isFinite()&&saved.y.isFinite()&&saved.zoom.isFinite())pose=bounds.clamp(saved)
        filter=savedFilter?.takeIf{it in setOf("wheat","iron","gold")};onCameraChanged=listener;invalidateGeometry()
    }
    internal fun selectedResource():String?=filter
    private fun projection()=WorldProjection(width,height,pose)
    private fun updatePose(next:WorldCameraPose){if(next==pose)return;pose=next;onCameraChanged?.invoke(pose,filter);invalidateGeometry()}
    fun filterResource(resource:String?){filter=resource;onCameraChanged?.invoke(pose,filter);invalidate()}
    fun changeZoom(multiplier:Float){updatePose(projection().zoomAt(multiplier,width/2f,height/2f,bounds))}
    fun centerHome(){updatePose(WorldCameraPose(home.x,home.y,1f))}

    private val p=Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val density=resources.displayMetrics.density
    private fun art(id:Int):Bitmap=WorldSceneAssets.art(resources,id)
    private val terrain=art(R.drawable.btt_world_flatland)
    private val castle=art(R.drawable.city_building_castle)
    private val wheat=art(R.drawable.city_building_wheat)
    private val iron=art(R.drawable.city_building_iron)
    private val gold=art(R.drawable.city_building_gold)
    private val cartAtlasIds=intArrayOf(R.drawable.btt_world_cart_walk_0,R.drawable.btt_world_cart_walk_1,R.drawable.btt_world_cart_walk_2)
    // Decode once on opening an active route, not while it is turning between atlases.
    private val cartAtlases=if(journey!=null)cartAtlasIds.map { art(it) } else emptyList()
    private val sourceRect=Rect()
    private val terrainShader=BitmapShader(terrain,Shader.TileMode.REPEAT,Shader.TileMode.REPEAT)
    private val terrainPaint=Paint(Paint.FILTER_BITMAP_FLAG).apply{shader=terrainShader}
    private val matrix=Matrix()
    private val rect=RectF()
    private var positioned=emptyList<DrawSite>()
    private var homePoint=WorldPoint(0f,0f)
    private var homeBox=WorldSpriteRect(0f,0f,0f,0f)
    private var targetPoint:WorldPoint?=null
    private var factor=1f
    private var geometryDirty=true
    private fun invalidateGeometry(){geometryDirty=true;invalidate()}
    override fun onSizeChanged(w:Int,h:Int,oldw:Int,oldh:Int){super.onSizeChanged(w,h,oldw,oldh);geometryDirty=true}
    private fun bitmapFor(key:String)=when(key){"wheat"->wheat;"iron"->iron;else->gold}
    private fun aspect(b:Bitmap)=b.height.toFloat()/b.width
    private fun prepareGeometry(){
        if(!geometryDirty)return
        geometryDirty=false
        val t=projection();factor=t.factor
        homePoint=t.screen(home.x,home.y)
        homeBox=worldSpriteRect(homePoint,factor,WorldSceneScale.CASTLE_WIDTH,aspect(castle))
        // Use immutable world-space anchors supplied by the source; never shift with zoom.
        positioned=nodes.map{n->val point=t.screen(n.visualPoint.x,n.visualPoint.y);val bitmap=bitmapFor(n.resource);DrawSite(n,point,bitmap,worldSpriteRect(point,factor,WorldSceneScale.SITE_WIDTH,aspect(bitmap)))}.sortedWith(compareBy<DrawSite>{it.point.y}.thenBy{it.site.id})
        targetPoint=journey?.target?.let{target->val point=nodes.firstOrNull{it.x.toFloat()==target.x&&it.y.toFloat()==target.y}?.visualPoint ?: target;resourceApproach(homePoint,t.screen(point.x,point.y),factor)}
        val origin=t.screen(0f,0f)
        matrix.setScale(t.factor*WorldSceneScale.TEXTURE_UNITS/terrain.width,t.verticalFactor*WorldSceneScale.TEXTURE_UNITS/terrain.height)
        matrix.postTranslate(origin.x,origin.y);terrainShader.setLocalMatrix(matrix)
    }
    private fun drawSprite(c:Canvas,b:Bitmap,box:WorldSpriteRect){
        if(box.right<0f||box.left>width||box.bottom<0f||box.top>height)return
        rect.set(box.left,box.top,box.right,box.bottom);p.alpha=255;c.drawBitmap(b,null,rect,p)
    }
    /** Contact shadow follows the projected footprint, independent of the height of the art. */
    private fun contactShadow(c:Canvas,point:WorldPoint,worldWidth:Float,worldDepth:Float){
        val w=worldWidth*factor;val h=worldDepth*factor*WorldSceneScale.GROUND_Y
        if(point.x+w<0f||point.x-w>width||point.y+h<0f||point.y-h>height)return
        p.color=0x22533A23; c.drawOval(point.x-w*.56f,point.y-h*.47f,point.x+w*.56f,point.y+h*.47f,p)
        p.color=0x39533A23; c.drawOval(point.x-w*.43f,point.y-h*.32f,point.x+w*.43f,point.y+h*.32f,p)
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
    private fun label(c:Canvas,text:String,cx:Float,cy:Float){
        p.textSize=11f*density;p.textAlign=Paint.Align.CENTER
        val half=p.measureText(text)/2f+5*density
        val px=if(half*2>width)width/2f else cx.coerceIn(half,width-half)
        p.color=0xE62A1D12.toInt();c.drawRoundRect(px-half,cy-13*density,px+half,cy+4*density,4*density,4*density,p)
        p.color=0xFFFFE6AD.toInt();c.drawText(text,px,cy,p);p.textAlign=Paint.Align.LEFT
    }
    private fun time(ms:Long):String {val sec=(ms.coerceAtLeast(0L)+999L)/1000L;return String.format(Locale.US,"%02d:%02d:%02d",sec/3600L,sec/60L%60L,sec%60L)}
    override fun onDraw(canvas:Canvas){
        super.onDraw(canvas);if(width<=0||height<=0)return
        prepareGeometry()
        canvas.drawColor(0xFFBFA271.toInt());canvas.drawRect(0f,0f,width.toFloat(),height.toFloat(),terrainPaint)
        val now=clock();val timeline=journey?.timeline;val frame=timeline?.at(now);val target=targetPoint
        val active=frame!=null&&frame.phase!=CaravanPhase.COMPLETE&&target!=null
        val visual=if(active&&target!=null&&frame!=null&&timeline!=null)caravanScenePose(homePoint,target,factor,timeline,frame,now) else null
        val cartPoint=visual?.point;val motion=visual?.motion
        if(active&&target!=null&&cartPoint!=null&&frame!=null&&timeline!=null){
            p.color=0x605D462A.toInt();p.strokeWidth=(factor*.13f).coerceAtLeast(.7f)
            if(frame.phase==CaravanPhase.OUTBOUND)canvas.drawLine(cartPoint.x,cartPoint.y,target.x,target.y,p)
            else if(frame.phase==CaravanPhase.RETURNING){
                // Show the same curved lane that the cart actually follows, only the remaining part.
                var previous:WorldPoint=cartPoint
                for(i in 1..16){
                    val q=frame.position*(1f-i/16f)
                    val next=caravanScenePose(homePoint,target,factor,timeline,frame.copy(position=q),now).point
                    canvas.drawLine(previous.x,previous.y,next.x,next.y,p);previous=next
                }
            }
        }
        // Shadows are painted on the ground before any building, never over a neighboring sprite.
        contactShadow(canvas,homePoint,WorldSceneScale.CASTLE_WIDTH,5.3f)
        for(n in positioned)if(filter==null||n.site.resource==filter)contactShadow(canvas,n.point,WorldSceneScale.SITE_WIDTH,2.8f)
        if(cartPoint!=null&&motion!=null)cartShadow(canvas,cartPoint,motion.heading)
        var castleDrawn=false;var cartDrawn=false
        fun drawHome(){drawSprite(canvas,castle,homeBox);castleDrawn=true}
        fun drawCart(){
            val point=cartPoint ?: return
            val pose=motion ?: return
            drawAnimatedCart(canvas,point,pose);cartDrawn=true
        }
        // All objects share the ground-Y painter ordering; even moving carts can pass behind a building.
        for(n in positioned){
            if(!castleDrawn&&homePoint.y<=n.point.y){if(!cartDrawn&&cartPoint!=null&&cartPoint.y<homePoint.y)drawCart();drawHome()}
            if(!cartDrawn&&cartPoint!=null&&cartPoint.y<n.point.y)drawCart()
            if(filter==null||n.site.resource==filter)drawSprite(canvas,n.bitmap,n.box)
        }
        if(!castleDrawn){if(!cartDrawn&&cartPoint!=null&&cartPoint.y<homePoint.y)drawCart();drawHome()}
        if(!cartDrawn&&cartPoint!=null)drawCart()
        if(homePoint.x in 0f..width.toFloat()&&homePoint.y in 0f..height.toFloat())label(canvas,"${home.x.toInt()},${home.y.toInt()}",homePoint.x,homeBox.bottom+15*density)
        if(active&&frame!=null){label(canvas,time(frame.remainingMs),width/2f,18f*density);if(isAttachedToWindow&&isShown&&windowVisibility==VISIBLE)postInvalidateDelayed(if(frame.phase==CaravanPhase.GATHERING && motion?.turning!=true) minOf(250L, (frame.phaseRemainingMs-WorldMotionArt.TURN_MS).coerceAtLeast(33L)) else 33L)}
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
            moved=true;updatePose(projection().zoomAt(detector.scaleFactor,detector.focusX,detector.focusY,bounds,focusX,focusY));focusX=detector.focusX;focusY=detector.focusY;return true
        }
    }).apply{isQuickScaleEnabled=false}
    override fun onTouchEvent(event:MotionEvent):Boolean{
        scale.onTouchEvent(event)
        when(event.actionMasked){
            MotionEvent.ACTION_DOWN->{parent?.requestDisallowInterceptTouchEvent(true);activePointer=event.getPointerId(0);lastX=event.x;lastY=event.y;downX=event.x;downY=event.y;moved=false}
            MotionEvent.ACTION_POINTER_DOWN->moved=true
            MotionEvent.ACTION_MOVE->{val i=event.findPointerIndex(activePointer);if(i>=0){val x=event.getX(i);val y=event.getY(i);if(hypot(x-downX,y-downY)>slop)moved=true;if(moved&&!scale.isInProgress&&event.pointerCount==1)updatePose(projection().pan(x-lastX,y-lastY,bounds));lastX=x;lastY=y}}
            MotionEvent.ACTION_POINTER_UP->{moved=true;val i=if(event.actionIndex==0)1 else 0;if(i<event.pointerCount){activePointer=event.getPointerId(i);lastX=event.getX(i);lastY=event.getY(i)}}
            MotionEvent.ACTION_UP->{
                parent?.requestDisallowInterceptTouchEvent(false);activePointer=-1
                if(!moved){performClick();prepareGeometry();val visible=positioned.filter{filter==null||it.site.resource==filter}
                    // If dense data still overlaps, offer all intersecting sites without moving them on tap.
                    val hits=visible.asReversed().filter{it.box.contains(event.x,event.y,3f*density)}
                    if(hits.isNotEmpty())onSites(hits.map{it.site.id})else{
                        val nearest=visible.minByOrNull{hypot(it.point.x-event.x,it.point.y-event.y)}?.takeIf{hypot(it.point.x-event.x,it.point.y-event.y)<=18f*density}
                        if(nearest!=null)onSites(listOf(nearest.site.id))
                    }
                }
            }
            MotionEvent.ACTION_CANCEL->{activePointer=-1;parent?.requestDisallowInterceptTouchEvent(false);moved=true}
        };return true
    }
    override fun performClick():Boolean{super.performClick();return true}
}
