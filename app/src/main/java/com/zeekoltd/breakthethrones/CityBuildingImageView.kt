package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Matrix
import android.graphics.drawable.BitmapDrawable
import android.util.AttributeSet
import android.view.MotionEvent
import androidx.appcompat.widget.AppCompatImageView

/** Rejects empty transparent pixels; Android handles all coordinate transforms and accessibility. */
class CityBuildingImageView @JvmOverloads constructor(context: Context, attrs: AttributeSet? = null, defStyleAttr: Int = 0) : AppCompatImageView(context, attrs, defStyleAttr) {
    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (event.actionMasked == MotionEvent.ACTION_DOWN) {
            val image = drawable as? BitmapDrawable
            if (image != null && !image.bitmap.isRecycled) {
                val inverse = Matrix()
                if (imageMatrix.invert(inverse)) {
                    val point = floatArrayOf(event.x - paddingLeft, event.y - paddingTop)
                    inverse.mapPoints(point)
                    val bounds = image.bounds
                    if (bounds.width() > 0 && bounds.height() > 0) {
                        val x = (point[0] - bounds.left) * image.bitmap.width / bounds.width()
                        val y = (point[1] - bounds.top) * image.bitmap.height / bounds.height()
                        if (x < 0 || y < 0 || x >= image.bitmap.width || y >= image.bitmap.height) return false
                        if (image.bitmap.config != android.graphics.Bitmap.Config.HARDWARE &&
                            android.graphics.Color.alpha(image.bitmap.getPixel(x.toInt(), y.toInt())) < 55) return false
                    }
                }
            }
        }
        return super.onTouchEvent(event)
    }
}
