package com.zeekoltd.breakthethrones.scene

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
import android.graphics.RectF
import android.os.SystemClock
import android.util.LruCache
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import androidx.constraintlayout.widget.ConstraintLayout
import com.zeekoltd.breakthethrones.LanguageManager
import com.zeekoltd.breakthethrones.MapPlot
import com.zeekoltd.breakthethrones.R
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/** Quality policy changes animation cadence without changing city logic or hit geometry. */
enum class SceneQuality(val frameIntervalMs: Long, val workerFrameMs: Long, val particles: Int) {
    LOW(50L, 250L, 2), MEDIUM(33L, 190L, 4), HIGH(16L, 150L, 7)
}

/** Minimal camera state. Pan is clamped so the rendered land always covers the viewport. */
class CameraController {
    var zoom: Float = 1f
        private set
    var panX: Float = 0f
        private set
    var panY: Float = 0f
        private set
    private var extraWorldPixelsX = 0f
    private var extraWorldPixelsY = 0f

    fun setWorldExpansionPixels(horizontal: Float, vertical: Float) {
        extraWorldPixelsX = horizontal.coerceAtLeast(0f)
        extraWorldPixelsY = vertical.coerceAtLeast(0f)
    }

    fun zoomBy(factor: Float, focusX: Float, focusY: Float, width: Float, height: Float) {
        if (width <= 0f || height <= 0f || factor <= 0f) return
        val next = (zoom * factor).coerceIn(1f, 2.8f)
        val ratio = next / zoom
        panX = focusX - width / 2f - (focusX - width / 2f - panX) * ratio
        panY = focusY - height / 2f - (focusY - height / 2f - panY) * ratio
        zoom = next
        clamp(width, height)
    }

    fun panBy(dx: Float, dy: Float, width: Float, height: Float) {
        panX += dx
        panY += dy
        clamp(width, height)
    }

    fun reset(width: Float, height: Float) {
        zoom = 1f
        panX = 0f
        panY = 0f
        clamp(width, height)
    }

    fun clampToViewport(width: Float, height: Float) = clamp(width, height)

    fun resize(oldWidth: Int, oldHeight: Int, width: Int, height: Int) {
        if (oldWidth > 0 && oldHeight > 0) {
            panX *= width.toFloat() / oldWidth
            panY *= height.toFloat() / oldHeight
        }
        clamp(width.toFloat(), height.toFloat())
    }

    private fun clamp(width: Float, height: Float) {
        val maxX = width * (zoom - 1f) / 2f + extraWorldPixelsX * zoom
        val maxY = height * (zoom - 1f) / 2f + extraWorldPixelsY * zoom
        panX = panX.coerceIn(-maxX, maxX)
        panY = panY.coerceIn(-maxY, maxY)
    }
}

/** Lazily decodes only assets used by the visible city and releases them with the view. */
class SceneAssetManager(context: Context) {
    private val resources = context.resources
    private val appAssets = context.assets
    private val heapBytes = Runtime.getRuntime().maxMemory()
    private val drawableBudgetBytes = (heapBytes / 10L).coerceIn(16L * 1024 * 1024, 36L * 1024 * 1024).toInt()
    private val chunkBudgetBytes = (heapBytes / 32L).coerceIn(2L * 1024 * 1024, 6L * 1024 * 1024).toInt()
    private val bitmaps = object : LruCache<Int, Bitmap>(drawableBudgetBytes) {
        override fun sizeOf(key: Int, value: Bitmap) = value.allocationByteCount
    }
    private val worldChunks = object : LruCache<String, Bitmap>(chunkBudgetBytes) {
        override fun sizeOf(key: String, value: Bitmap) = value.allocationByteCount
    }
    private val cityTiles = object : LruCache<String, Bitmap>(chunkBudgetBytes) {
        override fun sizeOf(key: String, value: Bitmap) = value.allocationByteCount
    }
    private val atlases = listOf("scene/worker/smith_frames.webp", "scene/farm/farmer_frames.webp", "scene/flags/royal_banner_frames.webp", "scene/miner/miner_frames.webp", "scene/healer/healer_frames.webp", "scene/units/guard_directions_atlas.webp")
        .associateWith { TextureAtlasManager(context, it) }
    private fun bitmapOptions(resourceId: Int? = null) = BitmapFactory.Options().apply {
        inScaled = false
        // The terrain is opaque; RGB_565 halves its decoded memory while all alpha art stays ARGB_8888.
        inPreferredConfig = if (resourceId == R.drawable.city_terrain_base) Bitmap.Config.RGB_565 else Bitmap.Config.ARGB_8888
    }

    fun drawable(resourceId: Int): Bitmap? {
        bitmaps.get(resourceId)?.let { if (!it.isRecycled) return it }
        val decoded = BitmapFactory.decodeResource(resources, resourceId, bitmapOptions(resourceId)) ?: return null
        bitmaps.put(resourceId, decoded)
        return decoded
    }

    fun atlas(path: String): Bitmap? = atlases[path]?.bitmap()

    /** Decodes only visible authored world plates and retains a small recent-use cache. */
    fun worldChunk(column: Int, row: Int): Bitmap? {
        if (column !in -1..1 || row !in -1..1 || (column == 0 && row == 0)) return null
        val key = "scene/world/chunks/terrain_${column + 1}_${row + 1}.webp"
        worldChunks.get(key)?.let { return it }
        val decoded = runCatching {
            appAssets.open(key).use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply {
                inSampleSize = 2
                inPreferredConfig = Bitmap.Config.RGB_565
            }) }
        }.getOrNull() ?: return null
        worldChunks.put(key, decoded)
        return decoded
    }

    /** Main city ground is tiled at source resolution; only viewport-intersecting tiles decode. */
    fun cityTile(column: Int, row: Int): Bitmap? {
        val key = "scene/city/tiles/city_${column}_${row}.webp"
        cityTiles.get(key)?.let { return it }
        val decoded = runCatching {
            appAssets.open(key).use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply {
                inPreferredConfig = Bitmap.Config.RGB_565
                inScaled = false
            }) }
        }.getOrNull() ?: return null
        cityTiles.put(key, decoded)
        return decoded
    }

    fun clear() {
        bitmaps.snapshot().values.distinct().forEach { if (!it.isRecycled) it.recycle() }
        bitmaps.evictAll()
        worldChunks.snapshot().values.forEach { if (!it.isRecycled) it.recycle() }
        worldChunks.evictAll()
        cityTiles.snapshot().values.forEach { if (!it.isRecycled) it.recycle() }
        cityTiles.evictAll()
        atlases.values.forEach(TextureAtlasManager::clear)
    }
}

/** Several pre-rendered clips share transparent atlases and lazy decoding. */
class TextureAtlasManager(private val context: Context, private val assetPath: String) {
    private var source: Bitmap? = null
    fun bitmap(): Bitmap? {
        if (source == null) {
            val atlas = context.assets.open(assetPath).use { BitmapFactory.decodeStream(it) } ?: return null
            source = atlas
        }
        return source
    }

    fun clear() {
        source?.let { if (!it.isRecycled) it.recycle() }
        source = null
    }
}

/** Stable world node; the old view remains for accessible controls and gameplay callbacks. */
data class BuildingNode(val plot: MapPlot, val holder: View, val spriteRes: Int, val anchor: BuildingAnchor) {
    val spriteBounds = RectF()
    var cachedLanguage: String? = null
    var cachedName: String = ""
    var cachedLevel = -1
    var cachedLevelText: String = ""
}

/** Screen-space hit registry used to keep the visual depth order and legacy click targets aligned. */
class HitTestManager {
    fun ordered(nodes: List<BuildingNode>) = nodes.sortedWith(compareBy<BuildingNode> { it.anchor.groundContactY }.thenBy { it.anchor.center.x })
    fun hit(nodes: List<BuildingNode>, point: WorldPoint): BuildingNode? = nodes.asReversed().firstOrNull { it.anchor.hitArea.contains(point) }
}

/** Small local sparks; position is derived from elapsed time, never synchronized. */
class ParticleSystem {
    fun drawSparks(canvas: Canvas, x: Float, y: Float, nowMs: Long, count: Int, paint: Paint, radius: Float) {
        val phase = nowMs / 1000.0
        for (i in 0 until count) {
            val cycle = ((phase * 0.8 + i * 0.29) % 1.0).toFloat()
            val px = x + (sin((phase * 3.4 + i * 1.7) * PI).toFloat() * radius * 1.5f)
            val py = y - cycle * radius * 4.5f
            paint.alpha = ((1f - cycle) * 220).toInt().coerceIn(0, 220)
            canvas.drawCircle(px, py, radius * (0.4f + 0.35f * (1f - cycle)), paint)
        }
        paint.alpha = 255
    }
}

/** Canvas 2.5D scene: independent terrain, transparent building sprites, local animation and labels. */
class WorldSceneView(context: Context) : View(context) {
    private val sceneGeometry = CitySceneDefinition.load(context.assets)
    private val assets = SceneAssetManager(context)
    private val camera = CameraController()
    private val hitTestManager = HitTestManager()
    private val particles = ParticleSystem()
    private var nodes: List<BuildingNode> = emptyList()
    private var cityHost: ViewGroup? = null
    private var cityLayerEnabled = true
    private var backdropResourceId = R.drawable.city_terrain_base
    private var backdropOnly = false
    private var expandedWorldMap = false
    private var transformedViews: List<View> = emptyList()
    private var running = false
    private var activityActive = false
    private var quality = SceneQuality.MEDIUM
    private var cityStyle = "base"
    private var terrainWash = 0x00000000
    private var bannerColor = 0xFF8F2022.toInt()
    private var bannerTint: PorterDuffColorFilter? = null
    private var lastFrameAt = 0L
    private var orderedNodes: List<BuildingNode> = emptyList()
    private val destination = RectF()
    private val terrainBounds = RectF(sceneGeometry.terrainBounds.left, sceneGeometry.terrainBounds.top,
        sceneGeometry.terrainBounds.right, sceneGeometry.terrainBounds.bottom)
    private val nameplateRect = RectF()
    private val workerSourceRect = android.graphics.Rect()
    private val backdropSourceRect = android.graphics.Rect()
    private var touchSlop = ViewConfiguration.get(context).scaledTouchSlop
    private var downX = 0f
    private var downY = 0f
    private var lastX = 0f
    private var lastY = 0f
    private var dragStarted = false
    private var scaleGesture = false
    private val scaleDetector = ScaleGestureDetector(context, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
        override fun onScaleBegin(detector: ScaleGestureDetector): Boolean {
            scaleGesture = true
            return true
        }
        override fun onScale(detector: ScaleGestureDetector): Boolean {
            camera.zoomBy(detector.scaleFactor, detector.focusX, detector.focusY, width.toFloat(), height.toFloat())
            applyCameraToViews()
            invalidate()
            return true
        }
    })

    private val fill = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val labelBg = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xD91B1712.toInt() }
    private val labelText = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textAlign = Paint.Align.CENTER; typeface = android.graphics.Typeface.create("serif", android.graphics.Typeface.BOLD) }
    private val smallText = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFFFD77A.toInt(); textAlign = Paint.Align.CENTER; typeface = android.graphics.Typeface.DEFAULT_BOLD }
    private val flagPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF8F2022.toInt(); style = Paint.Style.FILL }
    private val polePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF49341F.toInt(); strokeWidth = 2.2f; style = Paint.Style.STROKE }
    private val sparkPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFFFD36A.toInt(); style = Paint.Style.FILL }
    private val scaffoldPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFFD2B18A.toInt(); style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND
    }
    private val constructionDustPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0x668E7960.toInt(); style = Paint.Style.FILL
    }
    private val ambientPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 2f }
    private val birdPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xAA3B3023.toInt(); style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
    private val castleProgressionSprites = intArrayOf(
        R.drawable.city_castle_base_tier_1,
        R.drawable.city_castle_base_tier_2,
        R.drawable.city_castle_base_tier_3,
        R.drawable.city_castle_base_tier_4
    )
    private val nameById = mapOf(
        "CASTLE" to { LanguageManager.tr("القلعة المركزية", "Central Castle") },
        "FARM_1" to { LanguageManager.tr("مزرعة القمح", "Wheat Farm") },
        "MINE_1" to { LanguageManager.tr("منجم الحديد", "Iron Mine") },
        "GOLD_1" to { LanguageManager.tr("منجم الذهب", "Gold Mine") },
        "BARRACKS_1" to { LanguageManager.tr("ثكنة المشاة", "Infantry Barracks") },
        "BARRACKS_2" to { LanguageManager.tr("ثكنة الفرسان", "Cavalry Barracks") },
        "HOSPITAL" to { LanguageManager.tr("دار الشفاء", "Healing House") }
    )
    private val spriteById = mapOf(
        "CASTLE" to R.drawable.city_castle_new,
        "FARM_1" to R.drawable.city_farm,
        "MINE_1" to R.drawable.city_iron_mine,
        "GOLD_1" to R.drawable.city_gold_mine,
        "BARRACKS_1" to R.drawable.city_infantry_barracks,
        "BARRACKS_2" to R.drawable.city_cavalry_barracks,
        "HOSPITAL" to R.drawable.city_healing_house
    )
    private val styledSprites = mapOf(
        "pyramid" to mapOf(
            "CASTLE" to R.drawable.city_pyramid_castle_new, "FARM_1" to R.drawable.city_pyramid_farm,
            "MINE_1" to R.drawable.city_pyramid_iron_mine, "GOLD_1" to R.drawable.city_pyramid_gold_mine,
            "BARRACKS_1" to R.drawable.city_pyramid_infantry_barracks, "BARRACKS_2" to R.drawable.city_pyramid_cavalry_barracks,
            "HOSPITAL" to R.drawable.city_pyramid_healing_house
        ),
        "peacock" to mapOf(
            "CASTLE" to R.drawable.city_peacock_castle_new, "FARM_1" to R.drawable.city_peacock_farm,
            "MINE_1" to R.drawable.city_peacock_iron_mine, "GOLD_1" to R.drawable.city_peacock_gold_mine,
            "BARRACKS_1" to R.drawable.city_peacock_infantry_barracks, "BARRACKS_2" to R.drawable.city_peacock_cavalry_barracks,
            "HOSPITAL" to R.drawable.city_peacock_healing_house
        ),
        "diamond" to mapOf(
            "CASTLE" to R.drawable.city_diamond_castle_new, "FARM_1" to R.drawable.city_diamond_farm,
            "MINE_1" to R.drawable.city_diamond_iron_mine, "GOLD_1" to R.drawable.city_diamond_gold_mine,
            "BARRACKS_1" to R.drawable.city_diamond_infantry_barracks, "BARRACKS_2" to R.drawable.city_diamond_cavalry_barracks,
            "HOSPITAL" to R.drawable.city_diamond_healing_house
        )
    )

    init {
        isClickable = true
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
        setLayerType(LAYER_TYPE_HARDWARE, null)
    }

    fun bindPlots(plots: List<MapPlot>, host: ViewGroup) {
        cityLayerEnabled = true
        backdropResourceId = R.drawable.city_terrain_base
        cityHost = host
        nodes = plots.mapNotNull { plot ->
            val holder = host.findViewById<View>(plot.slotId) ?: return@mapNotNull null
            val anchor = sceneGeometry.buildings[plot.idCode] ?: return@mapNotNull null
            holder.findViewById<View>(R.id.imgBuilding)?.alpha = 0f
            BuildingNode(plot, holder, spriteById[plot.idCode] ?: return@mapNotNull null, anchor)
        }
        orderedNodes = hitTestManager.ordered(nodes)
        transformedViews = (nodes.map { it.holder } + (host.findViewById<View>(R.id.imgFloatingCastleEvent) ?: emptyView())).distinct()
        post { layoutHitTargets(); requestLayout(); postOnAnimation { applyCameraToViews() } }
        invalidate()
    }

    /** Reuses the same camera and orthographic ground renderer in palace/world/battle scenes. */
    fun setBackdropResource(resourceId: Int) {
        backdropResourceId = resourceId
        backdropOnly = false
        invalidate()
    }

    /** Static backdrop mode for screens whose foreground controls remain ordinary Android views. */
    fun setBackdropOnly(resourceId: Int) {
        backdropResourceId = resourceId
        backdropOnly = true
        cityLayerEnabled = false
        nodes = emptyList()
        orderedNodes = emptyList()
        transformedViews = emptyList()
        invalidate()
    }

    /** Expands the battlefield around its unchanged home-map center and node coordinates. */
    fun enableWorldMapExpansion() {
        expandedWorldMap = true
        updateWorldExpansionBounds()
        invalidate()
    }

    /** Keeps existing accessible/clickable Android scene controls attached above the shared ground. */
    fun bindExternalViews(host: ViewGroup, viewIds: List<Int>) {
        cityLayerEnabled = false
        backdropOnly = false
        cityHost = host
        nodes = emptyList()
        orderedNodes = emptyList()
        transformedViews = viewIds.mapNotNull { host.findViewById<View>(it) }
        applyCameraToViews()
        invalidate()
    }

    private fun emptyView(): View = View(context).apply { visibility = GONE }

    fun setQuality(value: SceneQuality) {
        quality = value
        invalidate()
    }

    /** Existing unlocks keep their IDs and cost; they now recolor shared city materials, not replace the map. */
    fun setCitySkin(resourceId: Int) {
        when (resourceId) {
            R.drawable.bg_city_pyramid -> { cityStyle = "pyramid"; terrainWash = 0x09000000; bannerColor = 0xFF314E87.toInt() }
            R.drawable.bg_city_peacock -> { cityStyle = "peacock"; terrainWash = 0x00000000; bannerColor = 0xFF208B82.toInt() }
            R.drawable.bg_city_diamond -> { cityStyle = "diamond"; terrainWash = 0x09000000; bannerColor = 0xFF648DB8.toInt() }
            else -> { cityStyle = "base"; terrainWash = 0x00000000; bannerColor = 0xFF8F2022.toInt() }
        }
        bannerTint = PorterDuffColorFilter(bannerColor, PorterDuff.Mode.MULTIPLY)
        invalidate()
    }

    fun start() {
        activityActive = true
        if (running || !isShown || windowVisibility != VISIBLE) { invalidate(); return }
        running = true
        lastFrameAt = 0L
        invalidate()
    }

    fun stop() {
        activityActive = false
        running = false
        invalidate()
    }

    fun release() {
        stop()
        assets.clear()
        nodes = emptyList()
        transformedViews = emptyList()
    }

    override fun onWindowVisibilityChanged(visibility: Int) {
        super.onWindowVisibilityChanged(visibility)
        if (visibility == VISIBLE && isShown && activityActive) {
            if (!running) { running = true; invalidate() }
        } else {
            running = false
        }
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        updateWorldExpansionBounds()
        camera.resize(oldw, oldh, w, h)
        post { layoutHitTargets(); requestLayout(); postOnAnimation { applyCameraToViews() } }
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val now = SystemClock.uptimeMillis()
        drawScene(canvas, now)
        if (running && cityLayerEnabled && now - lastFrameAt >= quality.frameIntervalMs) {
            lastFrameAt = now
            postInvalidateDelayed(quality.frameIntervalMs)
        }
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (backdropOnly) return false
        val handled = handleSceneGesture(event)
        return handled || event.actionMasked == MotionEvent.ACTION_DOWN
    }

    private fun drawScene(canvas: Canvas, now: Long) {
        if (!backdropOnly && !expandedWorldMap && cityLayerEnabled && backdropResourceId == R.drawable.city_terrain_base) {
            drawHomeCity(canvas, now)
            return
        }
        val terrain = assets.drawable(backdropResourceId) ?: return
        if (expandedWorldMap) {
            drawExpandedWorldMap(canvas, terrain)
            return
        }
        if (backdropOnly) {
            val viewAspect = width.toFloat() / height.coerceAtLeast(1)
            val sourceAspect = terrain.width.toFloat() / terrain.height
            if (sourceAspect > viewAspect) {
                val cropW = (terrain.height * viewAspect).toInt().coerceIn(1, terrain.width)
                val left = (terrain.width - cropW) / 2
                backdropSourceRect.set(left, 0, left + cropW, terrain.height)
            } else {
                val cropH = (terrain.width / viewAspect).toInt().coerceIn(1, terrain.height)
                val top = (terrain.height - cropH) / 2
                backdropSourceRect.set(0, top, terrain.width, top + cropH)
            }
            canvas.save()
            canvas.translate(width / 2f + camera.panX, height / 2f + camera.panY)
            canvas.scale(camera.zoom, camera.zoom)
            canvas.translate(-width / 2f, -height / 2f)
            destination.set(0f, 0f, width.toFloat(), height.toFloat())
            canvas.drawBitmap(terrain, backdropSourceRect, destination, fill)
            canvas.restore()
            return
        }
        val fitScale = min(width / sceneGeometry.worldWidth, height / sceneGeometry.worldHeight)
        val offsetX = (width - sceneGeometry.worldWidth * fitScale) / 2f
        val offsetY = (height - sceneGeometry.worldHeight * fitScale) / 2f
        canvas.save()
        // Keep one uniform orthographic scale for the terrain, buildings, particles and hit mapping.
        canvas.translate(
            width / 2f + camera.panX + (offsetX - width / 2f) * camera.zoom,
            height / 2f + camera.panY + (offsetY - height / 2f) * camera.zoom
        )
        canvas.scale(fitScale * camera.zoom, fitScale * camera.zoom)
        backdropSourceRect.set(0, 0, terrain.width, terrain.height)
        // One source covers the authored extension around the 900x1600 home area.
        // The map core, sprites and input continue to use the same unscaled world coordinates.
        canvas.drawBitmap(terrain, backdropSourceRect, terrainBounds, fill)
        if (terrainWash != 0) canvas.drawColor(terrainWash)
        drawAmbientEffects(canvas, now)

        if (!cityLayerEnabled) {
            canvas.restore()
            return
        }
        orderedNodes.forEach { node ->
            if (node.holder.visibility != VISIBLE) return@forEach
            val isBaseCastle = node.plot.idCode == "CASTLE" && cityStyle == "base"
            val visualLevel = node.plot.level + if (isBaseCastle && node.plot.isUpgrading) 1 else 0
            val castleTier = when {
                visualLevel >= 15 -> 3
                visualLevel >= 10 -> 2
                visualLevel >= 5 -> 1
                else -> 0
            }
            val selectedSprite = if (isBaseCastle) castleProgressionSprites[castleTier]
                else styledSprites[cityStyle]?.get(node.plot.idCode) ?: node.spriteRes
            val bitmap = assets.drawable(selectedSprite) ?: assets.drawable(node.spriteRes) ?: return@forEach
            val box = node.anchor.spriteBounds
            val aspect = bitmap.width.toFloat() / bitmap.height.toFloat()
            val fitW = box.right - box.left
            val fitH = box.bottom - box.top
            val destW: Float
            val destH: Float
            if (fitW / fitH > aspect) { destH = fitH; destW = destH * aspect }
            else { destW = fitW; destH = destW / aspect }
            val baseline = node.anchor.groundAnchor.y
            node.spriteBounds.set(node.anchor.groundAnchor.x - destW / 2f, baseline - destH,
                node.anchor.groundAnchor.x + destW / 2f, baseline)
            val dest = node.spriteBounds
            canvas.drawBitmap(bitmap, null, dest, fill)
            if (node.plot.idCode == "MINE_1") {
                drawMineForge(canvas, dest, node.anchor.animationAnchors["forge"])
                drawSmith(canvas, dest, now, node.anchor.animationAnchors["worker"], node.anchor.animationAnchors["sparks"])
            }
            if (node.plot.idCode == "FARM_1") drawFarmer(canvas, dest, now, node.anchor.animationAnchors["worker"])
            if (node.plot.idCode == "GOLD_1") drawMiner(canvas, dest, now, node.anchor.animationAnchors["miner"])
            if (node.plot.idCode == "HOSPITAL") drawHealer(canvas, dest, now, node.anchor.animationAnchors["healer"])
            if (node.plot.idCode == "BARRACKS_1" || node.plot.idCode == "BARRACKS_2") drawGuard(canvas, dest, now, if (node.plot.idCode == "BARRACKS_1") 0L else 420L, directionRow = if (node.plot.idCode == "BARRACKS_1") 0 else 1, anchor = node.anchor.animationAnchors["guard"])
            if (node.plot.idCode == "CASTLE") {
                if (isBaseCastle && node.plot.isUpgrading) drawCastleConstruction(canvas, dest, now)
                drawGuard(canvas, dest, now, 180L, .28f, .08f, directionRow = 2, anchor = node.anchor.animationAnchors["guard"])
                drawFlutteringFlag(canvas, node.anchor.animationAnchors["flag"] ?: WorldPoint(dest.right - dest.width() * .28f, dest.top + dest.height() * .02f), now)
            }
            drawNameplate(canvas, node)
        }
        canvas.restore()
    }

    /** Home scene ground rendered from the single authored master plate using viewport-cull tiles. */
    private fun drawHomeCity(canvas: Canvas, now: Long) {
        if (width <= 0 || height <= 0) return
        val fitScale = min(width / sceneGeometry.worldWidth, height / sceneGeometry.worldHeight)
        val offsetX = (width - sceneGeometry.worldWidth * fitScale) / 2f
        val offsetY = (height - sceneGeometry.worldHeight * fitScale) / 2f
        canvas.save()
        canvas.translate(
            width / 2f + camera.panX + (offsetX - width / 2f) * camera.zoom,
            height / 2f + camera.panY + (offsetY - height / 2f) * camera.zoom
        )
        canvas.scale(fitScale * camera.zoom, fitScale * camera.zoom)
        val tileSize = 512f
        val columns = kotlin.math.ceil(sceneGeometry.terrainBounds.width() / tileSize).toInt()
        val rows = kotlin.math.ceil(sceneGeometry.terrainBounds.height() / tileSize).toInt()
        val source = android.graphics.Rect()
        for (row in 0 until rows) for (column in 0 until columns) {
            val left = sceneGeometry.terrainBounds.left + column * tileSize
            val top = sceneGeometry.terrainBounds.top + row * tileSize
            val right = min(sceneGeometry.terrainBounds.right, left + tileSize)
            val bottom = min(sceneGeometry.terrainBounds.bottom, top + tileSize)
            val tileRect = RectF(left, top, right, bottom)
            if (canvas.quickReject(tileRect)) continue
            val tile = assets.cityTile(column, row) ?: continue
            // Each tile carries a 2px shared gutter; sample only its unique interior.
            source.set(2, 2, (tile.width - 2).coerceAtLeast(3), (tile.height - 2).coerceAtLeast(3))
            canvas.drawBitmap(tile, source, tileRect, fill)
        }
        if (terrainWash != 0) canvas.drawColor(terrainWash)
        drawAmbientEffects(canvas, now)
        orderedNodes.forEach { node ->
            if (node.holder.visibility != VISIBLE) return@forEach
            val isBaseCastle = node.plot.idCode == "CASTLE" && cityStyle == "base"
            val visualLevel = node.plot.level + if (isBaseCastle && node.plot.isUpgrading) 1 else 0
            val castleTier = when {
                visualLevel >= 15 -> 3
                visualLevel >= 10 -> 2
                visualLevel >= 5 -> 1
                else -> 0
            }
            val selectedSprite = if (isBaseCastle) castleProgressionSprites[castleTier]
                else styledSprites[cityStyle]?.get(node.plot.idCode) ?: node.spriteRes
            val bitmap = assets.drawable(selectedSprite) ?: assets.drawable(node.spriteRes) ?: return@forEach
            val box = node.anchor.spriteBounds
            val aspect = bitmap.width.toFloat() / bitmap.height.toFloat()
            val fitW = box.width
            val fitH = box.height
            val destW: Float
            val destH: Float
            if (fitW / fitH > aspect) { destH = fitH; destW = destH * aspect }
            else { destW = fitW; destH = destW / aspect }
            val baseline = node.anchor.groundAnchor.y
            node.spriteBounds.set(node.anchor.groundAnchor.x - destW / 2f, baseline - destH,
                node.anchor.groundAnchor.x + destW / 2f, baseline)
            val dest = node.spriteBounds
            canvas.drawBitmap(bitmap, null, dest, fill)
            if (node.plot.idCode == "MINE_1") {
                drawMineForge(canvas, dest, node.anchor.animationAnchors["forge"])
                drawSmith(canvas, dest, now, node.anchor.animationAnchors["worker"], node.anchor.animationAnchors["sparks"])
            }
            if (node.plot.idCode == "FARM_1") drawFarmer(canvas, dest, now, node.anchor.animationAnchors["worker"])
            if (node.plot.idCode == "GOLD_1") drawMiner(canvas, dest, now, node.anchor.animationAnchors["miner"])
            if (node.plot.idCode == "HOSPITAL") drawHealer(canvas, dest, now, node.anchor.animationAnchors["healer"])
            if (node.plot.idCode == "BARRACKS_1" || node.plot.idCode == "BARRACKS_2") drawGuard(canvas, dest, now,
                if (node.plot.idCode == "BARRACKS_1") 0L else 420L, heightFactor = .26f,
                directionRow = 0,
                anchor = node.anchor.animationAnchors["guard"])
            if (node.plot.idCode == "CASTLE") {
                if (isBaseCastle && node.plot.isUpgrading) drawCastleConstruction(canvas, dest, now)
                drawGuard(canvas, dest, now, 180L, .25f, .08f, directionRow = 0, anchor = node.anchor.animationAnchors["guard"])
                drawFlutteringFlag(canvas, node.anchor.animationAnchors["flag"] ?: WorldPoint(dest.right - dest.width() * .28f, dest.top + dest.height() * .02f), now)
            }
            drawNameplate(canvas, node)
        }
        canvas.restore()
    }

    /** One shared clock drives subtle fountain, lantern, bird and workshop smoke motion. */
    private fun drawAmbientEffects(canvas: Canvas, now: Long) {
        val phase = (now % 2200L) / 2200f
        sceneGeometry.plazas.forEachIndexed { index, plaza ->
            val point = plaza.fountain ?: return@forEachIndexed
            val pulse = ((phase + index * .31f) % 1f)
            ambientPaint.style = Paint.Style.STROKE
            ambientPaint.color = 0x996CC6C0.toInt()
            ambientPaint.alpha = ((1f - pulse) * 120f).toInt().coerceIn(0, 120)
            val radius = 5f + pulse * 13f
            canvas.drawOval(point.x - radius * 1.4f, point.y - radius * .42f,
                point.x + radius * 1.4f, point.y + radius * .42f, ambientPaint)
        }
        ambientPaint.style = Paint.Style.FILL
        sceneGeometry.lanterns.forEachIndexed { index, point ->
            val flicker = .65f + .35f * sin(now / 210.0 + index * 1.7).toFloat()
            ambientPaint.color = 0xFFFFC86A.toInt()
            ambientPaint.alpha = (38f * flicker).toInt()
            canvas.drawCircle(point.x, point.y - 5f, 7f + flicker * 2f, ambientPaint)
        }
        ambientPaint.alpha = 255
        // Tiny paired wing strokes drift along the avenue and stay clear of building plots.
        val birdX = 115f + ((now / 45L) % 670L).toFloat()
        val birdY = 175f + sin(now / 520.0).toFloat() * 18f
        birdPaint.strokeWidth = 2.1f
        canvas.drawLine(birdX - 7f, birdY, birdX, birdY + 3f, birdPaint)
        canvas.drawLine(birdX, birdY + 3f, birdX + 7f, birdY, birdPaint)
        if (quality != SceneQuality.LOW) {
            canvas.drawLine(birdX - 24f, birdY + 22f, birdX - 18f, birdY + 25f, birdPaint)
            canvas.drawLine(birdX - 18f, birdY + 25f, birdX - 12f, birdY + 22f, birdPaint)
        }
        ambientPaint.style = Paint.Style.FILL
        val smokeAnchor = sceneGeometry.buildings["MINE_1"]?.animationAnchors?.get("smoke")
        if (smokeAnchor != null) for (i in 0..2) {
            val t = ((now / 780L + i * 23L) % 70L) / 70f
            ambientPaint.color = 0x88736A5A.toInt()
            ambientPaint.alpha = ((1f - t) * 55f).toInt()
            val sway = sin(now / 420.0 + i).toFloat() * 4f
            canvas.drawCircle(smokeAnchor.x + sway, smokeAnchor.y - t * 38f - i * 7f, 3f + t * 4f, ambientPaint)
        }
        ambientPaint.alpha = 255
    }

    private fun drawExpandedWorldMap(canvas: Canvas, home: Bitmap) {
        if (width <= 0 || height <= 0) return
        val fitScale = min(width / sceneGeometry.worldWidth, height / sceneGeometry.worldHeight)
        val offsetX = (width - sceneGeometry.worldWidth * fitScale) / 2f
        val offsetY = (height - sceneGeometry.worldHeight * fitScale) / 2f
        canvas.save()
        canvas.translate(
            width / 2f + camera.panX + (offsetX - width / 2f) * camera.zoom,
            height / 2f + camera.panY + (offsetY - height / 2f) * camera.zoom
        )
        canvas.scale(fitScale * camera.zoom, fitScale * camera.zoom)

        // The home territory is the authored core crop inside the larger calibrated city sheet.
        val core = sceneGeometry.terrainCoreBounds
        val left = (core.left * home.width / sceneGeometry.terrainBounds.width).toInt().coerceIn(0, home.width - 1)
        val top = (core.top * home.height / sceneGeometry.terrainBounds.height).toInt().coerceIn(0, home.height - 1)
        val right = (core.right * home.width / sceneGeometry.terrainBounds.width).toInt().coerceIn(left + 1, home.width)
        val bottom = (core.bottom * home.height / sceneGeometry.terrainBounds.height).toInt().coerceIn(top + 1, home.height)
        backdropSourceRect.set(left, top, right, bottom)
        val homeRect = RectF(0f, 0f, sceneGeometry.worldWidth, sceneGeometry.worldHeight)
        canvas.drawBitmap(home, backdropSourceRect, homeRect, fill)

        // Chunks have fixed world dimensions. Each is an independent authored plate; no screen-ratio crop or mirroring.
        for (row in -1..1) for (column in -1..1) {
            if (column == 0 && row == 0) continue
            val tile = RectF(column * sceneGeometry.worldWidth, row * sceneGeometry.worldHeight,
                (column + 1) * sceneGeometry.worldWidth, (row + 1) * sceneGeometry.worldHeight)
            if (canvas.quickReject(tile)) continue
            val plate = assets.worldChunk(column, row) ?: continue
            destination.set(tile)
            canvas.drawBitmap(plate, null, destination, fill)
        }
        canvas.restore()
    }

    private fun updateWorldExpansionBounds() {
        if (width <= 0 || height <= 0) return
        val fit = min(width / sceneGeometry.worldWidth, height / sceneGeometry.worldHeight)
        val contentWidth = if (expandedWorldMap) sceneGeometry.worldWidth * 3f else terrainBounds.width()
        val contentHeight = if (expandedWorldMap) sceneGeometry.worldHeight * 3f else terrainBounds.height()
        // Derive pan limits from the actual authored ground extent. This lets the city
        // pan at the base zoom while keeping terrain under the viewport at every edge.
        val extraX = ((contentWidth * fit - width) / 2f).coerceAtLeast(0f)
        val extraY = ((contentHeight * fit - height) / 2f).coerceAtLeast(0f)
        camera.setWorldExpansionPixels(extraX, extraY)
        camera.clampToViewport(width.toFloat(), height.toFloat())
    }

    private fun drawNameplate(canvas: Canvas, node: BuildingNode) {
        val plot = node.plot
        val anchor = node.anchor
        val fitScale = min(width / sceneGeometry.worldWidth, height / sceneGeometry.worldHeight)
        val density = resources.displayMetrics.scaledDensity / fitScale.coerceAtLeast(0.001f)
        val language = LanguageManager.currentLang
        if (node.cachedLanguage != language) {
            node.cachedName = nameById[plot.idCode]?.invoke() ?: plot.name
            node.cachedLanguage = language
        }
        if (node.cachedLevel != plot.level) {
            node.cachedLevelText = "${LanguageManager.tr("مستوى", "Lv.")} ${plot.level}"
            node.cachedLevel = plot.level
        }
        val title = node.cachedName
        labelText.textSize = 9f * density
        smallText.textSize = 8f * density
        val baseline = anchor.groundContactY + 24f * density
        val width = max(52f * density, labelText.measureText(title) + 14f * density)
        val height = 25f * density
        nameplateRect.set(anchor.center.x - width / 2f, baseline - height, anchor.center.x + width / 2f, baseline + 2f * density)
        canvas.drawRoundRect(nameplateRect, 6f * density, 6f * density, labelBg)
        canvas.drawText(title, anchor.center.x, nameplateRect.top + 10.5f * density, labelText)
        canvas.drawText(node.cachedLevelText, anchor.center.x, nameplateRect.top + 20.5f * density, smallText)
    }

    /** Upgrade scaffold and dust are anchored to the castle sprite and shown only while upgrading. */
    private fun drawCastleConstruction(canvas: Canvas, building: RectF, now: Long) {
        val w = building.width()
        val h = building.height()
        val left = building.left + w * .28f
        val right = building.left + w * .74f
        val top = building.top + h * .56f
        val bottom = building.top + h * .93f
        scaffoldPaint.strokeWidth = (w * .006f).coerceAtLeast(1.5f)
        scaffoldPaint.alpha = 210
        canvas.drawLine(left, top, left, bottom, scaffoldPaint)
        canvas.drawLine(right, top, right, bottom, scaffoldPaint)
        canvas.drawLine(left, top + h * .13f, right, top + h * .13f, scaffoldPaint)
        canvas.drawLine(left, top + h * .27f, right, top + h * .27f, scaffoldPaint)
        canvas.drawLine(left, top + h * .13f, right, top + h * .27f, scaffoldPaint)
        canvas.drawLine(right, top + h * .13f, left, top + h * .27f, scaffoldPaint)
        scaffoldPaint.alpha = 255
        for (i in 0 until 4) {
            val phase = ((now / 1500L + i * 367L) % 1500L) / 1500f
            val x = left + w * (.08f + i * .20f) + kotlin.math.sin(now / 430.0 + i).toFloat() * w * .012f
            val y = bottom - h * (.025f + phase * .13f)
            constructionDustPaint.alpha = ((1f - phase) * 64f).toInt().coerceIn(0, 64)
            val radius = w * (.012f + .012f * phase)
            canvas.drawCircle(x, y, radius, constructionDustPaint)
        }
        constructionDustPaint.alpha = 102
    }

    private fun drawSmith(canvas: Canvas, building: RectF, now: Long, anchor: WorldPoint?, sparks: WorldPoint?) {
        val frameIndex = SceneAnimationClock.frameAt(now, 4, quality.workerFrameMs)
        val atlas = assets.atlas("scene/worker/smith_frames.webp") ?: return
        val frameWidth = atlas.width / 4
        workerSourceRect.set(frameIndex * frameWidth, 0, (frameIndex + 1) * frameWidth, atlas.height)
        val w = building.width() * 0.31f
        val h = building.height() * 0.25f
        val left = anchor?.let { it.x - w / 2f } ?: (building.left + building.width() * 0.56f)
        val bottom = anchor?.y ?: (building.bottom - building.height() * 0.05f)
        destination.set(left, bottom - h, left + w, bottom)
        canvas.drawBitmap(atlas, workerSourceRect, destination, fill)
        if (frameIndex == 2) {
            val worldPx = resources.displayMetrics.density / min(width / sceneGeometry.worldWidth, height / sceneGeometry.worldHeight).coerceAtLeast(0.001f)
            particles.drawSparks(canvas, sparks?.x ?: (left + w * 0.60f), sparks?.y ?: (bottom - h * 0.46f), now, quality.particles, sparkPaint, worldPx * 2f)
        }
    }

    /** Decorative blacksmith work bay attached to the existing iron-mine footprint; it adds no gameplay slot. */
    private fun drawMineForge(canvas: Canvas, building: RectF, anchor: WorldPoint?) {
        val forge = assets.drawable(R.drawable.city_forge) ?: return
        val w = building.width() * .36f
        val h = w * forge.height.toFloat() / forge.width.toFloat()
        val left = anchor?.let { it.x - w / 2f } ?: (building.left + building.width() * .04f)
        val bottom = anchor?.y ?: (building.bottom - building.height() * .035f)
        destination.set(left, bottom - h, left + w, bottom)
        canvas.drawBitmap(forge, null, destination, fill)
    }

    private fun drawFarmer(canvas: Canvas, building: RectF, now: Long, anchor: WorldPoint?) {
        val atlas = assets.atlas("scene/farm/farmer_frames.webp") ?: return
        val frameIndex = SceneAnimationClock.frameAt(now + 370L, 4, quality.workerFrameMs * 2L)
        val frameWidth = atlas.width / 4
        workerSourceRect.set(frameIndex * frameWidth, 0, (frameIndex + 1) * frameWidth, atlas.height)
        val h = building.height() * .24f
        val w = h * frameWidth / atlas.height
        val left = anchor?.let { it.x - w / 2f } ?: (building.left + building.width() * .11f)
        val bottom = anchor?.y ?: (building.bottom - building.height() * .04f)
        destination.set(left, bottom - h, left + w, bottom)
        // Atlas frames contain matching contact shadows; draw directly without
        // adding a second runtime shadow beneath the baked ground contact.
        canvas.drawBitmap(atlas, workerSourceRect, destination, fill)
    }

    private fun drawGuard(canvas: Canvas, building: RectF, now: Long, phaseOffset: Long, heightFactor: Float = .62f, leftFraction: Float = .14f, directionRow: Int = 0, anchor: WorldPoint? = null) {
        val atlas = assets.atlas("scene/units/guard_directions_atlas.webp") ?: return
        val frameIndex = SceneAnimationClock.frameAt(now + phaseOffset, 4, quality.workerFrameMs)
        val frameWidth = atlas.width / 4
        val frameHeight = atlas.height / 4
        val row = directionRow.coerceIn(0, 3)
        workerSourceRect.set(frameIndex * frameWidth, row * frameHeight, (frameIndex + 1) * frameWidth, (row + 1) * frameHeight)
        val h = building.height() * heightFactor.coerceAtMost(.28f)
        val w = h * frameWidth / atlas.height
        val left = anchor?.let { it.x - w / 2f } ?: (building.left + building.width() * leftFraction)
        val bottom = anchor?.y ?: (building.bottom - building.height() * .025f)
        destination.set(left, bottom - h, left + w, bottom)
        canvas.drawBitmap(atlas, workerSourceRect, destination, fill)
    }

    private fun drawMiner(canvas: Canvas, building: RectF, now: Long, anchor: WorldPoint?) {
        val atlas = assets.atlas("scene/miner/miner_frames.webp") ?: return
        val frameIndex = SceneAnimationClock.frameAt(now + 690L, 4, quality.workerFrameMs * 2L)
        val frameWidth = atlas.width / 4
        workerSourceRect.set(frameIndex * frameWidth, 0, (frameIndex + 1) * frameWidth, atlas.height)
        val h = building.height() * .24f
        val w = h * frameWidth / atlas.height
        val left = anchor?.let { it.x - w / 2f } ?: (building.left + building.width() * .53f)
        val bottom = anchor?.y ?: (building.bottom - building.height() * .03f)
        destination.set(left, bottom - h, left + w, bottom)
        canvas.drawBitmap(atlas, workerSourceRect, destination, fill)
    }

    private fun drawHealer(canvas: Canvas, building: RectF, now: Long, anchor: WorldPoint?) {
        val atlas = assets.atlas("scene/healer/healer_frames.webp") ?: return
        val frameIndex = SceneAnimationClock.frameAt(now + 260L, 4, quality.workerFrameMs * 3L)
        val frameWidth = atlas.width / 4
        workerSourceRect.set(frameIndex * frameWidth, 0, (frameIndex + 1) * frameWidth, atlas.height)
        val h = building.height() * .24f
        val w = h * frameWidth / atlas.height
        val left = anchor?.let { it.x - w / 2f } ?: (building.left + building.width() * .48f)
        val bottom = anchor?.y ?: (building.bottom - building.height() * .025f)
        destination.set(left, bottom - h, left + w, bottom)
        canvas.drawBitmap(atlas, workerSourceRect, destination, fill)
    }

    private fun drawFlutteringFlag(canvas: Canvas, anchor: WorldPoint, now: Long) {
        val density = resources.displayMetrics.density / min(width / sceneGeometry.worldWidth, height / sceneGeometry.worldHeight).coerceAtLeast(0.001f)
        val x = anchor.x
        val top = anchor.y
        val poleHeight = 74f * density
        polePaint.strokeWidth = 1.6f * density
        flagPaint.color = bannerColor
        canvas.drawLine(x, top, x, top + poleHeight, polePaint)
        val atlas = assets.atlas("scene/flags/royal_banner_frames.webp") ?: return
        val frameWidth = atlas.width / 4
        val frame = SceneAnimationClock.frameAt(now, 4, 260L)
        workerSourceRect.set(frame * frameWidth, 0, (frame + 1) * frameWidth, atlas.height)
        // The banner atlas stores cloth only (pole is drawn above). Keep the cropped
        // frame's authored aspect ratio so the textile does not squash or stretch.
        val clothHeight = 60f * density
        val clothWidth = clothHeight * frameWidth / atlas.height
        destination.set(x + 1f * density, top + 2f * density, x + 1f * density + clothWidth, top + 2f * density + clothHeight)
        fill.colorFilter = bannerTint
        canvas.drawBitmap(atlas, workerSourceRect, destination, fill)
        fill.colorFilter = null
    }

    /** Converts a child view's local coordinates into scene coordinates and owns the full gesture. */
    fun handleSceneGesture(event: MotionEvent, source: View? = null): Boolean {
        val mapped = MotionEvent.obtain(event)
        if (source != null && source !== this) {
            val sourceToGlobal = Matrix()
            val globalToScene = Matrix()
            source.transformMatrixToGlobal(sourceToGlobal)
            transformMatrixToLocal(globalToScene)
            val sourceToScene = Matrix().apply { setConcat(globalToScene, sourceToGlobal) }
            mapped.transform(sourceToScene)
        }
        scaleDetector.onTouchEvent(mapped)
        val action = mapped.actionMasked
        when (action) {
            MotionEvent.ACTION_DOWN -> { downX = mapped.x; downY = mapped.y; lastX = mapped.x; lastY = mapped.y; dragStarted = false; scaleGesture = false }
            MotionEvent.ACTION_POINTER_DOWN -> scaleGesture = true
            MotionEvent.ACTION_MOVE -> {
                if (mapped.pointerCount > 1 || scaleGesture) { mapped.recycle(); return true }
                val dx = mapped.x - lastX; val dy = mapped.y - lastY
                if (!dragStarted && (abs(mapped.x - downX) > touchSlop || abs(mapped.y - downY) > touchSlop)) dragStarted = true
                if (dragStarted) { camera.panBy(dx, dy, width.toFloat(), height.toFloat()); applyCameraToViews(); invalidate() }
                lastX = mapped.x; lastY = mapped.y
            }
            MotionEvent.ACTION_POINTER_UP -> scaleGesture = true
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                val isTap = !dragStarted && !scaleGesture && action == MotionEvent.ACTION_UP
                if (isTap) {
                    if (width > 0 && height > 0) {
                        val transform = CameraTransform(sceneGeometry.worldWidth, sceneGeometry.worldHeight, width.toFloat(), height.toFloat())
                        val sceneCamera = SceneCamera(transform, camera.zoom, camera.panX, camera.panY)
                        val worldPoint = sceneCamera.toWorld(ScreenPoint(mapped.x, mapped.y))
                        val node = hitTestManager.hit(orderedNodes, worldPoint)
                        val sourceSlot = source?.parent?.parent
                        if (node != null && sourceSlot != null && node.holder !== sourceSlot) {
                            node.holder.findViewById<View>(R.id.imgBuilding)?.performClick()
                        } else if (source != null) {
                            source.performClick()
                        } else {
                            node?.holder?.findViewById<View>(R.id.imgBuilding)?.performClick()
                        }
                    } else {
                        source?.performClick()
                    }
                }
                dragStarted = false
                scaleGesture = false
            }
        }
        mapped.recycle()
        return true
    }

    private fun applyCameraToViews() {
        if (width <= 0 || height <= 0) return
        transformedViews.forEach { view ->
            if (view.parent == null || view.visibility == GONE) return@forEach
            view.pivotX = 0f
            view.pivotY = 0f
            view.scaleX = camera.zoom
            view.scaleY = camera.zoom
            view.translationX = (view.left - width / 2f) * (camera.zoom - 1f) + camera.panX
            view.translationY = (view.top - height / 2f) * (camera.zoom - 1f) + camera.panY
            listOf(R.id.imgCollect, R.id.layoutUpgradeProgress).forEach { overlayId ->
                view.findViewById<View>(overlayId)?.let { overlay ->
                    overlay.pivotX = overlay.width / 2f
                    overlay.pivotY = overlay.height / 2f
                    overlay.scaleX = 1f / camera.zoom
                    overlay.scaleY = 1f / camera.zoom
                }
            }
        }
    }

    /** Keep Android progress/resource overlays tied to each authored hit box. */
    private fun layoutHitTargets() {
        if (width <= 0 || height <= 0 || nodes.isEmpty()) return
        val transform = CameraTransform(sceneGeometry.worldWidth, sceneGeometry.worldHeight,
            width.toFloat(), height.toFloat())
        nodes.forEach { node ->
            val a = transform.toScreen(WorldPoint(node.anchor.hitArea.left, node.anchor.hitArea.top))
            val b = transform.toScreen(WorldPoint(node.anchor.hitArea.right, node.anchor.hitArea.bottom))
            val left = kotlin.math.floor(min(a.x, b.x)).toInt()
            val top = kotlin.math.floor(min(a.y, b.y)).toInt()
            val right = kotlin.math.ceil(max(a.x, b.x)).toInt()
            val bottom = kotlin.math.ceil(max(a.y, b.y)).toInt()
            val params = (node.holder.layoutParams as? ConstraintLayout.LayoutParams)
                ?: ConstraintLayout.LayoutParams(right - left, bottom - top)
            params.width = (right - left).coerceAtLeast(1)
            params.height = (bottom - top).coerceAtLeast(1)
            params.leftToLeft = ConstraintLayout.LayoutParams.PARENT_ID
            params.rightToRight = ConstraintLayout.LayoutParams.UNSET
            params.topToTop = ConstraintLayout.LayoutParams.PARENT_ID
            params.bottomToBottom = ConstraintLayout.LayoutParams.UNSET
            params.leftMargin = left
            params.topMargin = top
            params.horizontalBias = 0f
            params.verticalBias = 0f
            node.holder.layoutParams = params
        }
    }

}
