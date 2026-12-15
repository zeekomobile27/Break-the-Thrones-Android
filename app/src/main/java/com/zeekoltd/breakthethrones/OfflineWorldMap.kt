package com.zeekoltd.breakthethrones

import android.content.Context
import org.json.JSONObject

/** Adapter only: production can supply WorldMapSite/WorldMapJourney without a WebView or JSON. */
internal class OfflineWorldMap(
    context: Context, home: JSONObject, nodes: List<JSONObject>, expeditions: List<JSONObject>,
    clock: () -> Long = { System.currentTimeMillis() }, resourceNames:Map<String,String> = emptyMap(),
    onHome:()->Unit = {}, atlas:WorldSiteIndex?=null, onSites: (List<String>) -> Unit = {}
) : WorldSceneView(context,
    WorldPoint(home.optInt("x",500).coerceIn(0,999).toFloat(), home.optInt("y",500).coerceIn(0,999).toFloat()),
    atlas?.sites ?: layoutLegacyWorldSites(WorldPoint(home.optInt("x",500).coerceIn(0,999).toFloat(),home.optInt("y",500).coerceIn(0,999).toFloat()),nodes.mapNotNull { n ->
        val id=n.optString("id"); val x=n.optInt("x",-1); val y=n.optInt("y",-1);val resource=n.optString("resource")
        if(id.isNotBlank() && x in 0..999 && y in 0..999 && resource in setOf("wheat","iron","gold")) WorldMapSite(id,x,y,resource) else null
    }.distinctBy { it.id }),
    expeditions.mapNotNull { e ->
        val x=e.optInt("x",-1);val y=e.optInt("y",-1)
        if(x in 0..999 && y in 0..999) WorldMapJourney(WorldPoint(x.toFloat(),y.toFloat()),CaravanTimeline(e.optLong("startsAtMs"),e.optLong("arrivesAtMs"),e.optLong("gatherEndsAtMs",e.optLong("arrivesAtMs")+60000L),e.optLong("endsAtMs")),e.optString("id")) else null
    }, clock, resourceNames, onHome, onSites, atlas!=null, atlas)
