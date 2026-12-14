package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import org.json.JSONObject
import kotlin.math.min
import kotlin.math.hypot

/** Local fictional map. Decode data before drawing; drawing never reads JSON. */
class OfflineWorldMap(context: Context, home: JSONObject, nodes: List<JSONObject>, expedition: JSONObject?, private val clock: () -> Long = { System.currentTimeMillis() }, private val onSite: (String) -> Unit = {}) : View(context) {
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
    private val p=Paint(Paint.ANTI_ALIAS_FLAG)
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
        super.onDraw(canvas);canvas.drawColor(Color.rgb(29,55,42));p.strokeWidth=1f;p.color=Color.rgb(64,90,61)
        for(i in 0..1000 step 32){val a=x(i);val b=y(i);if(a in 0f..width.toFloat())canvas.drawLine(a,0f,a,height.toFloat(),p);if(b in 0f..height.toFloat())canvas.drawLine(0f,b,width.toFloat(),b,p)}
        destination?.let { (tx,ty) ->
            val now=clock(); val gatherEnd=arrivesAt+60000L
            if(now<endsAt) {
                p.color=0xFFE9CE80.toInt();p.strokeWidth=3f;canvas.drawLine(x(hx),y(hy),x(tx),y(ty),p)
                val progress=when { now<arrivesAt -> (now-startsAt).toFloat()/(arrivesAt-startsAt).coerceAtLeast(1L); now<gatherEnd -> 1f; else -> (endsAt-now).toFloat()/(endsAt-gatherEnd).coerceAtLeast(1L) }.coerceIn(0f,1f)
                p.color=0xFFFFFFFF.toInt();canvas.drawCircle(x(hx)+(x(tx)-x(hx))*progress,y(hy)+(y(ty)-y(hy))*progress,8f,p)
                val remaining=((endsAt-now+999L)/1000L).coerceAtLeast(0L)
                p.textSize=12f*resources.displayMetrics.density;p.color=Color.WHITE
                canvas.drawText(String.format(java.util.Locale.US,"%02d:%02d:%02d",remaining/3600L,remaining/60L%60L,remaining%60L),8f*resources.displayMetrics.density,18f*resources.displayMetrics.density,p)
                if(isAttachedToWindow) postInvalidateDelayed(250L)
            }
        }
        for(n in sites){p.color=when(n.resource){"wheat"->0xFFB7D47A.toInt();"iron"->0xFFBBC6D2.toInt();else->0xFFFFCE61.toInt()};canvas.drawCircle(x(n.x),y(n.y),5f,p)}
        p.color=0xFF83C4FF.toInt();canvas.drawCircle(x(hx),y(hy),9f,p);p.color=Color.WHITE;p.textSize=12f*resources.displayMetrics.density;canvas.drawText("$hx,$hy",x(hx)+10,y(hy)-9,p)
    }
    override fun onTouchEvent(event:MotionEvent):Boolean {
        scale.onTouchEvent(event)
        when(event.actionMasked){
            MotionEvent.ACTION_DOWN->{parent?.requestDisallowInterceptTouchEvent(true);lastX=event.x;lastY=event.y;downX=event.x;downY=event.y;moved=false}
            MotionEvent.ACTION_POINTER_DOWN -> moved=true
            MotionEvent.ACTION_MOVE->{if(hypot(event.x-downX,event.y-downY)>slop)moved=true;if(moved&&!scale.isInProgress&&event.pointerCount==1){dx=(dx+event.x-lastX).coerceIn(-width*3f,width*3f);dy=(dy+event.y-lastY).coerceIn(-height*3f,height*3f);invalidate()};lastX=event.x;lastY=event.y}
            MotionEvent.ACTION_POINTER_UP->{moved=true;val i=if(event.actionIndex==0)1 else 0;if(i<event.pointerCount){lastX=event.getX(i);lastY=event.getY(i)}}
            MotionEvent.ACTION_UP->{parent?.requestDisallowInterceptTouchEvent(false);if(!moved){performClick();val nearest=sites.minByOrNull { hypot(x(it.x)-event.x,y(it.y)-event.y) };if(nearest!=null&&hypot(x(nearest.x)-event.x,y(nearest.y)-event.y)<=24f*resources.displayMetrics.density)onSite(nearest.id)}}
            MotionEvent.ACTION_CANCEL->parent?.requestDisallowInterceptTouchEvent(false)
        };return true
    }
    override fun performClick():Boolean { super.performClick();return true }
}
