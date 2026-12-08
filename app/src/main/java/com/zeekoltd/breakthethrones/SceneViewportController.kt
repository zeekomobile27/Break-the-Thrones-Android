package com.zeekoltd.breakthethrones

import android.app.Activity
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import androidx.constraintlayout.widget.ConstraintLayout
import java.util.WeakHashMap

/** Keeps the 9:16 scene centered while the original HUD bars follow the real safe window edges. */
internal object SceneViewportController {
    private val baseTranslations = WeakHashMap<View, Float>()

    fun bind(activity: Activity) {
        val content = activity.findViewById<ViewGroup>(android.R.id.content) ?: return
        val root = content.getChildAt(0) as? ViewGroup ?: return
        val scene = root.findViewById<ViewGroup>(R.id.sceneViewport) ?: return
        root.clipChildren = false
        root.clipToPadding = false
        scene.clipChildren = false
        scene.clipToPadding = false
        val applyOffsets = Runnable {
            if (activity.isFinishing || activity.isDestroyed || root.height <= 0 || scene.height <= 0) return@Runnable
            val rootLocation = IntArray(2)
            val sceneLocation = IntArray(2)
            root.getLocationOnScreen(rootLocation)
            scene.getLocationOnScreen(sceneLocation)
            val topGap = (sceneLocation[1] - rootLocation[1]).toFloat().coerceAtLeast(0f)
            val bottomGap = (rootLocation[1] + root.height - sceneLocation[1] - scene.height).toFloat().coerceAtLeast(0f)
            val topHud = scene.findViewById<View>(R.id.topHudContainer)
            val bottomBar = scene.findViewById<View>(R.id.bottomNavBar)
            topHud?.let { setOffset(it, -topGap) }
            bottomBar?.let { setOffset(it, bottomGap) }
            // Keep controls explicitly constrained to a HUD bar attached to that bar on tall windows.
            val topId = topHud?.id ?: View.NO_ID
            val bottomId = bottomBar?.id ?: View.NO_ID
            applyLinkedOffsets(scene, topId, -topGap, bottomId, bottomGap, topHud, bottomBar)
        }
        val listener = object : ViewTreeObserver.OnGlobalLayoutListener {
            override fun onGlobalLayout() { applyOffsets.run() }
        }
        root.viewTreeObserver.addOnGlobalLayoutListener(listener)
        root.post(applyOffsets)
    }

    private fun applyLinkedOffsets(
        parent: ViewGroup, topId: Int, topDelta: Float, bottomId: Int, bottomDelta: Float,
        topHud: View?, bottomBar: View?
    ) {
        for (index in 0 until parent.childCount) {
            val child = parent.getChildAt(index)
            if (child !== topHud && child !== bottomBar && child.layoutParams is ConstraintLayout.LayoutParams) {
                val params = child.layoutParams as ConstraintLayout.LayoutParams
                if (params.topToBottom == topId && topId != View.NO_ID) setOffset(child, topDelta)
                else if (params.bottomToTop == bottomId && bottomId != View.NO_ID) setOffset(child, bottomDelta)
            }
            if (child is ViewGroup) applyLinkedOffsets(child, topId, topDelta, bottomId, bottomDelta, topHud, bottomBar)
        }
    }

    private fun setOffset(view: View, offset: Float) {
        val base = baseTranslations[view] ?: view.translationY.also { baseTranslations[view] = it }
        view.translationY = base + offset
    }
}
