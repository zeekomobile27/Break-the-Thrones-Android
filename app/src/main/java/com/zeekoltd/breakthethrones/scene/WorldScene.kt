package com.zeekoltd.breakthethrones.scene

import android.content.res.AssetManager
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.min

/** Stable city-space coordinates; view size and device density never change saved positions. */
data class WorldPoint(val x: Float, val y: Float)
data class WorldRect(val left: Float, val top: Float, val right: Float, val bottom: Float) {
    init { require(right >= left && bottom >= top) }
    val width get() = right - left
    val height get() = bottom - top
    val centerX get() = (left + right) / 2f
    val centerY get() = (top + bottom) / 2f
    fun contains(point: WorldPoint) = point.x in left..right && point.y in top..bottom
}
data class ScreenPoint(val x: Float, val y: Float)
data class ScreenRect(val left: Float, val top: Float, val right: Float, val bottom: Float)

/**
 * A building's scene geometry is authored independently for its land, art,
 * interaction, depth, entrance, and animation attachment points.
 */
data class BuildingAnchor(
    val key: String,
    val worldPosition: WorldPoint,
    val groundFootprint: List<WorldPoint>,
    val groundAnchor: WorldPoint,
    val spriteBounds: WorldRect,
    val hitArea: WorldRect,
    val occlusionBounds: WorldRect,
    val entrancePosition: WorldPoint,
    val entranceFacing: String,
    val animationAnchors: Map<String, WorldPoint>
) {
    val center get() = worldPosition
    val groundContactY get() = groundAnchor.y
    val worldWidth get() = spriteBounds.width
    val worldHeight get() = spriteBounds.height
}

data class ScenePolyline(val id: String, val width: Float, val points: List<WorldPoint>)
data class SceneBridge(val id: String, val center: WorldPoint, val size: WorldPoint)
data class ScenePlaza(val id: String, val polygon: List<WorldPoint>, val fountain: WorldPoint?)
data class CitySceneGeometry(
    val worldWidth: Float,
    val worldHeight: Float,
    val terrainBounds: WorldRect,
    val terrainCoreBounds: WorldRect,
    val cameraElevationDegrees: Float,
    val cameraAzimuthDegrees: Float,
    val keyLightAzimuthDegrees: Float,
    val buildings: Map<String, BuildingAnchor>,
    val roads: List<ScenePolyline>,
    val canals: List<ScenePolyline>,
    val bridges: List<SceneBridge>,
    val plazas: List<ScenePlaza>,
    val trees: List<WorldPoint>,
    val lanterns: List<WorldPoint>,
    val walkablePaths: List<String>,
    val nonWalkableRegions: List<String>,
    val routeNodes: List<WorldPoint>
)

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

data class CitySceneLayout(val geometry: CitySceneGeometry) {
    val depthSorted: List<BuildingAnchor> = geometry.buildings.values.sortedWith(
        compareBy<BuildingAnchor> { it.groundAnchor.y }.thenBy { it.groundAnchor.x }
    )
    fun topmostHit(worldPoint: WorldPoint): BuildingAnchor? =
        depthSorted.asReversed().firstOrNull { it.hitArea.contains(worldPoint) }
}

/** The JSON in app assets is the shared source for Android, Blender, and previews. */
object CitySceneDefinition {
    fun load(assets: AssetManager): CitySceneGeometry {
        val root = assets.open("scene/city_layout.json").bufferedReader().use { JSONObject(it.readText()) }
        val world = root.getJSONObject("world")
        val camera = world.getJSONObject("camera")
        val terrain = root.getJSONObject("terrain")
        val buildings = linkedMapOf<String, BuildingAnchor>()
        val buildingArray = root.getJSONArray("buildings")
        for (i in 0 until buildingArray.length()) {
            val item = buildingArray.getJSONObject(i)
            val id = item.getString("id")
            val entrance = item.getJSONObject("entrance")
            val anchors = linkedMapOf<String, WorldPoint>()
            val animation = item.getJSONObject("animation_anchors")
            val names = animation.keys()
            while (names.hasNext()) {
                val name = names.next()
                anchors[name] = animation.getJSONArray(name).toPoint()
            }
            buildings[id] = BuildingAnchor(
                key = id,
                worldPosition = item.getJSONArray("world_position").toPoint(),
                groundFootprint = item.getJSONArray("ground_footprint").toPoints(),
                groundAnchor = item.getJSONArray("ground_anchor").toPoint(),
                spriteBounds = item.getJSONArray("sprite_bounds").toRect(),
                hitArea = item.getJSONArray("hit_area").toRect(),
                occlusionBounds = item.getJSONArray("occlusion_bounds").toRect(),
                entrancePosition = entrance.getJSONArray("position").toPoint(),
                entranceFacing = entrance.getString("facing"),
                animationAnchors = anchors
            )
        }
        val navigation = root.getJSONObject("navigation")
        val walkable = mutableListOf<String>()
        val walkableArray = navigation.getJSONArray("walkable_paths")
        for (i in 0 until walkableArray.length()) walkable += walkableArray.getJSONObject(i).getString("road")
        val routeNodes = navigation.getJSONArray("route_nodes").toPoints()
        return CitySceneGeometry(
            worldWidth = world.getDouble("width").toFloat(),
            worldHeight = world.getDouble("height").toFloat(),
            terrainBounds = terrain.getJSONArray("world_bounds").toBoundsExtents(),
            terrainCoreBounds = terrain.getJSONArray("core_bounds").toBoundsExtents(),
            cameraElevationDegrees = camera.getDouble("elevation_from_ground_degrees").toFloat(),
            cameraAzimuthDegrees = camera.getDouble("azimuth_from_north_degrees").toFloat(),
            keyLightAzimuthDegrees = camera.getDouble("key_light_screen_azimuth_degrees").toFloat(),
            buildings = buildings,
            roads = root.getJSONArray("roads").toPolylines(),
            canals = root.getJSONArray("canals").toPolylines(),
            bridges = root.getJSONArray("bridges").toBridges(),
            plazas = root.getJSONArray("plazas").toPlazas(),
            trees = root.getJSONObject("decorations").getJSONArray("trees").toPoints(),
            lanterns = root.getJSONObject("decorations").getJSONArray("lanterns").toPoints(),
            walkablePaths = walkable,
            nonWalkableRegions = navigation.getJSONArray("non_walkable").toStrings(),
            routeNodes = routeNodes
        )
    }

    private fun JSONArray.toPoint() = WorldPoint(getDouble(0).toFloat(), getDouble(1).toFloat())
    private fun JSONArray.toPoints() = List(length()) { getJSONArray(it).toPoint() }
    private fun JSONArray.toRect() = WorldRect(
        getDouble(0).toFloat(), getDouble(1).toFloat(),
        getDouble(0).toFloat() + getDouble(2).toFloat(),
        getDouble(1).toFloat() + getDouble(3).toFloat()
    )
    private fun JSONArray.toBoundsExtents() = WorldRect(
        getDouble(0).toFloat(), getDouble(1).toFloat(),
        getDouble(2).toFloat(), getDouble(3).toFloat()
    )
    private fun JSONArray.toPolylines() = List(length()) {
        val item = getJSONObject(it)
        ScenePolyline(item.getString("id"), item.getDouble("width").toFloat(), item.getJSONArray("points").toPoints())
    }
    private fun JSONArray.toBridges() = List(length()) {
        val item = getJSONObject(it)
        SceneBridge(item.getString("id"), item.getJSONArray("center").toPoint(), item.getJSONArray("size").toPoint())
    }
    private fun JSONArray.toPlazas() = List(length()) {
        val item = getJSONObject(it)
        ScenePlaza(
            item.getString("id"), item.getJSONArray("polygon").toPoints(),
            item.optJSONArray("fountain")?.toPoint()
        )
    }
    private fun JSONArray.toStrings() = List(length()) { getString(it) }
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
