package com.zeekoltd.breakthethrones

import kotlin.math.abs

private fun near(a:Float,b:Float,epsilon:Float=.001f) = check(abs(a-b)<=epsilon) { "$a != $b" }
private var count=0
private fun suite(label:String,block:()->Unit){block();count++;println("PASS $label")}
fun main(){
    val bounds=WorldBounds(0f,999f,0f,999f)
    suite("world-screen inverse on portrait/tablet/foldable"){
        for((w,h) in listOf(320 to 640,360 to 800,1080 to 2400,800 to 1280,1200 to 800)){
            val p=WorldProjection(w,h,WorldCameraPose(502f,498f,1.75f));val a=p.screen(540f,475f);val b=p.world(a.x,a.y);near(b.x,540f);near(b.y,475f)
        }
    }
    suite("pinch zoom retains world point under fingers"){
        val p=WorldProjection(400,800,WorldCameraPose(500f,500f,1f));val before=p.world(130f,310f);val next=p.zoomAt(1.8f,130f,310f,bounds);val after=WorldProjection(400,800,next).world(130f,310f);near(before.x,after.x);near(before.y,after.y)
    }
    suite("moving pinch midpoint remains anchored"){
        val p=WorldProjection(400,800,WorldCameraPose(500f,500f,1f));val before=p.world(120f,300f);val next=p.zoomAt(1.5f,155f,340f,bounds,120f,300f);val after=WorldProjection(400,800,next).world(155f,340f);near(before.x,after.x);near(before.y,after.y)
    }
    suite("pan bounds and zoom limits"){
        val b=WorldBounds(430f,570f,440f,560f);val p=WorldProjection(400,800,WorldCameraPose(500f,500f,1f));val moved=p.pan(99999f,-99999f,b);near(moved.x,430f);near(moved.y,560f);near(p.zoomAt(100f,200f,400f,b).zoom,WorldSceneScale.MAX_ZOOM);near(p.zoomAt(.0001f,200f,400f,b).zoom,WorldSceneScale.MIN_ZOOM);check(p.zoomAt(Float.NaN,0f,0f,b)==p.pose);check(p.zoomAt(0f,0f,0f,b)==p.pose)
    }
    suite("camera center stable after resize"){
        val pose=WorldCameraPose(470f,545f,2f);for((w,h)in listOf(360 to 700,800 to 1200,1200 to 800)){val p=WorldProjection(w,h,pose);val center=p.world(w/2f,h/2f);near(center.x,pose.x);near(center.y,pose.y)}
    }
    suite("three caravan phases and exact completion"){
        val t=CaravanTimeline(1000L,5000L,9000L,13000L)
        check(t.at(1000L).phase==CaravanPhase.OUTBOUND);near(t.at(3000L).position,.5f);check(t.at(5000L).phase==CaravanPhase.GATHERING);near(t.at(5000L).position,1f);near(t.at(8999L).position,1f);check(t.at(9000L).phase==CaravanPhase.RETURNING);near(t.at(9000L).position,1f);near(t.at(11000L).position,.5f);check(t.at(13000L).phase==CaravanPhase.COMPLETE);near(t.at(13000L).position,0f);check(t.at(13001L).remainingMs==0L)
    }
    suite("legacy one-minute and longer caravan collection"){
        for(gather in listOf(60_000L,240_000L,720_000L)){val t=CaravanTimeline(1_000L,11_000L,11_000L+gather,21_000L+gather);check(t.at(11_000L+gather-1L).phase==CaravanPhase.GATHERING);check(t.at(11_000L+gather).phase==CaravanPhase.RETURNING);check(t.at(11_000L).phaseRemainingMs==gather);check(t.at(t.endsAt).phase==CaravanPhase.COMPLETE)}
    }
    suite("clock before departure and malformed zero-length intervals safe"){
        val t=CaravanTimeline(100L,200L,300L,400L);near(t.at(0L).position,0f);check(t.at(0L).remainingMs==300L);val empty=CaravanTimeline(100L,90L,80L,70L);check(empty.at(200L).phase==CaravanPhase.COMPLETE);near(empty.at(200L).totalProgress,1f)
    }
    suite("phase progression is continuous and total progress monotonic"){
        val t=CaravanTimeline(1000L,2345L,6789L,12345L);var last=0f
        for(ms in 1000L..12345L){val f=t.at(ms);check(f.position in 0f..1f);check(f.totalProgress>=last);check(f.remainingMs>=0L);last=f.totalProgress}
        near(t.at(2344L).position,t.at(2345L).position,.002f);near(t.at(6788L).position,t.at(6789L).position,.002f)
    }
    suite("royal header regions inside fitted art without intersecting"){
        for((w,h)in listOf(240 to 70,320 to 70,360 to 70,600 to 70,1200 to 140,900 to 50)){
            val q=royalHeaderRegions(w,h);val r=listOf(q.back,q.title,q.help,q.close)
            for(a in r){check(a.left>=0&&a.top>=0&&a.width>0&&a.height>0&&a.left+a.width<=w&&a.top+a.height<=h)}
            for((a,b) in r.zipWithNext())check(a.left+a.width<=b.left)
            check(abs(q.title.left+q.title.width/2f-w/2f)<=1.5f)
        }
    }
    suite("net resource yield uses actual supply and complete round trip"){
        check(cargoRate(1200,80,3600000L)==1120.0);check(cargoRate(400,0,1800000L)==800.0);check(cargoRate(3600,240,720000L)==16800.0);check(cargoRate(100,0,0L)==null);check(cargoRate(-1,0,1L)==null)
    }
    suite("ground texture and site anchor remain identical through every zoom") {
        for((w,h) in listOf(320 to 640,1080 to 2400,800 to 1280,1200 to 800)){
            for(z in listOf(.55f,1f,1.8f,2.8f)){
                val p=WorldProjection(w,h,WorldCameraPose(503f,497f,z));val q=p.screen(511f,492f);val texture=p.groundPixel(q.x,q.y,1536,1536)
                near(texture.x,511f*16f,.02f);near(texture.y,492f*16f,.02f)
                val sprite=worldSpriteRect(q,p.factor,WorldSceneScale.CASTLE_WIDTH,.923f)
                near(sprite.width,WorldSceneScale.CASTLE_WIDTH*p.factor,.01f);near(sprite.height/sprite.width,.923f,.001f)
                near(sprite.top+sprite.height*WorldSceneScale.FOOT_ANCHOR,q.y,.01f);check(sprite.contains(q.x,q.y))
            }
        }
    }
    suite("castle and resource sizes scale by exactly the same factor as ground"){
        val a=WorldProjection(400,800,WorldCameraPose(500f,500f,1f));val b=WorldProjection(400,800,WorldCameraPose(500f,500f,2f));
        near(b.factor/a.factor,2f);near(b.verticalFactor/a.verticalFactor,2f)
        val qa=a.screen(510f,509f);val qb=b.screen(510f,509f);near(qb.x-200f,(qa.x-200f)*2f);near(qb.y-400f,(qa.y-400f)*2f)
        for(size in listOf(WorldSceneScale.CASTLE_WIDTH,WorldSceneScale.SITE_WIDTH))near(worldSpriteRect(qb,b.factor,size,.8f).width/worldSpriteRect(qa,a.factor,size,.8f).width,2f)
        near(a.factor*WorldSceneScale.CASTLE_WIDTH/400f,9f/52f)
    }
    suite("all eight independent cart directions and exact return direction"){
        for((i,d) in listOf(0f to -1f,1f to -1f,1f to 0f,1f to 1f,0f to 1f,-1f to 1f,-1f to 0f,-1f to -1f).withIndex()){
            val h=worldHeading(d.first,d.second);check(h.ordinal==i);check(worldHeading(-d.first,-d.second)==h.opposite())
        }
        check(worldHeading(1f,.05f)==WorldHeading.E);check(worldHeading(-1f,-.05f)==WorldHeading.W)
    }
    suite("direction art keeps its aspect and normalized length"){
        for(h in WorldHeading.entries){val aspect=if(h==WorldHeading.N||h==WorldHeading.S)1.8f else if(h==WorldHeading.E||h==WorldHeading.W).5f else 1.1f
            val rect=worldSpriteRect(WorldPoint(200f,400f),8f,cartWorldWidth(h,aspect),aspect,.83f)
            near(rect.height/rect.width,aspect);check(maxOf(rect.width,rect.height)<=8f*WorldSceneScale.CART_LENGTH+.01f);near(rect.top+rect.height*.83f,400f)
        }
    }
    suite("route interpolation ends at exact projected site on return and departure"){
        val a=WorldPoint(200f,400f);val b=WorldPoint(600f,250f)
        check(worldLerp(a,b,0f)==a);check(worldLerp(a,b,1f)==b);check(worldLerp(a,b,.5f)==WorldPoint(400f,325f));check(worldLerp(a,b,2f)==b)
    }
    suite("legacy node visual footprints are stable and preserve canonical positions"){
        val home=WorldPoint(501f,501f)
        val sites=(14..17).flatMap{y->(14..17).flatMap{x->(0..2).map{i->WorldMapSite("${x}_${y}_$i",x*32+1+i*2,y*32+1+i*2,"wheat")}}}
        val layout=layoutLegacyWorldSites(home,sites);check(layout==layoutLegacyWorldSites(home,sites.reversed()))
        check(layout.size==sites.size)
        for((i,p) in layout.withIndex()){
            val original=sites.first{it.id==p.id};check(p.x==original.x&&p.y==original.y&&p.resource==original.resource)
            check(kotlin.math.abs(p.visualPoint.x-home.x)>=7.2f||kotlin.math.abs(p.visualPoint.y-home.y)>=12f)
            for(q in layout.take(i))check(kotlin.math.abs(p.visualPoint.x-q.visualPoint.x)>=4.8f||kotlin.math.abs(p.visualPoint.y-q.visualPoint.y)>=6.4f)
        }
        val edge=layoutLegacyWorldSites(WorldPoint(0f,0f),listOf(WorldMapSite("a",1,1,"gold"),WorldMapSite("b",3,3,"iron")))
        check(edge.all{it.visualPoint.x>=2.5f&&it.visualPoint.y>=6.5f})
    }
    println("$count presentation suites passed.")
}
