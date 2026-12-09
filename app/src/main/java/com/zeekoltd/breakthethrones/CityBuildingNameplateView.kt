package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.BitmapDrawable
import android.text.Layout
import android.text.StaticLayout
import android.text.TextDirectionHeuristics
import android.text.TextPaint
import android.util.AttributeSet
import android.util.TypedValue
import android.view.View
import androidx.core.content.ContextCompat
import kotlin.math.ceil
import kotlin.math.min

/** Royal nameplate with a fixed-proportion level diamond and stretchable wooden center. */
class CityBuildingNameplateView @JvmOverloads constructor(
    context: Context, attrs: AttributeSet? = null, defStyleAttr: Int = 0
) : View(context, attrs, defStyleAttr) {
    private val frame = (ContextCompat.getDrawable(context, R.drawable.city_building_nameplate) as BitmapDrawable).bitmap
    private val bitmapPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val textPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFFFFF4DB.toInt()
        typeface = Typeface.create("sans-serif", Typeface.BOLD)
        setShadowLayer(dp(.7f), 0f, dp(.6f), 0xCC000000.toInt())
    }
    private var buildingName = ""
    private var buildingLevel: Int? = null
    private var arabic = LanguageManager.currentLang != "en"

    private fun dp(value: Float): Float = value * resources.displayMetrics.density
    private fun sp(value: Float): Float = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, value, resources.displayMetrics)

    fun bind(name: String, level: Int?) {
        val newArabic = LanguageManager.currentLang != "en"
        if (buildingName == name && buildingLevel == level && arabic == newArabic) return
        val resize = buildingName != name || arabic != newArabic
        buildingName = name
        buildingLevel = level
        arabic = newArabic
        contentDescription = if (level == null) name else LanguageManager.tr("$name، المستوى $level", "$name, level $level")
        if (resize) requestLayout()
        invalidate()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val h = resolveSize(ceil(dp(24f)).toInt(), heightMeasureSpec)
        textPaint.textSize = sp(10.5f)
        val desired = maxOf(dp(74f), h * 1.48f + textPaint.measureText(buildingName))
        setMeasuredDimension(resolveSize(ceil(desired).toInt(), widthMeasureSpec), h)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (width <= 0 || height <= 0) return
        val w = width.toFloat()
        val h = height.toFloat()
        // Keep the diamond and right cap proportional to the height; only the center stretches.
        val leftCut = (frame.width * .26f).toInt()
        val rightCut = (frame.width * .89f).toInt()
        val artScale = min(h / frame.height, w / (leftCut + frame.width - rightCut + frame.height * .6f))
        val left = leftCut * artScale
        val right = (frame.width - rightCut) * artScale
        val artHeight = frame.height * artScale
        val top = (h - artHeight) / 2f
        val bottom = top + artHeight
        canvas.drawBitmap(frame, Rect(0, 0, leftCut, frame.height), RectF(0f, top, left, bottom), bitmapPaint)
        canvas.drawBitmap(frame, Rect(leftCut, 0, rightCut, frame.height), RectF(left, top, w - right, bottom), bitmapPaint)
        canvas.drawBitmap(frame, Rect(rightCut, 0, frame.width, frame.height), RectF(w - right, top, w, bottom), bitmapPaint)
        val nameLeft = left + dp(1f)
        val nameRight = w - right * .70f
        val centerY = top + artHeight * .50f
        drawCentered(canvas, buildingName, nameLeft, nameRight, centerY, min(sp(10.5f), artHeight * .48f), artHeight * .48f, arabic)
        buildingLevel?.let {
            // The diamond occupies the first ~24% of the original artwork.
            val diamondCenter = frame.width * .119f * artScale
            val half = artHeight * .25f
            drawCentered(canvas, it.toString(), diamondCenter - half, diamondCenter + half, centerY,
                min(sp(11f), artHeight * .47f), artHeight * .47f, false)
        }
    }

    private fun drawCentered(canvas: Canvas, value: String, left: Float, right: Float, cy: Float,
                             preferredSize: Float, maxHeight: Float, rtl: Boolean) {
        if (value.isEmpty() || right - left < 2f || preferredSize <= 0f) return
        val available = (right - left).toInt().coerceAtLeast(1)
        textPaint.textSize = preferredSize
        val measured = textPaint.measureText(value)
        if (measured > available) textPaint.textSize *= (available - .5f) / measured
        val fm = textPaint.fontMetrics
        val lineHeight = fm.descent - fm.ascent
        if (lineHeight > maxHeight && lineHeight > 0f) textPaint.textSize *= maxHeight / lineHeight
        val layout = StaticLayout.Builder.obtain(value, 0, value.length, textPaint, available)
            .setAlignment(Layout.Alignment.ALIGN_CENTER)
            .setTextDirection(if (rtl) TextDirectionHeuristics.RTL else TextDirectionHeuristics.LTR)
            .setIncludePad(false)
            .setMaxLines(1)
            .build()
        canvas.save()
        canvas.clipRect(left, cy - maxHeight / 2f - dp(1f), right, cy + maxHeight / 2f + dp(1f))
        canvas.translate(left, cy - layout.height / 2f)
        layout.draw(canvas)
        canvas.restore()
    }
}
