package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.Shader
import android.os.SystemClock
import android.util.AttributeSet
import android.view.View
import java.lang.ref.WeakReference
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.sin

/** Localized 2D idle deformation. The portrait frame, face and lower body stay anchored. */
class HeroIdleView @JvmOverloads constructor(context: Context, attrs: AttributeSet? = null, defStyleAttr: Int = 0) :
    View(context, attrs, defStyleAttr) {
    companion object {
        private const val COLS = 20
        private const val ROWS = 28
        private const val POINTS = (COLS + 1) * (ROWS + 1)
        private const val CLOSE_UP_FRACTION = 0.74f
        private const val PORTRAIT_ASPECT = 508f / 380f
        private val cache = object: android.util.LruCache<Int,Bitmap>(20*1024*1024) {
            override fun sizeOf(key:Int,value:Bitmap)=value.allocationByteCount
        }
        private val decoder=java.util.concurrent.Executors.newSingleThreadExecutor()
        private val detailIds=listOf(R.drawable.hall_portrait_1,R.drawable.hall_portrait_2,R.drawable.hall_portrait_3,R.drawable.hall_portrait_4,R.drawable.hall_portrait_5,R.drawable.hall_portrait_6,R.drawable.hall_portrait_7,R.drawable.hall_portrait_8,R.drawable.hall_portrait_9,R.drawable.hall_portrait_10)
        private fun decoded(resources:android.content.res.Resources,id:Int):Bitmap? =
            cache.get(id) ?: BitmapFactory.decodeResource(resources,id,BitmapFactory.Options().apply{inScaled=false})?.also{cache.put(id,it)}
        private var warmed=false
        @Synchronized fun prewarm(resources:android.content.res.Resources){
            if(warmed)return
            warmed=true
            decoder.execute{detailIds.forEach{decoded(resources,it)}}
        }
    }

    private val mesh = FloatArray(POINTS * 2)
    private val breathX = FloatArray(POINTS)
    private val breathY = FloatArray(POINTS)
    private val clothLeft = FloatArray(POINTS)
    private val clothRight = FloatArray(POINTS)
    private val clothPhase = FloatArray(POINTS)
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val effectPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val glowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        shader = RadialGradient(0f, 0f, 1f,
            intArrayOf(0xD8F5D9FF.toInt(), 0x78C357FF, 0x289D36FF, 0x009D36FF),
            floatArrayOf(0f, 0.22f, 0.53f, 1f), Shader.TileMode.CLAMP)
    }
    private val visibleRect = Rect()
    private val startTime = SystemClock.uptimeMillis()
    private var bitmap: Bitmap? = null
    private var originalResId = 0
    private var loadedResId = 0
    private var heroId = 0
    private var useCloseUp = false

    fun setCloseUp(enabled: Boolean) {
        if (useCloseUp == enabled) return
        useCloseUp = enabled
        if (originalResId != 0) { prepareWeights(); loadPortrait() }
        requestLayout()
        invalidate()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
        if (useCloseUp && View.MeasureSpec.getMode(heightMeasureSpec) != View.MeasureSpec.EXACTLY) {
            val maxHeight = (440f * resources.displayMetrics.density + 0.5f).toInt()
            val desiredHeight = (measuredWidth * 1.43f + 0.5f)
                .toInt().coerceAtMost(maxHeight)
            setMeasuredDimension(measuredWidth, View.resolveSize(desiredHeight, heightMeasureSpec))
        }
    }

    fun setHero(resId: Int, heroId: Int) {
        if (originalResId == resId && this.heroId == heroId && bitmap != null) return
        originalResId = resId
        this.heroId = heroId
        prepareWeights()
        loadPortrait()
        invalidate()
    }

    private fun loadPortrait() {
        val detailId = if (useCloseUp) when (heroId) {
            1 -> R.drawable.hall_portrait_1
            2 -> R.drawable.hall_portrait_2
            3 -> R.drawable.hall_portrait_3
            4 -> R.drawable.hall_portrait_4
            5 -> R.drawable.hall_portrait_5
            6 -> R.drawable.hall_portrait_6
            7 -> R.drawable.hall_portrait_7
            8 -> R.drawable.hall_portrait_8
            9 -> R.drawable.hall_portrait_9
            10 -> R.drawable.hall_portrait_10
            else -> originalResId
        } else originalResId
        if (detailId == loadedResId && bitmap != null) return
        loadedResId = detailId
        bitmap=cache.get(detailId)
        if(bitmap==null){
            val weak=WeakReference(this)
            val res=resources
            decoder.execute{
                val image=decoded(res,detailId)
                weak.get()?.post {
                    val view=weak.get()
                    if(view!=null && view.loadedResId==detailId){view.bitmap=image;view.invalidate()}
                }
            }
        }
    }

    private fun bell(value: Double, center: Double, spread: Double): Double {
        val d = (value - center) / spread
        return exp(-d * d)
    }

    private fun prepareWeights() {
        // The upper face and lower legs are outside the moving torso field.
        val chestX = when (heroId) { 2, 7, 8 -> 0.54; 4 -> 0.55; else -> 0.49 }
        val chestY = if (heroId == 8) 0.42 else if (heroId in 1..4 && useCloseUp) 0.35 else 0.29
        var k = 0
        for (y in 0..ROWS) {
            val fy = y.toDouble() / ROWS
            for (x in 0..COLS) {
                val fx = x.toDouble() / COLS
                val edge = if (x == 0 || x == COLS || y == 0 || y == ROWS) 0.0 else sin(PI * fx) * sin(PI * fy)
                val torso = edge * bell(fx, chestX, 0.25) * bell(fy, chestY, 0.13)
                val cloth = edge * bell(fy, 0.57, 0.23)
                breathX[k] = (torso * (fx - chestX) * 0.038).toFloat()
                breathY[k] = (torso * -0.0025).toFloat()
                clothLeft[k] = (cloth * bell(fx, 0.18, 0.14) * 0.018).toFloat()
                clothRight[k] = (cloth * bell(fx, 0.82, 0.14) * 0.015).toFloat()
                clothPhase[k] = (fy * 7.0).toFloat()
                k++
            }
        }
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val image = bitmap ?: return
        if (width <= 0 || height <= 0) return
        val visibleFraction = 1f
        val scale = minOf(width.toFloat() / image.width, height.toFloat() / (image.height * visibleFraction))
        val w = image.width * scale
        val h = image.height * scale
        val left = (width - w) / 2f
        val top = if (useCloseUp) (height - h * visibleFraction).coerceAtLeast(0f) else (height - h * visibleFraction) / 2f
        val t = (SystemClock.uptimeMillis() - startTime) / 1000.0 + heroId * 0.73
        // Slow, slightly irregular respiration and separate fabric waves; never translate the whole image.
        val breathing = (0.83 * sin(t * 1.28) + 0.17 * sin(t * 0.73 + 0.8)).toFloat()
        val wind = t * 0.91
        val intensity = if (useCloseUp) 1f else 0.52f
        var k = 0
        for (y in 0..ROWS) {
            val fy = y.toFloat() / ROWS
            for (x in 0..COLS) {
                val fx = x.toFloat() / COLS
                val leftWave = sin(wind + clothPhase[k]).toFloat()
                val rightWave = sin(wind * 0.84 + clothPhase[k] + 1.9).toFloat()
                val dx = breathX[k] * breathing + clothLeft[k] * leftWave + clothRight[k] * rightWave
                val dy = breathY[k] * breathing + 0.17f * (clothLeft[k] * rightWave - clothRight[k] * leftWave)
                mesh[k * 2] = left + w * (fx + dx * intensity)
                mesh[k * 2 + 1] = top + h * (fy + dy * intensity)
                k++
            }
        }
        val saved = canvas.save()
        canvas.clipRect(0f, 0f, width.toFloat(), height.toFloat())
        canvas.drawBitmapMesh(image, COLS, ROWS, mesh, 0, null, 0, paint)
        if (useCloseUp && heroId == 8) {
            // Positions match the two purple crystals in hall_portrait_8. Follow the same mesh as the picture.
            drawMagic(canvas, 0.198f, 0.122f, w * 0.145f, t, 0.0)
            drawMagic(canvas, 0.817f, 0.255f, w * 0.13f, t, 1.7)
        }
        canvas.restoreToCount(saved)
        if (isAttachedToWindow && isShown && windowVisibility == VISIBLE && hasWindowFocus()) {
            postInvalidateDelayed(if (getLocalVisibleRect(visibleRect)) { if (useCloseUp) 33L else 83L } else 250L)
        }
    }

    /** Bilinear interpolation keeps the glow attached to its painted crystal. */
    private fun meshCoordinate(fx: Float, fy: Float, axis: Int): Float {
        val gx = fx.coerceIn(0f, 0.9999f) * COLS
        val gy = fy.coerceIn(0f, 0.9999f) * ROWS
        val x = gx.toInt(); val y = gy.toInt()
        val u = gx - x; val v = gy - y
        val a = (y * (COLS + 1) + x) * 2 + axis
        val b = a + (COLS + 1) * 2
        return (mesh[a] * (1f - u) + mesh[a + 2] * u) * (1f - v) +
            (mesh[b] * (1f - u) + mesh[b + 2] * u) * v
    }

    private fun drawMagic(canvas: Canvas, fx: Float, fy: Float, radius: Float, t: Double, offset: Double) {
        val cx = meshCoordinate(fx, fy, 0)
        val cy = meshCoordinate(fx, fy, 1)
        val pulse = (0.5 + 0.5 * sin(t * 1.65 + offset)).toFloat()
        val r = radius * (0.91f + 0.16f * pulse)
        val saved = canvas.save()
        canvas.translate(cx, cy)
        canvas.scale(r, r)
        glowPaint.alpha = (86 + 85 * pulse).toInt()
        canvas.drawCircle(0f, 0f, 1f, glowPaint)
        canvas.restoreToCount(saved)
        for (i in 0 until 7) {
            val angle = t * (0.47 + i * 0.026) + i * 2.39996 + offset
            val orbit = radius * (0.41f + (i % 3) * 0.13f)
            val fade = (0.5 + 0.5 * sin(t * 1.4 + i * 1.71 + offset)).toFloat()
            effectPaint.color = Color.rgb(232, 173, 255)
            effectPaint.alpha = (22 + 120 * fade * fade).toInt()
            canvas.drawCircle(cx + orbit * cos(angle).toFloat(), cy + orbit * 0.78f * sin(angle).toFloat(),
                radius * (0.025f + 0.022f * fade), effectPaint)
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
