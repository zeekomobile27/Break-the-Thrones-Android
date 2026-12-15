package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.view.MotionEvent
import android.view.View
import kotlin.math.hypot
import kotlin.math.roundToInt

/** Functional realm overview, separate from the detailed isometric scene. Tap to select coordinates. */
internal class WorldAtlasOverviewView(context:Context,private val index:WorldSiteIndex,private val home:WorldPoint,
    private var selected:WorldPoint,private val onSelect:(Int,Int)->Unit):View(context){
    private val paint=Paint(Paint.ANTI_ALIAS_FLAG)
    private val density=resources.displayMetrics.density
    private val board=RectF()
    private var startX=0f;private var startY=0f
    init {isClickable=true;isFocusable=true}
    private fun fit(){val side=(minOf(width,height)-16f*density).coerceAtLeast(1f);board.set((width-side)/2f,(height-side)/2f,(width+side)/2f,(height+side)/2f)}
    private fun px(x:Float)=board.left+x/999f*board.width()
    private fun py(y:Float)=board.top+y/999f*board.height()
    override fun onDraw(canvas:Canvas){
        super.onDraw(canvas);fit();paint.style=Paint.Style.FILL;paint.color=0xFFB59A67.toInt();canvas.drawRect(board,paint)
        val save=canvas.save();canvas.clipRect(board)
        for(i in 1..7){paint.color=0x30513823;paint.strokeWidth=.7f*density;val offset=board.width()*i/8f;canvas.drawLine(board.left+offset,board.top,board.left+offset,board.bottom,paint);canvas.drawLine(board.left,board.top+offset,board.right,board.top+offset,paint)}
        for(s in index.sites){paint.color=when(s.resource){"wheat"->0xFF7A682D.toInt();"iron"->0xFF424B51.toInt();else->0xFFB77D1D.toInt()};canvas.drawCircle(px(s.x.toFloat()),py(s.y.toFloat()),.7f*density,paint)}
        paint.color=0xFF183C65.toInt();canvas.drawCircle(px(home.x),py(home.y),4.5f*density,paint)
        paint.color=0xFFFFE2A2.toInt();paint.style=Paint.Style.STROKE;paint.strokeWidth=1.8f*density;canvas.drawCircle(px(home.x),py(home.y),5.5f*density,paint)
        paint.color=0xFFECE4D2.toInt();canvas.drawCircle(px(selected.x),py(selected.y),7f*density,paint)
        paint.color=0xFF253D54.toInt();canvas.drawCircle(px(selected.x),py(selected.y),8.5f*density,paint)
        canvas.restoreToCount(save);paint.color=0xFFDBB86C.toInt();paint.strokeWidth=1.5f*density;canvas.drawRect(board,paint);paint.style=Paint.Style.FILL
    }
    override fun onTouchEvent(event:MotionEvent):Boolean{
        when(event.actionMasked){
            MotionEvent.ACTION_DOWN->{startX=event.x;startY=event.y;return board.contains(event.x,event.y)}
            MotionEvent.ACTION_UP->{if(board.contains(event.x,event.y)&&hypot(event.x-startX,event.y-startY)<14f*density){
                val x=((event.x-board.left)/board.width()*999f).roundToInt().coerceIn(0,999)
                val y=((event.y-board.top)/board.height()*999f).roundToInt().coerceIn(0,999)
                selected=WorldPoint(x.toFloat(),y.toFloat());onSelect(x,y);invalidate();performClick()
            };return true}
            MotionEvent.ACTION_CANCEL->return true
        };return true
    }
    override fun performClick():Boolean{super.performClick();return true}
}
