package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Matrix
import android.graphics.drawable.BitmapDrawable
import android.util.AttributeSet
import android.view.MotionEvent
import androidx.appcompat.widget.AppCompatImageView

/** Rejects empty transparent pixels; Android handles all coordinate transforms and accessibility. */
class CityBuildingImageView @JvmOverloads constructor(context: Context, attrs: AttributeSet? = null, defStyleAttr: Int = 0) : AppCompatImageView(context, attrs, defStyleAttr) {
    private val contactPaint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
        shader = android.graphics.RadialGradient(0f, 0f, 1f,
            intArrayOf(0x440E0905, 0x250E0905, 0x000E0905),
            floatArrayOf(0f, .55f, 1f), android.graphics.Shader.TileMode.CLAMP)
    }

    override fun onDraw(canvas: android.graphics.Canvas) {
        val image = drawable
        if (image != null && image.intrinsicWidth > 0 && image.intrinsicHeight > 0) {
            val w = (width - paddingLeft - paddingRight).toFloat()
            val h = (height - paddingTop - paddingBottom).toFloat()
            if (w > 0f && h > 0f) {
                val factor = minOf(w / image.intrinsicWidth, h / image.intrinsicHeight)
                val m = Matrix().apply {
                    setScale(factor, factor)
                    postTranslate((w - image.intrinsicWidth * factor) / 2f, h - image.intrinsicHeight * factor)
                }
                if (imageMatrix != m) imageMatrix = m
                // Soft contact shadow follows the same image transform, not a fixed ground plot.
                canvas.save()
                canvas.translate(paddingLeft + w / 2f, paddingTop + h - image.intrinsicHeight * factor * .055f)
                canvas.scale(image.intrinsicWidth * factor * .43f, image.intrinsicHeight * factor * .075f)
                canvas.drawCircle(0f, 0f, 1f, contactPaint)
                canvas.restore()
            }
        }
        super.onDraw(canvas)
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (event.actionMasked == MotionEvent.ACTION_DOWN) {
            val image = drawable as? BitmapDrawable
            if (image != null && !image.bitmap.isRecycled) {
                val inverse = Matrix()
                if (imageMatrix.invert(inverse)) {
                    val point = floatArrayOf(event.x - paddingLeft, event.y - paddingTop)
                    inverse.mapPoints(point)
                    val bounds = image.bounds
                    if (bounds.width() > 0 && bounds.height() > 0) {
                        val x = (point[0] - bounds.left) * image.bitmap.width / bounds.width()
                        val y = (point[1] - bounds.top) * image.bitmap.height / bounds.height()
                        if (x < 0 || y < 0 || x >= image.bitmap.width || y >= image.bitmap.height) return false
                        if (image.bitmap.config != android.graphics.Bitmap.Config.HARDWARE &&
                            android.graphics.Color.alpha(image.bitmap.getPixel(x.toInt(), y.toInt())) < 55) return false
                    }
                }
            }
        }
        return super.onTouchEvent(event)
    }
}
