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
        private const val CLOSE_UP_FRACTION = 0.74f
        private const val PORTRAIT_ASPECT = 508f / 380f
        private val cache = mutableMapOf<Int, WeakReference<Bitmap>>()
    }
    private val mesh = FloatArray((COLS + 1) * (ROWS + 1) * 2)
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val visibleRect = android.graphics.Rect()
    private var bitmap: Bitmap? = null
    private var resourceId = 0
    private var phase = 0.0
    private var useCloseUp = false

    /** Only the selected portrait uses a close-up; roster thumbnails keep their original fit. */
    fun setCloseUp(enabled: Boolean) {
        if (useCloseUp == enabled) return
        useCloseUp = enabled
        requestLayout()
        invalidate()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
        if (useCloseUp) {
            // Fit a head-to-knees crop to the available width, with a tablet height cap.
            val maxHeight = (440f * resources.displayMetrics.density + 0.5f).toInt()
            val desiredHeight = (measuredWidth * PORTRAIT_ASPECT * CLOSE_UP_FRACTION + 0.5f)
                .toInt().coerceAtMost(maxHeight)
            setMeasuredDimension(measuredWidth, View.resolveSize(desiredHeight, heightMeasureSpec))
        }
    }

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
        val visibleFraction = if (useCloseUp) CLOSE_UP_FRACTION else 1f
        val scale = minOf(width.toFloat() / image.width, height.toFloat() / (image.height * visibleFraction))
        val w = image.width * scale
        val h = image.height * scale
        val left = (width - w) / 2f
        val top = (height - h * visibleFraction) / 2f
        val motion = if (useCloseUp) 1.5 else 1.0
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
                val dx = w * motion * (0.015 * sway * torso + 0.010 * breathing * (fx - 0.5) * envelope)
                val dy = -h * motion * 0.013 * breathing * torso
                mesh[k++] = left + (w * fx + dx).toFloat()
                mesh[k++] = top + (h * fy + dy).toFloat()
            }
        }
        val saved = canvas.save()
        if (useCloseUp) canvas.clipRect(0f, 0f, width.toFloat(), height.toFloat())
        canvas.drawBitmapMesh(image, COLS, ROWS, mesh, 0, null, 0, paint)
        canvas.restoreToCount(saved)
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
