package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

/** Dense canonical anchors must remain real sprites at every camera scale. */
class SharedSceneLayoutTest {
    private fun anchor(id:String,x:Float,y:Float,w:Float=9f,a:Float=1f)=WorldVisualAnchor(id,WorldPoint(x,y),w,a)
    private fun verify(anchors:List<WorldVisualAnchor>){
        val widths=sharedSpriteWidths(anchors)
        assertEquals(anchors.map{it.id}.toSet(),widths.keys)
        for(zoom in listOf(.55f,1f,1.65f,2.8f)){
            val boxes=anchors.map{a->
                val p=WorldPoint(a.point.x*zoom,a.point.y*zoom*WorldSceneScale.GROUND_Y)
                val b=worldSpriteRect(p,zoom,widths.getValue(a.id),a.aspect)
                assertTrue(b.width>0f)
                assertEquals(a.aspect,b.height/b.width,.001f)
                assertEquals(p.x,(b.left+b.right)/2f,.001f)
                assertEquals(p.y,b.top+b.height*WorldSceneScale.FOOT_ANCHOR,.001f)
                b
            }
            for(i in boxes.indices)for(j in i+1 until boxes.size){
                val a=boxes[i];val b=boxes[j]
                assertTrue("Overlap at zoom "+zoom,a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top)
            }
        }
    }
    @Test fun practiceCastlesAreAllSprites(){
        val a=listOf(anchor("home",500f,520f),anchor("B",504f,520f),anchor("C",508f,520f))
        verify(a)
        for(w in sharedSpriteWidths(a).values)assertEquals(3.52f,w,.001f)
    }
    @Test fun mixedHeightAndDiagonalAnchors(){
        verify(listOf(anchor("a",500f,520f,9f,1.3f),anchor("b",500f,521f,4.1f,.7f),anchor("c",501f,522f,9f,.8f),anchor("d",499f,522f,4.1f,1.2f)))
    }
    @Test fun isolatedBuildingRetainsApprovedScale(){
        val a=listOf(anchor("home",500f,520f),anchor("far",515f,520f))
        assertEquals(mapOf("home" to 9f,"far" to 9f),sharedSpriteWidths(a))
        assertEquals(sharedSpriteWidths(a),sharedSpriteWidths(a.reversed()))
        verify(a)
    }
    @Test fun fullPageOfDenseAnchors(){
        verify((0 until 100).map{n->anchor("castle"+n,490f+n%10,510f+n/10,9f,.75f+(n%3)*.2f)})
    }
}
