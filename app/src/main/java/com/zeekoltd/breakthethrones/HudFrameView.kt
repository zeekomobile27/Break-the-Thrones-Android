package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.drawable.BitmapDrawable
import android.util.AttributeSet
import androidx.appcompat.widget.AppCompatImageView

class HudFrameView @JvmOverloads constructor(context: Context, attrs: AttributeSet? = null, defStyleAttr: Int = 0) : AppCompatImageView(context, attrs, defStyleAttr) {
    private val bitmapPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    override fun onDraw(canvas: Canvas) {
        val bitmap = (drawable as? BitmapDrawable)?.bitmap
        if (bitmap == null || width == 0 || height == 0) { super.onDraw(canvas); return }
        val edge = (bitmap.width * 0.14f).toInt().coerceAtLeast(1)
        val cap = (edge * height.toFloat() / bitmap.height).coerceAtMost(width * 0.32f)
        canvas.drawBitmap(bitmap, Rect(0, 0, edge, bitmap.height), RectF(0f, 0f, cap, height.toFloat()), bitmapPaint)
        canvas.drawBitmap(bitmap, Rect(edge, 0, bitmap.width-edge, bitmap.height), RectF(cap, 0f, width-cap, height.toFloat()), bitmapPaint)
        canvas.drawBitmap(bitmap, Rect(bitmap.width-edge, 0, bitmap.width, bitmap.height), RectF(width-cap, 0f, width.toFloat(), height.toFloat()), bitmapPaint)
    }
}
