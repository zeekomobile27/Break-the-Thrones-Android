package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Canvas
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.RectF
import android.graphics.BitmapShader
import android.graphics.Shader
import android.graphics.Matrix
import android.graphics.Color
import android.graphics.Paint
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import org.json.JSONObject
import kotlin.math.min
import kotlin.math.hypot

/** Local fictional map. Decode data before drawing; drawing never reads JSON. */
class OfflineWorldMap(context: Context, home: JSONObject, nodes: List<JSONObject>, expedition: JSONObject?, private val clock: () -> Long = { System.currentTimeMillis() }, private val onSites: (List<String>) -> Unit = {}) : View(context) {
    private data class Site(val id: String, val x: Int, val y: Int, val resource: String)
    private val hx = home.optInt("x",500).coerceIn(0,999)
    private val hy = home.optInt("y",500).coerceIn(0,999)
    private val sites = nodes.mapNotNull { n ->
        val id=n.optString("id"); val x=n.optInt("x",-1); val y=n.optInt("y",-1)
        if(id.isNotBlank() && x in 0..999 && y in 0..999) Site(id,x,y,n.optString("resource")) else null
    }
    private val destination = expedition?.let { e -> val x=e.optInt("x",-1); val y=e.optInt("y",-1); if(x in 0..999 && y in 0..999) x to y else null }
    private val startsAt=expedition?.optLong("startsAtMs") ?: 0L
    private val arrivesAt=expedition?.optLong("arrivesAtMs") ?: 0L
    private val endsAt=expedition?.optLong("endsAtMs") ?: 0L
    private val gatherEndsAt=expedition?.optLong("gatherEndsAtMs",arrivesAt+60000L) ?: 0L
    private val p=Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val density=resources.displayMetrics.density
    private fun art(id:Int,sample:Int=2):Bitmap=BitmapFactory.decodeResource(resources,id,BitmapFactory.Options().apply { inSampleSize=sample; inScaled=false })
    private val terrain=art(R.drawable.bg_battlefield_1)
    private val castle=art(R.drawable.city_building_castle,4)
    private val wheat=art(R.drawable.img_node_wheat,4)
    private val iron=art(R.drawable.img_node_iron,4)
    private val gold=art(R.drawable.img_node_gold,4)
    private val outbound=art(R.drawable.ic_legion_gather_go,4)
    private val returning=art(R.drawable.ic_legion_gather_back,4)
    private val terrainShader=BitmapShader(terrain,Shader.TileMode.MIRROR,Shader.TileMode.MIRROR)
    private val terrainPaint=Paint(Paint.FILTER_BITMAP_FLAG).apply { shader=terrainShader }
    private val matrix=Matrix()
    private val groups=sites.groupBy { (it.x/32) to (it.y/32) }.values.toList()
    private fun pos(n:Site):Pair<Float,Float> {
        val group=groups.firstOrNull { n in it } ?: return x(n.x) to y(n.y)
        val iconSize=(factor()*5f).coerceIn(20f*density,48f*density)
        val spread=(iconSize*1.04f-2f*factor()).coerceAtLeast(0f)
        return (x(n.x)+(group.indexOf(n)-(group.size-1)/2f)*spread) to (y(n.y))
    }
    private fun sprite(canvas:Canvas,b:Bitmap,cx:Float,cy:Float,size:Float) {
        if(cx < -size || cy < -size || cx > width+size || cy > height+size)return
        val h=size*b.height.toFloat()/b.width
        canvas.drawBitmap(b,null,RectF(cx-size/2,cy-h/2,cx+size/2,cy+h/2),p)
    }
    private fun label(canvas:Canvas,text:String,cx:Float,cy:Float) {
        p.textSize=11f*density;p.textAlign=Paint.Align.CENTER
        val half=p.measureText(text)/2+5*density
        p.color=0xD92A1D12.toInt();canvas.drawRoundRect(cx-half,cy-13*density,cx+half,cy+4*density,4*density,4*density,p)
        p.color=0xFFFFE6AD.toInt();canvas.drawText(text,cx,cy,p);p.textAlign=Paint.Align.LEFT
    }
    private var filter:String?=null
    fun filterResource(resource:String?) { filter=resource;invalidate() }
    fun changeZoom(multiplier:Float){zoom=(zoom*multiplier).coerceIn(.8f,4f);invalidate()}
    fun centerHome(){zoom=1f;dx=0f;dy=0f;invalidate()}
    private var zoom=1f; private var dx=0f; private var dy=0f; private var lastX=0f;private var lastY=0f
    private var downX=0f;private var downY=0f;private var moved=false
    private val slop=android.view.ViewConfiguration.get(context).scaledTouchSlop
    private val scale=ScaleGestureDetector(context,object:ScaleGestureDetector.SimpleOnScaleGestureListener(){
        override fun onScale(detector:ScaleGestureDetector):Boolean { moved=true;val f=detector.scaleFactor;if(f.isFinite())zoom=(zoom*f).coerceIn(.8f,4f);invalidate();return true }
    })
    private fun factor()=min(width,height)/140f*zoom
    private fun x(n:Int)=width/2f+dx+(n-hx)*factor()
    private fun y(n:Int)=height/2f+dy+(n-hy)*factor()
    override fun onDraw(canvas:Canvas){
        super.onDraw(canvas)
        canvas.drawColor(0xFF796B40.toInt())
        val scaleFactor=(width.toFloat()/terrain.width).coerceAtLeast(.1f)*zoom
        matrix.reset();matrix.setScale(scaleFactor,scaleFactor);matrix.postTranslate(dx,dy);terrainShader.setLocalMatrix(matrix)
        canvas.drawRect(0f,0f,width.toFloat(),height.toFloat(),terrainPaint)
        val iconSize=(factor()*5f).coerceIn(20f*density,48f*density)
        for(n in sites){if(filter!=null&&n.resource!=filter)continue;val (cx,cy)=pos(n);sprite(canvas,when(n.resource){"wheat"->wheat;"iron"->iron;else->gold},cx,cy,iconSize)}
        destination?.let { (tx,ty) ->
            val now=clock(); val gatherEnd=gatherEndsAt
            if(now<endsAt) {
                val target=sites.firstOrNull{it.x==tx&&it.y==ty}?.let{pos(it)} ?: (x(tx) to y(ty))
                p.color=0xFF5C381B.toInt();p.strokeWidth=4f*density;canvas.drawLine(x(hx),y(hy),target.first,target.second,p)
                p.color=0xFFFFDE91.toInt();p.strokeWidth=1.8f*density;canvas.drawLine(x(hx),y(hy),target.first,target.second,p)
                val progress=when { now<arrivesAt -> (now-startsAt).toFloat()/(arrivesAt-startsAt).coerceAtLeast(1L); now<gatherEnd -> 1f; else -> (endsAt-now).toFloat()/(endsAt-gatherEnd).coerceAtLeast(1L) }.coerceIn(0f,1f)
                val cx=x(hx)+(target.first-x(hx))*progress;val cy=y(hy)+(target.second-y(hy))*progress
                sprite(canvas,if(now>=gatherEnd)returning else outbound,cx,cy,42f*density)
                val remaining=((endsAt-now+999L)/1000L).coerceAtLeast(0L)
                label(canvas,String.format(java.util.Locale.US,"%02d:%02d:%02d",remaining/3600L,remaining/60L%60L,remaining%60L),width/2f,18f*density)
                if(isAttachedToWindow) postInvalidateDelayed(250L)
            }
        }
        // Compass and coordinate scale are visual aids, not persisted game positions.
        p.color=0xAA382516.toInt();canvas.drawCircle(width-24*density,24*density,19*density,p)
        p.color=0xFFFFD889.toInt();p.strokeWidth=density;canvas.drawLine(width-24*density,10*density,width-24*density,36*density,p);canvas.drawLine(width-37*density,24*density,width-11*density,24*density,p)
        p.textSize=10*density;p.textAlign=Paint.Align.CENTER;canvas.drawText("N",width-24*density,11*density,p);p.textAlign=Paint.Align.LEFT
        val castleSize=(factor()*12).coerceIn(46f*density,92f*density)
        sprite(canvas,castle,x(hx),y(hy),castleSize)
        if(x(hx) in 0f..width.toFloat() && y(hy) in 0f..height.toFloat())label(canvas,"$hx,$hy",x(hx),y(hy)+castleSize*.45f)
    }
    override fun onTouchEvent(event:MotionEvent):Boolean {
        scale.onTouchEvent(event)
        when(event.actionMasked){
            MotionEvent.ACTION_DOWN->{parent?.requestDisallowInterceptTouchEvent(true);lastX=event.x;lastY=event.y;downX=event.x;downY=event.y;moved=false}
            MotionEvent.ACTION_POINTER_DOWN -> moved=true
            MotionEvent.ACTION_MOVE->{if(hypot(event.x-downX,event.y-downY)>slop)moved=true;if(moved&&!scale.isInProgress&&event.pointerCount==1){dx=(dx+event.x-lastX).coerceIn(-width*3f,width*3f);dy=(dy+event.y-lastY).coerceIn(-height*3f,height*3f);invalidate()};lastX=event.x;lastY=event.y}
            MotionEvent.ACTION_POINTER_UP->{moved=true;val i=if(event.actionIndex==0)1 else 0;if(i<event.pointerCount){lastX=event.getX(i);lastY=event.getY(i)}}
            MotionEvent.ACTION_UP->{parent?.requestDisallowInterceptTouchEvent(false);if(!moved){performClick();val nearest=sites.filter{filter==null||it.resource==filter}.minByOrNull { val (a,b)=pos(it);hypot(a-event.x,b-event.y) };if(nearest!=null){val (a,b)=pos(nearest);if(hypot(a-event.x,b-event.y)<=28f*density){val group=groups.firstOrNull{nearest in it}?:listOf(nearest);onSites(group.filter{filter==null||it.resource==filter}.map{it.id})}}}}
            MotionEvent.ACTION_CANCEL->parent?.requestDisallowInterceptTouchEvent(false)
        };return true
    }
    override fun performClick():Boolean { super.performClick();return true }
}
