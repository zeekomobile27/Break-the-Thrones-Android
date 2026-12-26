package com.zeekoltd.breakthethrones

import android.content.Context
import android.os.SystemClock
import org.json.JSONObject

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

                onGroundClick(onGround)
                setTerritory(visualTerritory(),visualWildlife())
            }
    }
}
