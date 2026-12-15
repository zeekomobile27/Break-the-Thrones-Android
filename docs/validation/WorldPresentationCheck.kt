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
                near(texture.x,511f*1536f/WorldSceneScale.TEXTURE_UNITS,.02f);near(texture.y,492f*1536f/WorldSceneScale.TEXTURE_UNITS,.02f)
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
        near(a.factor*WorldSceneScale.CASTLE_WIDTH/400f,9f/48f)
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
            check(kotlin.math.abs(p.visualPoint.x-home.x)>=7.2f||kotlin.math.abs(p.visualPoint.y-home.y)>=14.4f)
            for(q in layout.take(i))check(kotlin.math.abs(p.visualPoint.x-q.visualPoint.x)>=4.8f||kotlin.math.abs(p.visualPoint.y-q.visualPoint.y)>=7.6f)
        }
        val edge=layoutLegacyWorldSites(WorldPoint(0f,0f),listOf(WorldMapSite("a",1,1,"gold"),WorldMapSite("b",3,3,"iron")))
        check(edge.all{it.visualPoint.x>=2.5f&&it.visualPoint.y>=6.5f})
    }
    suite("24 projected headings in 15-degree steps, including the exact reverse") {
        for(i in 0 until 24){val a=Math.toRadians(i*15.0);val dx=kotlin.math.sin(a).toFloat();val dy=-kotlin.math.cos(a).toFloat()
            check(motionHeading(dx,dy)==i);check(motionHeading(-dx,-dy)==(i+12)%24)
            for(delta in listOf(-7.49,7.49)){val t=Math.toRadians(i*15.0+delta);check(motionHeading(kotlin.math.sin(t).toFloat(),-kotlin.math.cos(t).toFloat())==i)}
        }
        check(motionHeading(0f,0f)==0);check(motionHeading(Float.NaN,0f)==0)
    }
    suite("atlas cells are unique, bounded, and all 216 poses reachable") {
        val cells=(0 until 24).flatMap{h->(0..8).map{f->motionCell(h,f)}}
        check(cells.toSet().size==216);check(cells.all{it.atlas in 0..2&&it.row in 0..7&&it.column in 0..8});check(motionCell(-1,99)==MotionCell(2,8,7))
    }
    suite("elapsed-time gait loops and collection uses a planted idle pose") {
        val t=CaravanTimeline(1000L,6000L,12000L,18000L)
        for(i in 0..7){val now=1000L+i*100L;check(caravanMotionPose(t,t.at(now),now,5)==MotionPose(5,i,false))}
        check(caravanMotionPose(t,t.at(1800L),1800L,5)==MotionPose(5,0,false))
        check(caravanMotionPose(t,t.at(6500L),6500L,5)==MotionPose(5,8,false))
        for(i in 0..11){val now=10800L+i*100L;check(caravanMotionPose(t,t.at(now),now,5)==MotionPose((5+i)%24,i%8,true))}
        check(caravanMotionPose(t,t.at(12000L),12000L,5)==MotionPose(17,0,false))
        check(caravanMotionPose(t,t.at(12500L),12500L,5)==MotionPose(17,5,false))
        check(caravanMotionPose(t,t.at(18000L),18000L,5)==MotionPose(17,8,false))
    }
    suite("fixed cart frame anchor, equal scale, and no per-heading stretching") {
        for(z in listOf(.55f,1f,2.8f)){val p=WorldProjection(400,800,WorldCameraPose(500f,500f,z));val a=p.screen(505f,505f);val box=cartMotionRect(a,p.factor);near(box.width,box.height);near(box.top+box.height*.69f,a.y);near(box.width,p.factor*5.5f);near(p.verticalFactor/p.factor,.58f)}
    }
    suite("resource approach remains on the same world point through zoom and pan") {
        val a=WorldProjection(400,800,WorldCameraPose(500f,500f,1f));val b=WorldProjection(400,800,WorldCameraPose(504f,502f,2.8f));fun approach(p:WorldProjection):WorldPoint{val x=resourceApproach(p.screen(500f,500f),p.screen(515f,510f),p.factor);return p.world(x.x,x.y)}
        val x=approach(a);val y=approach(b);near(x.x,y.x);near(x.y,y.y);check(x.x<515f&&x.y<510f);check(resourceApproach(WorldPoint(1f,1f),WorldPoint(1f,1f),1f)==WorldPoint(1f,1f))
    }
    suite("curved turnaround and return lane are continuous at phase boundaries") {
        val t=CaravanTimeline(1000L,6000L,12000L,18000L);val home=WorldPoint(100f,100f);val dest=WorldPoint(300f,100f)
        fun at(ms:Long)=caravanScenePose(home,dest,8f,t,t.at(ms),ms)
        check(at(1000L).point==home);check(at(6000L).point==dest);check(at(10799L).point==dest);check(at(10800L).point==dest)
        check(at(10800L).motion.heading==6);check(at(11400L).motion.heading==12);check(at(12000L).motion.heading==18)
        check(at(11400L).point.x>dest.x&&at(11400L).point.y>dest.y)
        fun gap(a:WorldPoint,b:WorldPoint)=kotlin.math.hypot(a.x-b.x,a.y-b.y)
        check(gap(at(11999L).point,at(12000L).point)<.1f);check(gap(at(17999L).point,at(18000L).point)<.1f);check(at(18000L).point==home)
        check(at(9000L).motion.frame==WorldMotionArt.IDLE_FRAME);check(at(11500L).motion.frame!=WorldMotionArt.IDLE_FRAME)
    }
    suite("curved route preserves world anchor across zoom, pan and resize") {
        val t=CaravanTimeline(1000L,6000L,12000L,18000L)
        val a=WorldProjection(400,800,WorldCameraPose(500f,500f,1f));val b=WorldProjection(800,1200,WorldCameraPose(490f,505f,2.8f))
        fun at(p:WorldProjection,ms:Long):WorldPoint {val h=p.screen(500f,500f);val d=resourceApproach(h,p.screen(518f,510f),p.factor);val pt=caravanScenePose(h,d,p.factor,t,t.at(ms),ms).point;return p.world(pt.x,pt.y)}
        for(ms in listOf(1000L,3000L,9000L,11400L,12000L,14000L,18000L)){val x=at(a,ms);val y=at(b,ms);near(x.x,y.x);near(x.y,y.y)}
    }
    suite("building contacts are anchored to actual sprite bounds and scale with zoom") {
        for(kind in listOf("castle","wheat","iron","gold")){
            val a=worldSpriteRect(WorldPoint(100f,200f),10f,9f,.9f);val b=worldSpriteRect(WorldPoint(200f,400f),20f,9f,.9f)
            val x=contactPolygon(a,kind);val y=contactPolygon(b,kind);check(x.size>=4)
            check(x.all{a.contains(it.x,it.y)});check(x.maxOf{it.y}>a.bottom-a.height*.02f)
            for(i in x.indices){near(x[i].x*2f,y[i].x);near(x[i].y*2f,y[i].y)}
        }
    }
    suite("ground decoration is stable under viewport changes and outside occupied footprints") {
        val home=WorldPoint(500f,500f);val sites=layoutLegacyWorldSites(home,listOf(WorldMapSite("a",509,509,"gold"),WorldMapSite("b",514,514,"iron")))
        val a=groundDecorations(460f,460f,540f,540f,home,sites);val b=groundDecorations(450f,450f,550f,550f,home,sites)
        check(a.isNotEmpty()&&b.containsAll(a));check(a==groundDecorations(460f,460f,540f,540f,home,sites.reversed()))
        check(a.all{d->d.art in 0..3 && d.size in 1.2f..2f && (kotlin.math.abs(d.point.x-home.x)>=8f||kotlin.math.abs(d.point.y-home.y)>=13f)})
        check(a.all{d->sites.none{kotlin.math.abs(d.point.x-it.visualPoint.x)<4.2f&&kotlin.math.abs(d.point.y-it.visualPoint.y)<6.8f}})
    }
    suite("visual scatter avoids repetitive close triples without changing resource identity") {
        val h=WorldPoint(500f,500f);val sites=(14..17).flatMap{y->(14..17).flatMap{x->(0..2).map{i->WorldMapSite("${x}_${y}_$i",x*32+1+i*2,y*32+1+i*2,"wheat")}}}
        val out=layoutLegacyWorldSites(h,sites);check(out.size==sites.size)
        check(out.map{it.id to (it.x to it.y)}.toMap()==sites.map{it.id to (it.x to it.y)}.toMap())
        for((i,p) in out.withIndex())for(q in out.take(i))check(kotlin.math.abs(p.visualPoint.x-q.visualPoint.x)>=7f||kotlin.math.abs(p.visualPoint.y-q.visualPoint.y)>=10f)
    }
    suite("touch pixels and label intersections honor rendered rectangles") {
        val box=WorldSpriteRect(10f,20f,110f,220f)
        check(spritePixel(box,60f,120f,200,400)==(100 to 200));check(spritePixel(box,110f,220f,200,400)==(199 to 399))
        check(spritePixel(box,9f,30f,200,400)==null);check(spritePixel(box,Float.NaN,30f,200,400)==null)
        check(overlaps(box,WorldSpriteRect(100f,200f,130f,240f)));check(!overlaps(box,WorldSpriteRect(110f,220f,130f,240f)))
    }
    suite("atlas coordinate validation including Arabic and Persian digits") {
        for(v in listOf("0","000","999"," ٥٠٠ ","۹۹۹"))check(parseWorldCoordinate(v)!=null)
        for(v in listOf("","-1","1000","1.5","1 2","1e2","+1","abcd","0000"))check(parseWorldCoordinate(v)==null)
        check(parseWorldCoordinate("٥٠٠")==500)
    }
    val catalog=(0..31).flatMap{y->(0..31).flatMap{x->(0..2).map{i->WorldMapSite("${x}_${y}_$i",x*32+1+i*2,y*32+1+i*2,listOf("wheat","iron","gold")[i])}}}
    val home=WorldPoint(500f,500f)
    val local=catalog.filter{maxOf(abs(it.x-home.x),abs(it.y-home.y))<=64f}
    val atlas=fullPreviewAtlas(home,local,catalog)
    suite("full atlas retains 3072 canonical nodes and every approved nearby visual anchor") {
        check(atlas.sites.size==3072);check(atlas.sites.map{it.id}.toSet().size==3072)
        for(s in catalog)check(atlas.byId(s.id)?.let{it.x==s.x&&it.y==s.y&&it.resource==s.resource}==true)
        for(s in layoutLegacyWorldSites(home,local))check(atlas.byId(s.id)==s)
        check(atlas.at(997,997)?.id=="31_31_2")
    }
    suite("spatial buckets equal brute force at edges and interior and return no duplicates") {
        for(x in listOf(0f,30f,500f,960f,999f))for(y in listOf(0f,32f,500f,970f,999f)){
            val a=atlas.visible(x-45f,y-60f,x+45f,y+60f)
            val b=atlas.sites.filter{it.visualPoint.x in (x-45f)..(x+45f)&&it.visualPoint.y in (y-60f)..(y+60f)}
            check(a.toSet()==b.toSet());check(a.size==a.toSet().size)
            check(a.size<200)
        }
        check(atlas.visible(-100f,-100f,-1f,-1f).isEmpty())
        check(atlas.visible(10f,10f,0f,0f).isEmpty())
        check(atlas.visible(Float.NaN,0f,100f,100f).isEmpty())
    }
    suite("full-world positions do not overlap and remain unchanged under camera queries") {
        for(s in atlas.sites){val p=s.visualPoint;check(p.x in 0f..999f&&p.y in 0f..999f)
            check(atlas.visible(p.x-7f,p.y-10f,p.x+7f,p.y+10f).none{it.id!=s.id&&abs(it.visualPoint.x-p.x)<7f&&abs(it.visualPoint.y-p.y)<10f}){"Overlap ${s.id}"}
        }
        check(fullPreviewAtlas(home,local.reversed(),catalog.reversed()).sites==atlas.sites)
    }
    suite("remote realm navigation preserves zoom and uses real world limits") {
        val a=WorldProjection(400,800,WorldCameraPose(999f,0f,2f));val p=a.pan(-999999f,999999f,bounds)
        check(p==a.pose);val q=a.pan(999999f,-999999f,bounds);check(q==WorldCameraPose(0f,999f,2f))
        val r=atlas.visible(960f,960f,999f,999f);check(r.isNotEmpty())
    }
    suite("locating a caravan uses its current animated position and returns home at completion") {
        val h=WorldPoint(500f,500f);val target=WorldPoint(530f,520f);val t=CaravanTimeline(1000,11000,21000,31000)
        val focus=worldCaravanFocus(h,target,t,6000)
        check(focus.x>h.x&&focus.x<target.x&&focus.y>h.y&&focus.y<target.y)
        near(worldCaravanFocus(h,target,t,31000).x,h.x);near(worldCaravanFocus(h,target,t,31000).y,h.y)
        val p=WorldProjection(1200,800,WorldCameraPose(520f,510f,2.8f));val a=p.screen(h.x,h.y);val b=resourceApproach(a,p.screen(target.x,target.y),p.factor)
        val expected=caravanScenePose(a,b,p.factor,t,t.at(6000),6000).point;val world=p.world(expected.x,expected.y)
        near(world.x,focus.x);near(world.y,focus.y)
    }
    suite("ambient flocks deterministic and independent of camera order") {
        val a=desertFlocks(460f,460f,540f,540f);val b=desertFlocks(420f,420f,580f,580f)
        check(a.isNotEmpty());check(b.containsAll(a));check(a==desertFlocks(460f,460f,540f,540f));check(a.distinctBy{it.x to it.y}.size==a.size)
        check(desertFlocks(-50f,-50f,-10f,-10f).isEmpty());check(desertFlocks(Float.NaN,0f,1f,1f).isEmpty())
    }
    suite("bird flight continuous in world space and within realm") {
        val birds=desertFlocks(0f,0f,999f,999f);check(birds.isNotEmpty());check(birds.size<1296)
        for(f in birds)for(i in 0 until f.birds){
            val a=birdPose(f,i,1_800_000_000_000L);val b=birdPose(f,i,1_800_000_000_033L)
            check(a.ground.x in 0f..999f&&a.ground.y in 0f..999f);check(a.elevation>0f&&a.flap in -1f..1f)
            check(kotlin.math.hypot(a.ground.x-b.ground.x,a.ground.y-b.ground.y)<.1f)
            check(a==birdPose(f,i,1_800_000_000_000L))
        }
    }
    suite("bird animation has independent wing phases and projected ground anchors") {
        val f=desertFlocks(460f,460f,540f,540f).first();val a=birdPose(f,0,100L);val b=birdPose(f,0,270L);check(abs(a.flap-b.flap)>.05f)
        check(birdPose(f,0,100L).ground!=birdPose(f,1,100L).ground)
        for(z in listOf(.55f,1f,2.8f)){val pr=WorldProjection(400,800,WorldCameraPose(500f,500f,z));val sp=pr.screen(a.ground.x,a.ground.y);near(pr.world(sp.x,sp.y).x,a.ground.x);near(pr.world(sp.x,sp.y).y,a.ground.y)}
    }
    suite("dust follows previous cart positions only while moving") {
        val t=CaravanTimeline(1000,11000,21000,31000);val a=WorldPoint(100f,100f);val b=WorldPoint(400f,200f)
        check(caravanDust(a,b,10f,t,1000).isEmpty());check(caravanDust(a,b,10f,t,15000).isEmpty());check(caravanDust(a,b,10f,t,31000).isEmpty())
        val out=caravanDust(a,b,10f,t,6000);check(out.size==5);check(out.all{it.opacity in 0..35&&it.size>0f});check(out.zipWithNext().all{(x,y)->x.opacity>=y.opacity})
        check(caravanDust(a,b,10f,t,26000).isNotEmpty());check(caravanDust(a,b,0f,t,6000).isEmpty())
    }
    suite("glide decelerates with elapsed time and never overshoots bounds") {
        val p=WorldProjection(480,800,WorldCameraPose(500f,500f,1f));val g=requireNotNull(cameraGlide(p,1000f,-600f,1000L))
        check(g.at(1000,bounds)==p.pose);val a=g.at(1100,bounds);val b=g.at(1200,bounds);val c=g.at(1300,bounds)
        check(a.x<500f&&a.y>500f);check(abs(a.x-b.x)>abs(b.x-c.x));check(g.finished(1800));check(g.at(1800,bounds)==g.at(9000,bounds))
        check(cameraGlide(p,0f,0f,1000)==null);check(cameraGlide(p,Float.NaN,30f,1000)==null)
        val edge=WorldProjection(480,800,WorldCameraPose(0f,999f,1f));check(requireNotNull(cameraGlide(edge,10000f,-10000f,0)).at(800,bounds)==edge.pose)
    }
    suite("following a caravan eases into safe region and keeps zoom") {
        val p=WorldProjection(480,800,WorldCameraPose(500f,500f,2f));check(followCamera(p,WorldPoint(500f,500f),bounds)==p.pose)
        val target=WorldPoint(530f,520f);var pose=p.pose;val first=followCamera(p,target,bounds);check(first.x>500f&&first.x<530f&&first.zoom==2f)
        repeat(80){pose=followCamera(WorldProjection(480,800,pose),target,bounds)}
        val pt=WorldProjection(480,800,pose).screen(target.x,target.y);check(abs(pt.x-240f)<=58.5f&&abs(pt.y-400f)<=97f)
        check(followCamera(p,WorldPoint(Float.NaN,0f),bounds)==p.pose)
    }
    suite("world animation cadence slows off-screen and stops when idle") {
        check(worldFrameDelay(false,false,false,false,false,false,0)==null)
        check(worldFrameDelay(false,false,false,false,false,false,0,true)==500L)
        check(worldFrameDelay(false,false,false,true,true,false,10000)==500L)
        check(worldFrameDelay(false,false,false,true,true,true,10000)==33L)
        check(worldFrameDelay(false,false,false,true,false,true,10000)==250L)
        check(worldFrameDelay(false,false,false,true,false,true,1200)==33L)
        check(worldFrameDelay(false,true,false,true,true,false,10000)==33L)
        check(worldFrameDelay(false,false,true,false,false,false,0)==33L)
        check(worldFrameDelay(true,false,false,false,false,false,0)==33L)
    }
    suite("independent caravan timelines keep positions and phases across camera changes"){
        val home=WorldPoint(500f,500f)
        val journeys=listOf(
            WorldMapJourney(WorldPoint(520f,500f),CaravanTimeline(0,10000,20000,30000),"a"),
            WorldMapJourney(WorldPoint(480f,520f),CaravanTimeline(5000,15000,30000,45000),"b"),
            WorldMapJourney(WorldPoint(500f,480f),CaravanTimeline(10000,20000,25000,35000),"c"))
        val now=18000L
        check(journeys.map{it.timeline.at(now).phase}==listOf(CaravanPhase.GATHERING,CaravanPhase.GATHERING,CaravanPhase.OUTBOUND))
        val base=WorldProjection(720,1280,WorldCameraPose(500f,500f,1f))
        val zoom=WorldProjection(720,1280,WorldCameraPose(509f,488f,2f))
        fun position(p:WorldProjection,j:WorldMapJourney):WorldPoint{
            val h=p.screen(home.x,home.y);val target=resourceApproach(h,p.screen(j.target.x,j.target.y),p.factor)
            val q=caravanScenePose(h,target,p.factor,j.timeline,j.timeline.at(now),now).point
            return p.world(q.x,q.y)
        }
        for(j in journeys){val a=position(base,j);val b=position(zoom,j);near(a.x,b.x,.002f);near(a.y,b.y,.002f)}
        check(journeys.filter{it.timeline.at(32000L).phase!=CaravanPhase.COMPLETE}.map{it.id}==listOf("b","c"))
    }
    val landmarkPoints=landmarkAnchors(home,atlas)
    suite("eight landmark display anchors are stable and avoid world sites") {
        check(landmarkPoints.size==8){"Only ${landmarkPoints.size} anchors"}
        check(landmarkAnchors(home,WorldSiteIndex(atlas.sites.reversed()))==landmarkPoints)
        for((id,q) in landmarkPoints){
            check(q.x in 12f..987f&&q.y in 18f..987f)
            check(atlas.visible(q.x-6f,q.y-9f,q.x+6f,q.y+9f).isEmpty())
            check(landmarkPoints.none{(other,p)->other!=id&&abs(p.x-q.x)<14f&&abs(p.y-q.y)<22f})
        }
    }
    val landmarks=landmarkPoints.map{(id,point)->WorldLandmark(id,point,id,1,LandmarkStatus.OPEN,"Open")}
    suite("every landmark can be centered and hit precisely at varied screen sizes") {
        for(site in landmarks)for((w,h,d) in listOf(320 to 640,480 to 900,800 to 1280,1080 to 2400).map{Triple(it.first,it.second,if(it.first>800)3f else 1f)}){
            val projection=WorldProjection(w,h,WorldCameraPose(site.point.x,site.point.y,1.35f))
            val markers=landmarkMarkers(projection,landmarks,d);val marker=markers.first{it.landmark.id==site.id}
            near(marker.anchor.x,w/2f);near(marker.anchor.y,h/2f)
            check(landmarkHit(markers,(marker.box.left+marker.box.right)/2,(marker.box.top+marker.box.bottom)/2)?.id==site.id)
            check(landmarkHit(markers,0f,0f)==null)
        }
    }
    suite("landmark collision gives priority to active journey and keeps bounds") {
        val q=WorldPoint(500f,500f);val locked=WorldLandmark("a",q,"a",1,LandmarkStatus.LOCKED,"Locked");val active=locked.copy(id="z",status=LandmarkStatus.ACTIVE)
        val projection=WorldProjection(360,700,WorldCameraPose(500f,500f,.55f))
        val markers=landmarkMarkers(projection,listOf(locked,active),1f);check(markers.size==1&&markers.first().landmark.id=="z")
        check(landmarkMarkers(projection,listOf(active.copy(point=WorldPoint(900f,900f))),1f).isEmpty())
    }
    suite("landmark countdown does not invent a completion or negative time") {
        check(landmarkRemaining(2000L,1000L)==1000L);check(landmarkRemaining(2000L,2000L)==0L);check(landmarkRemaining(2000L,3000L)==0L)
    }
    suite("selected landmark remains visible despite a higher status neighbor") {
        val q=WorldPoint(500f,500f);val locked=WorldLandmark("locked",q,"Locked",1,LandmarkStatus.LOCKED,"Locked");val active=locked.copy(id="active",status=LandmarkStatus.ACTIVE)
        val projection=WorldProjection(360,700,WorldCameraPose(500f,500f,.55f))
        check(landmarkMarkers(projection,listOf(locked,active),1f,"locked").single().landmark.id=="locked")
        check(landmarkMarkers(projection,listOf(locked,active),1f,"missing").single().landmark.id=="active")
        check(orderedLandmarks(listOf(locked,active,active)).map{it.id}==listOf("active","locked"))
    }
    suite("due landmark awaits settlement without claiming completion") {
        val q=WorldPoint(500f,500f);val item=WorldLandmark("a",q,"A",1,LandmarkStatus.ACTIVE,"Active",2000L,"Sync")
        check(landmarkStatusText(item,1999L){it.toString()}=="1")
        check(landmarkStatusText(item,2000L){it.toString()}=="Sync")
        check(landmarkStatusText(item.copy(status=LandmarkStatus.COMPLETE,statusLabel="Complete"),2000L){it.toString()}=="Complete")
        val p=WorldProjection(360,700,WorldCameraPose(500f,500f,1f));val markers=landmarkMarkers(p,listOf(item),1f)
        check(landmarkRefreshDelay(markers,500L)==1000L);check(landmarkRefreshDelay(markers,1999L)==1L);check(landmarkRefreshDelay(markers,2000L)==null)
    }
    suite("landmark sprites preserve authored world scale and anchor on all viewports") {
        for(site in landmarks)for((w,h) in listOf(320 to 640,720 to 1280,1280 to 800,1080 to 2400))for(z in listOf(.55f,1f,1.35f,2.8f)){
            val p=WorldProjection(w,h,WorldCameraPose(site.point.x,site.point.y,z))
            val s=landmarkStructures(p,listOf(site)).single()
            near(s.box.width/p.factor,LANDMARK_WORLD_WIDTH,.002f);near(s.box.width,s.box.height,.002f)
            near((s.anchor.y-s.box.top)/s.box.height,LANDMARK_GROUND_ANCHOR,.002f)
            val center=p.world(s.anchor.x,s.anchor.y);near(center.x,site.point.x);near(center.y,site.point.y)
            check(spritePixel(s.box,s.anchor.x,s.anchor.y,512,512)==(256 to 368)||spritePixel(s.box,s.anchor.x,s.anchor.y,512,512)==(255 to 368))
        }
    }
    suite("structures are culled and depth-sorted independent of input order") {
        val p=WorldProjection(360,700,WorldCameraPose(500f,500f,1f))
        val a=landmarks.first().copy(id="a",point=WorldPoint(500f,495f));val b=a.copy(id="b",point=WorldPoint(500f,505f));val off=a.copy(id="off",point=WorldPoint(950f,950f))
        check(landmarkStructures(p,listOf(b,off,a,a)).map{it.landmark.id}==listOf("a","b"))
    }
    suite("world filter plates match drawn geometry and avoid nearby structure overlap") {
        val p=WorldProjection(360,720,WorldCameraPose(500f,500f,1.35f))
        val a=landmarks.first().copy(id="a",point=WorldPoint(500f,500f));val b=a.copy(id="b",point=WorldPoint(514f,481f),status=LandmarkStatus.ACTIVE)
        val structures=landmarkStructures(p,listOf(a,b));val full=landmarkPlates(p,structures,1f,"a",true)
        check(full.any{it.structure.landmark.id=="a"});check(full.all{it.box.left>=0f&&it.box.right<=360f&&it.box.bottom<=720f})
        for(plate in full){val box=plate.box;check(landmarkPlateHit(full,(box.left+box.right)/2,(box.top+box.bottom)/2)?.id==plate.structure.landmark.id)}
        val compact=landmarkPlates(p,structures,1f,null,false);check(compact.all{it.structure.landmark.status==LandmarkStatus.ACTIVE})
        check(landmarkPlateHit(full,0f,0f)==null)
    }
    suite("landmark progress reads timestamps without changing settlement status") {
        val a=landmarks.first().copy(status=LandmarkStatus.ACTIVE,startsAt=1000L,endsAt=5000L,awaitingLabel="Sync")
        near(landmarkProgress(a,0L)!!,0f);near(landmarkProgress(a,3000L)!!,.5f);near(landmarkProgress(a,9000L)!!,1f)
        check(landmarkStatusText(a,9000L){it.toString()}=="Sync")
        check(landmarkProgress(a.copy(startsAt=-1L),2000L)==null)
        check(landmarkProgress(a.copy(status=LandmarkStatus.OPEN),2000L)==null)
        near(landmarkProgress(a.copy(status=LandmarkStatus.COMPLETE),2000L)!!,1f)
    }
    suite("visible active structures schedule refresh; expired or distant landmarks stop animation") {
        val a=landmarks.first().copy(point=WorldPoint(500f,500f),status=LandmarkStatus.ACTIVE,startsAt=1000L,endsAt=5000L)
        val p=WorldProjection(360,700,WorldCameraPose(500f,500f,1f))
        val s=landmarkStructures(p,listOf(a));check(landmarkStructureDelay(s,1000L)==1000L);check(landmarkStructureDelay(s,4999L)==1L);check(landmarkStructureDelay(s,5000L)==null)
        check(landmarkStructureDelay(landmarkStructures(p,listOf(a.copy(point=WorldPoint(999f,999f)))),1000L)==null)
    }
    suite("local and full atlas overview round-trip to the same world positions") {
        for(home in listOf(WorldPoint(500f,500f),WorldPoint(0f,999f),WorldPoint(999f,0f)))for(local in listOf(false,true)){
            val w=atlasWindow(home,local);val p=w.normalized(home)!!;val q=w.world(p.x,p.y)
            near(q.x,home.x);near(q.y,home.y);check(w.left>=0f&&w.top>=0f&&w.left+w.span<=999f&&w.top+w.span<=999f)
        }
        val local=atlasWindow(WorldPoint(500f,500f),true);check(local.normalized(WorldPoint(1f,1f))==null)
        for(site in landmarks)check(local.normalized(site.point)!=null)
    }
    println("$count presentation suites passed.")
}
