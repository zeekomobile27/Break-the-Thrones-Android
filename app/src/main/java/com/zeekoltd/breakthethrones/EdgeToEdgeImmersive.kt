package com.zeekoltd.breakthethrones

import android.app.Activity
import android.view.WindowManager
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

/** Draws the game edge-to-edge. System-bar insets are deliberately not reserved. */
internal object EdgeToEdgeImmersive {
    fun apply(activity: Activity) {
        WindowCompat.setDecorFitsSystemWindows(activity.window, false)
        activity.window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)

        if (android.os.Build.VERSION.SDK_INT >= 28) {
            val attrs = activity.window.attributes
            attrs.layoutInDisplayCutoutMode = if (android.os.Build.VERSION.SDK_INT >= 30)
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
            else WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            activity.window.attributes = attrs
        }
        val content = activity.findViewById<android.view.View>(android.R.id.content) ?: return
        val safe = activity.findViewById<android.view.View>(R.id.sceneViewport) ?: content
        if (safe.getTag(R.id.view_insets_base_padding_tag) == null) {
            safe.setTag(R.id.view_insets_base_padding_tag, intArrayOf(
                safe.paddingLeft, safe.paddingTop, safe.paddingRight, safe.paddingBottom
            ))
        }
        ViewCompat.setOnApplyWindowInsetsListener(content) { view, windowInsets ->
            val base = safe.getTag(R.id.view_insets_base_padding_tag) as? IntArray
                ?: intArrayOf(0, 0, 0, 0)
            // Only a physical display cutout and the keyboard change the content bounds.
            // Hidden status/navigation bars and gesture areas must not create letterboxing.
            val cutout = windowInsets.getInsets(WindowInsetsCompat.Type.displayCutout())
            val ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime())
            safe.setPadding(
                base[0] + cutout.left,
                base[1] + cutout.top,
                base[2] + cutout.right,
                base[3] + maxOf(cutout.bottom, ime.bottom)
            )
            windowInsets
        }
        ViewCompat.requestApplyInsets(content)

        WindowInsetsControllerCompat(activity.window, activity.window.decorView).apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
    }
    fun showSettings(activity: Activity, dialog: android.app.Dialog) {
        val window = dialog.window
        if (window == null) { dialog.show(); return }
        WindowCompat.setDecorFitsSystemWindows(window, false)
        if (android.os.Build.VERSION.SDK_INT >= 28) {
            val attrs = window.attributes
            attrs.layoutInDisplayCutoutMode = if (android.os.Build.VERSION.SDK_INT >= 30)
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
            else WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            window.attributes = attrs
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE)
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.hide(WindowInsetsCompat.Type.systemBars())
        dialog.show()
        window.setLayout(android.view.ViewGroup.LayoutParams.MATCH_PARENT, android.view.ViewGroup.LayoutParams.MATCH_PARENT)
        val content = window.findViewById<android.view.View>(android.R.id.content)
        if (content != null) {
            val base = intArrayOf(content.paddingLeft, content.paddingTop, content.paddingRight, content.paddingBottom)
            ViewCompat.setOnApplyWindowInsetsListener(content) { _, insets ->
                val cutout = insets.getInsets(WindowInsetsCompat.Type.displayCutout())
                content.setPadding(base[0] + cutout.left, base[1] + cutout.top,
                    base[2] + cutout.right, base[3] + cutout.bottom)
                insets
            }
            ViewCompat.requestApplyInsets(content)
        }
        window.clearFlags(WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE)
        controller.hide(WindowInsetsCompat.Type.systemBars())
        dialog.setOnDismissListener {
            if (!activity.isFinishing && !activity.isDestroyed) apply(activity)
        }
    }
}
