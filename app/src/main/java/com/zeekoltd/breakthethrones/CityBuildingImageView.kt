package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.drawable.BitmapDrawable
import android.util.AttributeSet
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import androidx.appcompat.widget.AppCompatImageView

/** The timer is placed over the actual artwork, not in an extra row outside the building. */
class CityBuildingArtworkLayer @JvmOverloads constructor(
    context: Context, attrs: AttributeSet? = null, defStyleAttr: Int = 0
) : FrameLayout(context, attrs, defStyleAttr) {
    override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
        super.onLayout(changed, left, top, right, bottom)
        val image = findViewById<CityBuildingImageView>(R.id.imgBuilding) ?: return
        val timer = findViewById<View>(R.id.layoutUpgradeProgress) ?: return
        if (timer.visibility == View.GONE || timer.width == 0 || timer.height == 0) return
        val art = image.artworkBounds() ?: return
        val inset = maxOf(2f * resources.displayMetrics.density, art.height() * .045f)
        val targetLeft = (image.left + art.centerX() - timer.width / 2f)
            .coerceIn(0f, (width - timer.width).coerceAtLeast(0).toFloat())
        val targetTop = (image.top + art.bottom - inset - timer.height)
            .coerceIn(0f, (height - timer.height).coerceAtLeast(0).toFloat())
        timer.translationX = targetLeft - timer.left
        timer.translationY = targetTop - timer.top
    }
}

/** The shadow is an independent canvas layer below the sprite, never baked into its bitmap. */
class CityBuildingImageView @JvmOverloads constructor(
    context: Context, attrs: AttributeSet? = null, defStyleAttr: Int = 0
) : AppCompatImageView(context, attrs, defStyleAttr) {
    private val castPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        shader = RadialGradient(0f, 0f, 1f,
            intArrayOf(0x590D0804, 0x390D0804, 0x160D0804, 0x000D0804),
            floatArrayOf(0f, .43f, .77f, 1f), Shader.TileMode.CLAMP)
    }
    private val contactPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        shader = RadialGradient(0f, 0f, 1f,
            intArrayOf(0x660D0804, 0x350D0804, 0x000D0804),
            floatArrayOf(0f, .57f, 1f), Shader.TileMode.CLAMP)
    }

    /** A single fitted rectangle defines the sprite, its shadow, and the foreground timer. */
    internal fun artworkBounds(): RectF? {
        val image = drawable ?: return null
        val iw = image.intrinsicWidth.toFloat()
        val ih = image.intrinsicHeight.toFloat()
        val w = (width - paddingLeft - paddingRight).toFloat()
        val h = (height - paddingTop - paddingBottom).toFloat()
        if (iw <= 0f || ih <= 0f || w <= 0f || h <= 0f) return null
        // Reserve a little space to the left and below for the directional shadow.
        val factor = minOf(w / (iw * 1.10f), h / (ih * 1.045f))
        val aw = iw * factor
        val ah = ih * factor
        val x = paddingLeft + (w - aw) / 2f + aw * .035f
        val y = paddingTop + h - ah * 1.045f
        return RectF(x, y, x + aw, y + ah)
    }

    private fun syncImageMatrix(art: RectF) {
        val image = drawable ?: return
        val factor = art.width() / image.intrinsicWidth
        val m = Matrix().apply {
            setScale(factor, factor)
            postTranslate(art.left - paddingLeft, art.top - paddingTop)
        }
        if (imageMatrix != m) imageMatrix = m
    }

    private fun drawShadow(canvas: Canvas, art: RectF) {
        val w = art.width()
        val h = art.height()
        // The sun in the supplied city background is above and to the right.
        // Cast the soft shadow toward the lower left, with a darker contact shadow at the base.
        canvas.save()
        canvas.translate(art.centerX() - w * .19f, art.bottom - h * .065f)
        canvas.rotate(-8f)
        canvas.scale(w * .39f, h * .075f)
        canvas.drawCircle(0f, 0f, 1f, castPaint)
        canvas.restore()

        canvas.save()
        canvas.translate(art.centerX(), art.bottom - h * .046f)
        canvas.scale(w * .42f, h * .060f)
        canvas.drawCircle(0f, 0f, 1f, contactPaint)
        canvas.restore()
    }

    override fun onDraw(canvas: Canvas) {
        artworkBounds()?.let { art ->
            syncImageMatrix(art)
            drawShadow(canvas, art)
        }
        super.onDraw(canvas)
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (event.actionMasked == MotionEvent.ACTION_DOWN) {
            val image = drawable as? BitmapDrawable
            if (image != null && !image.bitmap.isRecycled) {
                artworkBounds()?.let { syncImageMatrix(it) }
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
