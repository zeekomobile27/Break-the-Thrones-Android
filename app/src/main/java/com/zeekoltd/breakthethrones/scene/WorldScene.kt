package com.zeekoltd.breakthethrones.scene

import kotlin.math.min

/** Stable city-space coordinates; view size and device density never change saved positions. */
data class WorldPoint(val x: Float, val y: Float)
data class WorldRect(val left: Float, val top: Float, val right: Float, val bottom: Float) {
    init { require(right >= left && bottom >= top) }
    fun contains(point: WorldPoint) = point.x in left..right && point.y in top..bottom
}
data class ScreenPoint(val x: Float, val y: Float)
data class ScreenRect(val left: Float, val top: Float, val right: Float, val bottom: Float)

/** Fit-center camera used identically by sprite drawing, hit areas, and world-space shadows. */
data class CameraTransform(
    val worldWidth: Float,
    val worldHeight: Float,
    val viewportWidth: Float,
    val viewportHeight: Float
) {
    init { require(worldWidth > 0 && worldHeight > 0 && viewportWidth > 0 && viewportHeight > 0) }
    val scale: Float = min(viewportWidth / worldWidth, viewportHeight / worldHeight)
    val offsetX: Float = (viewportWidth - worldWidth * scale) / 2f
    val offsetY: Float = (viewportHeight - worldHeight * scale) / 2f

    fun toScreen(point: WorldPoint) = ScreenPoint(offsetX + point.x * scale, offsetY + point.y * scale)
    fun toWorld(point: ScreenPoint) = WorldPoint((point.x - offsetX) / scale, (point.y - offsetY) / scale)
    fun toScreen(rect: WorldRect) = ScreenRect(
        offsetX + rect.left * scale, offsetY + rect.top * scale,
        offsetX + rect.right * scale, offsetY + rect.bottom * scale
    )
}

data class BuildingAnchor(
    val key: String,
    val center: WorldPoint,
    val worldWidth: Float,
    val worldHeight: Float,
    val groundContactY: Float = center.y + worldHeight / 2f
) {
    val hitArea: WorldRect get() = WorldRect(
        center.x - worldWidth / 2f, center.y - worldHeight / 2f,
        center.x + worldWidth / 2f, center.y + worldHeight / 2f
    )
}

/** Draw order and hit order share the same ground-contact depth. Highest depth is topmost. */
class CitySceneLayout(anchors: List<BuildingAnchor>) {
    val depthSorted: List<BuildingAnchor> = anchors.sortedWith(compareBy<BuildingAnchor> { it.groundContactY }.thenBy { it.center.x })
    fun topmostHit(worldPoint: WorldPoint): BuildingAnchor? = depthSorted.asReversed().firstOrNull { it.hitArea.contains(worldPoint) }
}

/** Canonical 900×1600 city board. Ratios mirror the original slot constraints, while
 * sprite geometry and interaction areas are now authored in world coordinates. */
object CitySceneDefinition {
    const val WORLD_WIDTH = 900f
    const val WORLD_HEIGHT = 1600f

    private data class Slot(val centerBiasX: Float, val centerBiasY: Float, val width: Float, val height: Float)
    private val slots = mapOf(
        "CASTLE" to Slot(.55f, .22f, .52f, .30f),
        "FARM_1" to Slot(.77f, .54f, .28f, .16f),
        "MINE_1" to Slot(.52f, .65f, .28f, .16f),
        "GOLD_1" to Slot(.77f, .79f, .28f, .16f),
        "BARRACKS_1" to Slot(.26f, .54f, .28f, .16f),
        "BARRACKS_2" to Slot(.26f, .78f, .28f, .16f),
        "HOSPITAL" to Slot(.51f, .87f, .28f, .16f)
    )

    fun anchor(id: String): BuildingAnchor? {
        val slot = slots[id] ?: return null
        // ConstraintLayout bias positions the free space around each slot; convert
        // its normalized center once so render geometry no longer reads View.left/top.
        val cx = slot.centerBiasX + (0.5f - slot.centerBiasX) * slot.width
        val cy = slot.centerBiasY + (0.5f - slot.centerBiasY) * slot.height
        val w = WORLD_WIDTH * slot.width
        val h = WORLD_HEIGHT * slot.height
        return BuildingAnchor(id, WorldPoint(WORLD_WIDTH * cx, WORLD_HEIGHT * cy), w, h)
    }
}

/** Shared reversible camera mapping for scene drawing and world-space hit testing. */
class SceneCamera(val transform: CameraTransform, val zoom: Float = 1f, val panX: Float = 0f, val panY: Float = 0f) {
    fun toScreen(point: WorldPoint): ScreenPoint {
        val base = transform.toScreen(point)
        val cx = transform.viewportWidth / 2f
        val cy = transform.viewportHeight / 2f
        return ScreenPoint(cx + (base.x - cx) * zoom + panX, cy + (base.y - cy) * zoom + panY)
    }

    fun toWorld(point: ScreenPoint): WorldPoint {
        val cx = transform.viewportWidth / 2f
        val cy = transform.viewportHeight / 2f
        val unzoomed = ScreenPoint(cx + (point.x - cx - panX) / zoom, cy + (point.y - cy - panY) / zoom)
        return transform.toWorld(unzoomed)
    }

    fun toScreen(rect: WorldRect): ScreenRect {
        val a = toScreen(WorldPoint(rect.left, rect.top))
        val b = toScreen(WorldPoint(rect.right, rect.bottom))
        return ScreenRect(a.x, a.y, b.x, b.y)
    }
}

/** Fixed-time animation sampling keeps sprite motion independent of the device refresh rate. */
object SceneAnimationClock {
    fun frameAt(elapsedMs: Long, frameCount: Int, frameDurationMs: Long): Int {
        require(frameCount > 0 && frameDurationMs > 0)
        return ((elapsedMs.coerceAtLeast(0L) / frameDurationMs) % frameCount).toInt()
    }
}
