package com.zeekoltd.breakthethrones

import android.content.Context
import android.view.Gravity
import android.view.View
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import kotlin.math.roundToInt

/** The same directional art as the field. There is no user-selectable bearing. */
internal class ArmyPreviewPanel(context: Context, private val troopTitle: (String) -> String) : LinearLayout(context) {
    private fun dp(value: Int) = (value * resources.displayMetrics.density).roundToInt()
    private val picture = ImageView(context).apply {
        scaleType = ImageView.ScaleType.FIT_CENTER
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    private val legend = TextView(context).apply {
        gravity = Gravity.CENTER
        setTextColor(0xFFFFE6AD.toInt())
        textSize = 13f
        setPadding(dp(5), dp(4), dp(5), dp(4))
    }
    private var current: ArmyRanks? = null
    private var lastFrame: Pair<WorldHeading,Int>? = null
    private var mission: WorldFieldMission? = null
    private var clock: (() -> Long)? = null
    private val tick = object : Runnable {
        override fun run() {
            if (!isAttachedToWindow || !isShown || windowVisibility != View.VISIBLE) return
            val active = mission ?: return
            val now = clock?.invoke() ?: return
            if (now < active.startsAtMs) {
                drawPreview(armyHeadingToward(active.from,active.target),0)
                postDelayed(this,minOf(1000L,active.startsAtMs-now))
                return
            }
            val mark = active.mark(now)
            if (mark == null) {
                picture.setImageDrawable(null)
                visibility = GONE
                return
            }
            val moving=mark.moving(now)
            drawPreview(mark.heading(now), if (moving) 1+((now/120L+mark.slot)%8).toInt() else 0)
            val cadence=if (moving) 120L else 1000L
            val delay=minOf(cadence,(active.deadline(now)-now).coerceAtLeast(1L))
            postDelayed(this, delay)
        }
    }
    init {
        orientation = VERTICAL
        setPadding(dp(4), dp(4), dp(4), dp(6))
        addView(picture, LayoutParams(-1, dp(178)))
        addView(legend, LayoutParams(-1, -2))
        visibility = GONE
    }
    private fun drawPreview(direction: WorldHeading, beat: Int) {
        val rank = current ?: return
        val key=direction to beat
        if (lastFrame==key) return
        val cameraDirection=WorldHeading.entries[(direction.ordinal+(if(BuildConfig.BTT_LIVE_SERVER)2 else 0))%16]
        val bitmap=ArmyArt.frame(resources, rank, cameraDirection, beat) ?: return
        picture.setImageBitmap(bitmap)
        lastFrame=key
    }
    private fun setRanks(rank: ArmyRanks?) {
        current = rank?.takeIf { it.total > 0L }
        lastFrame = null
        picture.setImageDrawable(null)
        if (current == null) {
            picture.setImageDrawable(null)
            legend.text = ""
            visibility = GONE
            return
        }
        legend.text = ArmyRanks.types.zip(requireNotNull(current).counts).filter { it.second > 0 }
            .joinToString(" • ") { (kind, count) -> troopTitle(kind) + " " + count }
        visibility = VISIBLE
    }
    /** No destination yet: show a planted composition, not a fabricated route. */
    fun showRanks(rank: ArmyRanks?) {
        showPlan(rank, null, null)
    }
    fun showPlan(rank: ArmyRanks?, origin: WorldPoint?, target: WorldPoint?) {
        removeCallbacks(tick)
        mission = null
        clock = null
        val heading = if (origin != null && target != null) armyHeadingToward(origin,target) else WorldHeading.S
        setRanks(rank)
        current?.let{selected->ArmyArt.prepare(resources,listOf(selected)){if(current===selected&&mission==null)drawPreview(heading,0)}}
        drawPreview(heading, 0)
    }
    /** Active field cards use the authoritative route clock and face its current leg. */
    fun showMission(active: WorldFieldMission, now: () -> Long) {
        removeCallbacks(tick)
        mission = active
        clock = now
        setRanks(active.ranks)
        current?.let{selected->ArmyArt.prepare(resources,listOf(selected)){if(current===selected&&mission===active)restartMotion()}}
        if (current != null) restartMotion()
    }
    private fun restartMotion() {
        removeCallbacks(tick)
        if (current == null || mission == null) return
        if (isAttachedToWindow && isShown && windowVisibility == View.VISIBLE) tick.run()
    }
    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        restartMotion()
    }
    override fun onWindowVisibilityChanged(visibility: Int) {
        super.onWindowVisibilityChanged(visibility)
        if (visibility == View.VISIBLE) restartMotion() else removeCallbacks(tick)
    }
    override fun onDetachedFromWindow() {
        removeCallbacks(tick)
        super.onDetachedFromWindow()
    }
}
