package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Shader
import android.graphics.drawable.BitmapDrawable
import android.util.AttributeSet
import android.view.View
import androidx.appcompat.widget.AppCompatImageView

class CityBackdropView @JvmOverloads constructor(context: Context, attrs: AttributeSet? = null, defStyleAttr: Int = 0) : AppCompatImageView(context, attrs, defStyleAttr) {
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    override fun onDraw(canvas: Canvas) {
        val world = rootView.findViewById<View>(R.id.mapContainer)
        val image = (drawable as? BitmapDrawable)?.bitmap
        if (world == null || image == null || world.width <= 0 || world.height <= 0) { super.onDraw(canvas); return }
        val mine = IntArray(2); val target = IntArray(2)
        getLocationInWindow(mine); world.getLocationInWindow(target)
        val transform = Matrix().apply {
            setScale(world.width.toFloat() / image.width, world.height.toFloat() / image.height)
            postTranslate((target[0]-mine[0]).toFloat(), (target[1]-mine[1]).toFloat())
        }
        val shader = BitmapShader(image, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
        shader.setLocalMatrix(transform)
        fill.shader = shader
        canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), fill)
        fill.shader = null
    }
}
