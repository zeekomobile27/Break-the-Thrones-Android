package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.os.SystemClock
import android.util.AttributeSet
import android.view.View
import java.lang.ref.WeakReference
import kotlin.math.sin

/** Lightweight 2D idle motion, with a fixed outer border and no video decoder. */
class HeroIdleView @JvmOverloads constructor(context: Context, attrs: AttributeSet? = null, defStyleAttr: Int = 0) :
    View(context, attrs, defStyleAttr) {
    companion object {
        private const val COLS = 8
        private const val ROWS = 12
        private val cache = mutableMapOf<Int, WeakReference<Bitmap>>()
    }
    private val mesh = FloatArray((COLS + 1) * (ROWS + 1) * 2)
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val visibleRect = android.graphics.Rect()
    private var bitmap: Bitmap? = null
    private var resourceId = 0
    private var phase = 0.0

    fun setHero(resId: Int, heroId: Int) {
        if (resourceId == resId && bitmap != null) return
        resourceId = resId
        phase = heroId * 0.91
        bitmap = cache[resId]?.get() ?: BitmapFactory.decodeResource(resources, resId,
            BitmapFactory.Options().apply { inScaled = false })?.also { cache[resId] = WeakReference(it) }
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val image = bitmap ?: return
        if (width <= 0 || height <= 0) return
        val scale = minOf(width.toFloat() / image.width, height.toFloat() / image.height)
        val w = image.width * scale
        val h = image.height * scale
        val left = (width - w) / 2f
        val top = (height - h) / 2f
        val t = (SystemClock.uptimeMillis() % 120000L) / 1000.0
        val breathing = sin(t * 1.65 + phase)
        val sway = sin(t * 1.10 + phase)
        var k = 0
        for (y in 0..ROWS) {
            val fy = y.toDouble() / ROWS
            for (x in 0..COLS) {
                val fx = x.toDouble() / COLS
                // Keep all boundaries fixed. Interior upper torso/cape gently sways.
                val envelope = sin(Math.PI * fx) * sin(Math.PI * fy)
                val torso = (1.0 - fy) * envelope
                val dx = w * (0.015 * sway * torso + 0.010 * breathing * (fx - 0.5) * envelope)
                val dy = -h * 0.013 * breathing * torso
                mesh[k++] = left + (w * fx + dx).toFloat()
                mesh[k++] = top + (h * fy + dy).toFloat()
            }
        }
        canvas.drawBitmapMesh(image, COLS, ROWS, mesh, 0, null, 0, paint)
        if (isAttachedToWindow && isShown && windowVisibility == VISIBLE && hasWindowFocus()) {
            // Do not redraw offscreen cards at animation speed.
            postInvalidateDelayed(if (getLocalVisibleRect(visibleRect)) 42L else 250L)
        }
    }
    override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
        super.onWindowFocusChanged(hasWindowFocus)
        if (hasWindowFocus) invalidate()
    }
    override fun onWindowVisibilityChanged(visibility: Int) {
        super.onWindowVisibilityChanged(visibility)
        if (visibility == VISIBLE) invalidate()
    }
    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        invalidate()
    }
}
