package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.view.MotionEvent
import android.view.View
import kotlin.math.hypot
import kotlin.math.roundToInt

/** Overview shares visual anchors with the detailed scene. Coordinates never relocate the player. */
internal class WorldAtlasOverviewView(context:Context,private val index:WorldSiteIndex,private val home:WorldPoint,
    private var selected:WorldPoint,private val onSelect:(Int,Int)->Unit):View(context){
    private val paint=Paint(Paint.ANTI_ALIAS_FLAG)
    private val density=resources.displayMetrics.density
    private val board=RectF()
    private val diamond=Path()
    private var startX=0f;private var startY=0f
    private var landmarks=emptyList<WorldLandmark>()
    private var local=false
    private var window=atlasWindow(home,false)
    fun setLandmarks(items:List<WorldLandmark>){landmarks=items.distinctBy{it.id};invalidate()}
    fun setLocalMode(enabled:Boolean){local=enabled;window=atlasWindow(home,local);invalidate()}
    init {isClickable=true;isFocusable=true}
    private fun fit(){val side=(minOf(width,height)-16f*density).coerceAtLeast(1f);board.set((width-side)/2f,(height-side)/2f,(width+side)/2f,(height+side)/2f)}
    private fun at(point:WorldPoint):WorldPoint?=window.normalized(point)?.let{WorldPoint(board.left+it.x*board.width(),board.top+it.y*board.height())}
    private fun landmarkColor(status:LandmarkStatus)=when(status){LandmarkStatus.ACTIVE->0xFF79D5FF.toInt();LandmarkStatus.OPEN->0xFFFFD889.toInt();LandmarkStatus.COMPLETE->0xFF86D49B.toInt();LandmarkStatus.LOCKED->0xFFB6AAA0.toInt()}
    override fun onDraw(canvas:Canvas){
        super.onDraw(canvas);fit();paint.style=Paint.Style.FILL;paint.color=0xFFB59A67.toInt();canvas.drawRect(board,paint)
        val save=canvas.save();canvas.clipRect(board)
        for(i in 1..7){paint.color=0x30513823;paint.strokeWidth=.7f*density;val offset=board.width()*i/8f;canvas.drawLine(board.left+offset,board.top,board.left+offset,board.bottom,paint);canvas.drawLine(board.left,board.top+offset,board.right,board.top+offset,paint)}
        val sites=if(local)index.visible(window.left,window.top,window.left+window.span,window.top+window.span)else index.sites
        for(s in sites){val p=at(s.visualPoint)?:continue;paint.color=when(s.resource){"wheat"->0xFF7A682D.toInt();"iron"->0xFF424B51.toInt();else->0xFFB77D1D.toInt()};canvas.drawCircle(p.x,p.y,(if(local)1.8f else .7f)*density,paint)}
        for(item in orderedLandmarks(landmarks).asReversed()){
            val p=at(item.point)?:continue;val radius=(if(local)4.3f else 2.0f)*density
            diamond.reset();diamond.moveTo(p.x,p.y-radius);diamond.lineTo(p.x+radius,p.y);diamond.lineTo(p.x,p.y+radius);diamond.lineTo(p.x-radius,p.y);diamond.close()
            paint.style=Paint.Style.FILL;paint.color=landmarkColor(item.status);canvas.drawPath(diamond,paint)
            paint.style=Paint.Style.STROKE;paint.color=0xFF493523.toInt();paint.strokeWidth=.8f*density;canvas.drawPath(diamond,paint)
        }
        at(home)?.let{p->paint.style=Paint.Style.FILL;paint.color=0xFF183C65.toInt();canvas.drawCircle(p.x,p.y,4.5f*density,paint);paint.color=0xFFFFE2A2.toInt();paint.style=Paint.Style.STROKE;paint.strokeWidth=1.8f*density;canvas.drawCircle(p.x,p.y,5.5f*density,paint)}
        at(selected)?.let{p->paint.style=Paint.Style.STROKE;paint.color=0xFFECE4D2.toInt();paint.strokeWidth=1.8f*density;canvas.drawCircle(p.x,p.y,7f*density,paint);paint.color=0xFF253D54.toInt();canvas.drawCircle(p.x,p.y,8.5f*density,paint)}
        canvas.restoreToCount(save);paint.style=Paint.Style.STROKE;paint.color=0xFFDBB86C.toInt();paint.strokeWidth=1.5f*density;canvas.drawRect(board,paint);paint.style=Paint.Style.FILL
    }
    override fun onTouchEvent(event:MotionEvent):Boolean{
        when(event.actionMasked){
            MotionEvent.ACTION_DOWN->{startX=event.x;startY=event.y;return board.contains(event.x,event.y)}
            MotionEvent.ACTION_UP->{if(board.contains(event.x,event.y)&&hypot(event.x-startX,event.y-startY)<14f*density){
                val point=window.world((event.x-board.left)/board.width(),(event.y-board.top)/board.height())
                val x=point.x.roundToInt().coerceIn(0,999);val y=point.y.roundToInt().coerceIn(0,999)
                selected=WorldPoint(x.toFloat(),y.toFloat());onSelect(x,y);invalidate();performClick()
            };return true}
            MotionEvent.ACTION_CANCEL->return true
        };return true
    }
    override fun performClick():Boolean{super.performClick();return true}
}
