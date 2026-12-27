package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.drawable.Drawable
import android.view.View

/** Presentation only. Uses the actual city art and preserves its aspect and camera. */
internal class CityBuildingFocusArt(
    context: Context,
    private val scene: Bitmap?,
    private val sprite: Bitmap?,
    private val spriteRect: RectF?,
    private val focusRect: RectF?,
    private val fallback: Drawable
) : View(context) {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val shade = Paint().apply { color = 0xAA07101D.toInt() }
    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        canvas.drawColor(Color.rgb(13, 24, 38))
        if (scene != null && sprite != null && spriteRect != null && focusRect != null &&
            focusRect.width() > 0f && focusRect.height() > 0f) {
            val w = width.toFloat()
            val h = height.toFloat()
            // The selected artwork fits wholly in the focus area, with room for its caption.
            val scale = minOf(w / (focusRect.width() * 1.16f), h * .73f / focusRect.height())
            if (scale <= 0f) return
            val tx = w / 2f - focusRect.centerX() * scale
            val ty = h * .56f - focusRect.centerY() * scale
            canvas.save()
            canvas.translate(tx, ty)
            canvas.scale(scale, scale)
            canvas.drawBitmap(scene, 0f, 0f, paint)
            canvas.drawRect(0f, 0f, scene.width.toFloat(), scene.height.toFloat(), shade)
            canvas.drawBitmap(sprite, null, spriteRect, paint)
            canvas.restore()
        } else {
            // The camp is a side destination, not an invented plot. Keep the city dimmed,
            // then use its existing approved artwork without stretching or cropping.
            if (scene != null) {
                val scale = maxOf(width.toFloat()/scene.width, height.toFloat()/scene.height)
                val left = (width-scene.width*scale)/2f
                val top = (height-scene.height*scale)/2f
                canvas.drawBitmap(scene, null, RectF(left,top,left+scene.width*scale,top+scene.height*scale),paint)
                canvas.drawRect(0f,0f,width.toFloat(),height.toFloat(),shade)
            }
            val iw=fallback.intrinsicWidth.coerceAtLeast(1)
            val ih=fallback.intrinsicHeight.coerceAtLeast(1)
            val scale=minOf(width*.8f/iw,height*.7f/ih)
            val w=iw*scale;val h=ih*scale
            val x=(width-w)/2f;val y=height*.56f-h/2f
            fallback.setBounds(x.toInt(),y.toInt(),(x+w).toInt(),(y+h).toInt())
            fallback.draw(canvas)
        }
    }
}
