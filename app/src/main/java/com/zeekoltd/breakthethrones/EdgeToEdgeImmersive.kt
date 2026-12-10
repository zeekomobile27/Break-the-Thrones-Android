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
        activity.window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING)
        prepareWindow(activity.window)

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
            // Only a physical display cutout changes the game content bounds.
            // Hidden status/navigation bars and gesture areas must not create letterboxing.
            val cutout = windowInsets.getInsetsIgnoringVisibility(WindowInsetsCompat.Type.displayCutout())
            safe.setPadding(
                base[0] + cutout.left,
                base[1] + cutout.top,
                base[2] + cutout.right,
                base[3] + cutout.bottom
            )
            windowInsets
        }
        ViewCompat.requestApplyInsets(content)

        WindowInsetsControllerCompat(activity.window, activity.window.decorView).apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
    }
    @Suppress("DEPRECATION")
    fun prepareWindow(window: android.view.Window, dialog: Boolean = false) {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        if (dialog) window.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN)
        else window.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN)
        window.clearFlags(WindowManager.LayoutParams.FLAG_FORCE_NOT_FULLSCREEN or
            WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS or WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION)
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS)
        window.statusBarColor = android.graphics.Color.TRANSPARENT
        window.navigationBarColor = android.graphics.Color.TRANSPARENT
        if (android.os.Build.VERSION.SDK_INT >= 29) {
            window.isStatusBarContrastEnforced = false
            window.isNavigationBarContrastEnforced = false
        }
        if (android.os.Build.VERSION.SDK_INT >= 28) {
            val attrs = window.attributes
            attrs.layoutInDisplayCutoutMode = if (android.os.Build.VERSION.SDK_INT >= 30)
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
            else WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            window.attributes = attrs
        }
        window.decorView.systemUiVisibility = android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
            android.view.View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or android.view.View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or
            android.view.View.SYSTEM_UI_FLAG_FULLSCREEN or android.view.View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
            android.view.View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        WindowInsetsControllerCompat(window, window.decorView).apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
    }
    fun showSettings(activity: Activity, dialog: android.app.Dialog) {
        dialog.show()
        dialog.window?.setLayout(android.view.ViewGroup.LayoutParams.MATCH_PARENT, android.view.ViewGroup.LayoutParams.MATCH_PARENT)
    }
}
