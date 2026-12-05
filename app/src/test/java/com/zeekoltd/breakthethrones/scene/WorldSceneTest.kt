package com.zeekoltd.breakthethrones.scene

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class WorldSceneTest {
    @Test fun roundTripUsesTheSameCameraTransformForWorldAndScreen() {
        val camera = CameraTransform(1000f, 1600f, 1200f, 800f)
        val world = WorldPoint(240f, 700f)
        val screen = camera.toScreen(world)
        val restored = camera.toWorld(screen)
        assertEquals(world.x, restored.x, 0.001f)
        assertEquals(world.y, restored.y, 0.001f)
    }
    @Test fun viewportLetterboxIsAppliedToHitAreaCoordinatesToo() {
        val camera = CameraTransform(1000f, 1600f, 1600f, 900f)
        val anchor = BuildingAnchor("castle", WorldPoint(500f, 500f), 120f, 100f)
        val screen = camera.toScreen(anchor.hitArea)
        val center = camera.toScreen(anchor.center)
        val worldHit = camera.toWorld(ScreenPoint((screen.left + screen.right) / 2, (screen.top + screen.bottom) / 2))
        assertEquals(anchor.center.x, worldHit.x, 0.001f)
        assertEquals(anchor.center.y, worldHit.y, 0.001f)
        assertEquals(camera.offsetX + 500f * camera.scale, center.x, 0.001f)
    }
    @Test fun depthOrderDeterminesTopmostHit() {
        val back = BuildingAnchor("back", WorldPoint(100f, 100f), 100f, 100f, 120f)
        val front = BuildingAnchor("front", WorldPoint(100f, 110f), 100f, 100f, 160f)
        val scene = CitySceneLayout(listOf(front, back))
        assertSame(front, scene.topmostHit(WorldPoint(100f, 100f)))
        assertNull(scene.topmostHit(WorldPoint(500f, 500f)))
    }

    @Test fun sceneCameraInverseKeepsDrawingAndHitsAlignedAfterZoomAndPan() {
        val screen = CameraTransform(CitySceneDefinition.WORLD_WIDTH, CitySceneDefinition.WORLD_HEIGHT, 900f, 1600f)
        val camera = SceneCamera(screen, zoom = 1.8f, panX = 75f, panY = -110f)
        val anchor = CitySceneDefinition.anchor("MINE_1")!!
        val point = camera.toScreen(anchor.center)
        val back = camera.toWorld(point)
        assertEquals(anchor.center.x, back.x, 0.001f)
        assertEquals(anchor.center.y, back.y, 0.001f)
        assertTrue(anchor.hitArea.contains(back))
    }

    @Test fun fixedSceneDefinitionContainsAllOriginalBuildingSlots() {
        val ids = listOf("CASTLE", "FARM_1", "MINE_1", "GOLD_1", "BARRACKS_1", "BARRACKS_2", "HOSPITAL")
        ids.forEach { id -> assertNotNull("missing scene node for $id", CitySceneDefinition.anchor(id)) }
        assertNull(CitySceneDefinition.anchor("UNKNOWN"))
    }

    @Test fun zoomIsBoundedAndPanCannotExposeOutsideTheTerrain() {
        val camera = CameraController()
        camera.zoomBy(4f, 500f, 400f, 1000f, 800f)
        assertEquals(2.2f, camera.zoom, 0f)
        camera.panBy(2000f, -2000f, 1000f, 800f)
        assertEquals(600f, camera.panX, 0f)
        assertEquals(-480f, camera.panY, 0f)
        camera.zoomBy(0.01f, 500f, 400f, 1000f, 800f)
        assertEquals(1f, camera.zoom, 0f)
        assertEquals(0f, camera.panX, 0f)
        assertEquals(0f, camera.panY, 0f)
    }

    @Test fun animationFramesAreSampledByElapsedTimeNotFrameCount() {
        assertEquals(0, SceneAnimationClock.frameAt(0L, 4, 200L))
        assertEquals(1, SceneAnimationClock.frameAt(200L, 4, 200L))
        assertEquals(3, SceneAnimationClock.frameAt(799L, 4, 200L))
        assertEquals(0, SceneAnimationClock.frameAt(800L, 4, 200L))
        assertEquals(0, SceneAnimationClock.frameAt(-100L, 4, 200L))
    }
}
