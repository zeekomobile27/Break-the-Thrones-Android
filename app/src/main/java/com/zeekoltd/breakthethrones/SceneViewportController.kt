package com.zeekoltd.breakthethrones

import android.app.Activity
import android.text.Editable
import android.text.TextWatcher
import android.util.TypedValue
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView

/** HUD children remain inside their real hit-test parent; artwork is fitted separately. */
internal object SceneViewportController {
    // HUD TextViews live across thousands of clock/snapshot updates. Install at
    // most one fitter per view, retaining the original design font size.
    private val fitted = java.util.WeakHashMap<TextView, Boolean>()
    fun bind(activity: Activity) {
        val scene = activity.findViewById<ViewGroup>(R.id.sceneViewport) ?: return
        scene.clipChildren = true
        scene.clipToPadding = true
        listOf(R.id.topHudContainer, R.id.bottomNavBar).forEach { id ->
            scene.findViewById<ViewGroup>(id)?.let { bar ->
                bar.elevation = 12f * activity.resources.displayMetrics.density
                fitLabels(bar)
            }
        }
        if (activity is MainActivity) {
            listOf(R.id.layoutVipClick, R.id.layoutCastleRewardsClick, R.id.layoutWeeklyQuestsClick, R.id.btnNavArena,
                R.id.layoutTavernClick, R.id.layoutWeaponsClick, R.id.layoutFormationClick, R.id.btnNavPalace).forEach { id ->
                scene.findViewById<ViewGroup>(id)?.let { rail ->
                    rail.elevation = 8f * activity.resources.displayMetrics.density
                    fitLabels(rail)
                }
            }
            scene.findViewById<View>(R.id.mapContainer)?.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ ->
                activity.findViewById<View>(R.id.imgSceneBackdrop)?.invalidate()
            }
        }
    }
    private fun fitLabels(parent: ViewGroup) {
        for (i in 0 until parent.childCount) {
            val child = parent.getChildAt(i)
            if (child is TextView) {
                child.maxLines = 1
                child.ellipsize = android.text.TextUtils.TruncateAt.END
                if (parent is LinearLayout && parent.orientation == LinearLayout.VERTICAL) {
                    child.layoutParams = child.layoutParams.apply { width = ViewGroup.LayoutParams.MATCH_PARENT }
                    child.gravity = android.view.Gravity.CENTER
                    fitText(child)
                }
            } else if (child is ViewGroup) fitLabels(child)
        }
    }
    fun fitText(text: TextView) {
        if (fitted.put(text,true)==true) return
        val original = text.textSize
        val paint = android.text.TextPaint(text.paint)
        val min = minOf(original, 7f * text.resources.displayMetrics.scaledDensity)
        val update: () -> Unit = {
            val available = text.width - text.compoundPaddingLeft - text.compoundPaddingRight
            if (available > 0) {
                paint.textSize = original
                val desired = paint.measureText(text.text.toString())
                val target = if (desired > available && desired > 0) (original * available / desired).coerceAtLeast(min) else original
                if (kotlin.math.abs(text.textSize - target) > 0.25f) text.setTextSize(TypedValue.COMPLEX_UNIT_PX, target)
            }
        }
        text.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> update() }
        text.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) { update() }
            override fun afterTextChanged(s: Editable?) = Unit
        })
        text.post { update() }
    }
}
