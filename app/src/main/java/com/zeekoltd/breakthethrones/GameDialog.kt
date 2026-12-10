package com.zeekoltd.breakthethrones

import android.app.Activity
import android.app.Dialog
import android.content.Context
import android.view.WindowManager

/** In-game windows share immersive flags with the host, including when the keyboard closes. */
internal class GameDialog(context: Context, theme: Int) : Dialog(LanguageManager.localizedContext(context), theme) {
    private val host = context as? Activity
    override fun show() {
        val w = window
        w?.addFlags(WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE)
        w?.let { EdgeToEdgeImmersive.prepareWindow(it, dialog = true) }
        super.show()
        w?.let {
            EdgeToEdgeImmersive.prepareWindow(it, dialog = true)
            it.clearFlags(WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE)
            it.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
            val content = it.findViewById<android.view.View>(android.R.id.content)
            if (content != null) {
                val base = intArrayOf(content.paddingLeft, content.paddingTop, content.paddingRight, content.paddingBottom)
                androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(content) { _, insets ->
                    val cutout = insets.getInsetsIgnoringVisibility(androidx.core.view.WindowInsetsCompat.Type.displayCutout())
                    val keyboard = if (android.os.Build.VERSION.SDK_INT >= 30) insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.ime()).bottom else 0
                    content.setPadding(base[0] + cutout.left, base[1] + cutout.top, base[2] + cutout.right, base[3] + maxOf(cutout.bottom, keyboard))
                    insets
                }
                androidx.core.view.ViewCompat.requestApplyInsets(content)
            }
            EdgeToEdgeImmersive.prepareWindow(it, dialog = true)
        }
    }
    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) window?.let { EdgeToEdgeImmersive.prepareWindow(it, dialog = true) }
    }
    override fun dismiss() {
        super.dismiss()
        val activity = host ?: return
        if (!activity.isFinishing && !activity.isDestroyed && activity.hasWindowFocus()) EdgeToEdgeImmersive.apply(activity)
    }
}
