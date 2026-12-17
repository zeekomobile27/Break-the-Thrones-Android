package com.zeekoltd.breakthethrones

import android.content.Context
import org.json.JSONObject

/** Local read-only directory. The canonical engine still decides whether a site can be used. */
internal object OfflineWorldAtlas {
    fun read(context:Context):List<WorldMapSite> {
        check(BuildConfig.BTT_OFFLINE_PREVIEW)
        val data=JSONObject(context.assets.open("btt/world-atlas.json").bufferedReader().use{it.readText()})
        check(data.getInt("version")==2&&data.getString("realm")=="demo-realm-1"&&data.getInt("size")==1000&&data.getInt("chunkSize")==32)
        val sectors=data.getJSONArray("sectors");check(sectors.length()==1024)
        val result=ArrayList<WorldMapSite>(1242);val seen=HashSet<String>();val coordinates=HashSet<Pair<Int,Int>>()
        for(i in 0 until sectors.length()){
            val sector=sectors.getJSONObject(i);val cx=sector.getInt("cx");val cy=sector.getInt("cy")
            check(cx==i%32&&cy==i/32)
            val nodes=sector.getJSONArray("nodes")
            for(j in 0 until nodes.length()){
                val n=nodes.getJSONObject(j);val x=n.getInt("x");val y=n.getInt("y");val id=n.getString("id");val type=n.getString("resource")
                val idx=when(type){"wheat"->0;"iron"->1;"gold"->2;else->-1}
                check(idx>=0&&x==cx*32+1+2*idx&&y==cy*32+1+2*idx&&x in 0..999&&y in 0..999&&id=="${cx}_${cy}_$idx")
                check(seen.add(id)&&coordinates.add(x to y));result.add(WorldMapSite(id,x,y,type))
            }
        }
        check(result.size==1242);return result
    }
    fun nearby(nodes:List<JSONObject>):List<WorldMapSite> = nodes.mapNotNull{n->
        val id=n.optString("id");val x=n.optInt("x",-1);val y=n.optInt("y",-1);val type=n.optString("resource")
        if(id.isNotBlank()&&x in 0..999&&y in 0..999&&type in setOf("wheat","iron","gold")) WorldMapSite(id,x,y,type) else null
    }.distinctBy{it.id}
}
