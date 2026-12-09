package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.SystemClock
import android.util.AttributeSet
import android.view.View

class AdLoadingSpinner @JvmOverloads constructor(context: Context, attrs: AttributeSet? = null, defStyleAttr: Int = 0) : View(context, attrs, defStyleAttr) {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        paint.strokeWidth = 4f * resources.displayMetrics.density
        val radius = (minOf(width, height) - paint.strokeWidth) / 2f
        if (radius <= 0) return
        val cx = width / 2f; val cy = height / 2f
        paint.color = Color.rgb(119, 91, 49)
        canvas.drawCircle(cx, cy, radius, paint)
        paint.color = Color.rgb(255, 219, 128)
        val angle = (SystemClock.uptimeMillis() % 950L) * 360f / 950f
        canvas.drawArc(cx-radius, cy-radius, cx+radius, cy+radius, angle-90f, 115f, false, paint)
        if (isShown && windowVisibility == VISIBLE) postInvalidateOnAnimation()
    }
    override fun onWindowVisibilityChanged(visibility: Int) { super.onWindowVisibilityChanged(visibility); if (visibility == VISIBLE) invalidate() }
}
