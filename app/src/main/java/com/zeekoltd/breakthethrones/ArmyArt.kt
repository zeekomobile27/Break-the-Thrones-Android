package com.zeekoltd.breakthethrones

import android.content.res.Resources
import android.graphics.*
import android.util.LruCache
import android.os.Handler
import android.os.Looper
import java.util.concurrent.Executors

/** Independently rendered sixteen-direction historical units. A fixed orthographic scale and
 * planted ground pivot are shared by every role, heading and gait frame. No mirrored sprites. */
internal object ArmyArt {
    private const val CELL=128
    private const val PIVOT=.84f
    private const val FIGURE_WIDTH=118f
    private data class Key(val rows:List<Int>,val heading:Int,val beat:Int)
    private val cache=LruCache<Key,Bitmap>(28)
    private val sheets=mutableMapOf<Int,Bitmap>()
    private val atlasIds=intArrayOf(R.drawable.btt_world_legion_0,R.drawable.btt_world_legion_1,
        R.drawable.btt_world_legion_2,R.drawable.btt_world_legion_3)
    private val worker=Executors.newSingleThreadExecutor()
    private val main=Handler(Looper.getMainLooper())
    private val loading=mutableSetOf<Int>()
    private val waiters=mutableListOf<Pair<Set<Int>,()->Unit>>()
    private fun roles(rows:List<Int>)=(rows+0).toSet()
    /** Decode required atlases once on an art worker, not during Canvas drawing. */
    @Synchronized fun prepare(resources:Resources,ranks:List<ArmyRanks>,ready:()->Unit){
        if(ranks.isEmpty())return
        val needed=ranks.flatMap{roles(it.ranks())}.toSet()
        if(needed.all{sheets.containsKey(it)})return
        waiters.add(needed to ready)
        for(role in needed.filter{!sheets.containsKey(it)&&loading.add(it)})worker.execute{
            val bitmap=runCatching{BitmapFactory.decodeResource(resources,atlasIds[role],BitmapFactory.Options().apply{inScaled=false})}.getOrNull()
            val callbacks=synchronized(this){
                loading.remove(role)
                if(bitmap!=null)sheets[role]=bitmap
                val complete=waiters.filter{entry->entry.first.all{sheets.containsKey(it)||it !in loading}}
                waiters.removeAll(complete.toSet());complete.map{it.second}
            }
            main.post{callbacks.forEach{it()}}
        }
    }
    @Synchronized fun frame(resources:Resources,ranks:ArmyRanks,heading:WorldHeading,beat:Int):Bitmap? {
        require(beat in 0..8)
        val key=Key(ranks.ranks(),heading.ordinal,beat)
        cache.get(key)?.let{return it}
        if(roles(key.rows).any{!sheets.containsKey(it)})return null
        val out=Bitmap.createBitmap(384,384,Bitmap.Config.ARGB_8888)
        val canvas=Canvas(out)
        val paint=Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        val src=Rect();val dst=RectF()
        for(f in armyLayout(key.rows,heading,beat)){
            src.set(f.frame*CELL,f.column*CELL,(f.frame+1)*CELL,(f.column+1)*CELL)
            val top=f.foot-FIGURE_WIDTH*PIVOT
            dst.set(f.x-FIGURE_WIDTH/2,top,f.x+FIGURE_WIDTH/2,top+FIGURE_WIDTH)
            canvas.drawBitmap(sheets.getValue(f.role),src,dst,paint)
        }
        cache.put(key,out)
        return out
    }
}
