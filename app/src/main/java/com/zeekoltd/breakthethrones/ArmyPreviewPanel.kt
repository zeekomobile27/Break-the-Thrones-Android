package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import kotlin.math.roundToInt

/** A disposable visual inspection panel. Uses the world-map art, not a second army model. */
internal class ArmyPreviewPanel(context: Context, private val troopTitle: (String) -> String) : LinearLayout(context) {
    private fun dp(value: Int) = (value * resources.displayMetrics.density).roundToInt()
    private fun tr(ar: String, en: String) = LanguageManager.tr(ar, en)
    private val picture = ImageView(context).apply {
        scaleType = ImageView.ScaleType.FIT_CENTER
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    private fun label() = TextView(context).apply {
        gravity = Gravity.CENTER
        setTextColor(0xFFFFE6AD.toInt())
        textSize = 13f
        setPadding(dp(5), dp(4), dp(5), dp(4))
    }
    private val legend = label()
    private val bearing = label().apply { setTypeface(typeface, Typeface.BOLD) }
    private fun control(title: String, click: () -> Unit) = label().apply {
        text = title
        minHeight = dp(44)
        isFocusable = true
        background = GradientDrawable().apply {
            setColor(0xFF332820.toInt())
            setStroke(dp(1), 0xFF9F7D45.toInt())
            cornerRadius = dp(6).toFloat()
        }
        setOnClickListener { click() }
    }
    private var direction = WorldHeading.SE
    private var current: ArmyRanks? = null
    private var playing = false
    private var beat = 0
    private val playback = control(tr("حركة", "March")) { setPlaying(!playing) }
    private val tick = object : Runnable {
        override fun run() {
            if (!playing || !isAttachedToWindow || !isShown || windowVisibility != View.VISIBLE) {
                setPlaying(false)
                return
            }
            beat = if (beat == 1) 2 else 1
            drawPreview()
            postDelayed(this, 200L)
        }
    }
    init {
        orientation = VERTICAL
        setPadding(dp(4), dp(4), dp(4), dp(6))
        addView(bearing, LayoutParams(-1, -2))
        addView(picture, LayoutParams(-1, dp(178)))
        addView(legend, LayoutParams(-1, -2))
        val controls = LinearLayout(context).apply { orientation = HORIZONTAL }
        fun addControl(v: View) {
            controls.addView(v, LayoutParams(0, -2, 1f).apply { setMargins(dp(2), dp(2), dp(2), dp(2)) })
        }
        addControl(control(tr("الاتجاه السابق", "Previous bearing")) { rotate(-1) })
        addControl(playback)
        addControl(control(tr("الاتجاه التالي", "Next bearing")) { rotate(1) })
        addView(controls, LayoutParams(-1, -2))
        visibility = GONE
    }
    private fun rotate(step: Int) {
        direction = WorldHeading.entries[(direction.ordinal + step + 8) % 8]
        drawPreview()
    }
    private fun setPlaying(value: Boolean) {
        removeCallbacks(tick)
        playing = value && current != null && isAttachedToWindow && isShown && windowVisibility == View.VISIBLE
        beat = if (playing) 1 else 0
        playback.text = if (playing) tr("إيقاف", "Pause") else tr("حركة", "March")
        drawPreview()
        if (playing) postDelayed(tick, 200L)
    }
    private fun bearingName() = when (direction) {
        WorldHeading.N -> tr("شمال", "North")
        WorldHeading.NE -> tr("شمال شرق", "North-east")
        WorldHeading.E -> tr("شرق", "East")
        WorldHeading.SE -> tr("جنوب شرق", "South-east")
        WorldHeading.S -> tr("جنوب", "South")
        WorldHeading.SW -> tr("جنوب غرب", "South-west")
        WorldHeading.W -> tr("غرب", "West")
        WorldHeading.NW -> tr("شمال غرب", "North-west")
    }
    private fun drawPreview() {
        val rank = current ?: return
        bearing.text = tr("اتجاه المسير: ", "March bearing: ") + bearingName()
        picture.scaleX = if (direction.ordinal > 4) -1f else 1f
        picture.setImageBitmap(ArmyArt.frame(resources, rank, direction, beat))
    }
    fun showRanks(rank: ArmyRanks?) {
        current = rank?.takeIf { it.total > 0L }
        if (current == null) {
            setPlaying(false)
            picture.setImageDrawable(null)
            legend.text = ""
            visibility = GONE
            return
        }
        visibility = VISIBLE
        legend.text = ArmyRanks.types.zip(requireNotNull(current).counts).filter { it.second > 0 }
            .joinToString(" • ") { (kind, count) -> troopTitle(kind) + " " + count }
        drawPreview()
    }
    override fun onDetachedFromWindow() {
        removeCallbacks(tick)
        playing = false
        beat = 0
        playback.text = tr("حركة", "March")
        super.onDetachedFromWindow()
    }
}
