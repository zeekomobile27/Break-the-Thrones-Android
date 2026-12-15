package com.zeekoltd.breakthethrones

import android.content.Context
import org.json.JSONObject

/** Local read-only directory. The canonical engine still decides whether a site can be used. */
internal object OfflineWorldAtlas {
    fun read(context:Context):List<WorldMapSite> {
        check(BuildConfig.BTT_OFFLINE_PREVIEW)
        val data=JSONObject(context.assets.open("btt/world-atlas.json").bufferedReader().use{it.readText()})
        check(data.getInt("version")==1&&data.getString("realm")=="demo-realm-1"&&data.getInt("size")==1000&&data.getInt("chunkSize")==32)
        val sectors=data.getJSONArray("sectors");check(sectors.length()==1024)
        val result=ArrayList<WorldMapSite>(3072);val seen=HashSet<String>();val coordinates=HashSet<Pair<Int,Int>>()
        for(i in 0 until sectors.length()){
            val sector=sectors.getJSONObject(i);val cx=sector.getInt("cx");val cy=sector.getInt("cy")
            check(cx==i%32&&cy==i/32)
            val nodes=sector.getJSONArray("nodes")
            for(j in 0 until nodes.length()){
                val n=nodes.getJSONObject(j);val x=n.getInt("x");val y=n.getInt("y");val id=n.getString("id");val type=n.getString("resource")
                check(x in 0..999&&y in 0..999&&x/32==cx&&y/32==cy&&id=="${cx}_${cy}_$j"&&type in setOf("wheat","iron","gold"))
                check(seen.add(id)&&coordinates.add(x to y));result.add(WorldMapSite(id,x,y,type))
            }
        }
        check(result.size==3072);return result
    }
    fun nearby(nodes:List<JSONObject>):List<WorldMapSite> = nodes.mapNotNull{n->
        val id=n.optString("id");val x=n.optInt("x",-1);val y=n.optInt("y",-1);val type=n.optString("resource")
        if(id.isNotBlank()&&x in 0..999&&y in 0..999&&type in setOf("wheat","iron","gold")) WorldMapSite(id,x,y,type) else null
    }.distinctBy{it.id}
}
