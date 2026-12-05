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
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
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

    fun zoomBy(factor: Float, focusX: Float, focusY: Float, width: Float, height: Float) {
        if (width <= 0f || height <= 0f || factor <= 0f) return
        val next = (zoom * factor).coerceIn(1f, 2.2f)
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

    private fun clamp(width: Float, height: Float) {
        val maxX = width * (zoom - 1f) / 2f
        val maxY = height * (zoom - 1f) / 2f
        panX = panX.coerceIn(-maxX, maxX)
        panY = panY.coerceIn(-maxY, maxY)
    }
}

/** Lazily decodes only assets used by the visible city and releases them with the view. */
class SceneAssetManager(context: Context) {
    private val resources = context.resources
    private val bitmaps = mutableMapOf<Int, Bitmap>()
    private val atlases = listOf("scene/worker/smith_frames.webp", "scene/farm/farmer_frames.webp", "scene/flags/royal_banner_frames.webp", "scene/guards/guard_patrol_frames.webp", "scene/miner/miner_frames.webp", "scene/healer/healer_frames.webp")
        .associateWith { TextureAtlasManager(context, it) }
    private val option = BitmapFactory.Options().apply { inScaled = false; inPreferredConfig = Bitmap.Config.ARGB_8888 }

    fun drawable(resourceId: Int): Bitmap? = bitmaps.getOrPut(resourceId) {
        BitmapFactory.decodeResource(resources, resourceId, option)
    }

    fun atlas(path: String): Bitmap? = atlases[path]?.bitmap()

    fun clear() {
        bitmaps.values.forEach { if (!it.isRecycled) it.recycle() }
        bitmaps.clear()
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
    private val assets = SceneAssetManager(context)
    private val camera = CameraController()
    private val hitTestManager = HitTestManager()
    private val particles = ParticleSystem()
    private var nodes: List<BuildingNode> = emptyList()
    private var cityHost: ViewGroup? = null
    private var transformedViews: List<View> = emptyList()
    private var running = false
    private var activityActive = false
    private var quality = SceneQuality.MEDIUM
    private var terrainWash = 0x00000000
    private var bannerColor = 0xFF8F2022.toInt()
    private var bannerTint: PorterDuffColorFilter? = null
    private var lastFrameAt = 0L
    private var orderedNodes: List<BuildingNode> = emptyList()
    private val destination = RectF()
    private val terrainBounds = RectF(-7.2f, 0f, CitySceneDefinition.WORLD_WIDTH + 7.2f, CitySceneDefinition.WORLD_HEIGHT)
    private val nameplateRect = RectF()
    private val shadowRect = RectF()
    private val workerSourceRect = android.graphics.Rect()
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
    private val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x55351F0E; style = Paint.Style.FILL }
    private val flagPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF8F2022.toInt(); style = Paint.Style.FILL }
    private val polePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF49341F.toInt(); strokeWidth = 2.2f; style = Paint.Style.STROKE }
    private val sparkPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFFFD36A.toInt(); style = Paint.Style.FILL }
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

    init {
        isClickable = true
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
        setLayerType(LAYER_TYPE_HARDWARE, null)
    }

    fun bindPlots(plots: List<MapPlot>, host: ViewGroup) {
        cityHost = host
        nodes = plots.mapNotNull { plot ->
            val holder = host.findViewById<View>(plot.slotId) ?: return@mapNotNull null
            val anchor = CitySceneDefinition.anchor(plot.idCode) ?: return@mapNotNull null
            BuildingNode(plot, holder, spriteById[plot.idCode] ?: return@mapNotNull null, anchor)
        }
        orderedNodes = hitTestManager.ordered(nodes)
        transformedViews = (nodes.map { it.holder } + (host.findViewById<View>(R.id.imgFloatingCastleEvent) ?: emptyView())).distinct()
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
            R.drawable.bg_city_pyramid -> { terrainWash = 0x1FD29A56; bannerColor = 0xFFB98937.toInt() }
            R.drawable.bg_city_peacock -> { terrainWash = 0x1F247F78; bannerColor = 0xFF208B82.toInt() }
            R.drawable.bg_city_diamond -> { terrainWash = 0x1F667A9C; bannerColor = 0xFF648DB8.toInt() }
            else -> { terrainWash = 0x00000000; bannerColor = 0xFF8F2022.toInt() }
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
        post { applyCameraToViews() }
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val now = SystemClock.uptimeMillis()
        drawScene(canvas, now)
        if (running && now - lastFrameAt >= quality.frameIntervalMs) {
            lastFrameAt = now
            postInvalidateDelayed(quality.frameIntervalMs)
        }
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        val handled = handleSceneGesture(event)
        return handled || event.actionMasked == MotionEvent.ACTION_DOWN
    }

    private fun drawScene(canvas: Canvas, now: Long) {
        val terrain = assets.drawable(R.drawable.city_terrain_base) ?: return
        canvas.save()
        canvas.translate(width / 2f + camera.panX, height / 2f + camera.panY)
        canvas.scale(camera.zoom, camera.zoom)
        canvas.translate(-width / 2f, -height / 2f)
        canvas.scale(width / CitySceneDefinition.WORLD_WIDTH, height / CitySceneDefinition.WORLD_HEIGHT)
        canvas.drawBitmap(terrain, null, terrainBounds, fill)
        if (terrainWash != 0) canvas.drawColor(terrainWash)

        orderedNodes.forEach { node ->
            if (node.holder.visibility != VISIBLE) return@forEach
            val bitmap = assets.drawable(node.spriteRes) ?: return@forEach
            val box = node.anchor.hitArea
            val aspect = bitmap.width.toFloat() / bitmap.height.toFloat()
            val fitW = box.right - box.left
            val fitH = box.bottom - box.top
            val destW: Float
            val destH: Float
            if (fitW / fitH > aspect) { destH = fitH; destW = destH * aspect }
            else { destW = fitW; destH = destW / aspect }
            val baseline = node.anchor.groundContactY
            node.spriteBounds.set(node.anchor.center.x - destW / 2f, baseline - destH, node.anchor.center.x + destW / 2f, baseline)
            val dest = node.spriteBounds
            shadowRect.set(dest.left + destW * .12f, baseline - 3f, dest.right - destW * .12f, baseline + 5f)
            canvas.drawOval(shadowRect, shadowPaint)
            canvas.drawBitmap(bitmap, null, dest, fill)
            if (node.plot.idCode == "MINE_1") {
                drawMineForge(canvas, dest)
                drawSmith(canvas, dest, now)
            }
            if (node.plot.idCode == "FARM_1") drawFarmer(canvas, dest, now)
            if (node.plot.idCode == "GOLD_1") drawMiner(canvas, dest, now)
            if (node.plot.idCode == "HOSPITAL") drawHealer(canvas, dest, now)
            if (node.plot.idCode == "BARRACKS_1" || node.plot.idCode == "BARRACKS_2") drawGuard(canvas, dest, now, if (node.plot.idCode == "BARRACKS_1") 0L else 420L)
            if (node.plot.idCode == "CASTLE") {
                drawGuard(canvas, dest, now, 180L, .28f, .08f)
                drawFlutteringFlag(canvas, dest, now)
            }
            drawNameplate(canvas, node)
        }
        canvas.restore()
    }

    private fun drawNameplate(canvas: Canvas, node: BuildingNode) {
        val plot = node.plot
        val anchor = node.anchor
        val density = resources.displayMetrics.density * CitySceneDefinition.WORLD_WIDTH / width.coerceAtLeast(1)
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

    private fun drawSmith(canvas: Canvas, building: RectF, now: Long) {
        val frameIndex = SceneAnimationClock.frameAt(now, 4, quality.workerFrameMs)
        val atlas = assets.atlas("scene/worker/smith_frames.webp") ?: return
        val frameWidth = atlas.width / 4
        workerSourceRect.set(frameIndex * frameWidth, 0, (frameIndex + 1) * frameWidth, atlas.height)
        val w = building.width() * 0.31f
        val h = building.height() * 0.58f
        val left = building.left + building.width() * 0.56f
        val bottom = building.bottom - building.height() * 0.05f
        destination.set(left, bottom - h, left + w, bottom)
        shadowRect.set(left + w * 0.18f, bottom - 3f, left + w * 0.92f, bottom + 3f)
        canvas.drawOval(shadowRect, shadowPaint)
        canvas.drawBitmap(atlas, workerSourceRect, destination, fill)
        if (frameIndex == 2) {
            val worldPx = resources.displayMetrics.density * CitySceneDefinition.WORLD_WIDTH / width.coerceAtLeast(1)
            particles.drawSparks(canvas, left + w * 0.60f, bottom - h * 0.46f, now, quality.particles, sparkPaint, worldPx * 2f)
        }
    }

    /** Decorative blacksmith work bay attached to the existing iron-mine footprint; it adds no gameplay slot. */
    private fun drawMineForge(canvas: Canvas, building: RectF) {
        val forge = assets.drawable(R.drawable.city_forge) ?: return
        val w = building.width() * .36f
        val h = w * forge.height.toFloat() / forge.width.toFloat()
        val left = building.left + building.width() * .04f
        val bottom = building.bottom - building.height() * .035f
        destination.set(left, bottom - h, left + w, bottom)
        canvas.drawBitmap(forge, null, destination, fill)
    }

    private fun drawFarmer(canvas: Canvas, building: RectF, now: Long) {
        val atlas = assets.atlas("scene/farm/farmer_frames.webp") ?: return
        val frameIndex = SceneAnimationClock.frameAt(now + 370L, 4, quality.workerFrameMs * 2L)
        val frameWidth = atlas.width / 4
        workerSourceRect.set(frameIndex * frameWidth, 0, (frameIndex + 1) * frameWidth, atlas.height)
        val h = building.height() * .52f
        val w = h * frameWidth / atlas.height
        val left = building.left + building.width() * .11f
        val bottom = building.bottom - building.height() * .04f
        destination.set(left, bottom - h, left + w, bottom)
        shadowRect.set(left + w * .18f, bottom - 2f, left + w * .82f, bottom + 3f)
        // Atlas frames are cut directly at draw time; no per-pose bitmap copies.
        canvas.drawOval(shadowRect, shadowPaint)
        canvas.drawBitmap(atlas, workerSourceRect, destination, fill)
    }

    private fun drawGuard(canvas: Canvas, building: RectF, now: Long, phaseOffset: Long, heightFactor: Float = .62f, leftFraction: Float = .14f) {
        val atlas = assets.atlas("scene/guards/guard_patrol_frames.webp") ?: return
        val frameIndex = SceneAnimationClock.frameAt(now + phaseOffset, 4, quality.workerFrameMs)
        val frameWidth = atlas.width / 4
        workerSourceRect.set(frameIndex * frameWidth, 0, (frameIndex + 1) * frameWidth, atlas.height)
        val h = building.height() * heightFactor
        val w = h * frameWidth / atlas.height
        val left = building.left + building.width() * leftFraction
        val bottom = building.bottom - building.height() * .025f
        destination.set(left, bottom - h, left + w, bottom)
        shadowRect.set(left + w * .13f, bottom - 2f, left + w * .88f, bottom + 4f)
        canvas.drawOval(shadowRect, shadowPaint)
        canvas.drawBitmap(atlas, workerSourceRect, destination, fill)
    }

    private fun drawMiner(canvas: Canvas, building: RectF, now: Long) {
        val atlas = assets.atlas("scene/miner/miner_frames.webp") ?: return
        val frameIndex = SceneAnimationClock.frameAt(now + 690L, 4, quality.workerFrameMs * 2L)
        val frameWidth = atlas.width / 4
        workerSourceRect.set(frameIndex * frameWidth, 0, (frameIndex + 1) * frameWidth, atlas.height)
        val h = building.height() * .54f
        val w = h * frameWidth / atlas.height
        val left = building.left + building.width() * .53f
        val bottom = building.bottom - building.height() * .03f
        destination.set(left, bottom - h, left + w, bottom)
        shadowRect.set(left + w * .15f, bottom - 2f, left + w * .85f, bottom + 3f)
        canvas.drawOval(shadowRect, shadowPaint)
        canvas.drawBitmap(atlas, workerSourceRect, destination, fill)
    }

    private fun drawHealer(canvas: Canvas, building: RectF, now: Long) {
        val atlas = assets.atlas("scene/healer/healer_frames.webp") ?: return
        val frameIndex = SceneAnimationClock.frameAt(now + 260L, 4, quality.workerFrameMs * 3L)
        val frameWidth = atlas.width / 4
        workerSourceRect.set(frameIndex * frameWidth, 0, (frameIndex + 1) * frameWidth, atlas.height)
        val h = building.height() * .58f
        val w = h * frameWidth / atlas.height
        val left = building.left + building.width() * .48f
        val bottom = building.bottom - building.height() * .025f
        destination.set(left, bottom - h, left + w, bottom)
        shadowRect.set(left + w * .20f, bottom - 2f, left + w * .80f, bottom + 3f)
        canvas.drawOval(shadowRect, shadowPaint)
        canvas.drawBitmap(atlas, workerSourceRect, destination, fill)
    }

    private fun drawFlutteringFlag(canvas: Canvas, rect: RectF, now: Long) {
        val density = resources.displayMetrics.density * CitySceneDefinition.WORLD_WIDTH / width.coerceAtLeast(1)
        val x = rect.left + rect.width() * 0.72f
        val top = rect.top + rect.height() * 0.02f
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
                        val transform = CameraTransform(CitySceneDefinition.WORLD_WIDTH, CitySceneDefinition.WORLD_HEIGHT, width.toFloat(), height.toFloat())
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
        }
    }

}
