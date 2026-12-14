package com.zeekoltd.breakthethrones

import kotlin.math.min
import kotlin.math.roundToLong

/** Pure presentation math: no game-state mutations or wall-clock reads. */
internal data class WorldPoint(val x: Float, val y: Float)
internal data class WorldCameraPose(val x: Float, val y: Float, val zoom: Float)
internal data class WorldBounds(val minX: Float, val maxX: Float, val minY: Float, val maxY: Float) {
    fun clamp(p: WorldCameraPose) = WorldCameraPose(p.x.coerceIn(minX, maxX), p.y.coerceIn(minY, maxY), p.zoom.coerceIn(.8f, 4f))
}
internal class WorldProjection(val width: Int, val height: Int, val pose: WorldCameraPose) {
    val factor = (min(width, height).coerceAtLeast(1) / 140f) * pose.zoom
    fun screen(x: Float, y: Float) = WorldPoint(width / 2f + (x - pose.x) * factor, height / 2f + (y - pose.y) * factor)
    fun world(x: Float, y: Float) = WorldPoint(pose.x + (x - width / 2f) / factor, pose.y + (y - height / 2f) / factor)
    fun pan(dx: Float, dy: Float, bounds: WorldBounds) = bounds.clamp(pose.copy(x = pose.x - dx / factor, y = pose.y - dy / factor))
    fun zoomAt(multiplier: Float, focusX: Float, focusY: Float, bounds: WorldBounds, previousFocusX: Float = focusX, previousFocusY: Float = focusY): WorldCameraPose {
        if (!multiplier.isFinite() || multiplier <= 0f || !focusX.isFinite() || !focusY.isFinite() || !previousFocusX.isFinite() || !previousFocusY.isFinite()) return pose
        val anchor = world(previousFocusX, previousFocusY)
        val z = (pose.zoom * multiplier).coerceIn(.8f, 4f)
        val nextFactor = min(width, height).coerceAtLeast(1) / 140f * z
        return bounds.clamp(WorldCameraPose(anchor.x - (focusX - width / 2f) / nextFactor, anchor.y - (focusY - height / 2f) / nextFactor, z))
    }
}
internal enum class CaravanPhase { OUTBOUND, GATHERING, RETURNING, COMPLETE }
internal data class CaravanFrame(val phase: CaravanPhase, val position: Float, val phaseRemainingMs: Long, val remainingMs: Long, val totalProgress: Float)
internal class CaravanTimeline(start: Long, arrival: Long, gatheringEnd: Long, finish: Long) {
    val startsAt = start.coerceAtLeast(0L)
    val endsAt = finish.coerceAtLeast(startsAt)
    val arrivesAt = arrival.coerceIn(startsAt, endsAt)
    val gatherEndsAt = gatheringEnd.coerceIn(arrivesAt, endsAt)
    fun at(now: Long): CaravanFrame {
        val t = now.coerceIn(startsAt, endsAt)
        fun ratio(n: Long, d: Long) = (n.toDouble() / d.coerceAtLeast(1L)).coerceIn(0.0, 1.0).toFloat()
        val total = if(t >= endsAt) 1f else ratio(t - startsAt, endsAt - startsAt)
        return when {
            t >= endsAt -> CaravanFrame(CaravanPhase.COMPLETE, 0f, 0L, 0L, total)
            t < arrivesAt -> CaravanFrame(CaravanPhase.OUTBOUND, ratio(t - startsAt, arrivesAt - startsAt), arrivesAt - t, endsAt - t, total)
            t < gatherEndsAt -> CaravanFrame(CaravanPhase.GATHERING, 1f, gatherEndsAt - t, endsAt - t, total)
            else -> CaravanFrame(CaravanPhase.RETURNING, 1f - ratio(t - gatherEndsAt, endsAt - gatherEndsAt), endsAt - t, endsAt - t, total)
        }
    }
}
internal data class HeaderRegion(val left: Int, val top: Int, val width: Int, val height: Int)
internal data class RoyalHeaderRegions(val back: HeaderRegion, val title: HeaderRegion, val help: HeaderRegion, val close: HeaderRegion)
/** Coordinate regions follow the 1280x240 royal artwork fitted without stretching. */
internal fun royalHeaderRegions(width: Int, height: Int): RoyalHeaderRegions {
    val w = min(width.toFloat(), height * (1280f / 240f)).coerceAtLeast(0f)
    val h = w * 240f / 1280f
    val x = (width - w) / 2f
    val y = (height - h) / 2f
    fun region(l: Float, t: Float, r: Float, b: Float): HeaderRegion {
        val a = (x + w * l).roundToLong().toInt(); val c = (x + w * r).roundToLong().toInt()
        val u = (y + h * t).roundToLong().toInt(); val v = (y + h * b).roundToLong().toInt()
        return HeaderRegion(a, u, (c-a).coerceAtLeast(1), (v-u).coerceAtLeast(1))
    }
    return RoyalHeaderRegions(region(0f,0f,.22f,1f), region(.28f,.38f,.72f,.77f), region(.79f,0f,.883f,1f), region(.883f,0f,1f,1f))
}
/** Net gain per hour in the requested resource only, not a conversion between resources. */
internal fun cargoRate(amount: Long, sameResourceCost: Long, durationMs: Long): Double? =
    if(durationMs <= 0L || amount < 0L || sameResourceCost < 0L) null else (amount - sameResourceCost).toDouble() * 3600000.0 / durationMs
