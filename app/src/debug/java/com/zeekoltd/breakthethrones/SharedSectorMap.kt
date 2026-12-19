package com.zeekoltd.breakthethrones

import android.content.Context
import android.os.SystemClock
import org.json.JSONObject

/** Exact, paged server coordinates. Never use preview atlas offsets or invent an unloaded castle. */
internal data class SectorRequest(val cx: Int, val cy: Int, val after: String? = null)
internal class SharedSectorSnapshot(val json: JSONObject, private val receivedAt: Long = SystemClock.elapsedRealtime()) {
    val request = SectorRequest(json.getInt("cx"), json.getInt("cy"))
    private val boundsJson = json.getJSONObject("bounds")
    val bounds = WorldBounds(boundsJson.getInt("minX").toFloat(), boundsJson.getInt("maxX").toFloat(),
        boundsJson.getInt("minY").toFloat(), boundsJson.getInt("maxY").toFloat())
    val home = json.getJSONObject("home").let { WorldPoint(it.getInt("x").toFloat(), it.getInt("y").toFloat()) }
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
    fun journeys(): List<WorldMapJourney> = objects("active").map {
        val arrival = it.getLong("arrivesAtMs")
        WorldMapJourney(WorldPoint(it.getInt("x").toFloat(), it.getInt("y").toFloat()),
            CaravanTimeline(it.getLong("startsAtMs"), arrival, it.optLong("gatherEndsAtMs", arrival + 60_000L), it.getLong("endsAtMs")), it.getString("id"))
    }
    fun map(context: Context, labels: Map<String,String>, onHome: () -> Unit, onGround: (Int,Int) -> Unit, onPick: (String) -> Unit): WorldSceneView {
        val contested=objects("contests").map{it.getInt("x") to it.getInt("y")}.toSet()
        val sites = objects("nodes").map {
            WorldMapSite(it.getString("id"), it.getInt("x"), it.getInt("y"), it.getString("resource"))
        } + objects("castles").mapNotNull {
            val x=it.getInt("x"); val y=it.getInt("y")
            if (x.toFloat()==home.x && y.toFloat()==home.y) null else WorldMapSite("castle:${x}_${y}",x,y,"castle")
        }
        return WorldSceneView(context, home, sites, journeys(), ::now, labels, onHome,
            { ids -> ids.firstOrNull()?.let(onPick) }, sharedSector=bounds).apply {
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
                    CityMarchMark(WorldPoint(from.getInt("x").toFloat(),from.getInt("y").toFloat()),WorldPoint(to.getInt("x").toFloat(),to.getInt("y").toFloat()),active.getLong("departAtMs"),active.getLong("arriveAtMs"),returnStart,returnEnd,active.getString("role")=="DEFENDER",active.optInt("slot"),movement?.optLong("atMs"),movement?.optInt("progressPpm"))
                }
                val rally=json.optJSONObject("rally")?.optJSONObject("active")
                val rallyMark=if (rally!=null && rally.optString("role")=="MEMBER" && !rally.isNull("departAtMs") && !rally.isNull("arriveAtMs")) {
                    val from=rally.getJSONObject("home");val to=rally.getJSONObject("target")
                    val arrival=rally.getLong("arriveAtMs")
                    val returnEnd=if (rally.isNull("returnAtMs")) null else rally.getLong("returnAtMs")
                    val movement=rally.optJSONObject("movement")
                    CityMarchMark(WorldPoint(from.getInt("x").toFloat(),from.getInt("y").toFloat()),WorldPoint(to.getInt("x").toFloat(),to.getInt("y").toFloat()),rally.getLong("departAtMs"),arrival,rally.optLong("returnStartedAtMs",arrival).takeIf{ returnEnd!=null },returnEnd,false,rally.optInt("slot"),movement?.optLong("atMs"),movement?.optInt("progressPpm"),true)
                } else null
                val support=json.optJSONObject("reinforcements")?.optJSONObject("active")
                val supportMark=if (support!=null) {
                    val from=support.getJSONObject("from");val to=support.getJSONObject("to")
                    val arrival=support.getLong("arriveAtMs")
                    val back=if (support.isNull("returnAtMs")) null else support.getLong("returnAtMs")
                    val movement=support.optJSONObject("movement")
                    CityMarchMark(WorldPoint(from.getInt("x").toFloat(),from.getInt("y").toFloat()),WorldPoint(to.getInt("x").toFloat(),to.getInt("y").toFloat()),support.getLong("departAtMs"),arrival,support.optLong("returnStartedAtMs",arrival).takeIf{back!=null},back,false,support.optInt("slot"),movement?.optLong("atMs"),movement?.optInt("progressPpm"),support=true)
                } else null
                setCityMarches(cityMarks+listOfNotNull(rallyMark,supportMark))

                onGroundClick(onGround)
                setTerritory(objects("territory").map{TerritoryMark(it.getInt("x"),it.getInt("y"),it.getString("tag"),it.getInt("flagLevel"),it.optInt("development",0),(it.getInt("x") to it.getInt("y")) in contested)},
                    objects("creatures").map{WildlifeMark(it.getInt("x"),it.getInt("y"),it.getString("type"),it.getInt("level"),it.getString("phase"))})
            }
    }
}
