package com.zeekoltd.breakthethrones

import android.view.View

/** Pixel-space mapping for artwork authored at 1080x1920 (9:16). */
internal object SceneCoordinateMapper {
    const val REFERENCE_WIDTH_PX = 1080f
    fun scale(scene: View): Float = (scene.width / REFERENCE_WIDTH_PX).takeIf { it > 0f } ?: 1f
    fun px(scene: View, referencePixels: Float): Float = referencePixels * scale(scene)
    fun pointInAncestor(view: View, ancestor: View): Pair<Float, Float> {
        val child = IntArray(2); val parent = IntArray(2)
        view.getLocationOnScreen(child); ancestor.getLocationOnScreen(parent)
        return (child[0] - parent[0]).toFloat() to (child[1] - parent[1]).toFloat()
    }
}
