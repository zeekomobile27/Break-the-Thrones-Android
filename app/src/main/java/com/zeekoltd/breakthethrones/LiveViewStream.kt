package com.zeekoltd.breakthethrones

import android.content.Context
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FieldPath
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.MetadataChanges
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.DocumentChange
import com.google.firebase.firestore.Query
import android.os.Handler
import android.os.Looper

/** Server-origin snapshots only. These values are display notifications, never command
 * authorization, receipts, private player state or locally awarded balances. Lifecycle
 * calls and callbacks are on the main thread; removing a listener also fences late replies. */
internal data class LiveViewPulse(val event:String,val revision:Long?,val activeUntilMs:Long?,val mailChanged:Boolean,val profileChanged:Boolean)
internal class LiveViewStream(context:Context) {
    private val app=context.applicationContext
    private val db by lazy{FirebaseFirestore.getInstance()}
    private var generation=0L
    private var sectorGeneration=0L
    private var realmGeneration=0L
    private val main=Handler(Looper.getMainLooper())
    private var uid:String?=null
    private var realm:String?=null
    private var owner:ListenerRegistration?=null
    private var global:ListenerRegistration?=null
    private val kingdom=mutableListOf<ListenerRegistration>()
    private val sectors=mutableListOf<ListenerRegistration>()
    private var subscribed=emptyList<WorldSectorKey>()
    private val seen=mutableMapOf<String,String>()
    private fun valid(g:Long)=BuildConfig.BTT_LIVE_SERVER&&generation==g&&uid!=null&&
        runCatching{LiveSession.auth(app).currentUser?.uid==uid}.getOrDefault(false)
    private fun validRealm(r:String)=Regex("demo-realm-(?:[1-9]|[12][0-9]|3[0-2])").matches(r)
    private fun pulse(d:DocumentSnapshot):LiveViewPulse? {
        if(!d.exists())return null
        val data=d.data?:return null
        require(data.keys==setOf("version","event","atMs","revision","activeUntilMs","mailChanged","profileChanged"))
        require(d.getLong("version")==1L&&(d.getLong("atMs")?:-1)>=0L)
        val event=d.getString("event")?:error("Invalid stream event")
        require(event.matches(Regex("[0-9a-f-]{36}")))
        val revision=d.getLong("revision");val until=d.getLong("activeUntilMs")
        require((revision==null||revision>=0L)&&(until==null||until>=0L))
        return LiveViewPulse(event,revision,until,d.getBoolean("mailChanged")?:error("mailChanged"),d.getBoolean("profileChanged")?:error("profileChanged"))
    }
    fun start(uid:String,onOwner:(LiveViewPulse)->Unit,onReady:(Boolean)->Unit,listenOwner:Boolean=true){
        stop();if(!BuildConfig.BTT_LIVE_SERVER)return
        this.uid=uid;val g=generation
        if(!listenOwner)return
        fun subscribe(){
        if(!valid(g))return
        owner=db.collection("liveViewPlayers").document(uid).addSnapshotListener(MetadataChanges.INCLUDE){d,e->
            if(!valid(g))return@addSnapshotListener
            if(e!=null||d==null){onReady(false);owner?.remove();owner=null;main.postDelayed({subscribe()},15_000L);return@addSnapshotListener}
            if(d.metadata.isFromCache||d.metadata.hasPendingWrites()){onReady(false);return@addSnapshotListener}
            try{
                onReady(d.exists())
                pulse(d)?.let{if(seen.put("owner",it.event)!=it.event)onOwner(it)}
            }catch(_:Exception){onReady(false)}
        }
        }
        subscribe()
        global=db.collection("liveViewGlobal").document("compensations").addSnapshotListener(MetadataChanges.INCLUDE){d,e->
            if(valid(g)&&e==null&&d!=null&&!d.metadata.isFromCache&&!d.metadata.hasPendingWrites()){
                runCatching{pulse(d)}.getOrNull()?.let{if(seen.put("global",it.event)!=it.event)onOwner(it)}
            }
        }
    }
    fun realm(realm:String,onCastles:(List<WorldMapSite>,Boolean)->Unit,
              onBoard:(Boolean,Boolean)->Unit,onTraffic:(Boolean,Long?)->Unit){
        if(this.realm==realm&&kingdom.isNotEmpty())return
        realmGeneration++;kingdom.forEach{it.remove()};kingdom.clear();clearSectors();this.realm=null
        if(!BuildConfig.BTT_LIVE_SERVER||uid==null||!validRealm(realm))return
        this.realm=realm;val g=generation;val rg=realmGeneration
        fun live()=valid(g)&&this.realm==realm&&realmGeneration==rg
        // Maintain a validated incremental index for the authoritative realm snapshot.
        // Cache or pending-write metadata is never promoted to the confirmed index.
        val castleIndex=linkedMapOf<String,WorldMapSite>()
        var castleBaseline=false
        fun parseCastle(d:DocumentSnapshot):WorldMapSite {
            val data=checkNotNull(d.data)
            require(data.keys==setOf("version","realm","x","y","level","skin","hazm"))
            require(d.getLong("version")==1L&&d.getString("realm")==realm)
            val x=d.getLong("x")?.toInt()?:error("x");val y=d.getLong("y")?.toInt()?:error("y")
            require(x in 0..999&&y in 0..999&&d.id=="${x}_${y}")
            val a=WorldCastleAppearance(d.getLong("level")?.toInt()?:error("level"),d.getString("skin")?:error("skin"),d.getLong("hazm")?.toInt()?:error("hazm"))
            return WorldMapSite("castle:${x}_${y}",x,y,"castle",appearance=a)
        }
        kingdom+=db.collection("liveRealms").document(realm).collection("cityVisuals").limit(501)
            .addSnapshotListener(MetadataChanges.INCLUDE){snap,error->
                if(!live())return@addSnapshotListener
                if(error!=null||snap==null||snap.metadata.isFromCache||snap.metadata.hasPendingWrites()){
                    castleBaseline=false
                    onCastles(emptyList(),false);return@addSnapshotListener
                }
                try{
                    val started=android.os.SystemClock.elapsedRealtime()
                    require(snap.size()<=500)
                    val changes=snap.documentChanges
                    if(castleBaseline&&changes.isEmpty())return@addSnapshotListener
                    val next=if(!castleBaseline)linkedMapOf<String,WorldMapSite>().apply{
                        snap.documents.forEach{d->put(d.id,parseCastle(d))}
                    } else LinkedHashMap(castleIndex).apply{
                        for(change in changes){
                            val d=change.document
                            when(change.type){
                                DocumentChange.Type.REMOVED->remove(d.id)
                                DocumentChange.Type.ADDED,DocumentChange.Type.MODIFIED->put(d.id,parseCastle(d))
                            }
                        }
                    }
                    // Adopt atomically only after every changed document is valid.
                    require(next.size==snap.size())
                    castleIndex.clear();castleIndex.putAll(next);castleBaseline=true
                    onCastles(castleIndex.toSortedMap().values.toList(),true)
                    LivePerformanceTrace.record("stream_castles_apply",android.os.SystemClock.elapsedRealtime()-started)
                }catch(_:Exception){castleBaseline=false;onCastles(emptyList(),false)}
            }
        fun topic(name:String,deliver:(Boolean,Boolean,Long?)->Unit){
            val prefix="$realm/$name/";var initial=true
            kingdom+=db.collection("liveViewRealms").document(realm).collection(name).limit(8)
                .addSnapshotListener(MetadataChanges.INCLUDE){snap,e->
                    if(!live())return@addSnapshotListener
                    if(e!=null||snap==null||snap.metadata.isFromCache||snap.metadata.hasPendingWrites()){deliver(false,false,null);return@addSnapshotListener}
                    try{
                        var changed=false;var until:Long?=null
                        for(d in snap.documents){
                            val p=pulse(d)?:continue
                            if(seen.put(prefix+d.id,p.event)!=p.event)changed=true
                            p.activeUntilMs?.let{until=maxOf(until?:0L,it)}
                        }
                        // Initial snapshots can contain changes missed before attachment.
                        deliver(true,changed||initial,until);initial=false
                    }catch(_:Exception){deliver(false,false,null)}
                }
        }
        topic("boards"){ready,change,_->onBoard(ready,change)}
        topic("traffic"){ready,change,until->onTraffic(ready,if(change)until?:0L else null)}
    }
    fun sectors(keys:List<WorldSectorKey>,onSector:(Set<WorldSectorKey>,Boolean)->Unit,
                onLand:(Map<WorldSectorKey,List<TerritoryMark>>,Boolean)->Unit,
                onContest:(Map<WorldSectorKey,Set<Pair<Int,Int>>>,Boolean)->Unit){
        val r=realm?:return
        val wanted=keys.distinct().take(16)
        if(wanted==subscribed)return
        clearSectors();subscribed=wanted
        if(wanted.isEmpty())return
        val g=generation;val sg=sectorGeneration
        fun live()=valid(g)&&this.realm==r&&sg==sectorGeneration
        val byId=wanted.associateBy{"${it.cx}_${it.cy}"}
        fun query(name:String):Query=db.collection("liveViewRealms").document(r).collection(name)
            .whereIn(FieldPath.documentId(),byId.keys.toList()).limit(16)
        sectors+=query("sectors").addSnapshotListener(MetadataChanges.INCLUDE){snap,e->
            if(!live())return@addSnapshotListener
            if(e!=null||snap==null||snap.metadata.isFromCache||snap.metadata.hasPendingWrites()){onSector(emptySet(),false);return@addSnapshotListener}
            try{
                val changed=snap.documents.mapNotNull{d->
                    val p=pulse(d)?:return@mapNotNull null
                    if(seen.put("$r/sectors/"+d.id,p.event)!=p.event)byId[d.id] else null
                }.toSet()
                onSector(changed,true)
            }catch(_:Exception){onSector(emptySet(),false)}
        }
        sectors+=query("lands").addSnapshotListener(MetadataChanges.INCLUDE){snap,e->
            if(!live())return@addSnapshotListener
            if(e!=null||snap==null||snap.metadata.isFromCache||snap.metadata.hasPendingWrites()){onLand(emptyMap(),false);return@addSnapshotListener}
            try{
                val out=snap.documents.associate{d->
                    val k=checkNotNull(byId[d.id]);require(d.getLong("version")==1L)
                    val rows=d.get("plots") as? List<*>?:error("plots");require(rows.size<=1024)
                    k to rows.map{raw->
                        val m=raw as? Map<*,*>?:error("plot")
                        require(m.keys==setOf("x","y","tag","flagLevel","development"))
                        fun n(key:String)= (m[key] as? Number)?.toInt()?:error(key)
                        val x=n("x");val y=n("y");val tag=m["tag"] as? String?:error("tag")
                        require(x in 0..999&&y in 0..999&&x/32==k.cx&&y/32==k.cy&&tag.matches(Regex("[A-Z][A-Z0-9]{2,7}")))
                        TerritoryMark(x,y,tag,n("flagLevel").also{require(it in 0..3)},n("development").also{require(it in 0..3)})
                    }.also{require(it.map{p->p.x to p.y}.distinct().size==it.size)}
                }
                val started=android.os.SystemClock.elapsedRealtime()
                onLand(out,true)
                LivePerformanceTrace.record("stream_land_apply",android.os.SystemClock.elapsedRealtime()-started)
            }catch(_:Exception){onLand(emptyMap(),false)}
        }
        sectors+=query("contests").addSnapshotListener(MetadataChanges.INCLUDE){snap,e->
            if(!live())return@addSnapshotListener
            if(e!=null||snap==null||snap.metadata.isFromCache||snap.metadata.hasPendingWrites()){onContest(emptyMap(),false);return@addSnapshotListener}
            try{
                val out=snap.documents.associate{d->
                    val k=checkNotNull(byId[d.id]);require(d.getLong("version")==1L)
                    val rows=d.get("points") as? List<*>?:error("points");require(rows.size<=1024)
                    k to rows.map{raw->
                        val m=raw as? Map<*,*>?:error("point")
                        require(m.keys==setOf("x","y"))
                        val x=(m["x"] as Number).toInt();val y=(m["y"] as Number).toInt()
                        require(x in 0..999&&y in 0..999&&x/32==k.cx&&y/32==k.cy);x to y
                    }.toSet()
                }
                onContest(out,true)
            }catch(_:Exception){onContest(emptyMap(),false)}
        }
    }
    private fun clearSectors(){sectorGeneration++;sectors.forEach{it.remove()};sectors.clear();subscribed=emptyList()}
    fun stop(){
        generation++;realmGeneration++;main.removeCallbacksAndMessages(null);clearSectors();owner?.remove();owner=null;global?.remove();global=null;kingdom.forEach{it.remove()};kingdom.clear()
        uid=null;realm=null;seen.clear()
    }
}
