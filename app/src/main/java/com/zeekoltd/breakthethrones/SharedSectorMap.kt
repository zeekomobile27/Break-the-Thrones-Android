package com.zeekoltd.breakthethrones

import android.content.Context
import android.os.SystemClock
import org.json.JSONObject
import org.json.JSONArray
import java.io.IOException

/** Exact, paged server coordinates. Never use preview atlas offsets or invent an unloaded castle. */
internal data class SectorRequest(val cx: Int, val cy: Int, val after: String? = null)
/** Short, anonymous, sector-local sightings; these are never command targets. */
internal class ObservedTrafficSnapshot(json:JSONObject,bounds:WorldBounds) {
    val observedAt=json.getLong("observedAtMs")
    val limited=json.getBoolean("limited")
    val degraded=json.getBoolean("degraded")
    private data class Sight(val kind:String,val point:WorldPoint,val next:WorldPoint,val until:Long)
    private val sightings:List<Sight> = run {
        require(observedAt in 0L..(Long.MAX_VALUE-15000L))
        val rows=json.getJSONArray("sightings");require(rows.length()<=24)
        fun point(v:JSONObject):WorldPoint {
            require(v.length()==2 && v.has("x") && v.has("y"))
            val x=v.getDouble("x");val y=v.getDouble("y")
            require(x.isFinite() && y.isFinite() && x in 0.0..999.0 && y in 0.0..999.0)
            require(x in (bounds.minX-.5001).toDouble()..(bounds.maxX+.5001).toDouble() &&
                y in (bounds.minY-.5001).toDouble()..(bounds.maxY+.5001).toDouble())
            return WorldPoint(x.toFloat(),y.toFloat())
        }
        (0 until rows.length()).map { i ->
            val r=rows.getJSONObject(i);require(r.length()==6 && listOf("kind","leg","point","next","atMs","untilMs").all{r.has(it)})
            val kind=r.getString("kind");require(kind in setOf("CITY","RALLY","SUPPORT") && r.getString("leg") in setOf("OUTBOUND","RETURN"))
            val at=r.getLong("atMs");val until=r.getLong("untilMs")
            require(at==observedAt && until in (at+1)..(at+15000L))
            Sight(kind,point(r.getJSONObject("point")),point(r.getJSONObject("next")),until)
        }
    }
    val size get()=sightings.size
    /** Re-anchor onto the map's monotonic server clock. Do not extend a stale observation. */
    fun marks(mapAnchor:Long):List<CityMarchMark> = sightings.filter{it.point!=it.next}.map {
        CityMarchMark(it.point,it.next,mapAnchor,mapAnchor+(it.until-observedAt),null,null,false,rally=it.kind=="RALLY",support=it.kind=="SUPPORT",observed=true)
    }
}
internal class SharedSectorSnapshot(val json: JSONObject, private val receivedAt: Long = SystemClock.elapsedRealtime()) {
    val request = SectorRequest(json.getInt("cx"), json.getInt("cy"))
    private val boundsJson = json.getJSONObject("bounds")
    val bounds = WorldBounds(boundsJson.getInt("minX").toFloat(), boundsJson.getInt("maxX").toFloat(),
        boundsJson.getInt("minY").toFloat(), boundsJson.getInt("maxY").toFloat())
    val home = json.getJSONObject("home").let { WorldPoint(it.getInt("x").toFloat(), it.getInt("y").toFloat()) }
    private fun appearance(value:JSONObject?):WorldCastleAppearance? {
        if (value==null) return null
        require(value.length()==3 && value.has("level") && value.has("skin") && value.has("hazm"))
        return WorldCastleAppearance(value.getInt("level"),value.getString("skin"),value.getInt("hazm"))
    }
    val homeAppearance=appearance(json.optJSONObject("homeAppearance"))
    private val castleAppearances:Map<Pair<Int,Int>,WorldCastleAppearance> = run {
        val values=json.optJSONArray("castleAppearances")
        val out=linkedMapOf<Pair<Int,Int>,WorldCastleAppearance>()
        if (values!=null) {
            require(values.length()<=100)
            for (i in 0 until values.length()) {
                val row=values.getJSONObject(i);require(row.length()==3)
                val point=row.getInt("x") to row.getInt("y")
                require(out.put(point,appearance(row.getJSONObject("appearance"))!!)==null)
            }
        }
        out
    }
    fun castleAppearance(x:Int,y:Int):WorldCastleAppearance?=castleAppearances[x to y]
    private fun wildlife(item:JSONObject):WildlifeMark {
        val phase=item.getString("phase")
        val deadline=if (item.isNull("nextAtMs")) null else item.getLong("nextAtMs")
        return WildlifeMark(item.getInt("x"),item.getInt("y"),item.getString("type"),item.getInt("level"),phase,deadline,item.getLong("revision"))
    }
    data class WildlifeTarget(val x:Int,val y:Int,val type:String,val level:Int,val distance:Int)
    /** Static coordinates only, never claim that a creature is currently available. */
    val wildlifeDirectory:List<WildlifeTarget> = run {
        val a=json.optJSONArray("wildlifeDirectory")
        require(a!=null || !json.has("wildlifeDirectory"))
        if(a==null)emptyList() else {
            require(a.length()<=25)
            val targets=(0 until a.length()).map{i->
                val v=a.getJSONObject(i)
                require(v.length()==5)
                fun integer(k:String):Int {
                    val value=v.get(k);require(value is Number)
                    val d=value.toDouble();require(d.isFinite() && d==value.toInt().toDouble())
                    return value.toInt()
                }
                val x=integer("x");val y=integer("y");val level=integer("level");val distance=integer("distance")
                val type=v.getString("type")
                require(x in 0..999 && y in 0..999 && distance in 0..64)
                require(type==when(level){1->"WOLF";2->"BOAR";3->"BEAR";else->""})
                require(distance==maxOf(kotlin.math.abs(home.x.toInt()-x),kotlin.math.abs(home.y.toInt()-y)))
                WildlifeTarget(x,y,type,level,distance)
            }
            require(targets.map{it.x to it.y}.distinct().size==targets.size)
            require(targets==targets.sortedWith(compareBy<WildlifeTarget>{it.distance}.thenBy{it.y}.thenBy{it.x}))
            targets
        }
    }
    val fieldMissions:List<WorldFieldMission> = run {
        val a=json.optJSONArray("fieldMissions")
        require(a!=null || !json.has("fieldMissions"))
        if(a==null)emptyList() else {
            require(a.length()<=3)
            fun point(v:JSONObject):WorldPoint {
                require(v.length()==2 && v.has("x") && v.has("y"))
                val x=v.getDouble("x");val y=v.getDouble("y")
                require(x in 0.0..999.0 && y in 0.0..999.0 && x==x.toInt().toDouble() && y==y.toInt().toDouble())
                return WorldPoint(x.toFloat(),y.toFloat())
            }
            (0 until a.length()).map { i->
                val v=a.getJSONObject(i)
                require(v.length()==12+(if(v.has("motion"))1 else 0)+(if(v.has("ranks"))1 else 0) && v.has("arrivesAtMs") && v.has("returnAtMs"))
                fun integer(key:String,o:JSONObject=v):Long{
                    val raw=o.get(key);require(raw is Number)
                    val n=raw.toDouble();require(n in 0.0..9_007_199_254_740_991.0 && n==raw.toLong().toDouble())
                    return raw.toLong()
                }
                fun optionalTime(key:String)=if(v.isNull(key))null else integer(key)
                val slot=integer("slot");require(slot in 1L..3L)
                val motion=if(v.has("motion")){
                    val m=v.getJSONObject("motion");require(m.length()==5)
                    fun ppm(key:String)=integer(key,m).also{require(it<=1000000L)}.toInt()
                    FieldMotion(integer("outboundAnchorMs",m),ppm("outboundProgressPpm"),integer("returnAnchorMs",m),ppm("returnProgressPpm"),ppm("turnPpm")).also{
                        val now=json.getLong("serverTimeMs")
                        require(it.outboundAnchorMs<=now && (it.returnAnchorMs==integer("workEndsAtMs") || it.returnAnchorMs<=now))
                    }
                }else null
                val ranks=if(v.has("ranks")){
                    val counts=v.getJSONObject("ranks")
                    require(counts.length()==4)
                    ArmyRanks.fromUnits(ArmyRanks.types.associateWith{integer(it,counts)})
                }else null
                WorldFieldMission(v.getString("id"),FieldMissionKind.valueOf(v.getString("kind")),point(v.getJSONObject("from")),
                    point(v.getJSONObject("target")),slot.toInt(),integer("unitCount"),v.getString("troopKind"),
                    integer("startsAtMs"),optionalTime("arrivesAtMs"),integer("workEndsAtMs"),optionalTime("returnAtMs"),integer("visibleUntilMs"),motion,ranks)
            }.also { missions->
                require(missions.all{it.from==home && it.startsAtMs<=json.getLong("serverTimeMs")})
                require(missions.map{it.id}.distinct().size==missions.size && missions.map{it.kind}.distinct().size==missions.size && missions.map{it.slot}.distinct().size==missions.size)
            }
        }
    }
    val traffic=json.optJSONObject("traffic")?.let{ObservedTrafficSnapshot(it,bounds)}
    val revision = json.getLong("playerRevision")
    fun now(): Long = json.getLong("serverTimeMs") + (SystemClock.elapsedRealtime() - receivedAt).coerceAtLeast(0L)
    fun objects(key: String): List<JSONObject> {
        val a = json.getJSONArray(key)
        return (0 until a.length()).map { a.getJSONObject(it) }
    }
    init {
        val realm = json.getString("realm")
        require(Regex("demo-realm-[1-9][0-9]?").matches(realm) && realm.substringAfterLast("-").toInt() in 1..32)
        require(json.getJSONObject("home").getString("realm") == json.getString("realm"))
        require(request.cx in 0..31 && request.cy in 0..31 && home.x in 0f..999f && home.y in 0f..999f)
        require(bounds.minX == request.cx * 32f && bounds.minY == request.cy * 32f)
        require(bounds.maxX == minOf(999f, bounds.minX + 31f) && bounds.maxY == minOf(999f, bounds.minY + 31f))
        require(objects("castles").size <= 100 && objects("nodes").size <= 3 && objects("active").size <= 3)
        require(objects("territory").size <= 1024 && objects("creatures").size <= 1)
        val castlePoints=objects("castles").map { it.getInt("x") to it.getInt("y") }.toSet()
        require(castleAppearances.keys.all { it in castlePoints })
        require(traffic==null || traffic.observedAt==json.getLong("serverTimeMs"))
        objects("creatures").forEach { wildlife(it) }
        val plots=objects("territory").associateBy{it.getInt("x") to it.getInt("y")}
        val disputes=objects("contests")
        require(disputes.size <= plots.size)
        require(disputes.map{it.getInt("x") to it.getInt("y")}.distinct().size == disputes.size)
        for(d in disputes){
            val plot=plots[d.getInt("x") to d.getInt("y")]
            require(plot!=null && plot.getString("tag")==d.getString("holder") && plot.getInt("flagLevel")==0)
        }
        val points = (objects("castles") + objects("nodes") + objects("territory") + objects("creatures")).map { it.getInt("x") to it.getInt("y") }
        require(points.toSet().size == points.size && points.all { it.first.toFloat() in bounds.minX..bounds.maxX && it.second.toFloat() in bounds.minY..bounds.maxY })
    }
    fun updatedTraffic(value:JSONObject):ObservedTrafficSnapshot {
        require(value.getString("realm")==json.getString("realm") && value.getInt("cx")==request.cx && value.getInt("cy")==request.cy)
        require(value.getLong("playerRevision")==revision)
        return ObservedTrafficSnapshot(value,bounds)
    }
    fun journeys(): List<WorldMapJourney> = objects("active").map {
        val arrival = it.getLong("arrivesAtMs")
        WorldMapJourney(WorldPoint(it.getInt("x").toFloat(), it.getInt("y").toFloat()),
            CaravanTimeline(it.getLong("startsAtMs"), arrival, it.optLong("gatherEndsAtMs", arrival + 60_000L), it.getLong("endsAtMs")), it.getString("id"))
    }
    /** Only the moving player's own corps data may describe the army; an incoming defender
     * record contains the local garrison, not the rival's private troop composition. */
    private fun composition(duty:JSONObject):ArmyRanks? {
        val units=duty.optJSONObject("units") ?: return null
        return ArmyRanks.fromUnits(units.keys().asSequence().associateWith{units.getLong(it)}).takeIf{it.total>0L}
    }
    fun visualSites():List<WorldMapSite> = objects("nodes").map {
            WorldMapSite(it.getString("id"), it.getInt("x"), it.getInt("y"), it.getString("resource"))
        } + objects("castles").mapNotNull {
            val x=it.getInt("x"); val y=it.getInt("y")
            if (x.toFloat()==home.x && y.toFloat()==home.y) null else WorldMapSite("castle:${x}_${y}",x,y,"castle",appearance=castleAppearance(x,y))
        }
    fun visualTerritory():List<TerritoryMark> {
        val contested=objects("contests").map{it.getInt("x") to it.getInt("y")}.toSet()
        return objects("territory").map{TerritoryMark(it.getInt("x"),it.getInt("y"),it.getString("tag"),it.getInt("flagLevel"),it.optInt("development",0),(it.getInt("x") to it.getInt("y")) in contested)}
    }
    fun visualWildlife():List<WildlifeMark> = objects("creatures").map{wildlife(it)}
    fun map(context: Context, labels: Map<String,String>, onHome: () -> Unit, onGround: (Int,Int) -> Unit, onPick: (String) -> Unit): WorldSceneView {
        return WorldSceneView(context, home, visualSites(), journeys(), ::now, labels, onHome,
            { ids -> ids.firstOrNull()?.let(onPick) }, sharedSector=bounds,homeAppearance=homeAppearance,continuous=BuildConfig.BTT_LIVE_SERVER).apply {
                bindConfirmed(this)
                onGroundClick(onGround)
            }
    }
    internal fun bindConfirmed(map:WorldSceneView) {
        with(map) {
                updateConfirmedJourneys(journeys(), this@SharedSectorSnapshot::now)
                setAmbientEnabled(false)
                val war=json.optJSONObject("cityWar")
                val list=war?.optJSONArray("activeMarches")
                val marches=if (list!=null) (0 until list.length().coerceAtMost(4)).mapNotNull{list.optJSONObject(it)} else listOfNotNull(war?.optJSONObject("active"))
                val cityMarks=marches.map { active ->
                    val from=active.getJSONObject("from");val to=active.getJSONObject("to")
                    val returnEnd=if (active.isNull("returnAtMs")) null else active.getLong("returnAtMs")
                    val reports=war?.optJSONArray("reports")
                    val returnStart=if (returnEnd==null) null else (0 until (reports?.length() ?: 0)).mapNotNull{reports?.optJSONObject(it)}.lastOrNull{it.optString("id")==active.getString("id")}?.optLong("atMs") ?: active.getLong("arriveAtMs")
                    val movement=active.optJSONObject("movement")
                    val details=if(active.getString("role")=="ATTACKER")composition(active) else null
                    CityMarchMark(WorldPoint(from.getInt("x").toFloat(),from.getInt("y").toFloat()),WorldPoint(to.getInt("x").toFloat(),to.getInt("y").toFloat()),active.getLong("departAtMs"),active.getLong("arriveAtMs"),returnStart,returnEnd,active.getString("role")=="DEFENDER",active.optInt("slot"),movement?.optLong("atMs"),movement?.optInt("progressPpm"),unitCount=details?.total,troopKind=details?.kind,ranks=details)
                }
                val rally=json.optJSONObject("rally")?.optJSONObject("active")
                val rallyMark=if (rally!=null && rally.optString("role")=="MEMBER" && !rally.isNull("departAtMs") && !rally.isNull("arriveAtMs")) {
                    val from=rally.getJSONObject("home");val to=rally.getJSONObject("target")
                    val arrival=rally.getLong("arriveAtMs")
                    val returnEnd=if (rally.isNull("returnAtMs")) null else rally.getLong("returnAtMs")
                    val movement=rally.optJSONObject("movement")
                    val details=composition(rally)
                    CityMarchMark(WorldPoint(from.getInt("x").toFloat(),from.getInt("y").toFloat()),WorldPoint(to.getInt("x").toFloat(),to.getInt("y").toFloat()),rally.getLong("departAtMs"),arrival,rally.optLong("returnStartedAtMs",arrival).takeIf{ returnEnd!=null },returnEnd,false,rally.optInt("slot"),movement?.optLong("atMs"),movement?.optInt("progressPpm"),true,unitCount=details?.total,troopKind=details?.kind,ranks=details)
                } else null
                val support=json.optJSONObject("reinforcements")?.optJSONObject("active")
                val supportMark=if (support!=null) {
                    val from=support.getJSONObject("from");val to=support.getJSONObject("to")
                    val arrival=support.getLong("arriveAtMs")
                    val back=if (support.isNull("returnAtMs")) null else support.getLong("returnAtMs")
                    val movement=support.optJSONObject("movement")
                    val details=composition(support)
                    CityMarchMark(WorldPoint(from.getInt("x").toFloat(),from.getInt("y").toFloat()),WorldPoint(to.getInt("x").toFloat(),to.getInt("y").toFloat()),support.getLong("departAtMs"),arrival,support.optLong("returnStartedAtMs",arrival).takeIf{back!=null},back,false,support.optInt("slot"),movement?.optLong("atMs"),movement?.optInt("progressPpm"),support=true,stationed=support.optString("phase")=="STATIONED",unitCount=details?.total,troopKind=details?.kind,ranks=details)
                } else null
                setCityMarches(cityMarks+listOfNotNull(rallyMark,supportMark))
                setFieldMissions(fieldMissions)
                setObservedMarches(traffic?.let{it.marks(it.observedAt)} ?: emptyList())

                setTerritory(visualTerritory(),visualWildlife())
            }
    }
}


/** Render-only projection. No revision, quote, inventory or balance here can be used as an action. */
internal data class WorldDisplayPage(
    val key:WorldSectorKey,val bounds:WorldBounds,val sites:List<WorldMapSite>,
    val territory:List<TerritoryMark>,val wildlife:List<WildlifeMark>,val more:Boolean
) {
    fun visualSites()=sites
    fun visualTerritory()=territory
    fun visualWildlife()=wildlife
}
internal fun SharedSectorSnapshot.displayPage()=WorldDisplayPage(
    WorldSectorKey(request.cx,request.cy),bounds,visualSites(),visualTerritory(),visualWildlife(),!json.isNull("nextCursor")
)
internal fun SharedSectorSnapshot.displayScope()=WorldDisplayScope(json.getString("realm"),home,revision)

internal sealed interface WorldDisplayResult {
    data class Pages(val pages:List<WorldDisplayPage>,val balance:Map<String,Long>,
                     val traffic:Map<WorldSectorKey,ObservedTrafficSnapshot> = emptyMap()):WorldDisplayResult
    data class Traffic(val key:WorldSectorKey,val sightings:ObservedTrafficSnapshot):WorldDisplayResult
    data class TrafficBatch(val sightings:Map<WorldSectorKey,ObservedTrafficSnapshot>):WorldDisplayResult
    data object Reconcile:WorldDisplayResult
}

/** Dedicated single-thread read lane; only these two read-only methods and the legacy
 * read fallback can be called. It never accesses the mutation gateway or its journal. */
internal class WorldDisplayReader(private val context:Context) {
    private var trafficBatchUnavailable=false
    private var compactUnavailable=false // Only the private read executor accesses this.
    private fun transport(uid:String):LiveCallableTransport =
        LiveCallableTransport(context).also{require(it.uid==uid);it.open()}

    fun pages(uid:String,scope:WorldDisplayScope,keys:List<WorldSectorKey>):WorldDisplayResult {
        require(keys.size in 1..3 && keys.distinct()==keys)
        val transport=transport(uid)
        if(!compactUnavailable){
            try{
                val query=JSONArray()
                keys.forEach{query.put(JSONObject().put("cx",it.cx).put("cy",it.cy))}
                val raw=transport.call("getViewportSectors",JSONObject().put("sectors",query))
                val actual=parseScope(raw)
                if(actual!=scope)return WorldDisplayResult.Reconcile
                require(raw.getLong("serverTimeMs")>0)
                val rows=raw.getJSONArray("sectors");require(rows.length()==keys.size)
                val pages=(0 until rows.length()).map{parsePage(rows.getJSONObject(it),actual.home)}
                require(acceptWorldDisplay(scope,actual,keys,pages.map{it.key}))
                return WorldDisplayResult.Pages(pages,parseBalance(raw.getJSONObject("balance")))
            }catch(e:Exception){
                if(e is StrategyApiError && e.message=="SYNC_REQUIRED")return WorldDisplayResult.Reconcile
                // An older deployed server remains usable; never bypass denial or a malformed response.
                if(e is StrategyApiError && e.status=="NOT_FOUND" || e is IOException && e.message=="LIVE_HTTP_404")
                    compactUnavailable=true
                else throw e
            }
        }
        // At most one legacy sector per request; the remaining sectors are retried by the scheduler.
        val key=keys.first()
        val page=try{SharedSectorSnapshot(transport.call("getSector",JSONObject().put("cx",key.cx).put("cy",key.cy).put("after",JSONObject.NULL)))}
        catch(e:StrategyApiError){if(e.message=="SYNC_REQUIRED")return WorldDisplayResult.Reconcile else throw e}
        if(page.displayScope()!=scope)return WorldDisplayResult.Reconcile
        require(page.request.cx==key.cx&&page.request.cy==key.cy)
        return WorldDisplayResult.Pages(listOf(page.displayPage()),parseBalance(page.json.getJSONObject("balance")),
            page.traffic?.let{mapOf(key to it)} ?: emptyMap())
    }
    fun traffic(uid:String,scope:WorldDisplayScope,page:WorldDisplayPage):WorldDisplayResult {
        val key=page.key
        val raw=try{transport(uid).call("getSectorTraffic",JSONObject().put("cx",key.cx).put("cy",key.cy))}
        catch(e:StrategyApiError){if(e.message=="SYNC_REQUIRED")return WorldDisplayResult.Reconcile else throw e}
        require(raw.getInt("cx")==key.cx&&raw.getInt("cy")==key.cy)
        if(raw.getString("realm")!=scope.realm||raw.getLong("playerRevision")!=scope.revision)return WorldDisplayResult.Reconcile
        return WorldDisplayResult.Traffic(key,ObservedTrafficSnapshot(raw,page.bounds))
    }
    fun trafficBatch(uid:String,scope:WorldDisplayScope,pages:List<WorldDisplayPage>):WorldDisplayResult {
        require(pages.size in 1..3&&pages.map{it.key}.distinct().size==pages.size)
        if(pages.size==1||trafficBatchUnavailable)return traffic(uid,scope,pages.first())
        val keys=JSONArray()
        pages.forEach{keys.put(JSONObject().put("cx",it.key.cx).put("cy",it.key.cy))}
        val raw=try{transport(uid).call("getViewportTraffic",JSONObject().put("sectors",keys))}
        catch(e:Exception){
            if(e is StrategyApiError&&e.message=="SYNC_REQUIRED")return WorldDisplayResult.Reconcile
            if(e is StrategyApiError&&e.status=="NOT_FOUND"||e is IOException&&e.message=="LIVE_HTTP_404"){
                trafficBatchUnavailable=true;return traffic(uid,scope,pages.first())
            }
            throw e
        }
        if(raw.getString("realm")!=scope.realm||raw.getLong("playerRevision")!=scope.revision)return WorldDisplayResult.Reconcile
        val rows=raw.getJSONArray("sectors");require(rows.length()==pages.size)
        val sightings=pages.mapIndexed{i,page->
            val r=rows.getJSONObject(i)
            require(r.getInt("cx")==page.key.cx&&r.getInt("cy")==page.key.cy)
            page.key to ObservedTrafficSnapshot(r,page.bounds)
        }.toMap()
        return WorldDisplayResult.TrafficBatch(sightings)
    }
    private fun integer(o:JSONObject,key:String,min:Int,max:Int):Int{
        val n=o.get(key);require(n is Number)
        val v=n.toInt();require(v in min..max&&n.toDouble()==v.toDouble());return v
    }
    private fun parseScope(raw:JSONObject):WorldDisplayScope{
        val home=raw.getJSONObject("home");require(home.length()==2)
        return WorldDisplayScope(raw.getString("realm"),WorldPoint(integer(home,"x",0,999).toFloat(),
            integer(home,"y",0,999).toFloat()),raw.getLong("playerRevision"))
    }
    private fun parseBalance(b:JSONObject):Map<String,Long> {
        require(b.length()==3)
        return listOf("wheat","iron","gold").associateWith{k->
            val value=b.get(k);require(value is Number)
            val v=value.toLong();require(v>=0L&&v.toDouble()==value.toDouble());v
        }
    }
    private fun parsePage(raw:JSONObject,home:WorldPoint):WorldDisplayPage{
        require(raw.length()==8)
        val cx=integer(raw,"cx",0,31);val cy=integer(raw,"cy",0,31)
        val minX=cx*32;val minY=cy*32;val maxX=minOf(999,minX+31);val maxY=minOf(999,minY+31)
        val b=raw.getJSONObject("bounds");require(b.length()==4&&b.getInt("minX")==minX&&b.getInt("minY")==minY&&b.getInt("maxX")==maxX&&b.getInt("maxY")==maxY)
        val bounds=WorldBounds(minX.toFloat(),maxX.toFloat(),minY.toFloat(),maxY.toFloat())
        val occupied=mutableSetOf<Pair<Int,Int>>()
        fun point(o:JSONObject):Pair<Int,Int>{
            val p=integer(o,"x",minX,maxX) to integer(o,"y",minY,maxY)
            require(occupied.add(p));return p
        }
        fun <T> rows(key:String,limit:Int,read:(JSONObject)->T):List<T>{
            val a=raw.getJSONArray(key);require(a.length()<=limit)
            return (0 until a.length()).map{read(a.getJSONObject(it))}
        }
        val castles=rows("castles",100){r->
            require(r.length()==4&&r.getString("kind")=="CASTLE")
            val (x,y)=point(r)
            val a=if(r.isNull("appearance"))null else r.getJSONObject("appearance").let{
                require(it.length()==3);WorldCastleAppearance(integer(it,"level",1,30),it.getString("skin"),integer(it,"hazm",0,10))
            }
            WorldMapSite("castle:${x}_${y}",x,y,"castle",appearance=a)
        }.filter{it.x.toFloat()!=home.x||it.y.toFloat()!=home.y}
        val sites=rows("nodes",3){r->
            require(r.length()==4);val (x,y)=point(r);val id=r.getString("id");val resource=r.getString("resource")
            require(id.matches(Regex("${cx}_${cy}_[0-2]"))&&resource in setOf("wheat","iron","gold"))
            WorldMapSite(id,x,y,resource)
        }
        val plots=rows("territory",1024){r->
            require(r.length()==6);val (x,y)=point(r);val tag=r.getString("tag")
            require(tag.matches(Regex("[A-Z][A-Z0-9]{2,7}")))
            TerritoryMark(x,y,tag,integer(r,"flagLevel",0,3),integer(r,"development",0,3),r.getBoolean("contested"))
        }
        val creatures=rows("creatures",1){r->
            require(r.length()==7);val (x,y)=point(r);val level=integer(r,"level",1,3)
            val type=r.getString("type");require(type==when(level){1->"WOLF";2->"BOAR";else->"BEAR"})
            val phase=r.getString("phase");require(phase in setOf("AVAILABLE","ENGAGED","RESPAWNING"))
            val next=if(r.isNull("nextAtMs"))null else r.getLong("nextAtMs").also{require(it>=0L)}
            val rev=r.getLong("revision");require(rev>=0L)
            WildlifeMark(x,y,type,level,phase,next,rev)
        }
        return WorldDisplayPage(WorldSectorKey(cx,cy),bounds,sites+castles,plots,creatures,raw.getBoolean("more"))
    }
}
