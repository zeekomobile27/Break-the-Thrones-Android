package com.zeekoltd.breakthethrones

import kotlin.math.abs

/** A drag pushes the camera beyond the loaded sector, not the troops.
 * No coordinates are accepted outside the canonical 1000-by-1000 kingdom. */
internal data class SectorDestination(val cx: Int, val cy: Int, val pose: WorldCameraPose)
internal object WorldSectorNavigation {
    fun next(bounds: WorldBounds, pose: WorldCameraPose, excessX: Float, excessY: Float, threshold: Float): SectorDestination? {
        if (!excessX.isFinite() || !excessY.isFinite() || !threshold.isFinite() || threshold <= 0f || maxOf(abs(excessX), abs(excessY)) < threshold) return null
        val cx = bounds.minX.toInt() / 32
        val cy = bounds.minY.toInt() / 32
        val dx = if (abs(excessX) >= abs(excessY)) (if(excessX > 0) 1 else -1) else 0
        val dy = if (dx == 0) (if(excessY > 0) 1 else -1) else 0
        val nx = cx + dx
        val ny = cy + dy
        if (nx !in 0..31 || ny !in 0..31) return null
        val minX = nx * 32f; val minY = ny * 32f
        val maxX = minOf(999f, minX + 31f); val maxY = minOf(999f, minY + 31f)
        val x = when { dx > 0 -> minX + 1f; dx < 0 -> maxX - 1f; else -> pose.x }
        val y = when { dy > 0 -> minY + 1f; dy < 0 -> maxY - 1f; else -> pose.y }
        return SectorDestination(nx, ny, WorldBounds(minX,maxX,minY,maxY).clamp(pose.copy(x=x,y=y)))
    }
}
