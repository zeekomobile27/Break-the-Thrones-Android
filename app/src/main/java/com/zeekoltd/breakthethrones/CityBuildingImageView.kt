package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Bitmap
import android.os.Build
import android.graphics.RectF
import android.graphics.drawable.BitmapDrawable
import android.util.AttributeSet
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import androidx.appcompat.widget.AppCompatImageView

/** All foreground elements share the fitted sprite's coordinate space. */
class CityBuildingArtworkLayer @JvmOverloads constructor(
    context: Context, attrs: AttributeSet? = null, defStyleAttr: Int = 0
) : FrameLayout(context, attrs, defStyleAttr) {
    override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
        super.onLayout(changed, left, top, right, bottom)
        val image = findViewById<CityBuildingImageView>(R.id.imgBuilding) ?: return
        val art = image.artworkBounds() ?: return
        val slot = (parent as? View)?.id
        val castle = slot == R.id.plotCastle
        val platePosition = when (slot) {
            R.id.plotCastle -> .71f
            R.id.plotHospitalM1 -> .76f // Iron mine: clear the overlapping infantry roof.
            else -> .91f
        }
        val cx = image.left + art.centerX()
        val y = image.top + art.top
        // The castle's title sits on its central staircase; the other plates touch their front plinth.
        place(findViewById<View>(R.id.tvCityBuildingName), cx, y + art.height() * platePosition)
        // Keep the original progress bar above the artwork, not in a separate layout row.
        place(findViewById<View>(R.id.layoutUpgradeProgress), cx, y + art.height() * (if (castle) .16f else .12f))
        // A separate corner prevents the collect indicator and timer from masking each other.
        place(findViewById<View>(R.id.imgCollect), image.left + art.left + art.width() * .79f, y + art.height() * .20f)
    }

    private fun place(child: View?, centerX: Float, centerY: Float) {
        if (child == null || child.visibility == View.GONE || child.width == 0 || child.height == 0) return
        val x = (centerX - child.width / 2f).coerceIn(0f, (width - child.width).coerceAtLeast(0).toFloat())
        val y = (centerY - child.height / 2f).coerceIn(0f, (height - child.height).coerceAtLeast(0).toFloat())
        child.translationX = x - child.left
        child.translationY = y - child.top
    }
}

/** Draws the original sprite without an additional shadow. */
class CityBuildingImageView @JvmOverloads constructor(
    context: Context, attrs: AttributeSet? = null, defStyleAttr: Int = 0
) : AppCompatImageView(context, attrs, defStyleAttr) {
    private fun isHardware(bitmap: Bitmap): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && bitmap.config == Bitmap.Config.HARDWARE

    /** A single fitted rectangle defines the sprite and the foreground timer. */
    internal fun artworkBounds(): RectF? {
        val image = drawable ?: return null
        val iw = image.intrinsicWidth.toFloat()
        val ih = image.intrinsicHeight.toFloat()
        val w = (width - paddingLeft - paddingRight).toFloat()
        val h = (height - paddingTop - paddingBottom).toFloat()
        if (iw <= 0f || ih <= 0f || w <= 0f || h <= 0f) return null
        // Retain the approved sprite bounds and alignment.
        val factor = minOf(w / (iw * 1.13f), h / (ih * 1.035f))
        val aw = iw * factor
        val ah = ih * factor
        val x = paddingLeft + (w - aw) / 2f + aw * .035f
        val y = paddingTop + h - ah * 1.035f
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

    override fun onDraw(canvas: Canvas) {
        artworkBounds()?.let { art ->
            syncImageMatrix(art)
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
                        if (!isHardware(image.bitmap) &&
                            android.graphics.Color.alpha(image.bitmap.getPixel(x.toInt(), y.toInt())) < 55) return false
                    }
                }
            }
        }
        return super.onTouchEvent(event)
    }
}
