package com.zeekoltd.breakthethrones

import android.content.res.Resources
import android.graphics.*
import android.util.LruCache

/** Sixteen formation bearings; the existing five authored figure views are reused at intermediate bearings. Westward views mirror the whole formation. */
internal object ArmyArt {
    private data class Key(val rows:List<Int>,val column:Int,val beat:Int)
    private val cache=LruCache<Key,Bitmap>(12)
    private var sheet:Bitmap?=null
    private val xs=arrayOf(
        intArrayOf(90,213,330,522,577,818,882,1067,1180,1330),
        intArrayOf(92,210,335,523,572,821,893,1065,1189,1316),
        intArrayOf(78,214,348,506,615,787,909,1040,1186,1332),
        intArrayOf(86,216,357,508,613,781,910,1052,1186,1328))
    private val ys=arrayOf(
        intArrayOf(0,294,0,294,0,282,0,296,0,297),
        intArrayOf(298,566,298,566,298,547,298,566,299,568),
        intArrayOf(569,837,568,831,577,814,575,825,576,836),
        intArrayOf(850,1110,850,1110,850,1094,850,1110,850,1110))
    @Synchronized fun frame(resources:Resources,ranks:ArmyRanks,heading:WorldHeading,beat:Int):Bitmap {
        val key=Key(ranks.ranks(),heading.halfBearing,beat)
        cache.get(key)?.let{return it}
        val atlas=sheet?:BitmapFactory.decodeResource(resources,R.drawable.btt_army_atlas,
            BitmapFactory.Options().apply{inScaled=false}).also{sheet=it}
        val out=Bitmap.createBitmap(384,384,Bitmap.Config.ARGB_8888)
        val canvas=Canvas(out)
        val paint=Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        for(f in armyLayout(key.rows,heading,beat)){
            val j=f.column*2
            val x=xs[f.role];val y=ys[f.role]
            val src=Rect(x[j],y[j],x[j+1],y[j+1])
            val half=f.height*src.width()/src.height()/2
            val dst=RectF(f.x-half,f.foot-f.height,f.x+half,f.foot)
            canvas.drawBitmap(atlas,src,dst,paint)
        }
        cache.put(key,out)
        return out
    }
}
