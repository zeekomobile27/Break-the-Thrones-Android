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

/** A movable map of local fictional resource sites. The city itself remains fixed. */
class OfflineWorldMap(context: Context, private val home: JSONObject, private val nodes: List<JSONObject>, private val expedition: JSONObject?) : View(context) {
    private val p=Paint(Paint.ANTI_ALIAS_FLAG)
    private var zoom=1f; private var dx=0f; private var dy=0f; private var lastX=0f;private var lastY=0f
    private val scale=ScaleGestureDetector(context,object:ScaleGestureDetector.SimpleOnScaleGestureListener(){override fun onScale(detector:ScaleGestureDetector):Boolean {zoom=(zoom*detector.scaleFactor).coerceIn(.8f,4f);invalidate();return true}})
    private fun factor()=min(width,height)/140f*zoom
    private fun x(n:Int)=width/2f+dx+(n-home.getInt("x"))*factor()
    private fun y(n:Int)=height/2f+dy+(n-home.getInt("y"))*factor()
    override fun onDraw(canvas:Canvas){super.onDraw(canvas);canvas.drawColor(Color.rgb(29,55,42));p.strokeWidth=1f;p.color=Color.rgb(64,90,61)
        for(i in 0..1000 step 32){val a=x(i);val b=y(i);if(a in 0f..width.toFloat())canvas.drawLine(a,0f,a,height.toFloat(),p);if(b in 0f..height.toFloat())canvas.drawLine(0f,b,width.toFloat(),b,p)}
        expedition?.let { p.color=0xFFE9CE80.toInt();p.strokeWidth=3f;canvas.drawLine(x(home.getInt("x")),y(home.getInt("y")),x(it.getInt("x")),y(it.getInt("y")),p) }
        for(n in nodes){p.color=when(n.getString("resource")){"wheat"->0xFFB7D47A.toInt();"iron"->0xFFBBC6D2.toInt();else->0xFFFFCE61.toInt()};canvas.drawCircle(x(n.getInt("x")),y(n.getInt("y")),5f,p)}
        p.color=0xFF83C4FF.toInt();canvas.drawCircle(x(home.getInt("x")),y(home.getInt("y")),9f,p);p.color=Color.WHITE;p.textSize=12f*resources.displayMetrics.density;canvas.drawText("${home.getInt("x")},${home.getInt("y")}",x(home.getInt("x"))+10,y(home.getInt("y"))-9,p)
    }
    override fun onTouchEvent(event:MotionEvent):Boolean {scale.onTouchEvent(event);when(event.actionMasked){MotionEvent.ACTION_DOWN->{parent.requestDisallowInterceptTouchEvent(true);lastX=event.x;lastY=event.y};MotionEvent.ACTION_MOVE->{if(!scale.isInProgress&&event.pointerCount==1){dx=(dx+event.x-lastX).coerceIn(-width*3f,width*3f);dy=(dy+event.y-lastY).coerceIn(-height*3f,height*3f);invalidate()};lastX=event.x;lastY=event.y};MotionEvent.ACTION_POINTER_UP->{val i=if(event.actionIndex==0)1 else 0;lastX=event.getX(i);lastY=event.getY(i)};MotionEvent.ACTION_UP,MotionEvent.ACTION_CANCEL->{parent.requestDisallowInterceptTouchEvent(false);performClick()}};return true}
    override fun performClick():Boolean { super.performClick();return true }
}
