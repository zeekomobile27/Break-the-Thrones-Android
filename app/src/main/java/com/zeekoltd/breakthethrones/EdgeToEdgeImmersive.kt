package com.zeekoltd.breakthethrones

import android.app.Activity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

/** Enables immersive presentation while keeping interactive content inside current safe insets. */
internal object EdgeToEdgeImmersive {
    fun apply(activity: Activity) {
        WindowCompat.setDecorFitsSystemWindows(activity.window, false)
        val content = activity.findViewById<android.view.View>(android.R.id.content) ?: return
        val initialPadding = intArrayOf(content.paddingLeft, content.paddingTop, content.paddingRight, content.paddingBottom)
        content.setTag(R.id.view_insets_base_padding_tag, initialPadding)
        ViewCompat.setOnApplyWindowInsetsListener(content) { view, windowInsets ->
            val base = view.getTag(R.id.view_insets_base_padding_tag) as? IntArray ?: initialPadding
            val safeTypes = WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or
                WindowInsetsCompat.Type.captionBar() or WindowInsetsCompat.Type.systemGestures()
            val safe = windowInsets.getInsets(safeTypes)
            val ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime())
            view.setPadding(
                base[0] + safe.left,
                base[1] + safe.top,
                base[2] + safe.right,
                base[3] + maxOf(safe.bottom, ime.bottom)
            )
            windowInsets
        }
        ViewCompat.requestApplyInsets(content)
        WindowInsetsControllerCompat(activity.window, activity.window.decorView).apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
    }
}
