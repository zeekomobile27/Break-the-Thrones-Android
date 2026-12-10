package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Bitmap
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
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
        val castle = (parent as? View)?.id == R.id.plotCastle
        val cx = image.left + art.centerX()
        val y = image.top + art.top
        // The castle's title sits on its central staircase; the other plates touch their front plinth.
        place(findViewById<View>(R.id.tvCityBuildingName), cx, y + art.height() * (if (castle) .71f else .91f))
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

/** The shadow is an independent canvas layer below the sprite, never baked into its bitmap. */
class CityBuildingImageView @JvmOverloads constructor(
    context: Context, attrs: AttributeSet? = null, defStyleAttr: Int = 0
) : AppCompatImageView(context, attrs, defStyleAttr) {
    private val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF392516.toInt() }
    private val shadowPath = Path()
    private val castPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
        colorFilter = PorterDuffColorFilter(0xFF49301C.toInt(), PorterDuff.Mode.SRC_IN)
    }
    private val castMatrix = Matrix()
    private fun isHardware(bitmap: Bitmap): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && bitmap.config == Bitmap.Config.HARDWARE
    private var footprintBitmap: Bitmap? = null
    private var footprint: List<Pair<Float, Float>> = emptyList()

    // Trace the lower alpha edge of the actual sprite. No detached oval is drawn.
    private fun footprint(): List<Pair<Float, Float>> {
        val bitmap = (drawable as? BitmapDrawable)?.bitmap
        if (bitmap === footprintBitmap && footprint.isNotEmpty()) return footprint
        footprintBitmap = bitmap
        val points = ArrayList<Pair<Float, Float>>()
        if (bitmap != null && !bitmap.isRecycled && !isHardware(bitmap)) {
            val step = (bitmap.width / 48).coerceAtLeast(1)
            for (x in 0 until bitmap.width step step) {
                var y = bitmap.height - 1
                while (y >= 0) {
                    if (android.graphics.Color.alpha(bitmap.getPixel(x, y)) >= 112) {
                        if (y >= bitmap.height * .60f) points.add(x.toFloat() / bitmap.width to y.toFloat() / bitmap.height)
                        break
                    }
                    y -= 2
                }
            }
        }
        footprint = if (points.size >= 3) points else listOf(.08f to .78f, .5f to .98f, .92f to .78f)
        return footprint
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

    private fun drawShadow(canvas: Canvas, art: RectF) {
        val w = art.width()
        val h = art.height()
        // Project the actual alpha silhouette onto the ground, away from the upper-right sun.
        // The bottom of the projection joins the foundation; there is no floating oval.
        val bitmap = (drawable as? BitmapDrawable)?.bitmap
        if (bitmap != null && !bitmap.isRecycled && (!isHardware(bitmap) || canvas.isHardwareAccelerated)) {
            fun cast(dx: Float, alpha: Int) {
                castMatrix.setValues(floatArrayOf(
                    w / bitmap.width, dx / bitmap.height, art.left - dx,
                    0f, h * .15f / bitmap.height, art.bottom - h * .135f,
                    0f, 0f, 1f
                ))
                castPaint.alpha = alpha
                canvas.drawBitmap(bitmap, castMatrix, castPaint)
            }
            cast(w * .11f, 24)
            cast(w * .075f, 30)
        }
        // Tight contact shadow follows the lower alpha edge rather than a rectangular tile.
        val edge = footprint()
        fun contact(dx: Float, dy: Float, alpha: Int) {
            shadowPath.reset()
            edge.forEachIndexed { i, point ->
                val x = art.left + point.first * w
                val y = art.top + point.second * h - h * .007f
                if (i == 0) shadowPath.moveTo(x, y) else shadowPath.lineTo(x, y)
            }
            for (i in edge.indices.reversed()) {
                val point = edge[i]
                shadowPath.lineTo(art.left + point.first * w - dx, art.top + point.second * h + dy)
            }
            shadowPath.close()
            shadowPaint.alpha = alpha
            canvas.drawPath(shadowPath, shadowPaint)
        }
        contact(w * .022f, h * .008f, 30)
        contact(w * .010f, h * .004f, 45)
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
                        if (!isHardware(image.bitmap) &&
                            android.graphics.Color.alpha(image.bitmap.getPixel(x.toInt(), y.toInt())) < 55) return false
                    }
                }
            }
        }
        return super.onTouchEvent(event)
    }
}
