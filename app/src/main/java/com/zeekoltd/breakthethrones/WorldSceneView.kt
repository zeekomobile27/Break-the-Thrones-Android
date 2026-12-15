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

/** Cache decoded immutable art, avoiding a large re-decode every time a site detail closes. */
private object WorldSceneAssets {
    private val bitmaps=mutableMapOf<Int,Bitmap>()
    @Synchronized fun art(resources:Resources,id:Int):Bitmap=bitmaps.getOrPut(id){BitmapFactory.decodeResource(resources,id,BitmapFactory.Options().apply{inScaled=false;inPreferredConfig=Bitmap.Config.ARGB_8888})}
}
/** Shared renderer: no local storage, JSON, network, or changes to game rules. */
internal open class WorldSceneView(
    context:Context, private val home:WorldPoint, sites:List<WorldMapSite>,
    private val journey:WorldMapJourney?, private val clock:()->Long,
    private val resourceNames:Map<String,String>, private val onHome:()->Unit,
    private val onSites:(List<String>)->Unit, private val fullRealm:Boolean=false, suppliedIndex:WorldSiteIndex?=null
):View(context) {
    private data class DrawSite(val site:WorldMapSite,val point:WorldPoint,val bitmap:Bitmap,val box:WorldSpriteRect,val contact:Path)
    private val index=suppliedIndex ?: WorldSiteIndex(sites.distinctBy{it.id})
    private val nodes=index.sites
    // Preview keeps the existing loaded sectors; never imply that unloaded places have real content.
    private val bounds=if(fullRealm)WorldBounds(0f,999f,0f,999f) else WorldBounds(
        ((nodes.minOfOrNull{it.visualPoint.x.toInt()} ?: home.x.toInt())-12).toFloat().coerceIn(0f,home.x),
        ((nodes.maxOfOrNull{it.visualPoint.x.toInt()} ?: home.x.toInt())+12).toFloat().coerceIn(home.x,999f),
        ((nodes.minOfOrNull{it.visualPoint.y.toInt()} ?: home.y.toInt())-12).toFloat().coerceIn(0f,home.y),
        ((nodes.maxOfOrNull{it.visualPoint.y.toInt()} ?: home.y.toInt())+12).toFloat().coerceIn(home.y,999f))
    private var pose=WorldCameraPose(home.x,home.y,1f)
    private var ambientEnabled=true
    private var glide:CameraGlide?=null
    private var flocks=emptyList<DesertFlock>()
    private var follow=false
    private var followListener:((Boolean)->Unit)?=null
    private var lastFollowAt=0L
    fun setAmbientEnabled(enabled:Boolean){ambientEnabled=enabled;if(!enabled)glide=null;invalidate()}
    fun setCaravanFollow(enabled:Boolean,listener:((Boolean)->Unit)?=null){
        followListener=listener ?: followListener
        glide=null;follow=enabled&&journey!=null&&journey.timeline.at(clock()).phase!=CaravanPhase.COMPLETE
        if(follow){val j=journey ?: return;val point=index.at(j.target.x.toInt(),j.target.y.toInt())?.visualPoint ?: j.target;val at=worldCaravanFocus(home,point,j.timeline,clock());updatePose(bounds.clamp(pose.copy(x=at.x,y=at.y)))}
        followListener?.invoke(follow);invalidate()
    }
    private fun stopFollow(){if(follow){follow=false;followListener?.invoke(false)}}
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
    fun changeZoom(multiplier:Float){glide=null;updatePose(projection().zoomAt(multiplier,width/2f,height/2f,bounds))}
    fun centerHome(){stopFollow();glide=null;updatePose(WorldCameraPose(home.x,home.y,1f))}

    private val p=Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val density=resources.displayMetrics.density
    private fun art(id:Int):Bitmap=WorldSceneAssets.art(resources,id)
    private val terrain=art(R.drawable.btt_world_flatland)
    private val scrub=listOf(R.drawable.btt_world_scrub_0,R.drawable.btt_world_scrub_1,R.drawable.btt_world_scrub_2,R.drawable.btt_world_scrub_3).map{art(it)}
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
    private var groundDetails=emptyList<Pair<Bitmap,WorldSpriteRect>>()
    private var homeContact=Path()
    private val contactPaint=Paint(Paint.ANTI_ALIAS_FLAG).apply{strokeJoin=Paint.Join.ROUND;strokeCap=Paint.Cap.ROUND}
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
        homeContact=buildContactPath(homeBox,"castle")
        // Use immutable world-space anchors supplied by the source; never shift with zoom.
        val near=t.world(0f,0f);val far=t.world(width.toFloat(),height.toFloat())
        flocks=desertFlocks(near.x,near.y,far.x,far.y)
        val visible=index.visible(near.x-18f,near.y-30f,far.x+18f,far.y+30f)
        positioned=visible.map{n->val point=t.screen(n.visualPoint.x,n.visualPoint.y);val bitmap=bitmapFor(n.resource);val box=worldSpriteRect(point,factor,WorldSceneScale.SITE_WIDTH,aspect(bitmap));DrawSite(n,point,bitmap,box,buildContactPath(box,n.resource))}.sortedWith(compareBy<DrawSite>{it.point.y}.thenBy{it.site.id})
        targetPoint=journey?.target?.let{target->val point=index.at(target.x.toInt(),target.y.toInt())?.visualPoint ?: target;resourceApproach(homePoint,t.screen(point.x,point.y),factor)}
        groundDetails=groundDecorations(near.x,near.y,far.x,far.y,home,visible).map{d->
            val point=t.screen(d.point.x,d.point.y);scrub[d.art] to worldSpriteRect(point,factor,d.size,1f,.55f)
        }
        val origin=t.screen(0f,0f)
        matrix.setScale(t.factor*WorldSceneScale.TEXTURE_UNITS/terrain.width,t.verticalFactor*WorldSceneScale.TEXTURE_UNITS/terrain.height)
        matrix.postTranslate(origin.x,origin.y);terrainShader.setLocalMatrix(matrix)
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
    override fun onDraw(canvas:Canvas){
        super.onDraw(canvas);if(width<=0||height<=0)return
        val mono=SystemClock.elapsedRealtime()
        glide?.let{g->updatePose(g.at(mono,bounds));if(g.finished(mono))glide=null}
        if(follow&&mono-lastFollowAt>=33L){
            lastFollowAt=mono
            val j=journey
            if(j==null||j.timeline.at(clock()).phase==CaravanPhase.COMPLETE)stopFollow()
            else {val target=index.at(j.target.x.toInt(),j.target.y.toInt())?.visualPoint ?: j.target
                val at=worldCaravanFocus(home,target,j.timeline,clock());updatePose(followCamera(projection(),at,bounds))
            }
        }
        prepareGeometry()
        canvas.drawColor(0xFFBFA271.toInt());canvas.drawRect(0f,0f,width.toFloat(),height.toFloat(),terrainPaint)
        for((bitmap,box) in groundDetails)drawSprite(canvas,bitmap,box)
        val now=clock();val timeline=journey?.timeline;val frame=timeline?.at(now);val target=targetPoint
        val active=frame!=null&&frame.phase!=CaravanPhase.COMPLETE&&target!=null
        val visual=if(active&&target!=null&&frame!=null&&timeline!=null)caravanScenePose(homePoint,target,factor,timeline,frame,now) else null
        val cartPoint=visual?.point;val motion=visual?.motion
        val t=projection()
        val lifeNearby=ambientEnabled&&t.factor*.65f>=3f&&flocks.isNotEmpty()
        val birds=if(lifeNearby)flocks.flatMap{f->(0 until f.birds).map{birdPose(f,it,now)}}.filter{b->
            val ground=t.screen(b.ground.x,b.ground.y);val altitude=b.elevation*t.factor*.815f;val span=t.factor*b.span
            ground.x>=-span&&ground.x<=width+span&&ground.y>=-span&&ground.y-altitude<=height+span
        } else emptyList()
        for(b in birds)birdShadow(canvas,b,t)
        if(ambientEnabled&&active&&target!=null&&timeline!=null)drawDust(canvas,caravanDust(homePoint,target,factor,timeline,now))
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
        buildingContact(canvas,homeBox,homeContact)
        for(n in positioned)if(filter==null||n.site.resource==filter)buildingContact(canvas,n.box,n.contact)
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
        for(b in birds)drawBird(canvas,b,t)
        // Draw permanent labels first. At close zoom, skip lower-priority labels that would overlap.
        drawnLabels.clear()
        label(canvas,"X: ${pose.x.toInt()}   Y: ${pose.y.toInt()}",width/2f,height-12f*density)
        if(active&&frame!=null)label(canvas,time(frame.remainingMs),width/2f,18f*density)
        if(isAttachedToWindow&&isShown&&windowVisibility==VISIBLE){
            val moving=active&&frame!=null&&(frame.phase!=CaravanPhase.GATHERING||motion?.turning==true)
            val cartVisible=cartPoint?.let{val box=cartMotionRect(it,factor);box.right>=0f&&box.left<=width&&box.bottom>=0f&&box.top<=height}==true
            val delay=worldFrameDelay(glide!=null,follow,birds.isNotEmpty(),active,moving,cartVisible,frame?.phaseRemainingMs ?: 0L,lifeNearby)
            if(delay!=null)postInvalidateDelayed(delay)
        }
        if(homePoint.x in 0f..width.toFloat()&&homeBox.bottom in 0f..(height-40*density))label(canvas,"${home.x.toInt()},${home.y.toInt()}",homePoint.x,homeBox.bottom+15*density,true)
        if(pose.zoom>=1.35f)for(n in positioned){
            if((filter==null||n.site.resource==filter)&&n.point.x in 0f..width.toFloat()&&n.box.bottom in 32*density..(height-42*density)){
                resourceNames[n.site.resource]?.let{label(canvas,it,n.point.x,n.box.bottom+13*density,true)}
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
        if(event.actionMasked==MotionEvent.ACTION_DOWN){tracker?.recycle();tracker=VelocityTracker.obtain();hadMultiple=false;glide=null}
        tracker?.addMovement(event)
        scale.onTouchEvent(event)
        when(event.actionMasked){
            MotionEvent.ACTION_DOWN->{parent?.requestDisallowInterceptTouchEvent(true);activePointer=event.getPointerId(0);lastX=event.x;lastY=event.y;downX=event.x;downY=event.y;moved=false}
            MotionEvent.ACTION_POINTER_DOWN->{moved=true;hadMultiple=true;stopFollow()}
            MotionEvent.ACTION_MOVE->{val i=event.findPointerIndex(activePointer);if(i>=0){val x=event.getX(i);val y=event.getY(i);if(hypot(x-downX,y-downY)>slop)moved=true;if(moved&&!scale.isInProgress&&event.pointerCount==1){stopFollow();updatePose(projection().pan(x-lastX,y-lastY,bounds))};lastX=x;lastY=y}}
            MotionEvent.ACTION_POINTER_UP->{moved=true;val i=if(event.actionIndex==0)1 else 0;if(i<event.pointerCount){activePointer=event.getPointerId(i);lastX=event.getX(i);lastY=event.getY(i)}}
            MotionEvent.ACTION_UP->{
                parent?.requestDisallowInterceptTouchEvent(false);activePointer=-1
                if(moved&&!hadMultiple&&ambientEnabled){tracker?.computeCurrentVelocity(1000);glide=tracker?.let{cameraGlide(projection(),it.xVelocity,it.yVelocity,SystemClock.elapsedRealtime())};if(glide!=null)invalidate()}
                tracker?.recycle();tracker=null
                if(!moved){performClick();prepareGeometry();val visible=positioned.filter{filter==null||it.site.resource==filter}
                    // If dense data still overlaps, offer all intersecting sites without moving them on tap.
                    val hits=visible.asReversed().filter{opaqueHit(it.bitmap,it.box,event.x,event.y)}
                    if(hits.isNotEmpty())onSites(hits.map{it.site.id})else if(opaqueHit(castle,homeBox,event.x,event.y)){onHome()}else{
                        val nearest=visible.filter{it.box.width<24*density}.minByOrNull{hypot(it.point.x-event.x,it.point.y-event.y)}?.takeIf{hypot(it.point.x-event.x,it.point.y-event.y)<=18f*density}
                        if(nearest!=null)onSites(listOf(nearest.site.id))
                    }
                }
            }
            MotionEvent.ACTION_CANCEL->{activePointer=-1;tracker?.recycle();tracker=null;glide=null;parent?.requestDisallowInterceptTouchEvent(false);moved=true}
        };return true
    }
    override fun performClick():Boolean{super.performClick();return true}
}
