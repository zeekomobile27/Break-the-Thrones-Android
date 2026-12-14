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
        val b=WorldBounds(430f,570f,440f,560f);val p=WorldProjection(400,800,WorldCameraPose(500f,500f,1f));val moved=p.pan(99999f,-99999f,b);near(moved.x,430f);near(moved.y,560f);near(p.zoomAt(100f,200f,400f,b).zoom,4f);near(p.zoomAt(.0001f,200f,400f,b).zoom,.8f);check(p.zoomAt(Float.NaN,0f,0f,b)==p.pose);check(p.zoomAt(0f,0f,0f,b)==p.pose)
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
    println("$count presentation suites passed.")
}
