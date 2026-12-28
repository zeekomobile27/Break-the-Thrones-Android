package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.InputFilter
import android.text.InputType
import android.text.Editable
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.CheckBox
import android.widget.EditText
import android.widget.ArrayAdapter
import android.widget.Spinner
import android.widget.AdapterView
import android.widget.ImageView
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONObject
import org.json.JSONArray
import java.util.Locale
import java.util.UUID
import java.util.concurrent.Executors

/**
 * Shared royal chamber. Production uses the authenticated server gateway.
 * An explicit external emulator mode retains real loopback integration tests.
 * Neither shares personal city saves or production Firebase accounts.
 */
open class KingdomSceneActivity : AppCompatActivity() {
    protected open val useConnectedKingdom: Boolean get() = true
    private val ownerObserver = Any()
    private var liveUid: String? = null
    private val frameProbe by lazy { LiveFrameProbe("world_frames") }
    private var worldReadOnlySync=false
    private var worldNeedsReconnect = false
    private var worldReconnectAt = 0L
    private var worldReconnectFailures=0
    private fun scheduleWorldReconnect(){
        worldNeedsReconnect=true
        worldReconnectFailures=(worldReconnectFailures+1).coerceAtMost(5)
        worldReconnectAt=android.os.SystemClock.elapsedRealtime()+worldReconnectDelay(worldReconnectFailures)
    }
    private fun identityCurrent(): Boolean = !BuildConfig.BTT_LIVE_SERVER ||
        liveUid != null && LiveSession.auth(this).currentUser?.uid == liveUid

    private val worker = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private lateinit var screen: LinearLayout
    private lateinit var body: LinearLayout
    private var gateway: ChamberStrategyGateway? = null // worker-only
    private var slot = "A"
    private var reminderSession = ""
    private val reminderControls = OperationReminderControls(this) { reconcileReminder(); if (live) render() }
    private fun reconcileReminder() {
        val confirmed = profile ?: return
        if (!chamberResumed && !busy && !pending)
            OperationReminderManager.reconcile(this, reminderSession, PreviewCityRoute(slot, externalEmulator), confirmed)
    }
    private var externalEmulator = false
    private var busy = false
    private var pending = false
    private var status = ""
    private var data: JSONObject? = null
    private var profile: StrategySnapshot? = null
    private var directory: JSONObject? = null
    private var detail: JSONObject? = null
    private var prefix = ""
    private var cursor: String? = null
    private val previousPages = mutableListOf<String?>()
    private var tab = 0
    private var sectorChoice: SectorRequest? = null
    private var world: SharedSectorSnapshot? = null
    private var stopTrafficTracking:(()->Unit)?=null
    private var chamberResumed=false
    private var worldPose: WorldCameraPose? = null
    private var sectorIntentRealm:String?=null
    private var worldExpanded=false
    private var liveMapFrame:FrameLayout?=null
    private var liveMapShield:View?=null
    private var liveMapNotice:LinearLayout?=null
    private var lastLiveSectorRead=0L
    private var viewportMap:WorldSceneView?=null
    private var viewportCaption:TextView?=null
    private var viewportAnchor:SharedSectorSnapshot?=null
    private val viewportCache=WorldViewportCache<WorldDisplayPage>()
    private val viewportTraffic=WorldViewportCache<ObservedTrafficSnapshot>(16,15_000L)
    private var viewportKeys=emptyList<WorldSectorKey>()
    private var viewportShown=emptyList<WorldDisplayPage>()
    private val viewportReads=WorldViewportReads()
    private val liveViews by lazy { LiveViewStream(this) }
    private var streamRealm:String?=null
    private var streamOwnerReady=false
    private var streamRevision=-1L
    private var streamBoardReady=false
    private var streamBoardDirty=false
    private var streamSectorReady=false
    private var streamTrafficReady=false
    private var streamTrafficDirty=false
    private var streamTrafficUntil=0L
    private var trafficScanAt=0L
    private var streamCastlesReady=false
    private var streamCastlesConfirmed=false
    private var streamedCastles=emptyList<WorldMapSite>()
    private val streamKnownCastles=mutableSetOf<String>()
    private var streamLegacyCastles=emptyList<WorldMapSite>()
    private var streamLegacyLoaded=false
    private var streamLand=emptyMap<WorldSectorKey,List<TerritoryMark>>()
    private var streamContest=emptyMap<WorldSectorKey,Set<Pair<Int,Int>>>()
    private var streamVisualDirty=false
    private val streamUrgent=mutableSetOf<WorldSectorKey>()
    private fun resetLiveRealm(){
        streamRealm=null;streamBoardReady=false;streamBoardDirty=true
        streamSectorReady=false;streamTrafficReady=false;streamTrafficDirty=true;streamTrafficUntil=0L;trafficScanAt=0L
        streamCastlesReady=false;streamCastlesConfirmed=false;streamedCastles=emptyList();streamKnownCastles.clear();streamLegacyCastles=emptyList();streamLegacyLoaded=false;streamLand=emptyMap();streamContest=emptyMap()
        streamUrgent.clear();streamVisualDirty=true
    }
    private fun connectLiveViews(){
        if(!BuildConfig.BTT_LIVE_SERVER)return
        val uid=runCatching{LiveSession.auth(this).currentUser?.uid}.getOrNull()?:return
        if(streamRealm==null) {
            resetLiveRealm()
            liveViews.start(uid,{}, {}, listenOwner=false)
        }
        streamOwnerReady=false
        LiveOwnerView.observe(this,uid,ownerObserver,{pulse->
            pulse.revision?.let{streamRevision=maxOf(streamRevision,it)}
            streamBoardDirty=true;updateVisibleBoard();updateViewport()
        },{ready->streamOwnerReady=ready;if(ready){updateVisibleBoard();updateViewport()}})
        bindLiveRealm()
    }
    private fun bindLiveRealm(){
        if(!BuildConfig.BTT_LIVE_SERVER||!chamberResumed)return
        val realm=profile?.state?.optJSONObject("home")?.optString("realm")?.takeIf{it.isNotEmpty()}?:return
        if(streamRealm==realm)return
        resetLiveRealm();streamRealm=realm
        liveViews.realm(realm,{sites,ready->
            streamCastlesReady=ready
            if(ready){
                streamCastlesConfirmed=true;streamKnownCastles.addAll(sites.map{it.id});streamedCastles=sites;castleComplete=true
            }else{castleComplete=false;castleNextAt=0L}
            streamVisualDirty=true;castleDialogRefresh?.invoke();updateViewport()
        },{ready,change->
            streamBoardReady=ready
            if(change){streamBoardDirty=true;updateVisibleBoard()}
        },{ready,until->
            streamTrafficReady=ready
            if(until!=null){streamTrafficDirty=true;streamTrafficUntil=maxOf(streamTrafficUntil,until);updateViewport()}
        })
    }
    private fun viewportSites(pages:List<WorldDisplayPage>,home:WorldPoint):List<WorldMapSite>{
        val detailed=pages.flatMap{it.visualSites()}
        return if(streamCastlesConfirmed)mergeKingdomMapSites(
            detailed.filter{it.resource!="castle"||(it.appearance==null&&it.id !in streamKnownCastles)},
            streamedCastles+streamLegacyCastles.filter{it.id !in streamKnownCastles},home)
        else mergeKingdomMapSites(pages.flatMap{it.visualSites()},castleSites,home)
    }
    private fun viewportPlots(pages:List<WorldDisplayPage>,keys:List<WorldSectorKey>):List<TerritoryMark>{
        return keys.flatMap{k->
            val cached=pages.firstOrNull{it.key==k}?.visualTerritory().orEmpty()
            val contests=streamContest[k]
            (streamLand[k]?:cached).map{mark->
                mark.copy(contested=contests?.contains(mark.x to mark.y)?:cached.any{it.x==mark.x&&it.y==mark.y&&it.contested})
            }
        }
    }
    private val viewportBalanceLabels=mutableMapOf<String,TextView>()
    private var viewportMovedAt=0L
    private val viewportCameraUpdate=Runnable{updateViewport()}
    private var viewportReading=false
    private val viewportReader=Executors.newSingleThreadExecutor()
    private val displayReader by lazy { WorldDisplayReader(applicationContext) }
    private var viewportResyncAt=0L
    private var viewportGeneration=0L
    private var viewportBalance=emptyMap<String,Long>()
    // Independent, display-only read lane. Never acquires the command journal.
    private val castleReader=Executors.newSingleThreadExecutor()
    private var castleRealm:String?=null
    private var castleHome:WorldPoint?=null
    private var castleEpoch=0L
    private var castleReading=false
    private var castleCycle=false
    private var castleComplete=false
    private var castleNextAt=0L
    private var castleAfter:String?=null
    private val castleDraft=linkedMapOf<String,WorldMapSite>()
    private var castleSites=emptyList<WorldMapSite>()
    private var castleShown=emptyList<WorldMapSite>()
    private var castleDialog:AlertDialog?=null
    private var castleDialogRefresh:(()->Unit)?=null

    private fun prepareCastleDirectory(anchor:SharedSectorSnapshot){
        val realm=anchor.json.getString("realm")
        if(castleRealm==realm&&castleHome==anchor.home)return
        castleRealm=realm;castleHome=anchor.home;castleEpoch++
        castleReading=false;castleCycle=false;castleComplete=false;castleNextAt=0L;castleAfter=null
        castleDraft.clear();castleSites=emptyList();castleShown=emptyList()
        castleDialog?.dismiss()
    }
    private data class CastlePage(val sites:List<WorldMapSite>,val after:String?)
    private fun readCastleDirectory(raw:JSONObject,realm:String,home:WorldPoint,after:String?):CastlePage {
        require(raw.getString("realm")==realm&&raw.getLong("serverTimeMs")>0L)
        val h=raw.getJSONObject("home")
        require(h.length()==2&&h.getInt("x").toFloat()==home.x&&h.getInt("y").toFloat()==home.y)
        val a=raw.getJSONArray("castles");require(a.length()<=100)
        var previous=after.orEmpty()
        val sites=(0 until a.length()).map{i->
            val r=a.getJSONObject(i);require(r.length()==3&&r.getString("kind")=="CASTLE")
            fun coord(key:String):Int{
                val n=r.get(key);require(n is Number)
                val v=n.toInt();require(v in 0..999&&n.toDouble()==v.toDouble())
                return v
            }
            val x=coord("x");val y=coord("y");val key="${x}_${y}"
            require(key>previous);previous=key
            WorldMapSite("castle:$key",x,y,"castle")
        }
        val next=if(raw.isNull("nextCursor"))null else raw.getString("nextCursor")
        require(next==null||(sites.size==100&&next==previous))
        return CastlePage(sites,next)
    }
    private fun updateCastleDirectory(anchor:SharedSectorSnapshot) {
        if(!BuildConfig.BTT_LIVE_SERVER||castleReading||!chamberResumed||busy||pending)return
        if(streamCastlesReady&&streamLegacyLoaded){castleComplete=true;return}
        prepareCastleDirectory(anchor)
        val now=android.os.SystemClock.elapsedRealtime()
        if(now<castleNextAt)return
        if(!castleCycle){castleCycle=true;castleAfter=null;castleDraft.clear()}
        val epoch=castleEpoch;val realm=anchor.json.getString("realm");val home=anchor.home;val after=castleAfter
        castleReading=true
        castleReader.execute{
            val result=runCatching{
                val transport=LiveCallableTransport(applicationContext)
                transport.open()
                readCastleDirectory(transport.call("getKingdomCastles",JSONObject().put("after",after?:JSONObject.NULL)),realm,home,after)
            }
            main.post{
                if(!live||epoch!=castleEpoch)return@post
                castleReading=false
                val at=android.os.SystemClock.elapsedRealtime()
                result.onSuccess{page->
                    page.sites.forEach{castleDraft[it.id]=it}
                    // Bound local memory and prevent an invalid/paginated response from looping forever.
                    if(castleDraft.size>2000){
                        castleCycle=false;castleAfter=null;castleDraft.clear();castleNextAt=at+30_000L
                    }else{
                        castleAfter=page.after
                        if(page.after==null){
                            castleSites=visibleWorldCastles(castleDraft.values.toList(),home)
                            castleComplete=true;castleCycle=false;castleNextAt=at+90_000L
                            streamLegacyCastles=castleSites;streamLegacyLoaded=true;streamVisualDirty=true
                        }else{
                            if(!castleComplete)castleSites=visibleWorldCastles(castleDraft.values.toList(),home)
                            castleNextAt=at+1_200L
                        }
                    }
                }.onFailure{castleNextAt=at+12_000L}
                castleDialogRefresh?.invoke()
                if(viewportMap?.isAttachedToWindow==true)updateViewport()
            }
        }
    }
    private fun kingdomCastles(current:SharedSectorSnapshot):List<WorldMapSite> =
        visibleWorldCastles(viewportSites(viewportCache.lastConfirmed(viewportKeys),current.home),current.home)
    private fun showKingdomCastles(current:SharedSectorSnapshot){
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(12),dp(4),dp(12),dp(6))}
        val note=label("",13f,true);panel.addView(note)
        val list=android.widget.ListView(this)
        val adapter=ArrayAdapter<String>(this,android.R.layout.simple_list_item_1,mutableListOf())
        list.adapter=adapter
        panel.addView(list,LinearLayout.LayoutParams(-1,dp(330)))
        var shown=emptyList<WorldMapSite>()
        fun populate(){
            val home=current.home
            shown=kingdomCastles(current).sortedWith(compareBy<WorldMapSite>{
                maxOf(kotlin.math.abs(it.x-home.x.toInt()),kotlin.math.abs(it.y-home.y.toInt()))
            }.thenBy{it.y}.thenBy{it.x})
            adapter.clear()
            adapter.addAll(shown.map{site->
                val distance=maxOf(kotlin.math.abs(site.x-home.x.toInt()),kotlin.math.abs(site.y-home.y.toInt()))
                t("قلعة","Castle")+(site.appearance?.let{" • "+t("مستوى","Lv")+" "+it.level}?:"")+" • "+coordinateText(site.x,site.y)+" • "+t("مسافة","Distance")+" $distance"
            })
            note.text=when{
                !castleComplete->t("جارٍ اكتشاف قلاع المملكة…","Discovering kingdom castles…")
                shown.isEmpty()->t("لا توجد قلاع أخرى مؤكدة في هذه المملكة.","No other confirmed castles in this kingdom.")
                else->t("قلاع المملكة","Kingdom castles")+" • "+shown.size
            }
        }
        val dialog=AlertDialog.Builder(this).setTitle(t("قلاع المملكة","Kingdom castles")).setView(panel)
            .setNegativeButton(t("إغلاق","Close"),null).create()
        castleDialog=dialog;castleDialogRefresh={populate()}
        dialog.setOnDismissListener{if(castleDialog===dialog){castleDialog=null;castleDialogRefresh=null}}
        list.setOnItemClickListener{_,_,position,_->
            val site=shown.getOrNull(position)?:return@setOnItemClickListener
            dialog.dismiss()
            locate(WorldPoint(site.x.toFloat(),site.y.toFloat()))
            viewportMap?.let{map->val zoom=map.cameraPose().zoom;if(zoom<1.65f)map.changeZoom(1.65f/zoom)}
        }
        populate();dialog.show();updateCastleDirectory(current)
    }

    private fun bindViewport(map:WorldSceneView,current:SharedSectorSnapshot,caption:TextView){
        if(!BuildConfig.BTT_LIVE_SERVER)return
        val previous=viewportAnchor
        if(previous==null || previous.home!=current.home ||
            previous.json.getString("realm")!=current.json.getString("realm")){viewportCache.clear();viewportTraffic.clear()}
        viewportAnchor=current
        prepareCastleDirectory(current)
        val key=WorldSectorKey(current.request.cx,current.request.cy);val received=android.os.SystemClock.elapsedRealtime()
        viewportCache.put(key,current.displayPage(),received);current.traffic?.let{viewportTraffic.put(key,it,received)}
        viewportMap=map;viewportCaption=caption;viewportKeys=emptyList();viewportShown=emptyList();castleShown=emptyList()
        viewportReads.reset();viewportGeneration++
        viewportBalance=emptyMap();viewportResyncAt=0L
        viewportMovedAt=android.os.SystemClock.elapsedRealtime()
        map.post{if(viewportMap===map)updateViewport()}
        main.removeCallbacks(viewportCameraUpdate);main.postDelayed(viewportCameraUpdate,450L)
    }
    /** Display lane is independent of the command worker. Scope and view generation fence
     * every reply, so a mutation or migration can never merge stale public data. */
    private fun updateViewport(){
        val map=viewportMap ?: return
        val anchor=viewportAnchor ?: return
        if(!live||!identityCurrent()||!chamberResumed||tab!=6||!worldExpanded||!map.isAttachedToWindow||world!==anchor)return
        if(hasWindowFocus()||castleDialog?.isShowing==true)updateCastleDirectory(anchor)
        if(!hasWindowFocus())return
        val now=android.os.SystemClock.elapsedRealtime()
        val keys=map.visibleSectorKeys()
        if(keys.isEmpty())return
        if(keys!=viewportKeys)viewportKeys=keys
        val wanted=prefetchWorldSectors(keys,map.cameraPose())
        if(streamRealm==anchor.json.getString("realm")){
            liveViews.sectors(wanted.sortedWith(compareBy<WorldSectorKey>{it.cy}.thenBy{it.cx}),{changed,ready->
                streamSectorReady=ready
                streamUrgent.addAll(changed)
                if(changed.isNotEmpty())updateViewport()
            },{land,ready->
                if(ready){streamLand=land;streamVisualDirty=true;updateViewport()}
            },{contest,ready->
                if(ready){streamContest=contest;streamVisualDirty=true;updateViewport()}
            })
        }
        val pages=viewportCache.lastConfirmed(keys)
        if(pages!=viewportShown||castleSites!=castleShown||streamVisualDirty){
            streamVisualDirty=false
            viewportShown=pages;castleShown=castleSites
            map.updateViewport(viewportSites(pages,anchor.home),viewportPlots(pages,keys),pages.flatMap{it.visualWildlife()})
            // Traffic is anonymous and has a server-issued short expiry. Never extend it.
            applyViewportTraffic(map,keys)
            viewportBalanceLabels.forEach{(key,label)->viewportBalance[key]?.let{label.text=it.toString()}}
        }
        val pose=map.cameraPose()
        val coords=coordinateText(pose.x.toInt(),pose.y.toInt())
        val incomplete=pages.size<keys.size || map.viewportCoverageLimited() || pages.any{it.more}
        val expired=!streamSectorReady&&keys.any{viewportCache.age(it,now)?.let{age->age>=90_000L}==true}
        val note=when {
            now<viewportResyncAt->t(" • مزامنة المملكة…"," • Synchronizing kingdom…")
            viewportReads.degraded(keys)->t(" • استعادة الاتصال…"," • Reconnecting…")
            viewportReading->t(" • تحميل…"," • Loading…")
            map.viewportCoverageLimited()->t(" • قرّب لرؤية التفاصيل"," • Zoom in for details")
            incomplete->t(" • عرض جزئي"," • Partial view")
            expired->t(" • آخر بيانات مؤكدة"," • Last confirmed view")
            else->""
        }
        viewportCaption?.text=coords+note
        // Display cached sectors even while an operation is pending. Network reads start
        // only while idle; a read already in flight cannot delay or overwrite a command.
        if(busy||pending||worldNeedsReconnect||viewportReading||now<viewportResyncAt||(now-viewportMovedAt<450L&&map.trackingSlot()==null))return
        if(streamOwnerReady&&streamRevision>anchor.revision){reconcileWorldDisplay(map,anchor,now);return}
        streamUrgent.retainAll(wanted.toSet())
        val urgent=if(viewportReads.canStartEvent(now))wanted.filter{it in streamUrgent&&viewportReads.allowed(it,now)}.take(3) else emptyList()
        val fullKeys=urgent.ifEmpty{viewportReads.batch(wanted,now){
            viewportCache.age(it,now)?.let{age->if(streamSectorReady)0L else age}
        }}
        val fullKey=fullKeys.firstOrNull()
        val activeTraffic=streamTrafficUntil>serverNow()||keys.any{(viewportTraffic.get(it,now)?.size?:0)>0}
        // A bounded discovery scan is required to observe a long march entering a new
        // sector without exposing its destination or exact route on a readable document.
        val trafficDue=streamTrafficDirty||!streamTrafficReady||activeTraffic||now>=trafficScanAt
        val trafficKeys=if(trafficDue && (if(streamTrafficDirty)viewportReads.canStartEvent(now) else viewportReads.canStart(now))){
            keys.filter{it!=fullKey&&viewportCache.lastConfirmed(listOf(it)).isNotEmpty()&&viewportReads.allowed(it,now)&&
                (streamTrafficDirty||(viewportTraffic.age(it,now)?:Long.MAX_VALUE)>=12_000L)}
                .sortedByDescending{viewportTraffic.age(it,now)?:Long.MAX_VALUE}.take(3)
        }else emptyList()
        val lightKey=trafficKeys.firstOrNull()
        val key=prioritizeWorldRead(fullKey,lightKey){viewportCache.age(it,now)==null} ?: return
        val trafficOnly=key==lightKey
        val trafficPages=if(trafficOnly)viewportCache.lastConfirmed(trafficKeys) else emptyList()
        val requested=if(trafficOnly)trafficKeys else fullKeys
        val expected=anchor.displayScope()
        val uid=runCatching{LiveSession.auth(applicationContext).currentUser?.uid}.getOrNull() ?: return
        val generation=viewportGeneration
        val enqueued=android.os.SystemClock.elapsedRealtime()
        viewportReading=true;viewportReads.start(now)
        if(trafficOnly){streamTrafficDirty=false;trafficScanAt=now+45_000L}else streamUrgent.removeAll(requested.toSet())
        viewportReader.execute{
            val began=android.os.SystemClock.elapsedRealtime()
            LivePerformanceTrace.record("world_display_queue",began-enqueued)
            val result=runCatching{
                if(trafficPages.isNotEmpty())displayReader.trafficBatch(uid,expected,trafficPages)
                else displayReader.pages(uid,expected,requested)
            }
            LivePerformanceTrace.record(if(trafficOnly)"world_display_traffic" else "world_display_batch",
                android.os.SystemClock.elapsedRealtime()-began,ok=result.isSuccess)
            main.post{
                viewportReading=false
                if(!live||viewportGeneration!=generation||viewportMap!==map||world!==anchor||!chamberResumed||
                    !map.isAttachedToWindow||busy||pending||!hasWindowFocus()||
                    runCatching{LiveSession.auth(applicationContext).currentUser?.uid}.getOrNull()!=uid){if(trafficOnly)streamTrafficDirty=true else streamUrgent.addAll(requested);return@post}
                val received=android.os.SystemClock.elapsedRealtime()
                result.onSuccess{value->
                    when(value){
                        is WorldDisplayResult.Pages -> {
                            // The legacy server fallback can return one page from a three-page request.
                            value.pages.forEach{page->
                                viewportReads.finish(page.key,received,true)
                                viewportCache.put(page.key,page,received)
                            }
                            value.traffic.forEach{(k,v)->viewportTraffic.put(k,v,received)}
                            viewportBalance=value.balance
                            viewportBalanceLabels.forEach{(k,label)->value.balance[k]?.let{label.text=it.toString()}}
                            updateViewport()
                        }
                        is WorldDisplayResult.Traffic -> {
                            viewportReads.finish(value.key,received,true)
                            viewportTraffic.put(value.key,value.sightings,received)
                            applyViewportTraffic(map,viewportKeys)
                        }
                        is WorldDisplayResult.TrafficBatch -> {
                            value.sightings.forEach{(k,v)->viewportReads.finish(k,received,true);viewportTraffic.put(k,v,received)}
                            applyViewportTraffic(map,viewportKeys)
                        }
                        WorldDisplayResult.Reconcile -> reconcileWorldDisplay(map,anchor,received)
                    }
                    LivePerformanceTrace.record("world_display_apply",android.os.SystemClock.elapsedRealtime()-received)
                }.onFailure{
                    requested.forEach{viewportReads.finish(it,received,false)}
                    if(trafficOnly)streamTrafficDirty=true else streamUrgent.addAll(requested)
                    // A failed traffic request must not erase or refresh static castle/land pages.
                    if(trafficOnly)applyViewportTraffic(map,viewportKeys)
                }
            }
        }
    }
    /** Revision changes are handled on the existing authoritative command lane. They do not
     * consume an operation receipt or trust private values from a public display response. */
    private fun reconcileWorldDisplay(map:WorldSceneView,anchor:SharedSectorSnapshot,now:Long){
        if(busy||pending||!live||world!==anchor||viewportMap!==map||now<viewportResyncAt)return
        viewportResyncAt=now+15_000L
        val pose=map.cameraPose()
        val key=WorldSectorKey((pose.x+.5f).toInt().coerceIn(0,999)/32,(pose.y+.5f).toInt().coerceIn(0,999)/32)
        val request=fetch().copy(sector=SectorRequest(key.cx,key.cy),sectorRealm=anchor.json.getString("realm"))
        busy=true;worldReadOnlySync=true;status=t("مزامنة المملكة…","Synchronizing kingdom…")
        OperationReminderManager.pauseSchedule(this,reminderSession)
        showLiveMapLoading()
        val enqueued=android.os.SystemClock.elapsedRealtime()
        worker.execute{
            LivePerformanceTrace.record("world_command_queue",android.os.SystemClock.elapsedRealtime()-enqueued)
            val result=runCatching{
                val g=connection();check(!g.hasPending())
                capture(g,request).also{requireNotNull(it.sector)}
            }
            val unresolved=runCatching{gateway?.hasPending()==true}.getOrDefault(false)
            main.post{
                if(!live)return@post
                busy=false;worldReadOnlySync=false;pending=unresolved;status="";hideLiveMapLoading()
                if(unresolved){showMapNotice();return@post}
                if(world!==anchor||viewportMap!==map||!chamberResumed||tab!=6)return@post
                result.onSuccess{full->
                    acceptAndShow(full)
                }.onFailure{
                    // Preserve last confirmed imagery. Subsequent targeting still obtains a
                    // fresh revision-checked tile. Retry reconciliation, not a mutation.
                    val at=android.os.SystemClock.elapsedRealtime()
                    viewportResyncAt=at+15_000L
                    viewportReads.finish(key,at,false)
                    status=failure(it)
                    scheduleWorldReconnect()
                    showMapNotice()
                }
                reconcileReminder()
            }
        }
    }
    private fun applyViewportTraffic(map:WorldSceneView,keys:List<WorldSectorKey>){
        val now=android.os.SystemClock.elapsedRealtime()
        map.setObservedMarches(keys.mapNotNull{viewportTraffic.get(it,now)}.flatMap{it.marks(it.observedAt)}.distinct())
    }
    private var loadingEpoch129=0L
    private fun showLiveMapLoading():Boolean {
        val frame=liveMapFrame ?: return false
        if(!BuildConfig.BTT_LIVE_SERVER||tab!=6||!worldExpanded)return false
        liveMapShield?.let{frame.removeView(it)}
        val token=++loadingEpoch129
        main.postDelayed({
            if(token==loadingEpoch129&&busy&&liveMapFrame===frame&&frame.isAttachedToWindow){
                val shield=FrameLayout(this).apply{isClickable=false;isFocusable=false}
                frame.addView(shield,FrameLayout.LayoutParams(-1,-1))
                shield.addView(label(status,14f,true).apply{background=bg();setPadding(dp(16),dp(10),dp(16),dp(10))},FrameLayout.LayoutParams(-2,-2,Gravity.TOP or Gravity.END).apply{topMargin=dp(98);marginEnd=dp(8)})
                liveMapShield=shield
            }
        },800L)
        return true
    }
    private fun hideLiveMapLoading(){
        loadingEpoch129++
        liveMapShield?.let{liveMapFrame?.removeView(it)}
        liveMapShield=null
    }
    private var pendingStatus129:TextView?=null
    private var boardCommandEpoch=0L
    private var boardReadAt=0L
    private var boardRetryAt=0L
    private var boardFailures=0
    private var boardReading=false
    private var boardConnectionLabel:TextView?=null
    private var renderEpoch=0L
    private var boardFingerprint:String?=null
    // Server observation timestamps are not a change in game data. Keep all other content.
    private fun boardContent(v:Any?):String=when(v){
        null,JSONObject.NULL->"null"
        is JSONObject->v.keys().asSequence().filter{it !in setOf("serverTimeMs","observedAtMs","nowMs","serverMs")}.sorted()
            .joinToString(prefix="{",postfix="}"){JSONObject.quote(it)+":"+boardContent(v.opt(it))}
        is org.json.JSONArray->(0 until v.length()).joinToString(prefix="[",postfix="]"){boardContent(v.opt(it))}
        is String->JSONObject.quote(v)
        else->v.toString()
    }
    private fun fingerprint(v:ViewData)=listOf(v.snapshot.revision.toString(),boardContent(v.snapshot.state),boardContent(v.snapshot.derived),
        boardContent(v.dashboard),boardContent(v.directory),boardContent(v.detail),boardContent(v.palace),boardContent(v.province),
        boardContent(v.events),boardContent(v.charters),boardContent(v.frontier),boardContent(v.exchange),boardContent(v.kingdoms),
        boardContent(v.royalCourt),boardContent(v.diplomatic),boardContent(v.rally),boardContent(v.mail),boardContent(v.compensations),boardContent(v.territory)).joinToString("|")
    private fun updateVisibleBoard(){
        if(!BuildConfig.BTT_LIVE_SERVER||!live||!identityCurrent()||!chamberResumed||tab==6||busy||pending||boardReading||!hasWindowFocus()||
            data==null||profile==null||caravanPlannerOpen||currentFocus is android.widget.EditText)return
        val elapsed=android.os.SystemClock.elapsedRealtime()
        val due=timerLabels.any{(_,deadline,_)->deadline<=serverNow()}
        val changed=streamBoardDirty || streamRevision>(profile?.revision?:-1L)
        if(streamBoardReady&&streamOwnerReady&&!changed&&!due)return
        if(elapsed<boardRetryAt||elapsed-boardReadAt<(if(changed)750L else if(due)15_000L else 45_000L))return
        val request=fetch(detail?.optJSONObject("alliance")?.optString("tag"))
        val epoch=renderEpoch
        val before=profile
        boardReadAt=elapsed;boardReading=true;streamBoardDirty=false
        worker.execute{
            val read=runCatching{val g=connection();check(!g.hasPending());val v=capture(g,request);v to requireNotNull(v.renderSignature)}
            main.post{
                boardReading=false
                if(!live||!identityCurrent()||!chamberResumed||busy||pending||renderEpoch!=epoch||profile!==before||!hasWindowFocus()||currentFocus is android.widget.EditText){streamBoardDirty=true;return@post}
                read.onSuccess{(v,signature)->
                    boardFailures=0;boardRetryAt=0L;boardConnectionLabel?.visibility=View.GONE
                    if(signature!=boardFingerprint){
                        val oldScroll=(body.parent as? ScrollView)?.scrollY ?: 0
                        val sameHeader=royalCourt?.optJSONObject("notice")?.toString()==v.royalCourt?.optJSONObject("notice")?.toString() &&
                            royalCourt?.optJSONObject("term")?.toString()==v.royalCourt?.optJSONObject("term")?.toString()
                        accept(v);boardFingerprint=signature
                        if(!sameHeader || !renderBoardBody())render()
                        val scroller=body.parent as? ScrollView
                        scroller?.let{sc->sc.post{sc.scrollTo(0,oldScroll)}}
                        reconcileReminder()
                    }
                }.onFailure{
                    streamBoardDirty=true;boardFailures=(boardFailures+1).coerceAtMost(4)
                    boardRetryAt=android.os.SystemClock.elapsedRealtime()+(10_000L shl (boardFailures-1)).coerceAtMost(60_000L)
                    boardConnectionLabel?.visibility=View.VISIBLE
                }
            }
        }
    }
    private var worldProvinceBorders=false
    private var worldTerritoryBorders=true
    private var worldLandSelection=false
    private val sectorPages = mutableListOf<String?>()
    private var showTripHistory = false
    private var kingdomSection = 0
    private var kingdoms: JSONObject? = null
    private var royalCourt: JSONObject? = null
    private var royalDispatches: JSONObject? = null
    private var compensationData: JSONObject? = null
    private var compensationHistoryPage=0
    private var mailSection = 0
    private var mailPage = 0
    private var mailFilter = 0
    private var mailMilitaryOnly=false
    private var mailSelectedRef:String?=null
    private var commandReportFilter=0
    private var commandReportPage=0
    private var greetedTerm: String? = null
    private var royalNoticeLabel: TextView? = null
    private var royalNoticeUntil=0L
    private var workSection = 0
    private var logisticsRegion: Int? = null
    private var caravanPlannerOpen = false
    private var frontierRegion: Int? = null
    private var frontierPublic: JSONObject? = null
    private var armySection=8
    private var armyTroop="INFANTRY"
    private var armyHero=1
    private var armySlot=1
    private var progressSection=0
    private var civicSection=0
    private var operationSection=0
    private val developmentDraft=CityDevelopmentDraft()
    private var commandPlanChoice=0
    private var palace: JSONObject? = null
    private var palaceArchiveWeek: Long? = null
    private var siegeArchiveWeek: Long? = null
    private var province: JSONObject? = null
    private var royalEvents: JSONObject? = null
    private var allianceCharters: JSONObject? = null
    private var allianceExchange: JSONObject? = null
    private var diplomatic: JSONObject? = null
    private var allianceRally: JSONObject? = null
    private var diplomacyPartner: String? = null
    private var exchangePartner: String? = null
    private var exchangeSection=0
    private var exchangePage=0
    private var exchangeFilter=0
    private var charterAfter:String?=null
    private val charterPages=mutableListOf<String?>()
    private var charterSection=0
    private var occasionSection=0
    private var provinceRegion: Int? = null
    private var provinceWorkIndex=0
    private var provinceShowPersonal=false
    private var provinceSeatMode=false
    private var seatAwardWeek:Long?=null
    private var territoryMode=false
    private var coordinationMode=false
    private var territoryPage=0
    private var territorySection=0
    private var territoryOwnedPage=0
    private var territoryData:JSONObject?=null
    private class AcceptedRefreshError(cause: Throwable) : java.io.IOException("ACCEPTED_REFRESH_FAILED", cause)
    private data class Fetch(val query: String, val after: String?, val tag: String?, val listing: Boolean, val world: Boolean, val sector: SectorRequest?, val palace: Boolean, val provinces:Boolean,val region:Int?,val events:Boolean,val charters:Boolean,val charterAfter:String?,val frontier:Boolean,val frontierRegion:Int?,val palaceArchiveWeek:Long?,val siegeArchiveWeek:Long?,val exchange:Boolean,val kingdoms:Boolean,val seat:Boolean,val seatAwardWeek:Long?,val diplomacy:Boolean,val partner:String?,val marketPartner:String?,val rally:Boolean,val mail:Boolean,val sectorRealm:String?,val territory:Boolean,val territoryPage:Int)
    private data class ViewData(val dashboard: JSONObject?, val snapshot: StrategySnapshot, val directory: JSONObject?, val detail: JSONObject?, val sector: SharedSectorSnapshot?, val palace: JSONObject?,val province:JSONObject?,val events:JSONObject?,val charters:JSONObject?,val frontier:JSONObject?,val exchange:JSONObject?,val kingdoms:JSONObject?,val royalCourt:JSONObject?,val diplomatic:JSONObject?,val rally:JSONObject?,val mail:JSONObject?,val compensations:JSONObject?,val territory:JSONObject?,val renderSignature:String?=null)
    private val timerLabels = mutableListOf<Triple<TextView, Long, String>>()
    private val phaseLabels = mutableListOf<Pair<TextView, CaravanTimeline>>()
    private val frontierPhaseLabels = mutableListOf<Pair<TextView,JSONObject>>()
    private val commandPhaseLabels = mutableListOf<Pair<TextView,CorpsDuty>>()
    private val tick = object : Runnable {
        override fun run() {
            if (!live) return
            if(royalNoticeUntil>0L && serverNow()>=royalNoticeUntil)royalNoticeLabel?.visibility=View.GONE
            for ((label, deadline, caption) in timerLabels) {
                label.text = caption + timeLeft(deadline)
            }
            for ((label, timeline) in phaseLabels) label.text = phaseName(timeline.at(world?.now() ?: serverNow()).phase)
            for((label,d) in commandPhaseLabels)label.text=commandPhaseLine(d,serverNow())
            for((label,m) in frontierPhaseLabels)label.text=FrontierPresentation.phase(serverNow(),m.optLong("arrivesAtMs"),m.optLong("workEndsAtMs"),m.optLong("endsAtMs"))
            if(BuildConfig.BTT_LIVE_SERVER && chamberResumed && tab==6 && worldNeedsReconnect && !busy && !pending && android.os.SystemClock.elapsedRealtime()>=worldReconnectAt) {
                worldReconnectAt=android.os.SystemClock.elapsedRealtime()+15_000L
                refresh()
            }
            updateViewport()
            updateVisibleBoard()
            main.postDelayed(this, 1000L)
        }
    }
    private val live get() = !isFinishing && !isDestroyed
    private fun t(ar: String, en: String) = LanguageManager.tr(ar, en)
    private fun dp(n: Int) = (n * resources.displayMetrics.density + .5f).toInt()
    override fun attachBaseContext(newBase: Context) = super.attachBaseContext(LanguageManager.localizedContext(newBase))
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (!useConnectedKingdom) return
        // This canonical chamber is also compiled into the connected original release; ordinary debug stops here.
        if (!BuildConfig.BTT_OFFLINE_PREVIEW && !BuildConfig.BTT_STAGE_PREVIEW && !BuildConfig.BTT_LIVE_SERVER) { finish(); return }
        LanguageManager.init(this)
        if (BuildConfig.BTT_LIVE_SERVER) {
            liveUid=LiveSession.auth(this).currentUser?.uid
            if(liveUid==null){LiveEntryActivity.signOutAndExit(this);return}
        }
        val route = try { PreviewCityRoute.read(intent) } catch (_: IllegalArgumentException) { finish(); return }
        externalEmulator = if (BuildConfig.BTT_LIVE_SERVER || BuildConfig.BTT_STAGE_PREVIEW) false else savedInstanceState?.getBoolean("externalEmulator") ?: route?.external ?: intent.getBooleanExtra("externalEmulator", false)
        val allowedSlots = if (BuildConfig.BTT_LIVE_SERVER) listOf("P") else if (BuildConfig.BTT_STAGE_PREVIEW) listOf("S") else if (externalEmulator) listOf("A", "B") else PreviewCityGatewayFactory.practiceSlots
        slot = if (BuildConfig.BTT_LIVE_SERVER) "P" else if (BuildConfig.BTT_STAGE_PREVIEW) "S" else savedInstanceState?.getString("slot")?.takeIf { it in allowedSlots } ?: route?.slot ?: "A"
        reminderSession = OperationReminderManager.activate(this)
        val section = if (route == null) null else PreviewCityRoute.section(intent)
        val destination = section?.destination
        val startTab = destination?.tab ?: when (section) {
            PreviewCityRoute.Section.WORLD -> 6
            PreviewCityRoute.Section.PALACE, PreviewCityRoute.Section.PROVINCES, PreviewCityRoute.Section.OCCASIONS -> 7
            PreviewCityRoute.Section.MAIL -> 5
            PreviewCityRoute.Section.FRONTIER, PreviewCityRoute.Section.ARMY, PreviewCityRoute.Section.FORMATIONS, PreviewCityRoute.Section.HEROES, PreviewCityRoute.Section.EQUIPMENT, PreviewCityRoute.Section.PERSONNEL, PreviewCityRoute.Section.COMMAND_REPORTS, PreviewCityRoute.Section.CITY_MARCHES, PreviewCityRoute.Section.RALLIES, PreviewCityRoute.Section.JOURNEYS, PreviewCityRoute.Section.TRIALS, PreviewCityRoute.Section.OPERATIONS -> 4
            PreviewCityRoute.Section.CHARTERS, PreviewCityRoute.Section.DIPLOMACY -> 8
            PreviewCityRoute.Section.ALLIANCE -> 0
            null -> if (intent.getBooleanExtra("openWorld", false)) 6 else if (intent.getBooleanExtra("openPalace", false)) 7 else if (intent.getBooleanExtra("openExchange", false) || intent.getBooleanExtra("openCharters", false)) 8 else 0
            else -> error("Missing connected city destination")
        }
        tab = savedInstanceState?.getInt("tab")?.coerceIn(0, 8) ?: startTab
        worldExpanded=savedInstanceState?.getBoolean("worldExpanded") ?: (BuildConfig.BTT_LIVE_SERVER && tab==6)
        if(tab==6){
            val savedRealm=savedInstanceState?.getString("sectorRealm")
            val requestedRealm=if(savedInstanceState!=null)savedRealm else intent.getStringExtra("btt.world.realm")
            val x=savedInstanceState?.getFloat("sectorX",-1f) ?: intent.getIntExtra("tileX",-1).toFloat()
            val y=savedInstanceState?.getFloat("sectorY",-1f) ?: intent.getIntExtra("tileY",-1).toFloat()
            val focus=if(requestedRealm!=null && x in 0f..999f && y in 0f..999f)
                runCatching{KingdomFocus(requestedRealm,x.toInt(),y.toInt())}.getOrNull() else null
            if(focus!=null){
                sectorIntentRealm=focus.realm
                val sx=savedInstanceState?.getInt("sectorChunkX",focus.x/32) ?: focus.x/32
                val sy=savedInstanceState?.getInt("sectorChunkY",focus.y/32) ?: focus.y/32
                if(sx in 0..31 && sy in 0..31){
                    sectorChoice=SectorRequest(sx,sy)
                    val zoom=savedInstanceState?.getFloat("sectorZoom",2f)?.takeIf{it.isFinite()} ?: 2f
                    worldPose=WorldCameraPose(x,y,zoom.coerceIn(WorldSceneScale.MIN_ZOOM,WorldSceneScale.MAX_ZOOM))
                    worldLandSelection=savedInstanceState?.getBoolean("sectorLand") ?: false
                    worldProvinceBorders=savedInstanceState?.getBoolean("sectorBorders") ?: false
                    worldTerritoryBorders=savedInstanceState?.getBoolean("territoryBorders",true) ?: true
                    worldExpanded=savedInstanceState?.getBoolean("worldExpanded") ?: true
                }
            }else if(route==null && !BuildConfig.BTT_STAGE_PREVIEW && !BuildConfig.BTT_LIVE_SERVER && intent.getBooleanExtra("openWorld",false)&&x in 0f..999f&&y in 0f..999f){
                // Older isolated practice routes only; never use unscoped coordinates for a staging account.
                sectorChoice=SectorRequest(x.toInt()/32,y.toInt()/32);worldPose=WorldCameraPose(x,y,2f);worldLandSelection=true
            }
        }
        kingdomSection = savedInstanceState?.getInt("kingdomSection")?.coerceIn(0,6) ?: destination?.kingdom ?: when (section) {
            PreviewCityRoute.Section.PROVINCES -> 3
            PreviewCityRoute.Section.OCCASIONS -> 4
            else -> 0
        }
        mailSection = savedInstanceState?.getInt("mailSection")?.coerceIn(0, 2) ?: destination?.mail ?: if (section == PreviewCityRoute.Section.MAIL) 1 else 0
        workSection = savedInstanceState?.getInt("workSection")?.coerceIn(0, 7) ?: destination?.work ?: when (section) {
            PreviewCityRoute.Section.ARMY, PreviewCityRoute.Section.FORMATIONS, PreviewCityRoute.Section.HEROES, PreviewCityRoute.Section.EQUIPMENT, PreviewCityRoute.Section.PERSONNEL, PreviewCityRoute.Section.COMMAND_REPORTS, PreviewCityRoute.Section.CITY_MARCHES, PreviewCityRoute.Section.RALLIES, PreviewCityRoute.Section.JOURNEYS, PreviewCityRoute.Section.TRIALS -> 3
            PreviewCityRoute.Section.OPERATIONS -> 5
            PreviewCityRoute.Section.FRONTIER -> 7
            else -> 0
        }
        operationSection = savedInstanceState?.getInt("operationSection")?.coerceIn(0, 5) ?: destination?.operation ?: 0
        caravanPlannerOpen = savedInstanceState?.getBoolean("caravanPlannerOpen") ?: false
        commandPlanChoice = savedInstanceState?.getInt("commandPlanChoice")?.coerceIn(0, 3) ?: 0
        armySection = savedInstanceState?.getInt("armySection")?.coerceIn(0, 11) ?: when(section){
            PreviewCityRoute.Section.FORMATIONS -> 3
            PreviewCityRoute.Section.HEROES -> 1
            PreviewCityRoute.Section.EQUIPMENT -> 2
            PreviewCityRoute.Section.PERSONNEL -> 0
            PreviewCityRoute.Section.COMMAND_REPORTS -> 9
            PreviewCityRoute.Section.CITY_MARCHES -> 6
            PreviewCityRoute.Section.RALLIES -> 7
            PreviewCityRoute.Section.JOURNEYS -> 4
            PreviewCityRoute.Section.TRIALS -> 5
            else -> 8
        }
        armySlot=savedInstanceState?.getInt("armySlot",1)?.coerceIn(1,3) ?: 1
        armyHero=savedInstanceState?.getInt("armyHero",1)?.coerceIn(1,10) ?: 1
        provinceSeatMode=savedInstanceState?.getBoolean("provinceSeatMode") ?: false
        territoryMode=savedInstanceState?.getBoolean("territoryMode") ?: destination?.territory ?: false
        coordinationMode=savedInstanceState?.getBoolean("coordinationMode") ?: destination?.coordination ?: false
        territoryPage=(savedInstanceState?.getInt("territoryPage")?:0).coerceIn(0,6)
        territorySection=(savedInstanceState?.getInt("territorySection")?:0).coerceIn(0,1)
        provinceRegion=savedInstanceState?.getInt("provinceRegion",-1)?.takeIf{it in 0..15}
        seatAwardWeek=savedInstanceState?.getLong("seatAwardWeek",-1L)?.takeIf{it>0L}
        greetedTerm = savedInstanceState?.getString("greetedTerm")
        charterSection = savedInstanceState?.getInt("charterSection")?.coerceIn(0,5) ?: destination?.charter ?: if (section == PreviewCityRoute.Section.DIPLOMACY) 5 else if (intent.getBooleanExtra("openExchange",false)) 4 else 0
        screen = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            id = R.id.sceneViewport
            background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(0xff382315.toInt(), 0xff14100c.toInt()))
            setPadding(dp(10), dp(8), dp(10), dp(6))
        }
        setContentView(screen)
        EdgeToEdgeImmersive.apply(this)
        if(BuildConfig.BTT_LIVE_SERVER && tab==6){
            profile=LiveGameMemory.read(liveUid)?.snapshot
            render()
            screen.post { if(live && identityCurrent())refresh() }
        } else refresh()
    }
    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if(!BuildConfig.BTT_LIVE_SERVER || this !is BattlefieldActivity || !identityCurrent()) return
        val memory=LiveGameMemory.read(liveUid)
        val h=memory?.snapshot?.state?.optJSONObject("home")
        val realm=intent.getStringExtra("btt.world.realm")
        val x=intent.getIntExtra("tileX",-1);val y=intent.getIntExtra("tileY",-1)
        val focus=realm!=null && realm==h?.optString("realm") && x in 0..999 && y in 0..999
        if(tab!=6 || world==null) {
            tab=6; worldExpanded=true
            if(focus){worldPose=WorldCameraPose(x.toFloat(),y.toFloat(),2.2f);sectorChoice=SectorRequest(x/32,y/32)}
            if(!busy)refresh()
        } else if(focus) {
            val point=WorldPoint(x.toFloat(),y.toFloat())
            viewportMap?.centerOn(point)
        }
    }
    @Deprecated("Android back compatibility")
    override fun onBackPressed() {
        if(!useConnectedKingdom){super.onBackPressed();return}
        if(tab==6 && worldExpanded && (!busy||worldReadOnlySync)){if(BuildConfig.BTT_LIVE_SERVER){if(profile!=null&&!pending)openCityScene() else if(!pending)finish();return};worldExpanded=false;render();return}
        super.onBackPressed()
    }
    override fun onSaveInstanceState(outState: Bundle) {
        if(!useConnectedKingdom){super.onSaveInstanceState(outState);return}
        outState.putString("slot",slot);outState.putBoolean("externalEmulator",externalEmulator);outState.putInt("tab",tab)
        outState.putBoolean("worldExpanded",worldExpanded)
        val savedRealm=sectorIntentRealm ?: profile?.state?.optJSONObject("home")?.optString("realm")
        val pose=worldPose
        if(savedRealm!=null && pose!=null){
            outState.putString("sectorRealm",savedRealm)
            outState.putFloat("sectorX",pose.x);outState.putFloat("sectorY",pose.y);outState.putFloat("sectorZoom",pose.zoom)
            val selected=sectorChoice ?: world?.request
            outState.putInt("sectorChunkX",selected?.cx ?: pose.x.toInt()/32)
            outState.putInt("sectorChunkY",selected?.cy ?: pose.y.toInt()/32)
            outState.putBoolean("sectorLand",worldLandSelection);outState.putBoolean("sectorBorders",worldProvinceBorders);outState.putBoolean("territoryBorders",worldTerritoryBorders)
        }
        outState.putBoolean("caravanPlannerOpen",caravanPlannerOpen)
        outState.putInt("mailSection",mailSection);outState.putInt("workSection",workSection);outState.putInt("armySection",armySection);outState.putInt("operationSection",operationSection);outState.putInt("commandPlanChoice",commandPlanChoice)
        outState.putInt("armySlot",armySlot);outState.putInt("armyHero",armyHero);outState.putInt("charterSection",charterSection);outState.putInt("kingdomSection",kingdomSection)
        outState.putBoolean("coordinationMode",coordinationMode);outState.putBoolean("territoryMode",territoryMode);outState.putInt("territoryPage",territoryPage);outState.putInt("territorySection",territorySection);outState.putString("greetedTerm",greetedTerm);outState.putBoolean("provinceSeatMode",provinceSeatMode);outState.putInt("provinceRegion",provinceRegion ?: -1)
        outState.putLong("seatAwardWeek",seatAwardWeek ?: -1L)
        super.onSaveInstanceState(outState)
    }
    override fun onResume() {
        super.onResume(); if(!useConnectedKingdom)return; chamberResumed=true
        if(BuildConfig.BTT_LIVE_SERVER && !identityCurrent()){LiveEntryActivity.signOutAndExit(this);return}
        connectLiveViews()
        if(BuildConfig.BTT_LIVE_SERVER){
            frameProbe.start(window)
            if(tab==6)LiveFrameProbe.navigation(screen,intent.getLongExtra("btt.nav.started",0L),"city_to_world_frame")
            intent.removeExtra("btt.nav.started")
        }
        if(BuildConfig.BTT_LIVE_SERVER && tab==6 && world!=null && !busy){
            val memory=LiveGameMemory.read(liveUid)
            if(memory?.pending==true){if(!pending){pending=true;if(viewportMap?.isAttachedToWindow==true)showMapNotice() else render()}}
            else if(memory?.snapshot?.revision?.let{it != profile?.revision}==true || (pending && memory?.pending==false)){
                pending=false
                val map=viewportMap
                if(map!=null){viewportResyncAt=0L;reconcileWorldDisplay(map,requireNotNull(world),android.os.SystemClock.elapsedRealtime())}
                else refresh()
            }
        }
        if (!OperationReminderManager.current(this, reminderSession)) reminderSession = OperationReminderManager.activate(this)
        OperationReminderManager.pauseSchedule(this, reminderSession)
        OperationReminderManager.dismissNotice(this)
        main.removeCallbacks(tick); main.post(tick)
    }
    override fun onPause() { if(!useConnectedKingdom){super.onPause();return}; chamberResumed=false; stopTrafficTracking?.invoke();if(BuildConfig.BTT_LIVE_SERVER){frameProbe.stop();LiveOwnerView.detach(ownerObserver);if(this !is BattlefieldActivity){liveViews.stop();resetLiveRealm()};streamOwnerReady=false}; main.removeCallbacks(tick);main.removeCallbacks(viewportCameraUpdate); reconcileReminder(); super.onPause() }
    override fun onWindowFocusChanged(hasFocus: Boolean) { super.onWindowFocusChanged(hasFocus); if (hasFocus) EdgeToEdgeImmersive.apply(this) }
    override fun onDestroy() {
        if(!useConnectedKingdom){worker.shutdown();castleReader.shutdownNow();viewportReader.shutdownNow();super.onDestroy();return}
        if(BuildConfig.BTT_LIVE_SERVER){frameProbe.stop();LiveOwnerView.detach(ownerObserver);liveViews.stop()}
        stopTrafficTracking?.invoke();stopTrafficTracking=null
        main.removeCallbacksAndMessages(null)
        worker.execute { if(!BuildConfig.BTT_LIVE_SERVER)gateway?.close(); gateway = null }
        worker.shutdown();castleReader.shutdownNow();viewportReader.shutdownNow()
        super.onDestroy()
    }
    private fun connection(): ChamberStrategyGateway {
        val existing = gateway ?: run {
            PreviewCityGatewayFactory.shared(applicationContext, PreviewCityRoute(slot, externalEmulator)).also { gateway = it }
        }
        existing.openProfile()
        return existing
    }
    private fun fetch(tag: String? = null) = Fetch(prefix, cursor, tag, tab == 1, tab == 6, sectorChoice, tab == 7 && kingdomSection == 0, tab==7&&kingdomSection==3,provinceRegion,tab==7&&kingdomSection==4,tab==8&&charterSection in 0..3,charterAfter,tab==4&&workSection==7,frontierRegion,palaceArchiveWeek,siegeArchiveWeek,tab==8&&charterSection==4,tab==7&&kingdomSection==5,provinceSeatMode,seatAwardWeek,tab==8&&charterSection==5,diplomacyPartner,exchangePartner,tab==4 && workSection==3 && armySection==7,tab==5,sectorIntentRealm ?: profile?.state?.optJSONObject("home")?.optString("realm"),tab==0&&territoryMode,territoryPage)
    private fun capture(g: ChamberStrategyGateway, request: Fetch, afterMutation:Boolean=false, forceSync:Boolean=false): ViewData {
        // World entry and viewport refresh are not alliance operations. Read the
        // sector with the already confirmed state first; only reconcile on conflict.
        val warm = if(BuildConfig.BTT_LIVE_SERVER && request.world && !afterMutation && !forceSync)
            g.snapshot()?.takeIf { it.state.optJSONObject("home")!=null } else null
        val synced = warm ?: if(afterMutation)g.syncAfterAcceptedMutation() else g.sync()
        var snap = if(synced.state.optJSONObject("home")==null)g.joinWorld() else synced
        fun readSector(state:StrategySnapshot):SharedSectorSnapshot? {
            val home=state.state.optJSONObject("home") ?: return null
            val selected = request.sector?.takeIf{request.sectorRealm==null || request.sectorRealm==home.getString("realm")}
                ?: SectorRequest(home.getInt("x") / 32, home.getInt("y") / 32)
            return SharedSectorSnapshot(g.sector(selected.cx, selected.cy, selected.after)).also {
                if(it.revision != state.revision || it.home.x!=home.getInt("x").toFloat() ||
                    it.home.y!=home.getInt("y").toFloat() || it.json.getString("realm")!=home.getString("realm"))
                    throw StrategyApiError("ABORTED","REVISION_CONFLICT")
            }
        }
        val sector = if(request.world) try { readSector(snap) } catch(e:StrategyApiError) {
            if(warm==null || e.message !in setOf("REVISION_CONFLICT","SYNC_REQUIRED"))throw e
            snap=g.sync()
            readSector(snap)
        } else null
        val home = snap.state.optJSONObject("home")
        val dash = if(BuildConfig.BTT_LIVE_SERVER && request.world) null else g.allianceDashboard().also {
            if(it.getLong("playerRevision") != snap.revision || it.getString("realm") != home?.getString("realm"))
                throw StrategyApiError("ABORTED","REVISION_CONFLICT")
        }
        val result=ViewData(dash, snap, if(request.listing)g.allianceDirectory(request.query,request.after)else null, request.tag?.let{g.alliance(it)},
            sector, if (request.palace) g.palace().let { response -> response.getJSONObject("palace").also { p ->
                response.optJSONObject("siege")?.let { siege ->
                    request.siegeArchiveWeek?.let { week ->
                        val archive=g.palaceSiegeReport(week)
                        check(home==null || archive.getString("realm")==home.optString("realm"))
                        siege.put("archive",archive.getJSONObject("report"))
                    }
                    p.put("siege",siege)
                }
                request.palaceArchiveWeek?.let { week ->
                    if (objects(p, "awards").none { it.getLong("weekId") == week }) p.put("archiveAward", g.palacePrizes(week).getJSONObject("award"))
                }
            } } else null,
            if(request.provinces)g.province(request.region?:home?.let{it.getInt("y")/250*4+it.getInt("x")/250}?:0).also {
                if(it.getLong("playerRevision")!=snap.revision)throw StrategyApiError("ABORTED","REVISION_CONFLICT")
                if(request.seat){
                    val seat=g.regionalSeat(it.getInt("region"),request.seatAwardWeek)
                    if(seat.getLong("playerRevision")!=snap.revision)throw StrategyApiError("ABORTED","REVISION_CONFLICT")
                    check(seat.getString("realm")==home?.getString("realm"))
                    it.put("regionalSeat",seat)
                }
            } else null, if(request.events)g.royalEvents().also {
                if(it.getLong("playerRevision")!=snap.revision)throw StrategyApiError("ABORTED","REVISION_CONFLICT")
            } else null, if(request.charters)g.allianceCharters(request.charterAfter).also {
                if(it.getLong("playerRevision")!=snap.revision)throw StrategyApiError("ABORTED","REVISION_CONFLICT")
            } else null, if(request.frontier&&home!=null)g.frontierRegion(request.frontierRegion ?: (home.getInt("y")/250*4+home.getInt("x")/250)).also{
                if(it.getLong("playerRevision")!=snap.revision)throw StrategyApiError("ABORTED","REVISION_CONFLICT")
            } else null, if (request.exchange) g.allianceExchange(request.marketPartner).also {
                if (it.getLong("playerRevision") != snap.revision) throw StrategyApiError("ABORTED","REVISION_CONFLICT")
            } else null, if(request.kingdoms)g.kingdoms().also {
                if(it.getLong("playerRevision")!=snap.revision)throw StrategyApiError("ABORTED","REVISION_CONFLICT")
            } else null, if(!BuildConfig.BTT_LIVE_SERVER || !request.world) g.royalCourt().also { c ->
                val realm = snap.state.optJSONObject("kingdom")?.optString("id") ?: home?.optString("realm") ?: "demo-realm-1"
                check(c.getString("realm")==realm)
            } else null, if (request.diplomacy) g.diplomacy(request.partner?.takeUnless { it == dash?.optString("membership") }).also {
                if (it.getLong("playerRevision") != snap.revision) throw StrategyApiError("ABORTED","REVISION_CONFLICT")
            } else null, if (request.rally) g.allianceRally().also {
                if (it.getLong("playerRevision") != snap.revision) throw StrategyApiError("ABORTED","REVISION_CONFLICT")
            } else null, if(request.mail)g.royalDispatches().also {
                if(it.getLong("playerRevision")!=snap.revision)throw StrategyApiError("ABORTED","REVISION_CONFLICT")
                val realm = snap.state.optJSONObject("kingdom")?.optString("id") ?: home?.optString("realm")
                check(it.getString("realm") == realm)
                val entries=objects(it,"messages");require(entries.size<=120)
                entries.forEach{entry->parseMilitaryMail(entry,it.getLong("serverTimeMs"))}
            } else null, if(request.mail)g.compensations().also {
                if(it.getLong("playerRevision")!=snap.revision)throw StrategyApiError("ABORTED","REVISION_CONFLICT")
            } else null, if(request.territory)g.allianceTerritory(request.territoryPage).also{
                if(it.getLong("playerRevision")!=snap.revision || it.getString("realm")!=home?.getString("realm"))throw StrategyApiError("ABORTED","REVISION_CONFLICT")
                val territory=it.optJSONObject("territory")
                require(territory==null || territory.getString("tag")==dash?.optString("membership"))
            } else null)
        return if(request.world || !BuildConfig.BTT_LIVE_SERVER)result else result.copy(renderSignature=fingerprint(result))
    }
    private fun accept(v: ViewData) {
        val previousHome=profile?.state?.optJSONObject("home")
        val nextHome=v.snapshot.state.optJSONObject("home")
        if(sectorIntentRealm!=null && v.sector!=null){
            if(sectorIntentRealm!=nextHome?.optString("realm")){
                // A migration between scenes invalidates the historical map request.
                sectorChoice=null;worldPose=null;sectorPages.clear();worldLandSelection=false
            }
            sectorIntentRealm=null
        }
        if(previousHome!=null && previousHome.toString()!=nextHome?.toString()){
            caravanPlannerOpen=false;caravanPlanDraft.clear()
            sectorChoice=null; worldPose=null; sectorPages.clear(); provinceRegion=null; provinceSeatMode=false; seatAwardWeek=null; frontierRegion=null; palaceArchiveWeek=null;siegeArchiveWeek=null; charterAfter=null; charterPages.clear(); cursor=null; previousPages.clear(); greetedTerm=null; diplomacyPartner=null; exchangePartner=null; territoryMode=false;coordinationMode=false; territoryPage=0; territorySection=0
        }
        kingdoms=v.kingdoms;royalCourt=v.royalCourt;royalDispatches=v.mail;compensationData=v.compensations
        if(v.dashboard!=null && data?.optString("membership")!=v.dashboard.optString("membership") && data!=null){territoryMode=false;coordinationMode=false;territoryPage=0;territorySection=0}
        territoryData=v.territory
        if(v.dashboard?.isNull("membership")==true){territoryMode=false;coordinationMode=false;territoryPage=0}
        territoryData?.optJSONObject("territory")?.let{territoryPage=it.getInt("page")}
        data = v.dashboard ?: data?.takeIf { it.optLong("playerRevision",-1L)==v.snapshot.revision && it.optString("realm")==nextHome?.optString("realm") }
        profile = v.snapshot
        worldNeedsReconnect=false;worldReconnectFailures=0
        bindLiveRealm()
        directory = v.directory; detail = v.detail; world = v.sector; palace = v.palace; province=v.province; royalEvents=v.events; allianceCharters=v.charters; frontierPublic=v.frontier; allianceExchange=v.exchange; diplomatic=v.diplomatic; allianceRally=v.rally
        if(v.sector!=null)lastLiveSectorRead=android.os.SystemClock.elapsedRealtime()
        if(BuildConfig.BTT_LIVE_SERVER){boardReadAt=android.os.SystemClock.elapsedRealtime();boardFailures=0;boardRetryAt=0L;boardFingerprint=v.renderSignature}
        pending = false
    }
    /** Apply only authenticated, revision-checked view data. Existing callbacks use
     * the current world page; no mutation is authorized by display caches. */
    private fun acceptWorldView(v:ViewData):Boolean {
        val map=viewportMap
        val old=world
        val page=v.sector
        val caption=viewportCaption
        if(!BuildConfig.BTT_LIVE_SERVER || tab!=6 || !worldExpanded ||
            map==null || old==null || page==null || caption==null ||
            !map.isAttachedToWindow || !identityCurrent() ||
            old.home!=page.home || old.homeAppearance!=page.homeAppearance ||
            old.json.getString("realm")!=page.json.getString("realm")) {
            // A home/realm/appearance change requires rebuilding the home sprite.
            accept(v)
            return false
        }
        val start=android.os.SystemClock.elapsedRealtime()
        val camera=map.cameraPose()
        val tracked=map.trackingSlot()
        accept(v)
        sectorChoice=page.request;sectorPages.clear();worldPose=camera
        page.bindConfirmed(map)
        bindViewport(map,page,caption)
        val balance=page.json.getJSONObject("balance")
        viewportBalanceLabels.forEach{(k,label)->
            val next=balance.getLong(k).toString()
            if(label.text.toString()!=next)label.text=next
        }
        if(tracked!=null && map.trackingSlot()!=tracked)map.trackMarch(tracked)
        showMapNotice()
        LivePerformanceTrace.record("world_retained_apply",android.os.SystemClock.elapsedRealtime()-start)
        return true
    }
    private fun acceptAndShow(v:ViewData) {
        if(!acceptWorldView(v))render()
    }
    /** A failed read does not delete the last confirmed world. Commands stay gated;
     * a lost receipt must be resolved through its original journal. */
    private fun showMapNotice() {
        val frame=liveMapFrame ?: return
        if(!BuildConfig.BTT_LIVE_SERVER || tab!=6 || !frame.isAttachedToWindow)return
        liveMapNotice?.let{frame.removeView(it)}
        liveMapNotice=null
        if(status.isEmpty()&&!pending&&!worldNeedsReconnect)return
        val panel=LinearLayout(this).apply{
            orientation=LinearLayout.VERTICAL
            background=bg()
            setPadding(dp(7),dp(4),dp(7),dp(4))
        }
        val message=if(status.isNotEmpty())status else if(pending)
            t("طلب محفوظ بانتظار الإيصال","Saved request awaiting receipt")
        else t("آخر بيانات معتمدة • استعادة الاتصال","Last confirmed data • reconnecting")
        line(panel,message,true)
        if(pending)pendingControls(panel)
        else if(worldNeedsReconnect)button(panel,t("إعادة الاتصال","Reconnect"),!busy){refresh()}
        frame.addView(panel,FrameLayout.LayoutParams(-1,-2,Gravity.TOP or Gravity.CENTER_HORIZONTAL).apply{
            topMargin=dp(104);marginStart=dp(18);marginEnd=dp(18)
        })
        liveMapNotice=panel
        if(!pending&&!worldNeedsReconnect){
            main.postDelayed({
                if(liveMapNotice===panel){frame.removeView(panel);liveMapNotice=null}
            },2200L)
        }
    }
    private fun failure(e: Throwable): String {
        val reason = e.message.orEmpty()
        CityDevelopmentPresentation.error(reason)?.let{return it}
        CommandPlanPresentation.error(reason)?.let{return it}
        WorkOrderPresentation.error(reason)?.let{return it}
        OccasionPresentation.error(reason)?.let{return it}
        AllianceCharterPresentation.error(reason)?.let{return it}
        return when {
            e is AcceptedRefreshError -> t("قُبل الطلب في السيرفر، لكن لم يصل تحديث اللوحة. حدّث الحالة ولا تكرر الطلب.", "Request accepted, but the updated board could not be loaded. Refresh; do not submit again.")
            reason == "CITY_SESSION_BUSY" -> t("الحساب مفتوح في شاشة أخرى. انتظر إغلاقها ثم حدّث المجلس.", "This profile is open in another screen. Close it, then refresh.")
            reason == "JOURNAL_CLOSED" -> t("أُغلق الطلب دون تنفيذ. حدّث الحالة قبل تقديم طلب آخر.", "The request was closed without acceptance. Refresh before submitting another.")
            reason == "JOURNAL_ID_REUSED" || reason == "JOURNAL_RECEIPT_INCONSISTENT" -> t("تعذر مطابقة إيصال السيرفر؛ بقي الطلب محفوظًا دون تنفيذ مكرر.", "The server receipt could not be matched; the request remains saved without duplicate execution.")
            reason == "STAGE_CONTRACT_MISMATCH" -> t("نسخة السيرفر غير متوافقة مع هذا التطبيق. حدّث السيرفر أولًا.", "Server contract does not match this app. Update the server first.")
            reason == "EMULATOR_OPERATION_PENDING" -> t("توجد عملية لم يُحسم ردها. أعد إرسال الطلب نفسه.", "An operation is unresolved. Retry the same request.")
            e is StrategyApiError && e.status == "ABORTED" -> t("تغيرت الحالة في السيرفر. حدّث البيانات ثم أكد قرارًا جديدًا.", "Server state changed. Refresh and confirm a new decision.")
            reason == "ALLIANCE_COORDINATION_COOLDOWN" -> t("انتظر انتهاء مهلة التنسيق وحدّث اللوحة.","Wait for the coordination cooldown and refresh.")
            reason == "ALLIANCE_COORDINATION_UNCHANGED" -> t("الإشارة لم تتغير. حدّث اللوحة.","Signal is unchanged. Refresh the board.")
            reason == "ALLIANCE_FULL" -> t("اكتمل عدد أعضاء التحالف.", "Alliance membership is full.")
            reason == "ALLIANCE_ALREADY_MEMBER" -> t("أنت عضو في تحالف بالفعل.", "Already an alliance member.")
            reason == "ALLIANCE_PROJECT_OVERFUND" || reason == "ALLIANCE_PROJECT_STAGE_CHANGED" -> t("تغير تمويل المرحلة. حدّث اللوحة.", "Project funding changed. Refresh the board.")
            reason == "ALLIANCE_TAG_RESERVED" -> t("هذا الرمز محجوز. اختر رمزًا آخر.", "This tag is reserved. Choose another.")
            reason == "INSUFFICIENT_RESOURCES" || reason == "ALLIANCE_PROJECT_INSUFFICIENT_RESOURCES" -> t("الرصيد غير كافٍ.", "Insufficient resources.")
            reason == "QUEUE_BUSY" -> t("طابور العمل مشغول.", "Work queue is busy.")
            reason == "CASTLE_LEVEL_REQUIRED" -> t("يلزم رفع مستوى القلعة.", "Castle level requirement not met.")
            reason == "RESEARCH_REQUIREMENTS" -> t("شروط البحث غير مكتملة.", "Research requirements not met.")
            reason=="FORTIFICATION_REQUIREMENTS" -> t("يتطلب مستوى أعلى للقلعة والمعسكر","Higher castle and camp levels required")
            reason=="FORTIFICATION_MAX" -> t("بلغت التحصينات الحد الأقصى","Fortifications at maximum level")
            reason=="INVALID_DOCTRINE" -> t("عقيدة الفيلق غير صالحة","Invalid corps doctrine")
            reason=="GARRISON_ALREADY_STATIONED" -> t("فك حجز الحامية الحالية أولًا","Release the existing garrison first")
            reason=="GARRISON_REPLENISH_UNAVAILABLE" -> t("لا يوجد نقص قابل للتعويض الآن","No units available for replenishment")
            reason=="GARRISON_RELEASE_UNAVAILABLE" -> t("الحامية غير متاحة حاليًا لفك الحجز","Garrison cannot be released now")
            reason.startsWith("BUILDING_REQUIREMENT:") -> t("يلزم تطوير ", "Upgrade required: ") + buildingName(reason.split(":").getOrElse(1){""}) + " " + reason.split(":").getOrElse(2){""}
            reason == "ALLIANCE_HELP_JOB_UNAVAILABLE" -> t("العمل لم يعد متاحًا للمساعدة.", "This work is no longer eligible for help.")
            reason == "ALLIANCE_HELP_LIMIT" -> t("بلغ العمل حد المساعدات.", "Help limit reached.")
            reason.startsWith("PROVINCE_") -> t("تعذر اعتماد العمل الإقليمي. حدّث اللوحة وتحقق من الشروط.","Regional work could not be accepted. Refresh and check requirements.")
            reason == "WORLD_CELL_INTEGRITY" -> t("سجل الموقع غير سليم. لم يُعد تخصيص القلعة أو تعديل حفظك.", "World location record is inconsistent. Your castle and save were not reset.")
            reason == "EXCHANGE_OFFER_UNAVAILABLE" -> t("العرض لم يعد متاحًا. حدّث السوق.","The offer is no longer available. Refresh the market.")
            reason == "EXCHANGE_DAILY_LIMIT" -> t("بلغت إحدى المدينتين حد التبادل اليومي.","One city reached its daily exchange limit.")
            reason == "EXCHANGE_BALANCE_LIMIT" -> t("يتجاوز الاستلام سقف الرصيد. لم يتم الخصم.","Receipt exceeds the balance limit. Nothing was deducted.")
            reason == "EXCHANGE_INSUFFICIENT_RESOURCES" -> t("الرصيد غير كافٍ للمقايضة ورسومها.","Balance is insufficient for the exchange and fee.")
            reason == "EXCHANGE_SLOTS_FULL" -> t("كل خانات عروضك مشغولة.","All your offer slots are occupied.")
            reason == "COMPENSATION_NOT_AVAILABLE" -> t("انتهى الاستحقاق أو لم يعد متاحًا لحسابك. حدّث القائمة.","This entitlement has ended or is unavailable for your profile. Refresh.")
            reason == "BALANCE_LIMIT" || reason == "INVENTORY_LIMIT" -> t("لا توجد سعة كافية لاستلام الحزمة كاملة. لم تُصرف أي مكافأة.","Insufficient capacity to receive the full reward. Nothing was granted.")
            reason == "COMPENSATION_SYNC_REQUIRED" -> t("توجد أعمال حل موعدها. حدّث المدينة أولًا ثم أعد طلب التعويض.","Due work must settle first. Refresh the city, then claim again.")
            reason.startsWith("COMPENSATION_") -> t("تعذر اعتماد التعويض. حدّث القائمة وتحقق من الاستحقاق.","Compensation could not be accepted. Refresh and check eligibility.")
            reason == "MAIL_NOT_AVAILABLE" -> t("لم يعد التقرير ضمن السجل المتاح. حدّث البريد.", "This report is no longer retained. Refresh the inbox.")
            reason.startsWith("MAIL_") -> t("تعذر تحديث البريد. حدّث القائمة.", "Could not update correspondence. Refresh the inbox.")
            reason.startsWith("SUPPORT_") -> supportReason(reason)
            reason.startsWith("RALLY_") -> rallyReason(reason)
            reason.startsWith("MARCH_") -> marchReason(reason)
            reason.startsWith("DIPLOMACY_") -> diplomacyReason(reason)
            reason.startsWith("EXCHANGE_") -> t("تعذر اعتماد المقايضة. تحقق من الشروط وحدّث السوق.","Exchange not accepted. Check requirements and refresh the market.")
            reason == "PALACE_PRIZE_NOT_FINALIZED" -> t("هذا الأسبوع غير مؤرشف أو لم يغلق بعد.","This week is not archived or has not closed.")
            reason == "PALACE_PRIZE_CLAIMED" -> t("سبق استلام هذه المكافأة.","This prize has already been claimed.")
            reason == "PALACE_PRIZE_LOCKED" -> t("لم تحقق شروط المكافأة.","Prize conditions were not met.")
            reason == "PALACE_SIEGE_RECALL_UNAVAILABLE" -> t("انتهت فترة الاستدعاء أو سبق استدعاء الفيلق.","Recall window ended or corps was already recalled.")
            reason == "PALACE_NOT_OPEN" -> t("الجولة ليست مفتوحة.","The round is not open.")
            reason.startsWith("PALACE_") -> t("تعذر اعتماد طلب القصر. حدّث الحالة.","The palace request was not accepted. Refresh the board.")
            reason.startsWith("FRONTIER_") -> t("تعذر اعتماد المهمة أو الاستحقاق. حدّث اللوحة وتحقق من الشروط.","Commission or entitlement not accepted. Refresh and check requirements.")
            reason == "LOGISTICS_REQUIREMENTS" -> t("شروط محطة القوافل غير مكتملة.","Station requirements are not met.")
            reason == "NODE_UNAVAILABLE" -> t("الموقع خارج نطاق القافلة.", "Site is outside caravan range.")
            reason == "EXPEDITION_ACTIVE" -> t("جميع خانات القوافل مشغولة.", "All caravan slots are occupied.")
            reason == "EXPEDITION_SITE_BUSY" -> t("لديك قافلة في هذا الموقع.", "Your caravan already occupies this site.")
            reason == "CARAVAN_REQUIREMENTS" -> t("متطلبات القافلة غير مكتملة.", "Caravan requirements not met.")
            reason.startsWith("SEAT_") -> seatReason(reason)
            reason.startsWith("CONTEST_") || reason.startsWith("LAND_") || reason.startsWith("WILD_") || reason=="WORLD_RESOURCE_RETIRED" -> fieldReason(reason)
            reason == "KINGDOM_CELL_OCCUPIED" -> t("الموقع محجوز بالفعل؛ اختر موقعاً آخر.","Tile is occupied; choose another location.")
            reason == "KINGDOM_REGISTRY_NOT_OPEN" -> t("هذه المملكة لم تُفتح بعد.","This kingdom has not opened.")
            reason == "KINGDOM_REGISTRY_LIMIT" -> t("وصل عالم الاختبار إلى الحد الأقصى للممالك.","The test world has reached its realm limit.")
            reason == "KINGDOM_CAPACITY" -> t("وصلت المملكة إلى السعة المحددة.","Kingdom capacity reached.")
            reason == "KINGDOM_DESTINATION" -> t("الموقع أو المملكة غير صالح للنقل.","Invalid relocation or kingdom.")
            reason.startsWith("KINGDOM_") -> moveLabel(reason)
            reason == "COURT_ARRIVAL_COOLDOWN" || reason == "COURT_DECREE_COOLDOWN" -> t("الرجاء انتظار مهلة الديوان.","Please wait for the court cooldown.")
            reason=="COURT_PATRONAGE_UNAVAILABLE" -> t("لا توجد مناسبة مستقبلية متاحة للرعاية في هذا العهد.","No eligible festival remains for sponsorship in this reign.")
            reason=="OCCASION_FORECAST_LIMIT" -> t("بلغت المناسبة حد التسجيل المعتمد.","The festival registration capacity has been reached.")
            reason.startsWith("COURT_") -> t("لم تعد الصلاحية أو مدة الحكم متاحة. حدّث الديوان.","Authority or term is no longer available. Refresh the court.")
            reason == "ALLIANCE_FORBIDDEN" -> t("لا تملك الصلاحية لهذه العملية.", "You lack permission for this action.")
            reason == "LOCAL_COUNCIL_STORAGE_LIMIT" -> t("بلغ حفظ التدريب حد مساحته. لم تُعتمد الكتابة الجديدة.", "Practice storage limit reached. The new write was not committed.")
            reason == "LOCAL_COUNCIL_CORRUPT" || reason == "LOCAL_COUNCIL_SAVE_FAILED" -> t("تعذر التحقق من حفظ التدريب. لم تتم إعادة ضبطه تلقائيًا.", "Practice save could not be verified. It has not been reset automatically.")
            reason.startsWith("LOCAL_COUNCIL_") -> t("تعذر تشغيل محرك التدريب المحلي. أعد المحاولة.", "Local practice engine could not complete the request. Retry.") + " (" + reason + ")"
            reason == "STAGE_RATE_LIMIT" -> t("بلغت حد الطلبات؛ انتظر دقيقة ثم أعد المحاولة.", "Request limit reached; wait a minute and retry.")
            BuildConfig.BTT_LIVE_SERVER || BuildConfig.BTT_STAGE_PREVIEW -> t("تعذر اعتماد اتصال الخادم أو الجلسة. لم يتم تحويلك للتدريب المحلي.", "Server connection or session unavailable. No offline fallback.")
            e is StrategyApiError -> t("رفض المحرك العملية. تحقق من الشروط وحدّث اللوحة.", "Engine rejected the action. Check requirements and refresh.")
            externalEmulator -> t("لا يوجد اتصال بمحاكي Firebase على الهاتف. شغّل المحاكي على حاسوب واربط المنافذ 9099 و5001، أو افتح عالم التدريب دون اتصال.", "Firebase emulator unavailable. Start it on a computer and reverse ports 9099 and 5001, or open offline practice.")
            else -> t("تعذر تشغيل عالم التدريب أو قراءة الحفظ المحلي. حدّث المجلس.", "Could not load the offline practice world. Refresh the chamber.")
        }
    }
    private fun <T> run(loading: String, call: (ChamberStrategyGateway) -> T, done: (T) -> Unit) {
        if (busy || !live || !identityCurrent()) return
        if(BuildConfig.BTT_LIVE_SERVER && worldNeedsReconnect && !worldReadOnlySync && !pending){
            android.widget.Toast.makeText(this,t("آخر بيانات معتمدة؛ جارٍ استعادة الاتصال","Last confirmed data; reconnecting"),android.widget.Toast.LENGTH_SHORT).show()
            return
        }
        OperationReminderManager.pauseSchedule(this, reminderSession)
        busy = true; status = loading
        if(!showLiveMapLoading()){
            if(BuildConfig.BTT_LIVE_SERVER&&data!=null&&profile!=null&&!pending){
                val token=++boardCommandEpoch
                main.postDelayed({
                    if(busy&&token==boardCommandEpoch&&live){pendingStatus129?.apply{text=loading;visibility=View.VISIBLE}}
                },800L)
            }else render()
        }
        val enqueued=android.os.SystemClock.elapsedRealtime()
        val worldCommand=BuildConfig.BTT_LIVE_SERVER&&tab==6
        worker.execute {
            if(worldCommand)LivePerformanceTrace.record("world_command_queue",android.os.SystemClock.elapsedRealtime()-enqueued)
            try {
                val g = connection()
                val result = call(g)
                val unresolved = g.hasPending()
                main.post {
                    if (live && identityCurrent()) {
                        busy = false; worldReadOnlySync=false; pending = unresolved; status = "";boardCommandEpoch++;pendingStatus129?.visibility=View.GONE
                        hideLiveMapLoading()
                        try { done(result); reconcileReminder() } catch (e: Exception) { uiError(e) }
                    }
                }
            } catch (e: Exception) {
                val unresolved = runCatching { gateway?.hasPending() == true }.getOrDefault(false)
                main.post {
                    if (live && identityCurrent()) {
                        busy = false; worldReadOnlySync=false; pending = unresolved; status = failure(e);boardCommandEpoch++;pendingStatus129?.visibility=View.GONE;hideLiveMapLoading()
                        if(BuildConfig.BTT_LIVE_SERVER&&tab==6&&!pending&&identityCurrent()) {
                            scheduleWorldReconnect()
                        }
                        if(BuildConfig.BTT_LIVE_SERVER && tab==6 && worldExpanded &&
                            world!=null && profile!=null && viewportMap?.isAttachedToWindow==true) {
                            data=null
                            if(!worldNeedsReconnect)scheduleWorldReconnect()
                            showMapNotice()
                        }else{
                            // No verified scene to retain, or a different board: fail closed.
                            data = null; profile = null; detail = null; directory = null; world = null; palace = null; province=null; royalEvents=null; allianceCharters=null;allianceExchange=null;diplomatic=null;frontierPublic=null;frontierRegion=null;kingdoms=null;royalCourt=null;royalDispatches=null;compensationData=null;territoryData=null; render()
                        }
                    }
                }
            }
        }
    }
    private fun refresh(tag: String? = null, after: (() -> Unit)? = null) {
        val request = fetch(tag)
        val reconnect=worldNeedsReconnect
        if(BuildConfig.BTT_LIVE_SERVER && (request.world||reconnect) && !busy && !pending)worldReadOnlySync=true
        run(t("جارٍ تحديث المجلس…", "Refreshing chamber…"), { g ->
            if (g.hasPending()) throw java.io.IOException("EMULATOR_OPERATION_PENDING")
            capture(g, request, forceSync=reconnect)
        }) { acceptAndShow(it); if(after==null)maybeRoyalGreeting() else if(live && profile!=null)after() }
    }
    private fun recoveryConsole(repair:Boolean=false) {
        if(busy || pending || !live)return
        run(t("جارٍ فحص مواعيد الأعمال المحفوظة…","Checking saved deadlines…"), { g ->
            if(g.hasPending())throw java.io.IOException("EMULATOR_OPERATION_PENDING")
            if(repair)g.recoverDeadlines() else g.recoveryStatus()
        }) { report ->
            // A report contains no snapshot and never unlocks stale controls.
            status=if(repair)t("تم فحص الطوابير وإصلاح السجلات القابلة للاستعادة.","Recoverable scheduling records checked and repaired.")else ""
            render()
            val parts=mutableListOf<String>()
            parts.add(t("مراجعة الحساب المحفوظة","Stored account revision")+" "+report.getLong("playerRevision"))
            val rows=objects(report,"rows")
            if(rows.isEmpty())parts.add(t("لا توجد طوابير مستحقة للفحص حاليًا.","No scheduled work to inspect."))
            for(r in rows){
                parts.add(RecoveryPresentation.kind(r.getString("kind"))+" • "+RecoveryPresentation.phase(r.getString("phase"))+" • "+RecoveryPresentation.status(r.getString("status")))
                if(!r.isNull("dueAtMs"))parts.add(t("الموعد الأصلي","Original deadline")+" "+utc(r.getLong("dueAtMs")))
                if(!r.isNull("runAtMs") && r.optLong("runAtMs")!=r.optLong("dueAtMs"))parts.add(t("موعد المحاولة","Retry time")+" "+utc(r.getLong("runAtMs")))
            }
            parts.add(t("القابلة للإصلاح","Repairable")+" "+report.getInt("repairable")+" • "+t("تم الإصلاح","Repaired")+" "+report.getInt("repaired")+" • "+t("تحتاج فحصًا","Unverified")+" "+report.getInt("unverified"))
            parts.add(t("الإصلاح يعيد جدولة الأعمال المحفوظة فقط. لا يغير القوات أو الموارد أو نتيجة المهمة.","Recovery only restores scheduling of saved work. It does not change troops, resources or the mission outcome."))
            if(report.getInt("unverified")>0)parts.add(t("بعض السجلات الأصلية تحتاج فحص السيرفر. لم يتم إصلاحها تلقائيًا.","Some canonical records need server investigation and were not repaired."))
            val dialog=AlertDialog.Builder(this).setTitle(t("سلامة العمليات المحفوظة","Saved work integrity")).setMessage(parts.joinToString("\n"))
                .setNegativeButton(t("إغلاق","Close"),null)
            if(!repair && report.getInt("repairable")>0)dialog.setPositiveButton(t("إصلاح الطوابير","Repair queues")){_,_->recoveryConsole(true)}
            else if(repair)dialog.setPositiveButton(t("تحديث الحالة","Refresh state")){_,_->refresh()}
            dialog.show()
        }
    }
    private fun inspectPending(close: Boolean = false) {
        if (busy || !pending || !live) return
        run(t("جارٍ التحقق من إيصال الطلب…", "Checking request receipt…"), { g ->
            if (close) g.closePending() else g.pendingStatus()
        }) { result ->
            val receipt = result.getString("status")
            val description = when (receipt) {
                "ACCEPTED" -> t("اعتمد السيرفر العملية بالفعل. استعد أحدث حالة دون تكرار التنفيذ.", "Server accepted this request. Restore the latest state without repeating it.")
                "CLOSED" -> t("لم تُنفذ العملية المُغلقة ولن تُنفذ لاحقًا.", "The closed request was not accepted and cannot execute later.")
                "NOT_FOUND" -> t("لا يوجد إيصال حتى الآن. قد يكون الطلب قيد المعالجة؛ أعد المحاولة أو أغلق الطلب بحاجز السيرفر.", "No receipt yet. The request may be in flight; retry or close it using the server fence.")
                "CONFLICT" -> t("المعرف مرتبط بطلب مختلف. بقي الطلب محفوظًا للتحقق.", "The ID belongs to a different payload. The saved request remains held.")
                "LEGACY" -> t("هذا طلب من إصدار سابق بلا إيصال موحد. لا يمكن إغلاقه بأمان؛ أعد الطلب الأصلي نفسه.", "This older request has no universal receipt. It cannot be safely closed; retry the original request.")
                else -> t("تعذر التحقق من الإيصال. لم نحذف الطلب.", "The receipt could not be verified. The request was retained.")
            }
            if (receipt == "CLOSED") { profile = null; data = null; detail = null }
            render()
            val dialog = AlertDialog.Builder(this).setTitle(t("إيصال العملية", "Operation receipt"))
                .setMessage(description).setNegativeButton(t("إغلاق", "Close"), null)
            when (receipt) {
                "ACCEPTED" -> dialog.setPositiveButton(t("استعادة الحالة", "Restore state")) { _, _ -> retry() }
                "CLOSED" -> dialog.setPositiveButton(t("تحديث", "Refresh")) { _, _ -> if (pending) retry() else refresh() }
                "NOT_FOUND" -> dialog.setPositiveButton(t("إغلاق الطلب غير المنفذ", "Close unaccepted request")) { _, _ ->
                    if (live && pending && !busy) AlertDialog.Builder(this)
                        .setMessage(t("سيمنع السيرفر تنفيذ الطلب مستقبلًا إن لم يكن معتمدًا. لا يلغي هذا أي عملية معتمدة.", "The server will prevent later execution if this request is unaccepted. This does not undo an accepted operation."))
                        .setNegativeButton(t("رجوع", "Back"), null).setPositiveButton(t("تأكيد", "Confirm")) { _, _ -> inspectPending(true) }.show()
                }
            }
            dialog.show()
        }
    }
    private fun pendingControls(parent: LinearLayout) {
        button(parent, t("إعادة الطلب المحفوظ", "Retry saved request"), !busy) { retry() }
        button(parent, t("فحص إيصال العملية", "Check operation receipt"), !busy) { inspectPending() }
    }
    private fun retry() {
        val request = fetch()
        run(t("جارٍ حسم الطلب السابق…", "Resolving the prior request…"), { g ->
            val hadPending = g.hasPending()
            if (hadPending) g.retryPending()
            try { capture(g, request, afterMutation=hadPending) } catch (e: Exception) { if (hadPending) throw AcceptedRefreshError(e) else throw e }
        }) { status = t("حُسم الطلب وتحدثت الحالة.", "Request resolved; state refreshed."); acceptAndShow(it) }
    }
    private fun openCityScene() {
        if ((busy&&!worldReadOnlySync) || pending || profile == null || !live) return
        val route = PreviewCityRoute(slot, externalEmulator)
        if(BuildConfig.BTT_LIVE_SERVER){
            startActivity(route.city(this).putExtra("btt.nav.started",android.os.SystemClock.elapsedRealtime()).addFlags(android.content.Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
            if(this !is BattlefieldActivity)finish()
            return
        }
        busy = true
        status = t("جارٍ فتح المدينة…", "Opening city…")
        render()
        worker.execute {
            try {
                val g = requireNotNull(gateway)
                if (g.hasPending()) throw java.io.IOException("EMULATOR_OPERATION_PENDING")
                g.close()
                gateway = null
                main.post {
                    if (live) {
                        startActivity(route.city(this))
                        finish()
                    }
                }
            } catch (e: Exception) {
                val unresolved = runCatching { gateway?.hasPending() == true }.getOrDefault(false)
                main.post {
                    if (live) {
                        busy = false
                        pending = unresolved
                        status = failure(e)
                        render()
                    }
                }
            }
        }
    }
    private fun swap() {
        if (BuildConfig.BTT_STAGE_PREVIEW) return
        if (BuildConfig.BTT_LIVE_SERVER) return
        if (busy || pending) return
        if (externalEmulator) { switchProfile(if (slot == "A") "B" else "A"); return }
        val accounts = PreviewCityGatewayFactory.practiceSlots.filter { it != slot }
        val names = accounts.map { name ->
            name + " • " + if (name == "E") t("قلعة البداية 5", "Starting castle 5") else t("قلعة البداية 18", "Starting castle 18")
        }
        AlertDialog.Builder(this).setTitle(t("اختر حساب التدريب", "Choose practice profile"))
            .setItems(names.toTypedArray()) { _, which -> switchProfile(accounts[which]) }.setNegativeButton(t("إلغاء", "Cancel"), null).show()
    }
    private fun switchProfile(next: String) {
        if (BuildConfig.BTT_STAGE_PREVIEW) return
        if (BuildConfig.BTT_LIVE_SERVER) return
        if (busy || pending || next == slot) return
        confirm(t("الحساب التجريبي $next", "Demo profile $next"), t("حساب تدريب مستقل؛ لا ينقل تقدم المدينة الشخصية.", "Independent practice profile; no personal city progress is transferred.")) {
            reminderSession = OperationReminderManager.activate(this)
            busy = true; status = t("جارٍ تبديل الحساب…", "Switching profile…"); render()
            worker.execute {
                gateway?.close(); gateway = null
                main.post {
                    if (live) {
                        slot = next; caravanPlannerOpen=false;caravanPlanDraft.clear();mailSection=0;mailPage=0;mailFilter=0;mailMilitaryOnly=false;mailSelectedRef=null;commandReportFilter=0;commandReportPage=0;compensationHistoryPage=0;diplomacyPartner=null; exchangePartner=null; greetedTerm=null; tab = 0; palaceArchiveWeek=null;siegeArchiveWeek=null; charterAfter=null; charterPages.clear(); charterSection=0; exchangeSection=0; exchangePage=0; exchangeFilter=0; prefix = ""; cursor = null; previousPages.clear(); data = null
                        profile = null; detail = null; directory = null; world = null; palace = null; province=null; royalEvents=null; allianceCharters=null;allianceExchange=null;diplomatic=null;frontierPublic=null;frontierRegion=null;kingdoms=null;royalCourt=null;royalDispatches=null;compensationData=null
                        sectorChoice = null; worldPose = null; sectorIntentRealm=null; worldLandSelection=false; sectorPages.clear(); territoryMode=false;coordinationMode=false;territoryPage=0;territoryOwnedPage=0;territorySection=0;territoryData=null; kingdomSection = 0; occasionSection=0; workSection = 0; armySection=8; armyTroop="INFANTRY"; armyHero=1; armySlot=1; progressSection=0; civicSection=0; operationSection=0; provinceRegion=null;provinceWorkIndex=0;provinceShowPersonal=false;provinceSeatMode=false;seatAwardWeek=null; showTripHistory = false
                        pending = false; busy = false; refresh()
                    }
                }
            }
        }
    }
    private fun switchConnection() {
        if (BuildConfig.BTT_STAGE_PREVIEW) return
        if (BuildConfig.BTT_LIVE_SERVER) return
        if (busy || pending) return
        val next = !externalEmulator
        val message = if (next) t("هذا المسار يحتاج محاكي Firebase على حاسوب وربط منافذ USB. حفظ التدريب لن يُرسل إليه.", "Requires a running Firebase emulator and USB port forwarding. Practice saves are not sent.")
            else t("عالم تدريب داخل الهاتف يعمل دون اتصال. حساباته منفصلة عن المحاكي وعن المدينة الشخصية.", "On-device practice works offline. Profiles are separate from the emulator and personal city.")
        confirm(t("تغيير بيئة الاختبار", "Change test environment"), message) {
            startActivity(android.content.Intent().setClassName(packageName,"com.zeekoltd.breakthethrones.SharedAllianceActivity").putExtra("externalEmulator", next))
            finish()
        }
    }
    private fun practiceTools() {
        if (BuildConfig.BTT_STAGE_PREVIEW) return
        if (BuildConfig.BTT_LIVE_SERVER) return
        if (busy || pending) return
        if (externalEmulator) { switchConnection(); return }
        val hours = listOf(1, 24, 168)
        val names = arrayOf(t("تقديم ساعة", "Advance one hour"), t("تقديم يوم", "Advance one day"), t("تقديم أسبوع", "Advance one week"),
            t("محاكي Firebase خارجي", "External Firebase emulator"))
        AlertDialog.Builder(this).setTitle(t("أدوات عالم التدريب", "Practice world tools"))
            .setItems(names) { _, i ->
                if (i == 3) switchConnection() else if (data == null) {
                    AlertDialog.Builder(this).setMessage(t("حمّل عالم التدريب أولًا.", "Load the practice world first.")).setPositiveButton(t("إغلاق", "Close"), null).show()
                } else {
                    confirm(names[i], t("يُقدم وقت عالم التدريب لجميع حساباته فقط؛ لا يؤثر على وقت الهاتف أو السيرفر.", "Advances only the shared practice clock for its profiles; does not change device or server time.")) {
                        val request = fetch()
                        run(t("جارٍ تقديم وقت التدريب…", "Advancing practice clock…"), { g ->
                            g.advancePracticeHours(hours[i])
                            try { capture(g, request, afterMutation=true) } catch(e: Exception) { throw AcceptedRefreshError(e) }
                        }) { accept(it); status = t("تم تقديم وقت التدريب.", "Practice clock advanced."); render() }
                    }
                }
            }.setNegativeButton(t("إغلاق", "Close"), null).show()
    }
    private fun mutation(label: String, tag: String? = null, action: (ChamberStrategyGateway) -> Unit) {
        if(BuildConfig.BTT_LIVE_SERVER && tab!=6 && boardFailures>0){android.widget.Toast.makeText(this,t("جارٍ استعادة الاتصال","Reconnecting"),android.widget.Toast.LENGTH_SHORT).show();return}
        val request = fetch(tag)
        run(t("جارٍ تنفيذ الطلب…", "Submitting request…"), { g ->
            if (g.hasPending()) throw java.io.IOException("EMULATOR_OPERATION_PENDING")
            action(g)
            try { capture(g, request, afterMutation=true) } catch (e: Exception) { throw AcceptedRefreshError(e) }
        }) {
            status = label
            if(BuildConfig.BTT_LIVE_SERVER && tab==6){acceptAndShow(it)}
            else {
                accept(it)
                if (data?.isNull("membership") == false && tab == 1) { tab = 0; detail = null }
                render()
            }
        }
    }
    private fun command(type: String, tag: String, revision: Long, target: String? = null, mode: String? = null) {
        val title = commandName(type)
        val payload = JSONObject().put("type", type).put("tag", tag).put("revision", revision)
            .put("target", target ?: JSONObject.NULL).put("mode", mode ?: JSONObject.NULL)
        confirm(title, "$tag • $title" + (target?.let { "\n" + memberName(it) } ?: "") +
            (mode?.let { "\n" + modeName(it) } ?: "")) {
            mutation(t("تم تأكيد العملية.", "Operation confirmed."), if (tab == 1) tag else null) { g ->
                g.allianceAction(UUID.randomUUID().toString(), payload)
            }
        }
    }
    private fun bg(active: Boolean = false) = GradientDrawable(
        GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(if (active) 0xff76522c.toInt() else 0xff49321f.toInt(), 0xff241810.toInt())
    ).apply { cornerRadius = dp(5).toFloat(); setStroke(dp(1), if (active) 0xffffd479.toInt() else 0xff946d43.toInt()) }
    private fun label(s: String, size: Float = 14f, bold: Boolean = false): TextView = TextView(this).apply {
        text = s; textSize = size; setTextColor(if (bold) 0xffffdf9b.toInt() else 0xfff1e2cb.toInt())
        if (bold) setTypeface(Typeface.DEFAULT, Typeface.BOLD)
        setPadding(dp(4), dp(4), dp(4), dp(4)); gravity = Gravity.CENTER
        setTextIsSelectable(false)
    }
    private fun row(parent: LinearLayout): LinearLayout = LinearLayout(this).also {
        it.orientation = LinearLayout.HORIZONTAL; it.gravity = Gravity.CENTER_VERTICAL
        parent.addView(it, LinearLayout.LayoutParams(-1, -2))
    }
    private fun button(parent: LinearLayout, title: String, enabled: Boolean = true, selected: Boolean = false, click: () -> Unit) {
        val v = label(title, 13f, true).apply {
            minHeight = dp(48); background = bg(selected); isEnabled = enabled && !busy
            alpha = if (isEnabled) 1f else .55f
            isFocusable = isEnabled; isClickable = isEnabled
            setOnClickListener { if (isEnabled && !busy && live) try { click() } catch (e: Exception) { uiError(e) } }
        }
        val horizontal = parent.orientation == LinearLayout.HORIZONTAL
        parent.addView(v, LinearLayout.LayoutParams(if (horizontal) 0 else -1, -2, if (horizontal) 1f else 0f).apply { setMargins(dp(2), dp(3), dp(2), dp(3)) })
    }
    private fun line(parent: LinearLayout, s: String, bold: Boolean = false) { parent.addView(label(s, 14f, bold), LinearLayout.LayoutParams(-1, -2)) }
    private fun card(parent: LinearLayout, name: String, art: Int, subtitle: String = "", deadline: Long? = null): LinearLayout {
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; background = bg(); setPadding(dp(8), dp(7), dp(8), dp(7)) }
        parent.addView(box, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(6); bottomMargin = dp(4) })
        val header = row(box)
        header.addView(ImageView(this).apply { setImageResource(art); scaleType = ImageView.ScaleType.FIT_CENTER }, LinearLayout.LayoutParams(dp(62), dp(62)))
        val title = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }; header.addView(title, LinearLayout.LayoutParams(0, -2, 1f))
        title.addView(label(name, 17f, true))
        if (deadline != null) {
            val caption = if (subtitle.isEmpty()) "" else subtitle + " • "
            val timer = label(caption + timeLeft(deadline), 12f)
            title.addView(timer); timerLabels.add(Triple(timer, deadline, caption))
        } else if (subtitle.isNotEmpty()) title.addView(label(subtitle, 12f))
        return box
    }
    private fun meter(parent: LinearLayout, value: Long, total: Long) {
        parent.addView(ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 1000; progress = if (total > 0) (1000.0 * value / total).toInt().coerceIn(0, 1000) else 0
            progressDrawable = getDrawable(R.drawable.gold_progress_bar)
            contentDescription = "$value / $total"
        }, LinearLayout.LayoutParams(-1, dp(8)))
    }
    private fun confirm(title: String, message: String, yes: () -> Unit) {
        if (busy || pending || !live) return
        AlertDialog.Builder(this).setTitle(title).setMessage(message).setNegativeButton(t("إلغاء", "Cancel"), null)
            .setPositiveButton(t("تأكيد", "Confirm")) { _, _ -> if (live && !busy && !pending) yes() }.show()
    }
    private fun input(title: String, initial: String, number: Boolean = false, allowZero: Boolean = false, accept: (String) -> Unit) {
        val edit = EditText(this).apply {
            inputType = if (number) InputType.TYPE_CLASS_NUMBER else InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS
            filters = arrayOf<InputFilter>(InputFilter.LengthFilter(if (number) 6 else 8)); setSingleLine(true); setText(initial)
        }
        val dialog = AlertDialog.Builder(this).setTitle(title).setView(edit).setNegativeButton(t("إلغاء", "Cancel"), null)
            .setPositiveButton(t("متابعة", "Continue"), null).create()
        dialog.setOnShowListener { dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            val text = edit.text.toString().trim().uppercase(Locale.ROOT)
            if (!number && !Regex("(?:[A-Z][A-Z0-9]{0,7})?").matches(text)) edit.error = t("حروف إنجليزية وأرقام فقط", "English letters and digits only")
            else if (number && (text.toLongOrNull() ?: -1L) < (if(allowZero) 0L else 1L)) edit.error = if(allowZero)t("أدخل إحداثيًا صالحًا", "Enter a valid coordinate") else t("أدخل كمية موجبة", "Enter a positive quantity")
            else { dialog.dismiss(); accept(text) }
        } }
        dialog.show()
    }
    private fun objects(parent: JSONObject?, key: String): List<JSONObject> {
        val a = parent?.optJSONArray(key) ?: return emptyList()
        return (0 until a.length()).mapNotNull { a.optJSONObject(it) }
    }
    private fun memberName(id: String): String = if (id == data?.optString("selfId")) t("أنت", "You") else t("عضو", "Member") + " " + id.take(10).uppercase(Locale.ROOT)
    private fun roleName(role: String) = when (role) { "LEADER" -> t("القائد", "Leader"); "OFFICER" -> t("الضابط", "Officer"); else -> t("عضو", "Member") }
    private fun modeName(mode: String) = if (mode == "OPEN") t("انضمام مفتوح", "Open admission") else t("بطلب قبول", "Approval required")
    private fun commandName(k: String) = when (k) {
        "CREATE" -> t("إنشاء", "Create"); "JOIN" -> t("انضمام", "Join"); "REQUEST" -> t("طلب انضمام", "Request admission")
        "WITHDRAW" -> t("سحب الطلب", "Withdraw request"); "APPROVE" -> t("قبول", "Approve"); "REJECT" -> t("رفض", "Reject")
        "PROMOTE" -> t("ترقية إلى ضابط", "Promote officer"); "DEMOTE" -> t("إعادة إلى عضو", "Demote")
        "TRANSFER" -> t("نقل القيادة", "Transfer leadership"); "REMOVE" -> t("إزالة عضو", "Remove member")
        "LEAVE" -> t("مغادرة التحالف", "Leave alliance"); "CLOSE" -> t("إغلاق التحالف نهائيًا", "Permanently close alliance")
        "MODE" -> t("تعديل نمط الانضمام", "Change admission mode"); else -> k
    }
    private fun resource(k: String) = when (k) { "wheat" -> t("قمح", "Wheat"); "iron" -> t("حديد", "Iron"); else -> t("ذهب", "Gold") }
    private val resourcesList = listOf("wheat", "iron", "gold")
    private fun amounts(obj: JSONObject?): String = resourcesList.joinToString(" • ") { resource(it) + " " + (obj?.optLong(it) ?: 0L) }
    private fun buildingName(k: String) = when (k) {
        "WALLS" -> t("تحصينات القلعة","City fortifications")
        "CASTLE" -> t("القلعة", "Castle"); "FARM_1" -> t("مزرعة القمح", "Wheat farm")
        "MINE_1" -> t("منجم الحديد", "Iron mine"); "GOLD_1" -> t("منجم الذهب", "Gold mine")
        "BARRACKS_1" -> t("ثكنة المشاة", "Infantry barracks"); "BARRACKS_2" -> t("ثكنة الفرسان", "Cavalry barracks")
        "ARCHERY_RANGE" -> t("ثكنة الرماة", "Archery barracks"); "HOSPITAL" -> t("دار الشفاء", "Hospital")
        "ROYAL_CAMP" -> t("المعسكر الملكي", "Royal camp")
        "CONSTRUCTION" -> t("البناء", "Construction"); "ECONOMY" -> t("الاقتصاد", "Economy"); "TRAINING" -> t("التدريب", "Training")
        "AGRICULTURE" -> t("الزراعة", "Agriculture"); "METALLURGY" -> t("علم المعادن", "Metallurgy"); "TREASURY" -> t("الخزينة", "Treasury")
        "ENGINEERING" -> t("الهندسة", "Engineering"); "MEDICINE" -> t("الطب", "Medicine"); "LOGISTICS" -> t("الإمداد", "Logistics"); "SCHOLARSHIP" -> t("العلوم", "Scholarship")
        "QANAT" -> t("القناة", "Qanat"); "GRANARY" -> t("مخازن الحبوب", "Granary"); "FOUNDRY" -> t("المسبك", "Foundry"); "CARAVANSERAI" -> t("خان القوافل", "Caravanserai")
        "MINT" -> t("دار السك", "Mint"); "LIBRARY" -> t("المكتبة", "Library"); "BIMARISTAN" -> t("البيمارستان", "Bimaristan")
        "ROYAL_RESERVOIR" -> t("الخزان الملكي", "Royal reservoir"); "GRAND_BAZAAR" -> t("السوق الكبير", "Grand bazaar"); "OBSERVATORY" -> t("المرصد", "Observatory")
        else -> t("عمل ملكي", "Royal work")
    }
    private fun buildingArt(k: String) = when(k) { "CASTLE" -> R.drawable.btt_art_castle; "FARM_1" -> R.drawable.btt_art_wheat_farm; "MINE_1" -> R.drawable.btt_art_iron_mine; "GOLD_1" -> R.drawable.btt_art_gold_mine; "BARRACKS_1" -> R.drawable.btt_art_infantry; "BARRACKS_2" -> R.drawable.btt_art_cavalry; "ARCHERY_RANGE" -> R.drawable.btt_art_archery; "ROYAL_CAMP" -> R.drawable.btt_art_camp; "CARAVANSERAI", "GRAND_BAZAAR" -> R.drawable.btt_art_caravan; "LIBRARY", "OBSERVATORY" -> R.drawable.btt_art_academy; else -> R.drawable.btt_art_hospital }
    private fun uiError(e: Exception) {
        android.util.Log.e("BTTSharedAlliance", "Shared preview UI", e)
        data = null; profile = null; detail = null; directory = null; world = null; palace = null; province=null; royalEvents=null; allianceCharters=null;allianceExchange=null;diplomatic=null;frontierPublic=null;frontierRegion=null;kingdoms=null;royalCourt=null;royalDispatches=null;compensationData=null
        status = t("تعذر عرض البيانات. حدّث اللوحة دون إعادة العملية.", "Could not display data. Refresh the board without repeating the action.")
        render()
    }
    private fun render() {
        if (!live || !::screen.isInitialized) return
        try { renderContent() } catch (e: Exception) {
            // Known contract failures should not crash the preview or erase a saved request.
            android.util.Log.e("BTTSharedAlliance", "Render shared preview", e)
            data = null; profile = null; detail = null; directory = null; world = null; palace = null; province=null; royalEvents=null; allianceCharters=null;allianceExchange=null;diplomatic=null;frontierPublic=null;frontierRegion=null;kingdoms=null;royalCourt=null;royalDispatches=null;compensationData=null;territoryData=null
            timerLabels.clear(); phaseLabels.clear();frontierPhaseLabels.clear();commandPhaseLabels.clear();royalNoticeLabel=null; royalNoticeUntil=0L; screen.removeAllViews()
            line(screen, t("تعذر عرض البيانات.", "Unable to display data."), true)
            if (pending) pendingControls(screen) else button(screen, t("تحديث", "Refresh")) { refresh() }
            if(!pending && !busy)button(screen,t("سلامة العمليات المحفوظة","Saved work integrity")){recoveryConsole()}
            button(screen, t("رجوع", "Back")) { finish() }
        }
    }
    private fun renderContent() {
        renderEpoch++;boardConnectionLabel=null;pendingStatus129=null
        stopTrafficTracking?.invoke();stopTrafficTracking=null
        timerLabels.clear(); phaseLabels.clear();frontierPhaseLabels.clear();commandPhaseLabels.clear();royalNoticeLabel=null; royalNoticeUntil=0L
        liveMapFrame=null;liveMapShield=null;liveMapNotice=null;viewportMap=null;viewportCaption=null;viewportBalanceLabels.clear()
        screen.removeAllViews()
        val immersiveWorld = BuildConfig.BTT_LIVE_SERVER && tab==6 && worldExpanded
        screen.setPadding(if(immersiveWorld)0 else dp(10),if(immersiveWorld)0 else dp(8),if(immersiveWorld)0 else dp(10),if(immersiveWorld)0 else dp(6))
        if(tab==6 && worldExpanded){renderExpandedWorld();return}
        val head = row(screen)
        button(head, t("رجوع", "Back"), !busy) {
            if (PreviewCityRoute.read(intent) != null && !pending && profile != null) openCityScene() else finish()
        }
        head.addView(label(if(tab in 6..7)t("مجلس المملكة", "Kingdom chamber")else t("مجلس التحالف", "Alliance chamber"), 18f, true), LinearLayout.LayoutParams(0, -2, 2f))
        if(!BuildConfig.BTT_LIVE_SERVER || data==null)button(head, if(BuildConfig.BTT_LIVE_SERVER)t("إعادة الاتصال","Reconnect")else t("تحديث", "Refresh"), !busy && !pending) { refresh(detail?.optJSONObject("alliance")?.optString("tag")) }
        val controls = row(screen)
        controls.addView(label(if (BuildConfig.BTT_LIVE_SERVER) t("المملكة","Kingdom") else if (BuildConfig.BTT_STAGE_PREVIEW) t("اختبار الخادم • حساب معتمد", "Server staging • approved account") else if (externalEmulator) t("محاكي خارجي • الحساب $slot", "External emulator • Profile $slot") else t("عالم تدريب دون اتصال • $slot", "Offline practice world • $slot"), 12f).apply { id = R.id.btt_council_mode }, LinearLayout.LayoutParams(0, -2, 2f))
        if (!BuildConfig.BTT_STAGE_PREVIEW && !BuildConfig.BTT_LIVE_SERVER) button(controls, t("تبديل الحساب", "Switch profile"), !busy && !pending) { swap() }
        if (!BuildConfig.BTT_STAGE_PREVIEW && !BuildConfig.BTT_LIVE_SERVER && !busy && !pending && (!externalEmulator || data == null)) button(screen, if (externalEmulator) t("فتح عالم التدريب دون اتصال", "Open offline practice") else t("أدوات التدريب ووقت المحاكاة", "Practice tools & clock")) { practiceTools() }
        if(BuildConfig.BTT_LIVE_SERVER){val reconnect=label(t("جارٍ استعادة الاتصال…","Reconnecting…"),11f,true).apply{visibility=if(boardFailures>0)View.VISIBLE else View.GONE};boardConnectionLabel=reconnect;screen.addView(reconnect)
            val pendingLabel=label("",11f,true).apply{visibility=View.GONE}
            pendingStatus129=pendingLabel;screen.addView(pendingLabel)
        }
        if (status.isNotEmpty()) line(screen, status, true)
        if (busy) { screen.addView(ProgressBar(this), LinearLayout.LayoutParams(dp(28), dp(28)).apply { gravity = Gravity.CENTER }); return }
        if (pending) { pendingControls(screen); return }
        if(!BuildConfig.BTT_LIVE_SERVER||data==null)button(screen,t("سلامة العمليات المحفوظة","Saved work integrity")){recoveryConsole()}
        if (data == null) { line(screen, if (BuildConfig.BTT_LIVE_SERVER) t("الاتصال بالخادم مطلوب لدخول المملكة.","Server connection required to enter the kingdom.") else if (BuildConfig.BTT_STAGE_PREVIEW) t("الاختبار يعتمد على الخادم فقط؛ لا يوجد حفظ لعبة محلي.", "Server-only staging; no local game save.") else if (externalEmulator) t("اتصال محاكي Firebase فقط؛ لا تُرسل بيانات حساب اللعبة.", "Firebase emulator only; no actual game account data is sent.") else t("هذا العالم مستقل ومحلي؛ لا يحتاج إلى الإنترنت أو Firebase.", "This practice world is local and independent; no internet or Firebase required.")); return }
        royalCourt?.let { court ->
            court.optJSONObject("notice")?.let { notice ->
                val king=court.optString("kingId")
                val caption=when(notice.optString("type")){
                    "ARRIVAL" -> t("أعلن الديوان: دخل ملك المملكة ","The court announces: King ") + memberName(king) + t(" إلى المملكة."," has arrived.")
                    "CROWN" -> t("تم تتويج ملك المملكة ","The kingdom has crowned ") + memberName(king)
                    "SPONSOR" -> t("أعلن الديوان رعاية مناسبة عامة جديدة.","The court announces a new sponsored festival.")
                    else -> t("صدر مرسوم ملكي جديد.","A royal decree has been issued.")
                }
                val lifespan=when(notice.optString("type")){"ARRIVAL"->1800000L;"CROWN"->3600000L;else->7200000L}
                royalNoticeUntil=minOf(notice.getLong("atMs")+lifespan,court.getJSONObject("term").getLong("untilMs"))
                if(serverNow()<royalNoticeUntil) {
                    royalNoticeLabel=label(caption,14f,true).also{screen.addView(it,LinearLayout.LayoutParams(-1,-2))}
                }
            }
        }
        if(!BuildConfig.BTT_LIVE_SERVER)button(screen, t("دخول مدينتي", "Enter my city")) { openCityScene() }
        val titles = listOf(t("العضوية", "Membership"), t("الدليل", "Directory"), t("المشاريع", "Projects"), t("المساعدة", "Help"), t("الأعمال", "City works"), t("البريد والسجل", "Mail & history"), t("العالم", "World"), t("المملكة", "Kingdom"))
        fun selectTab(i:Int){
            tab=i;detail=null
            if(BuildConfig.BTT_LIVE_SERVER && i==6)worldExpanded=true
            if(i==1){cursor=null;previousPages.clear();refresh()}else if(i>=5||i==0&&(territoryMode||coordinationMode))refresh()else render()
        }
        if(BuildConfig.BTT_LIVE_SERVER){
            val icons=listOf(R.drawable.btt_art_alliance,R.drawable.btt_art_world,R.drawable.btt_art_project,R.drawable.btt_art_shield,R.drawable.btt_art_operations,R.drawable.btt_art_mail,R.drawable.btt_art_world,R.drawable.btt_art_palace)
            val scrollNav=HorizontalScrollView(this).apply{isHorizontalScrollBarEnabled=false}
            val strip=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL}
            screen.addView(scrollNav,LinearLayout.LayoutParams(-1,-2));scrollNav.addView(strip,ViewGroup.LayoutParams(-2,-2))
            for(i in titles.indices){
                val item=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL}
                strip.addView(item,LinearLayout.LayoutParams(dp(82),-2))
                imageAction(item,titles[i],icons[i],selected=tab==i){selectTab(i)}
            }
            val trade=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL}
            strip.addView(trade,LinearLayout.LayoutParams(dp(82),-2))
            imageAction(trade,t("الدبلوماسية","Diplomacy"),R.drawable.btt_art_trade,selected=tab==8){openAllianceCharters()}
            scrollNav.post{scrollNav.scrollTo((tab*dp(82)-scrollNav.width/2).coerceAtLeast(0),0)}
        }else{
            for(start in listOf(0,4)){
                val tabs=row(screen)
                for(i in start..start+3)button(tabs,titles[i],selected=tab==i){selectTab(i)}
            }
            button(screen,t("المعاهدات والتجارة والدبلوماسية","Charters, trade & diplomacy"),selected=tab==8){openAllianceCharters()}
        }
        val scroll = ScrollView(this).apply { isFillViewport = true; clipToPadding = false }
        body = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(0, 0, 0, dp(16)) }
        screen.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f)); scroll.addView(body, ViewGroup.LayoutParams(-1, -2))
        populateBoardBody()
    }
    private fun populateBoardBody() {
        when (tab) { 0 -> membership(); 1 -> directory(); 2 -> projects(); 3 -> help(); 4 -> works(); 5 -> history(); 6 -> worldBoard(); 7 -> kingdomBoard(); 8 -> allianceCharterBoard() }
    }
    private fun renderBoardBody():Boolean {
        if(!BuildConfig.BTT_LIVE_SERVER || tab==6 || pending || busy || data==null ||
            !::body.isInitialized || body.parent !is ScrollView || !body.isAttachedToWindow)return false
        val start=android.os.SystemClock.elapsedRealtime()
        return try{
            renderEpoch++
            timerLabels.clear();phaseLabels.clear();frontierPhaseLabels.clear();commandPhaseLabels.clear()
            body.removeAllViews()
            populateBoardBody()
            LivePerformanceTrace.record("board_body_apply",android.os.SystemClock.elapsedRealtime()-start)
            true
        }catch(e:Exception){false}
    }
    private fun membership() {
        val guild = data?.optJSONObject("alliance")
        if (guild == null) {
            val c = card(body, t("انضم إلى تحالف", "Join an alliance"), R.drawable.btt_art_alliance)
            button(c, t("البحث في الدليل", "Browse directory")) { tab = 1; cursor = null; previousPages.clear(); refresh() }
            button(c, t("إنشاء تحالف جديد", "Create alliance")) {
                input(t("رمز التحالف: 3–8 حروف وأرقام", "Alliance tag: 3–8 letters and digits"), "") { tag ->
                    if (!Regex("[A-Z][A-Z0-9]{2,7}").matches(tag)) { status = t("الرمز غير صالح.", "Invalid tag."); render() }
                    else AlertDialog.Builder(this).setTitle(t("طريقة الانضمام", "Admission method"))
                        .setItems(arrayOf(modeName("OPEN"), modeName("APPROVAL"))) { _, which -> command("CREATE", tag, 0L, mode = if (which == 0) "OPEN" else "APPROVAL") }.show()
                }
            }
            return
        }
        if(coordinationMode){coordinationBoard(guild);return}
        if(territoryMode){territoryBoard(guild);return}
        val tag = guild.getString("tag"); val revision = guild.getLong("revision"); val role = guild.optString("role")
        val c = card(body, tag, R.drawable.btt_art_alliance, roleName(role) + " • " + modeName(guild.optString("mode")))
        line(c, t("الأعضاء", "Members") + ": " + guild.optInt("memberCount") + "/" + guild.optInt("memberLimit"))
        meter(c, guild.optLong("memberCount"), guild.optLong("memberLimit"))
        button(c,t("تنسيق التحالف","Alliance coordination")){coordinationMode=true;territoryMode=false;refresh()}
        button(c,t("إدارة أراضي التحالف","Alliance territory")){coordinationMode=false;territoryMode=true;territoryPage=0;territoryOwnedPage=0;territorySection=0;refresh()}
        if (role == "LEADER") {
            button(c, t("تغيير طريقة الانضمام", "Change admission mode")) { command("MODE", tag, revision, mode = if (guild.optString("mode") == "OPEN") "APPROVAL" else "OPEN") }
            button(c, t("إغلاق التحالف", "Close alliance"), guild.optInt("memberCount") == 1) { command("CLOSE", tag, revision) }
        } else button(c, t("مغادرة التحالف", "Leave alliance")) { command("LEAVE", tag, revision) }
        for (m in objects(guild, "members")) {
            val id = m.getString("id"); val mr = m.getString("role")
            val member = card(body, memberName(id), R.drawable.btt_art_shield, roleName(mr))
            if (role == "LEADER" && id != data?.optString("selfId")) {
                val r = row(member)
                if (mr == "MEMBER") button(r, commandName("PROMOTE")) { command("PROMOTE", tag, revision, id) }
                else if (mr == "OFFICER") button(r, commandName("DEMOTE")) { command("DEMOTE", tag, revision, id) }
                button(r, commandName("REMOVE")) { command("REMOVE", tag, revision, id) }
                button(member, commandName("TRANSFER")) { command("TRANSFER", tag, revision, id) }
            }
        }
        if (role == "LEADER" || role == "OFFICER") {
            line(body, t("طلبات الانضمام", "Admission requests"), true)
            val requests = objects(guild, "requests")
            if (requests.isEmpty()) line(body, t("لا توجد طلبات.", "No requests."))
            for (r in requests) {
                val id = r.getString("id"); val applicant = card(body, memberName(id), R.drawable.btt_art_mail)
                val actions = row(applicant)
                button(actions, commandName("APPROVE"), guild.optInt("memberCount") < guild.optInt("memberLimit")) { command("APPROVE", tag, revision, id) }
                button(actions, commandName("REJECT")) { command("REJECT", tag, revision, id) }
            }
        }
    }
    private fun territoryLocate(p:JSONObject){
        tab=6;locate(WorldPoint(p.getInt("x").toFloat(),p.getInt("y").toFloat()))
    }
    private fun territoryOrder(p:JSONObject,q:JSONObject):TerritoryOrder {
        val cost=q.getJSONObject("cost")
        return TerritoryOrder(q.getString("type"),p.getInt("x"),p.getInt("y"),q.getLong("boardRevision"),
            TerritoryFunds(cost.getLong("wheat"),cost.getLong("iron"),cost.getLong("gold")))
    }
    private fun coordinationTitle(kind:CoordinationKind):String=when(kind){
        CoordinationKind.CITY_WORKS->t("أعمال المدينة والمساعدة","City works & help")
        CoordinationKind.PROJECTS->t("مشاريع التحالف","Alliance projects")
        CoordinationKind.REINFORCEMENTS->t("التعزيز والدفاع","Reinforcement & defense")
        CoordinationKind.RALLIES->t("الحشود المشتركة","Alliance rallies")
        CoordinationKind.TERRITORY->t("أراضي التحالف","Alliance territory")
        CoordinationKind.PALACE->t("منافسة القصر","Palace competition")
    }
    private fun coordinationArt(kind:CoordinationKind):Int=when(kind){
        CoordinationKind.CITY_WORKS->R.drawable.btt_art_castle
        CoordinationKind.PROJECTS->R.drawable.btt_art_alliance
        CoordinationKind.REINFORCEMENTS->R.drawable.btt_art_shield
        CoordinationKind.RALLIES->R.drawable.btt_art_legion
        CoordinationKind.TERRITORY->R.drawable.btt_art_governance
        CoordinationKind.PALACE->R.drawable.btt_art_palace
    }
    private fun openCoordinationTarget(kind:CoordinationKind){
        coordinationMode=false
        when(kind){
            CoordinationKind.CITY_WORKS->{tab=3;render()}
            CoordinationKind.PROJECTS->{tab=2;render()}
            CoordinationKind.REINFORCEMENTS->{tab=4;workSection=3;armySection=6;if(BuildConfig.BTT_LIVE_SERVER && data==null)refresh() else render()}
            CoordinationKind.RALLIES->{tab=4;workSection=3;armySection=7;refresh()}
            CoordinationKind.TERRITORY->{tab=0;coordinationMode=false;territoryMode=true;territoryPage=0;territoryOwnedPage=0;territorySection=0;refresh()}
            CoordinationKind.PALACE->{tab=7;kingdomSection=0;refresh()}
        }
    }
    private fun coordinationBoard(guild:JSONObject){
        val head=card(body,t("تنسيق التحالف","Alliance coordination"),R.drawable.btt_art_alliance,guild.getString("tag"))
        val nav=row(head)
        button(nav,t("العضوية","Membership")){coordinationMode=false;render()}
        if(!BuildConfig.BTT_LIVE_SERVER)button(nav,t("تحديث اللوحة","Refresh board")){refresh()}
        val board=guild.optJSONObject("coordination") ?: run{
            line(head,t("حدّث السيرفر إلى الإصدار المطابق.","Update the server to the matching version."));return
        }
        val tag=guild.getString("tag")
        val revision=guild.getLong("revision")
        val boardRevision=board.getLong("revision")
        val snapshotTime=data?.optLong("serverTimeMs",0L) ?: 0L
        require(revision>0L && boardRevision>=0L && snapshotTime>0L)
        fun window(key:String):CoordinationWindow {
            val o=board.getJSONObject(key)
            return CoordinationWindow(if(o.isNull("kind"))null else CoordinationKind.valueOf(o.getString("kind")),
                if(o.isNull("untilMs"))null else o.getLong("untilMs"),o.getLong("nextAtMs"))
        }
        val rows=objects(board,"counts")
        require(rows.size==CoordinationKind.entries.size)
        val counts=CoordinationCounts(board.getInt("memberCount"),rows.associate{CoordinationKind.valueOf(it.getString("kind")) to it.getInt("count")})
        require(counts.membership==guild.getInt("memberCount"))
        val own=window("own")
        val focus=window("focus")
        val staff=board.getBoolean("canSetFocus")
        require(staff==(guild.getString("role") in setOf("LEADER","OFFICER")))
        line(head,t("إشارات نوايا اللعب فقط؛ لا تحجز قوات أو موارد.","Game intents only; they reserve no troops or resources."))
        line(head,t("أعداد الأعضاء عند آخر تحديث","Member counts at last refresh")+" • "+utc(snapshotTime))
        fun edit(kind:CoordinationKind?,lead:Boolean){
            if(!live||pending||busy)return
            val scope=if(lead)focus else own
            if(lead&&!staff || !scope.canSet(kind,serverNow()))return
            val title=if(lead)t("تعديل أولوية التحالف","Change alliance priority")else t("تحديث نيتي","Update my intent")
            val caption=kind?.let(::coordinationTitle) ?: t("مسح الإشارة","Clear signal")
            confirm(title,caption){
                val current=data?.optJSONObject("alliance")
                if(current==null || current.optString("tag")!=tag || current.optLong("revision",-1)!=revision ||
                    current.optJSONObject("coordination")?.optLong("revision",-1)!=boardRevision || !scope.canSet(kind,serverNow())) {
                    refresh();return@confirm
                }
                val payload=JSONObject().put("type",if(lead)"COORDINATION_FOCUS" else "COORDINATION_SIGNAL")
                    .put("tag",tag).put("revision",revision).put("boardRevision",boardRevision).put("kind",kind?.name ?: JSONObject.NULL)
                mutation(t("تم تحديث التنسيق.","Coordination updated.")){g->g.allianceAction(UUID.randomUUID().toString(),payload)}
            }
        }
        fun controls(title:String,w:CoordinationWindow,lead:Boolean){
            val c=card(body,title,R.drawable.btt_art_governance)
            val statusLine=label("",14f,true);c.addView(statusLine)
            val selections=row(c)
            button(selections,t("اختيار","Choose"),!lead||staff){
                val now=serverNow()
                val choices=CoordinationKind.entries.filter{w.canSet(it,now)}
                if(choices.isEmpty()){refresh();return@button}
                AlertDialog.Builder(this).setTitle(title).setItems(choices.map(::coordinationTitle).toTypedArray()){_,which->edit(choices[which],lead)}
                    .setNegativeButton(t("إلغاء","Cancel"),null).show()
            }
            button(selections,t("مسح","Clear"),(!lead||staff)&&w.canSet(null,serverNow())){edit(null,lead)}
            val choose=selections.getChildAt(0)
            val clear=selections.getChildAt(1)
            countdownWhileAttached(statusLine){
                val now=serverNow()
                val active=w.active(now)
                val available=live && !busy && !pending && (!lead || staff)
                fun availability(v:View,enabled:Boolean){
                    v.isEnabled=enabled
                    v.isClickable=enabled
                    v.isFocusable=enabled
                    v.alpha=if(enabled)1f else .55f
                }
                availability(choose,available && CoordinationKind.entries.any{w.canSet(it,now)})
                availability(clear,available && w.canSet(null,now))
                statusLine.text=(active?.let(::coordinationTitle) ?: t("غير محدد","Not set"))+
                    (if(active!=null)" • "+duration(requireNotNull(w.untilMs)-now)else "")+
                    (if(now<w.nextAtMs)"\n"+t("يمكن التعديل بعد","Can update in")+" "+duration(w.nextAtMs-now)else "")
                active!=null || now<w.nextAtMs
            }
        }
        if(staff)controls(t("أولوية القيادة","Leadership priority"),focus,true)
        else {
            val c=card(body,t("أولوية القيادة","Leadership priority"),R.drawable.btt_art_governance)
            val statusLine=label("",14f,true);c.addView(statusLine)
            countdownWhileAttached(statusLine){
                val now=serverNow();val active=focus.active(now)
                statusLine.text=(active?.let(::coordinationTitle) ?: t("غير محددة","Not set"))+
                    (if(active!=null)" • "+duration(requireNotNull(focus.untilMs)-now)else "")
                active!=null
            }
        }
        controls(t("نيتي في اللعب","My game intent"),own,false)
        for(kind in CoordinationKind.entries){
            val n=counts.counts.getValue(kind)
            val c=card(body,coordinationTitle(kind),coordinationArt(kind),
                t("الأعضاء الذين اختاروا هذا النشاط","Members choosing this activity")+" • "+n+"/"+counts.membership)
            meter(c,n.toLong(),counts.membership.toLong())
            button(c,t("فتح القسم","Open section")){openCoordinationTarget(kind)}
        }
    }

    private fun territoryBoard(guild:JSONObject){
        val panel=card(body,t("ديوان أراضي التحالف","Alliance territory office")+" • "+guild.getString("tag"),R.drawable.btt_art_alliance)
        button(panel,t("العودة إلى العضوية","Back to membership")){territoryMode=false;territoryData=null;render()}
        val board=territoryData?.optJSONObject("territory")
        if(board==null){button(panel,t("تحميل الأراضي","Load territory")){refresh()};return}
        val snap=profile?:return
        require(board.getString("tag")==guild.getString("tag")&&territoryData?.getLong("playerRevision")==snap.revision)
        val shape=board.getJSONObject("shape");val rows=objects(board,"rows");val edges=objects(board,"expansion")
        line(panel,t("سعة الأراضي","Territory capacity")+" "+shape.getInt("used")+"/"+shape.getInt("capacity"))
        meter(panel,shape.getLong("used"),shape.getLong("capacity"))
        line(panel,t("الراية","Banner")+" Lv."+shape.getInt("level")+" • "+t("أراضٍ مطورة","Developed parcels")+" "+shape.getInt("developed"))
        line(panel,t("إجمالي درجات التطوير","Development levels")+" "+shape.getInt("developmentLevels")+" • "+t("مواقع الحدود","Border sites")+" "+shape.getInt("frontier"))
        board.optJSONObject("contest")?.let{c->
            val fight=card(body,t("منافسة الأراضي الحالية","Current border contest"),R.drawable.btt_art_battle,
                c.getString("challenger")+" / "+c.getString("holder"),c.getLong("endsAtMs"))
            line(fight,t("نقاط التحدي","Challenger score")+" "+c.getLong("challengerScore")+" • "+t("نقاط الدفاع","Holder score")+" "+c.getLong("holderScore"))
            line(fight,t("الأراضي مقفلة حتى اعتماد النتيجة","Territory locked until settlement"),true)
            button(fight,t("فتح موقع المنافسة","Open contest location")){territoryLocate(c)}
        }
        board.optJSONObject("seat")?.let{seat->
            val region=seat.getInt("region")
            val council=card(body,t("مجلس الإقليم","Regional seat"),R.drawable.btt_art_governance,ProvincePresentation.region(region))
            line(council,t("الأراضي في إقليم الراية","Parcels in banner region")+" "+seat.getInt("parcels")+"/"+seat.getInt("required"))
            val castle=snap.state.getJSONObject("buildings").getInt("CASTLE")
            line(council,if(seat.optBoolean("eligible")&&castle>=seat.getInt("castle")) t("شروط الأرض والقلعة مستوفاة؛ راجع شروط المشاركة.","Land and castle requirements met; review participation.")
                else t("يتطلب عدد الأراضي أعلاه وقلعة مستوى","Requires the parcel count above and castle level")+" "+seat.getInt("castle"))
            seat.optJSONObject("steward")?.let{line(council,t("التحالف الحاكم للإقليم","Regional steward")+" • "+it.getString("tag"),true)}
            button(council,t("فتح المنافسة الإقليمية","Open regional seat")){provinceSeatMode=true;openProvince(region)}
        }
        val palacePanel=card(body,t("قصر المملكة","Kingdom palace"),R.drawable.btt_art_palace)
        val term=royalCourt?.optJSONObject("term")
        line(palacePanel,if(royalCourt==null)t("افتح الديوان للتحقق من العرش","Open the court to check the throne") else if(term==null)t("العرش شاغر","Throne vacant") else t("التحالف المتوج","Crowned alliance")+" • "+term.optString("tag"))
        val links=row(palacePanel)
        button(links,t("مسابقة القصر","Palace campaign")){tab=7;kingdomSection=0;refresh()}
        button(links,t("العرش الملكي","Royal throne")){tab=7;kingdomSection=6;refresh()}
        val validOrders=(rows+edges).mapNotNull{p->
            val q=p.getJSONObject("option")
            if(q.optBoolean("eligible")&&q.getString("type") in setOf("CLAIM_LAND","DEVELOP_LAND"))territoryOrder(p,q) else null
        }
        button(panel,t("خطة ضم وتطوير جماعي","Batch expansion & development"),validOrders.isNotEmpty()){editTerritoryPlan(snap,board,validOrders)}
        if(rows.isEmpty()){
            line(panel,t("لا توجد أراضٍ. اختر موقعًا قريبًا من قلعتك لزرع الراية الأولى.","No parcels. Choose a site near your castle for the first banner."))
            button(panel,t("فتح الخريطة عند القلعة","Open map at castle")){snap.state.optJSONObject("home")?.let{territoryLocate(it)}}
            return
        }
        val options=row(body)
        button(options,t("الأراضي المملوكة","Owned land"),selected=territorySection==0){territorySection=0;render()}
        button(options,t("حدود التوسع","Expansion border"),selected=territorySection==1){territorySection=1;render()}
        fun actions(c:LinearLayout,p:JSONObject,q:JSONObject){
            val type=q.getString("type")
            button(c,fieldTitle(type),q.optBoolean("eligible")){
                quote(forceAction(type,"x" to p.getInt("x"),"y" to p.getInt("y"),"landRevision" to q.getLong("boardRevision")),fieldTitle(type))
            }
            if(!q.optBoolean("eligible"))line(c,blockers(q,"blockers").joinToString(" • "){fieldReason(it)})
            else line(c,amounts(q.optJSONObject("cost")))
        }
        if(territorySection==0){
            val ownPages=((rows.size+7)/8).coerceAtLeast(1)
            territoryOwnedPage=territoryOwnedPage.coerceIn(0,ownPages-1)
            for(p in rows.sortedWith(compareByDescending<JSONObject>{it.optInt("flagLevel")}.thenBy{it.getInt("y")}.thenBy{it.getInt("x")}).drop(territoryOwnedPage*8).take(8)){
            val flag=p.optInt("flagLevel")
            val c=card(body,coordinateText(p.getInt("x"),p.getInt("y")),R.drawable.btt_art_project,
                if(flag>0)t("الراية المركزية","Central banner")+" Lv."+flag else t("درجة التطوير","Development")+" "+p.optInt("development")+"/3")
            if(flag==0)line(c,t("نقاط دفاع الأرض","Border defense points")+" "+p.getLong("defense"))
            if(p.optBoolean("critical"))line(c,t("قطعة محورية لا يمكن تحريرها الآن","Essential parcel cannot be released now"),true)
            button(c,t("تحديد على الخريطة","Locate on map")){territoryLocate(p)}
            actions(c,p,p.getJSONObject("option"))
            actions(c,p,p.getJSONObject("release"))
            }
            val nav=row(body)
            button(nav,t("السابق","Previous"),territoryOwnedPage>0){territoryOwnedPage--;render()}
            nav.addView(label(""+(territoryOwnedPage+1)+"/"+ownPages),LinearLayout.LayoutParams(0,-2,1f))
            button(nav,t("التالي","Next"),territoryOwnedPage+1<ownPages){territoryOwnedPage++;render()}
        }else{
            if(edges.isEmpty())line(body,t("لا توجد حدود قابلة للعرض.","No border sites to display."))
            for(p in edges){
                val c=card(body,coordinateText(p.getInt("x"),p.getInt("y")),R.drawable.btt_art_project,
                    when(p.getString("kind")){"CASTLE"->t("قلعة","Castle");"TERRITORY"->p.optString("tag");else->t("أرض فارغة","Empty land")})
                button(c,t("تحديد على الخريطة","Locate on map")){territoryLocate(p)}
                actions(c,p,p.getJSONObject("option"))
            }
            val page=board.getInt("page");val pages=board.getInt("pages")
            val nav=row(body);button(nav,t("السابق","Previous"),page>0){territoryPage=page-1;refresh()}
            nav.addView(label(""+(page+1)+"/"+pages),LinearLayout.LayoutParams(0,-2,1f))
            button(nav,t("التالي","Next"),page+1<pages){territoryPage=page+1;refresh()}
        }
    }
    private fun editTerritoryPlan(snap:StrategySnapshot,board:JSONObject,orders:List<TerritoryOrder>){
        if(busy||pending||!live||profile?.revision!=snap.revision)return
        val balance=board.getJSONObject("balance");val shape=board.getJSONObject("shape")
        val draft=TerritoryPlanDraft(orders,board.getInt("planLimit"),shape.getInt("capacity")-shape.getInt("used"),
            TerritoryFunds(balance.getLong("wheat"),balance.getLong("iron"),balance.getLong("gold")))
        val stack=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(12),dp(8),dp(12),dp(12))}
        val summary=label("",15f,true);stack.addView(summary)
        val selected=linkedSetOf<Int>()
        val checks=orders.map{p->CheckBox(this).apply{
            text=fieldTitle(p.type)+" • "+coordinateText(p.x,p.y)+"\n"+t("قمح","Wheat")+" "+p.cost.wheat+" • "+t("حديد","Iron")+" "+p.cost.iron+" • "+t("ذهب","Gold")+" "+p.cost.gold
            setTextColor(0xfff1e2cb.toInt());stack.addView(this)
        }}
        val dialog=AlertDialog.Builder(this).setTitle(t("خطة أراضي واحدة","Single territory plan")).setView(ScrollView(this).apply{addView(stack)})
            .setNegativeButton(t("إلغاء","Cancel"),null).setPositiveButton(t("معاينة الخطة","Preview plan"),null).create()
        fun update(){
            val check=draft.check(selected)
            summary.text=t("القطع المختارة","Selected parcels")+" "+selected.size+"/"+draft.limit+" • "+t("الضم","Claims")+" "+check.claims+"/"+draft.free+
                "\n"+t("قمح","Wheat")+" "+check.cost.wheat+" • "+t("حديد","Iron")+" "+check.cost.iron+" • "+t("ذهب","Gold")+" "+check.cost.gold+
                if(check.affordable)"" else "\n"+t("الرصيد غير كافٍ","Insufficient resources")
            dialog.getButton(AlertDialog.BUTTON_POSITIVE)?.isEnabled=check.valid
            for((i,box) in checks.withIndex())if(i !in selected)box.isEnabled=selected.size<draft.limit&&(orders[i].type!="CLAIM_LAND"||check.claims<draft.free)
        }
        dialog.setOnShowListener{
            checks.forEachIndexed{i,box->box.setOnCheckedChangeListener{_,checked->if(checked)selected.add(i)else selected.remove(i);update()}}
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener{
                if(!draft.check(selected).valid||busy||pending||!live)return@setOnClickListener
                if(profile?.revision!=snap.revision){dialog.dismiss();refresh();return@setOnClickListener}
                val steps=JSONArray()
                selected.sorted().forEach{i->val p=orders[i];steps.put(forceAction(p.type,"x" to p.x,"y" to p.y,"boardRevision" to p.boardRevision))}
                dialog.dismiss()
                quote(forceAction("APPLY_TERRITORY_PLAN","tag" to board.getString("tag"),"allianceRevision" to board.getLong("revision"),"steps" to steps),t("اعتماد خطة أراضي التحالف","Confirm alliance territory plan"))
            }
            update()
        }
        dialog.show()
    }
    private fun directory() {
        button(body, t("بحث بالرمز: ", "Search tag: ") + prefix.ifEmpty { t("الكل", "All") }) {
            input(t("بادئة الرمز، أو اتركها فارغة", "Tag prefix, or leave empty"), prefix) {
                prefix = it; cursor = null; previousPages.clear(); detail = null; refresh()
            }
        }
        val selected = detail?.optJSONObject("alliance")
        if (selected != null) {
            val tag = selected.getString("tag"); val revision = selected.getLong("revision")
            val c = card(body, tag, R.drawable.btt_art_alliance, modeName(selected.optString("mode")))
            line(c, t("الأعضاء", "Members") + ": " + selected.optInt("memberCount") + "/" + selected.optInt("memberLimit"))
            if (!selected.optBoolean("closed")) {
                if (selected.optBoolean("requested")) button(c, commandName("WITHDRAW")) { command("WITHDRAW", tag, revision) }
                else if (data?.isNull("membership") == true) {
                    val type = if (selected.optString("mode") == "OPEN") "JOIN" else "REQUEST"
                    button(c, commandName(type), selected.optInt("memberCount") < selected.optInt("memberLimit")) { command(type, tag, revision) }
                }
            } else line(c, t("التحالف مغلق.", "Alliance closed."))
            button(c, t("إغلاق التفاصيل", "Close details")) { detail = null; render() }
        } else if (detail != null) line(body, t("لم يعد التحالف موجودًا.", "Alliance not found."))
        val entries = objects(directory, "entries")
        if (entries.isEmpty()) line(body, t("لا توجد نتائج في هذه الصفحة.", "No results on this page."))
        for (entry in entries) {
            val tag = entry.getString("tag")
            val c = card(body, tag, R.drawable.btt_art_alliance, modeName(entry.optString("mode")) + " • " + entry.optInt("memberCount") + "/" + entry.optInt("memberLimit"))
            button(c, t("عرض التحالف", "Inspect alliance")) { refresh(tag) }
        }
        val pages = row(body)
        button(pages, t("السابق", "Previous"), previousPages.isNotEmpty()) {
            cursor = previousPages.removeAt(previousPages.lastIndex); detail = null; refresh()
        }
        val next = directory?.optString("nextCursor")?.takeIf { directory?.isNull("nextCursor") == false && it.isNotEmpty() }
        button(pages, t("التالي", "Next"), next != null) { previousPages.add(cursor); cursor = next; detail = null; refresh() }
    }
    private fun openAllianceCharters(){
        if(tab!=8){charterAfter=null;charterPages.clear();charterSection=0}
        tab=8;detail=null;refresh()
    }
    private fun exchangeBoard() {
        val board=allianceExchange ?: run { button(body,t("تحميل السوق","Load market")){refresh()};return }
        val foreign = !board.isNull("marketTag") && board.optString("marketTag") != board.optString("membership")
        if (foreign) {
            val partner=board.getString("marketTag")
            val alliance=card(body,t("سوق الشريك","Partner market")+" • "+partner,R.drawable.btt_art_trade)
            button(alliance,t("سوق تحالفي","My alliance market")){exchangePartner=null;exchangeSection=0;exchangePage=0;refresh()}
            button(alliance,t("الدبلوماسية","Diplomacy")){diplomacyPartner=partner;charterSection=5;refresh()}
            if (!board.optBoolean("marketAvailable")) {line(alliance,t("لا توجد معاهدة تجارة سارية.","No active trade accord."),true);return}
            exchangeSection=0
        }
        val access=board.getJSONObject("access")
        val home=if (access.isNull("region")) t("لم تخصص مدينة","No city allocated") else t("إقليم","Region")+" "+(access.getInt("region")+1)
        val header=card(body,t("ديوان المقايضة الإقليمية","Regional barter market"),R.drawable.btt_art_trade,home)
        line(header,t("مقايضة قمح وحديد بنسبة 1:1 • رسوم ثابتة 2% لكل طرف","Wheat and iron barter at 1:1 • fixed 2% fee per side"))
        line(header,t("رصيد التبادل اليومي","Daily exchange volume")+" "+board.getLong("dailyVolume")+"/"+access.getLong("dailyCap"))
        meter(header,board.getLong("dailyVolume"),access.getLong("dailyCap"))
        line(header,t("العروض المحجوزة","Escrowed offers")+" "+objects(board,"own").size+"/"+access.getInt("slots"))
        line(header,t("عمليات مكتملة","Completed exchanges")+" "+board.getLong("completed")+" • "+t("الحجم الكلي","Total volume")+" "+board.getLong("volume"))
        if (board.isNull("membership")) {
            line(header,t("العضوية مطلوبة للنشر والشراء. يمكنك استرداد عروضك القديمة.","Membership is required to post or accept. You may reclaim old offers."))
            button(header,t("فتح العضوية","Open membership")){tab=0;render()}
        }
        if (access.isNull("region")) button(header,t("فتح خريطة المملكة","Open realm map")){tab=6;refresh()}
        val selectors=row(body)
        if (!foreign) for ((i,name) in listOf(t("السوق","Market"),t("نشر عرض","Post"),t("عروضي","My offers"),t("السجل","History")).withIndex()) button(selectors,name,selected=exchangeSection==i){exchangeSection=i;exchangePage=0;render()}
        when(exchangeSection) {
            0 -> {
                val filters=row(body)
                for ((i,name) in listOf(t("الكل","All"),t("القمح","Wheat"),t("الحديد","Iron"),t("متاحة لي","Eligible")).withIndex()) button(filters,name,selected=exchangeFilter==i){exchangeFilter=i;exchangePage=0;render()}
                val rows=objects(board,"offers").filter { o ->
                    when(exchangeFilter){1->o.optString("give")=="wheat";2->o.optString("give")=="iron";3->o.optBoolean("eligible");else->true}
                }
                val pages=((rows.size+11)/12).coerceAtLeast(1)
                exchangePage=exchangePage.coerceIn(0,pages-1)
                if (rows.isEmpty()) line(body,t("لا توجد عروض مطابقة.","No matching offers."))
                for (o in rows.drop(exchangePage*12).take(12)) {
                    val n=o.getLong("amount"); val fee=o.getLong("fee")
                    val c=card(body,resource(o.getString("give"))+" × "+n,R.drawable.btt_art_trade,t("الإقليم","Region")+" "+(o.getInt("region")+1),o.getLong("expiresAtMs"))
                    line(c,t("المطلوب","Requested")+" • "+resource(o.getString("want"))+" "+n+" + "+fee)
                    if (o.optBoolean("own")) line(c,t("عرضك الخاص","Your own offer"))
                    else button(c,t("معاينة المقايضة","Preview exchange"),o.optBoolean("eligible")){
                        val action = if (foreign) forceAction("ACCEPT_TREATY_EXCHANGE","offerId" to o.getString("id"),"partnerTag" to board.getString("marketTag"),"pactRevision" to board.getJSONObject("treaty").getLong("revision")) else forceAction("ACCEPT_EXCHANGE","offerId" to o.getString("id"))
                        quote(action,t("قبول المقايضة","Accept barter"))
                    }
                }
                if (pages>1) {
                    val page=row(body)
                    button(page,t("السابق","Previous"),exchangePage>0){exchangePage--;render()}
                    page.addView(label("${exchangePage+1}/$pages"),LinearLayout.LayoutParams(0,-2,1f))
                    button(page,t("التالي","Next"),exchangePage+1<pages){exchangePage++;render()}
                }
            }
            1 -> {
                for (lot in objects(access,"lots")) {
                    val tier=lot.getInt("tier");val n=lot.getLong("amount");val fee=lot.getLong("fee")
                    val c=card(body,t("دفعة","Lot")+" "+tier+" • "+n,R.drawable.btt_art_caravan,t("الرسوم","Fee")+" "+fee)
                    line(c,t("القلعة","Castle")+" "+access.getInt("castle")+"/"+lot.getInt("castle")+" • "+t("المحطة","Station")+" "+access.getInt("station")+"/"+lot.getInt("station"))
                    line(c,t("المهام المحلية","Local missions")+" "+access.getInt("frontier")+"/"+lot.getInt("frontier"))
                    val enabled=lot.optBoolean("eligible") && !board.isNull("membership") && objects(board,"own").size<access.getInt("slots")
                    for (kind in listOf("wheat","iron")) button(c,t("عرض","Offer")+" "+resource(kind)+" "+n,enabled){
                        quote(forceAction("POST_EXCHANGE","give" to kind,"tier" to tier),t("حجز العرض 24 ساعة","Escrow offer for 24 hours"))
                    }
                }
                line(body,t("يُحجز كامل المعروض ويُخصم رسم النشر فورًا. عند الإلغاء يُسترد المعروض فقط.","The offered amount is escrowed and the posting fee deducted immediately. Cancellation returns the lot only."))
            }
            2 -> {
                if (objects(board,"own").isEmpty()) line(body,t("لا توجد موارد محجوزة.","No resources in escrow."))
                for (o in objects(board,"own")) {
                    val c=card(body,resource(o.getString("give"))+" × "+o.getLong("amount"),R.drawable.btt_art_treasury,o.getString("tag"),o.getLong("expiresAtMs"))
                    if (o.optBoolean("expired")) line(c,t("انتهت الصلاحية؛ استرد الموارد.","Expired; reclaim your resources."),true)
                    else if (!o.optBoolean("membershipValid")) line(c,t("تغيرت العضوية؛ استرد مواردك.","Membership changed; reclaim your resources."),true)
                    button(c,t("إلغاء واسترداد المعروض","Cancel and reclaim lot")){
                        quote(forceAction("CANCEL_EXCHANGE","offerId" to o.getString("id")),t("استرداد الموارد المحجوزة","Return escrowed resources"))
                    }
                }
            }
            else -> {
                for (h in objects(board,"history").asReversed()) {
                    val status=when(h.getString("status")){"TRADED"->t("مكتملة","Traded");"EXPIRED"->t("منتهية ومستردة","Expired and reclaimed");else->t("ملغاة","Cancelled")}
                    val c=card(body,status,R.drawable.btt_art_treasury,utc(h.getLong("atMs")))
                    line(c,h.getString("tag")+" • "+resource(h.getString("give"))+" • "+t("الدفعة","Lot")+" "+h.getInt("tier"))
                }
            }
        }
    }
    private fun charterQuote(board:JSONObject,c:JSONObject,title:String){
        val revision=board.getLong("playerRevision")
        run(t("جارٍ حساب شروط المعاهدة…","Checking charter requirements…"),{it.previewAllianceCharter(c,revision)}){q->
            showAfterPreview()
            val changes=q.getJSONObject("itemDelta")
            val items=changes.keys().asSequence().joinToString("\n"){itemName(it)+" +"+changes.getLong(it)}
            val note=when(c.getString("type")){
                "OPEN" -> t("مسار واحد ثابت لهذا الأسبوع؛ لا يمكن استبداله بعد الفتح.","One fixed route for this week; it cannot be replaced after opening.")
                "ENROLL" -> t("مشاركة واحدة للحساب في الأسبوع. يحتسب العمل المكتمل بعد التسجيل فقط.","One enrollment per account per week. Only work completed after enrollment counts.")
                "REPORT" -> t("يُرحّل الإنجاز المثبت من حسابك إلى سجل التحالف.","Verified personal progress is recorded in the alliance ledger.")
                else -> t("المكافأة ثابتة وتستلم مرة واحدة.","Fixed reward, claimed once.")
            }
            confirm(title,amounts(q.getJSONObject("balanceDelta"))+"\n"+items+"\n"+note){
                mutation(t("تم اعتماد المعاهدة.","Charter action accepted.")){it.allianceCharterAction(c,revision)}
            }
        }
    }
    private fun charterStages(parent:LinearLayout,board:JSONObject,round:JSONObject,progress:JSONObject?=null,requirements:Boolean=false){
        val route=round.getString("route")
        for(st in objects(round,"stages")){
            val tier=st.getInt("tier")
            val c=card(parent,t("المرحلة","Stage")+" "+tier,AllianceCharterPresentation.art(route),
                if(st.optBoolean("complete"))t("اكتملت جماعيًا","Collectively completed")else t("قيد الإنجاز","In progress"))
            val contributed=st.optLong("contributors");val target=st.optLong("target")
            line(c,t("مدن أنجزت المرحلة","Cities completing stage")+" $contributed / $target");meter(c,contributed,target)
            if(requirements||progress!=null){
                val req=st.getJSONObject("requires")
                for(k in req.keys()){
                    val n=req.getLong(k);val current=progress?.optLong(k)?:0L
                    line(c,counterName(k)+" "+current+"/"+n);meter(c,current,n)
                }
            }
            gift(c,st.getJSONObject("reward"))
            val label=when{
                st.optBoolean("claimed")->t("تم الاستلام","Claimed")
                st.optBoolean("canClaim")->t("استلام الاستحقاق","Claim earned reward")
                st.optBoolean("reported")->t("تم ترحيل مساهمتك","Your contribution recorded")
                else->t("لم ترحّل هذه المرحلة","Stage not reported")
            }
            button(c,label,st.optBoolean("canClaim")){
                charterQuote(board,forceAction("CLAIM","week" to round.getLong("week"),"tier" to tier),AllianceCharterPresentation.title(route)+" • "+tier)
            }
        }
    }
    private fun diplomacyReason(code: String) = when(code) {
        "DIPLOMACY_LEADER_REQUIRED" -> t("هذا القرار لقائد التحالف فقط","Alliance leader required")
        "DIPLOMACY_CASTLE_REQUIRED" -> t("قلعة مستوى 8 مطلوبة","Castle level 8 required")
        "DIPLOMACY_MEMBERS_REQUIRED" -> t("عضوان على الأقل في كل تحالف","At least two members per alliance")
        "DIPLOMACY_FLAGS_REQUIRED" -> t("راية قائمة لدى الطرفين","Both alliances need an established banner")
        "DIPLOMACY_CONTEST_ACTIVE" -> t("يجب حسم المنافسة القائمة بين الطرفين","Settle the existing contest between both parties")
        "DIPLOMACY_REOFFER_COOLDOWN" -> t("انتظر 12 ساعة بعد انتهاء الاتفاق","Wait 12 hours after the agreement ends")
        "DIPLOMACY_ACTIVE_FULL" -> t("بلغ أحد الطرفين حد أربع معاهدات","One alliance has four active pacts")
        "DIPLOMACY_OUTGOING_FULL" -> t("بلغت حد ثلاثة عروض صادرة","Three outgoing offers maximum")
        "DIPLOMACY_INCOMING_FULL" -> t("بلغ الشريك حد ستة عروض واردة","Partner has six incoming offers")
        "DIPLOMACY_PARTNER_UNAVAILABLE" -> t("التحالف غير متاح في هذه المملكة","Alliance unavailable in this kingdom")
        "DIPLOMACY_PACT_ACTIVE" -> t("لا يمكن إغلاق التحالف أثناء المعاهدة","Alliance cannot close during a pact")
        else -> t("لا يمكن تنفيذ القرار في الحالة الحالية. حدّث المجلس.","Decision unavailable in the current state. Refresh the chamber.")
    }
    private fun pactKind(kind: String) = if (kind=="TRADE_ACCORD") t("معاهدة تجارة وسلام","Trade and peace accord") else t("معاهدة عدم اعتداء","Non-aggression pact")
    private fun pactPhase(phase: String) = when(phase) {
        "OFFER" -> t("بانتظار القرار","Awaiting decision")
        "ACTIVE" -> t("سارية","Active")
        "NOTICE" -> t("مهلة إنهاء • الحماية سارية","Termination notice • protection active")
        "DECLINED" -> t("مرفوضة","Declined")
        "WITHDRAWN" -> t("مسحوبة","Withdrawn")
        else -> t("منتهية","Expired")
    }
    private fun diplomacyBoard() {
        val board=diplomatic ?: run {button(body,t("تحميل الديوان","Load chamber")){refresh()};return}
        val header=card(body,t("ديوان الدبلوماسية","Diplomatic chamber"),R.drawable.btt_art_alliance)
        if (board.isNull("membership")) {line(header,t("انضم إلى تحالف أولًا","Join an alliance first"));return}
        val own=board.getString("membership")
        val counts=board.getJSONObject("counts")
        line(header,own+" • "+t("سارية","Active")+" "+counts.getInt("active")+"/4")
        line(header,t("صادرة","Outgoing")+" "+counts.getInt("outgoing")+"/3 • "+t("واردة","Incoming")+" "+counts.getInt("incoming")+"/6")
        line(header,t("العرض 24 ساعة، والاتفاق 7 أيام، والإنهاء بإشعار 24 ساعة أو حتى نهاية الاتفاق إن كانت أقرب.","Offer: 24h; pact: 7 days; termination: 24h notice or natural expiry if sooner."))
        button(header,t("فتح علاقة حسب رمز التحالف","Open relation by alliance tag")){
            input(t("رمز التحالف الشريك","Partner alliance tag"),diplomacyPartner ?: ""){raw ->
                val partner=raw.trim().uppercase(java.util.Locale.ROOT)
                if (Regex("[A-Z][A-Z0-9]{2,7}").matches(partner) && partner!=own) {diplomacyPartner=partner;refresh()}
                else {status=t("رمز الشريك غير صالح","Invalid partner tag");render()}
            }
        }
        for (p in objects(board,"relations")) {
            val tag=p.getString("partner")
            val c=card(body,tag,R.drawable.btt_art_alliance,pactKind(p.getString("kind"))+" • "+pactPhase(p.getString("phase")),p.getLong("deadlineMs"))
            button(c,t("عرض العلاقة","View relation")){diplomacyPartner=tag;refresh()}
        }
        val selected=board.optJSONObject("selected") ?: return
        val tag=selected.getString("partner")
        val c=card(body,t("العلاقة مع","Relation with")+" "+tag,R.drawable.btt_art_alliance)
        val pact=selected.optJSONObject("pact")
        if (pact!=null) {
            line(c,pactKind(pact.getString("kind"))+" • "+pactPhase(pact.getString("phase")),true)
            line(c,t("مقدم العرض","Proposer")+" "+pact.getString("proposer")+" • "+utc(pact.getLong("deadlineMs")))
            for (h in objects(pact,"history").asReversed())line(c,pactKind(h.getString("kind"))+" • "+pactPhase(h.getString("resolution"))+" • "+utc(h.getLong("atMs")))
            if (pact.optBoolean("trade")) button(c,t("فتح سوق الشريك","Open partner market")){exchangePartner=tag;charterSection=4;exchangeSection=0;exchangePage=0;exchangeFilter=0;refresh()}
        }
        val phase=pact?.optString("phase") ?: ""
        val options=when(phase) {
            "OFFER" -> if (pact?.optString("proposer")==own) listOf("WITHDRAW") else listOf("ACCEPT","DECLINE")
            "ACTIVE" -> listOf("NOTICE")
            "NOTICE" -> emptyList()
            else -> listOf("PROPOSE")
        }
        for (option in objects(selected,"options").filter { it.getString("type") in options }) {
            val type=option.getString("type")
            val title=when(type) {
                "PROPOSE" -> t("اقتراح معاهدة","Propose pact")
                "ACCEPT" -> t("قبول المعاهدة","Accept pact")
                "DECLINE" -> t("رفض العرض","Decline offer")
                "WITHDRAW" -> t("سحب العرض","Withdraw offer")
                else -> t("إشعار إنهاء المعاهدة","Give termination notice")
            }
            fun submit(kind:String?) {
                val command=JSONObject().put("type",type).put("partner",tag).put("kind",kind ?: JSONObject.NULL).put("revision",selected.getLong("revision"))
                confirm(title,tag+" • "+(kind?.let{pactKind(it)} ?: title)){
                    mutation(t("اعتُمد القرار الدبلوماسي","Diplomatic decision accepted")){g -> g.diplomacyAction(command)}
                }
            }
            if (!option.optBoolean("eligible")) {
                val reasons=option.getJSONArray("blockers")
                for (i in 0 until reasons.length())line(c,diplomacyReason(reasons.getString(i)))
            }
            button(c,title,option.optBoolean("eligible")){
                if (type=="PROPOSE") AlertDialog.Builder(this).setTitle(title).setItems(arrayOf(pactKind("NON_AGGRESSION"),pactKind("TRADE_ACCORD"))){_,i -> submit(if (i==0) "NON_AGGRESSION" else "TRADE_ACCORD")}.show()
                else submit(null)
            }
        }
    }
    private fun allianceCharterBoard(){
        val navigation=row(body)
        button(navigation,t("المعاهدات","Charters"),selected=charterSection in 0..3){
            if (charterSection>=4) { charterSection=0;refresh() }
        }
        button(navigation,t("سوق المقايضة","Barter market"),selected=charterSection==4){
            if (charterSection!=4) { charterSection=4;exchangePartner=null;refresh() }
        }
        button(navigation,t("الدبلوماسية","Diplomacy"),selected=charterSection==5){if (charterSection!=5) { charterSection=5;refresh() }}
        if (charterSection==5) { diplomacyBoard();return }
        if (charterSection==4) { exchangeBoard();return }
        val board=allianceCharters?:run{button(body,t("تحميل المعاهدات","Load charters")){refresh()};return}
        val summary=card(body,t("ديوان المعاهدات","Charter chamber"),R.drawable.btt_art_alliance,
            if(board.isNull("membership"))t("لا عضوية حالية","No current alliance")else board.getString("membership"),board.getLong("endAtMs"))
        line(summary,t("عمل فردي موثق • إنجاز جماعي • استحقاقات لا تنتهي","Verified personal work • collective completion • permanent entitlements"))
        line(summary,t("المملكة","Realm")+" "+board.optInt("realmLevel")+" • "+t("المشاريع","Projects")+" "+board.optInt("projectLevel")+"/10")
        val prestige=board.optJSONObject("prestige")
        if(prestige!=null){
            line(summary,t("سمعة التحالف","Alliance prestige")+" "+prestige.optInt("level")+"/10 • "+t("مراحل مشتركة مكتملة","Collective stages completed")+" "+prestige.optLong("stages"),true)
            if(!prestige.isNull("nextLevelStages"))meter(summary,prestige.optLong("stages"),prestige.optLong("nextLevelStages"))
        }
        val controls=row(body)
        for((i,title) in listOf(t("الدورة","Cycle"),t("تقدمي","Progress"),t("استحقاقاتي","Entitlements"),t("الألقاب","Honors")).withIndex())button(controls,title,selected=charterSection==i){charterSection=i;render()}
        when(charterSection){
            0->{
                val round=board.optJSONObject("current")
                if(round==null){
                    if(board.isNull("membership"))button(body,t("فتح العضوية","Open membership")){tab=0;render()}
                    else{
                        if(!board.optBoolean("hasHome"))button(body,t("تخصيص المدينة على العالم","Allocate city on world")){tab=6;refresh()}
                        val staff=board.optString("role") in listOf("LEADER","OFFICER")
                        if(!staff)line(summary,t("يفتح القائد أو الضابط المسار لهذا الأسبوع.","Leader or officer opens the weekly route."))
                        for(template in objects(board,"templates")){
                            val id=template.getString("id")
                            val c=card(body,AllianceCharterPresentation.title(id),AllianceCharterPresentation.art(id),
                                t("القلعة","Castle")+" "+template.optInt("castle")+" • "+t("المملكة","Realm")+" "+template.optInt("realm")+" • "+t("المشاريع","Projects")+" "+template.optInt("projectLevel")+" • "+t("أختام السمعة","Prestige seals")+" "+template.optInt("prestigeRequired"))
                            for((i,st) in objects(template,"stages").withIndex()){
                                line(c,t("المرحلة","Stage")+" "+(i+1),true)
                                val req=st.getJSONObject("requires")
                                for(k in req.keys())line(c,counterName(k)+" "+req.getLong(k))
                                gift(c,st.getJSONObject("reward"))
                            }
                            button(c,t("معاينة فتح المعاهدة","Preview opening charter"),staff&&template.optBoolean("eligible")){
                                charterQuote(board,forceAction("OPEN","tag" to board.getString("membership"),"week" to board.getLong("week"),"route" to id,"guildRevision" to board.getLong("guildRevision")),AllianceCharterPresentation.title(id))
                            }
                        }
                        button(body,t("فتح مشاريع التحالف","Open alliance projects")){tab=2;render()}
                    }
                }else{
                    val route=round.getString("route")
                    val c=card(body,AllianceCharterPresentation.title(route),AllianceCharterPresentation.art(route),t("المدن المسجلة","Enrolled cities")+" "+round.optInt("participants"),round.getLong("endAtMs"))
                    if(!board.isNull("ownWeek"))line(c,t("مشاركتك لهذا الأسبوع","Your weekly enrollment")+" • "+board.getString("ownWeek"))
                    button(c,t("معاينة التسجيل المجاني","Preview free enrollment"),board.optBoolean("canEnroll")){
                        charterQuote(board,forceAction("ENROLL","tag" to round.getString("tag"),"week" to round.getLong("week"),"route" to route),AllianceCharterPresentation.title(route))
                    }
                    charterStages(body,board,round,requirements=true)
                }
            }
            1->{
                val active=board.optJSONObject("active")
                if(active==null)line(summary,t("لا توجد مشاركة مسجلة.","No active enrollment."))
                else{
                    val round=active.getJSONObject("round");val route=active.getString("route")
                    val c=card(body,AllianceCharterPresentation.title(route),AllianceCharterPresentation.art(route),active.getString("tag"))
                    line(c,t("المراحل المكتملة","Completed stages")+" "+active.optInt("achieved")+"/3 • "+t("المرحّلة","Reported")+" "+active.optInt("reported"))
                    meter(c,active.optLong("achieved"),3)
                    line(c,t("رحّل تقدمك أثناء استمرار العضوية. الاستحقاقات المثبتة تبقى بعد المغادرة.","Report progress while membership is valid. Recorded entitlements remain after leaving."))
                    if(!active.optBoolean("membershipValid"))line(c,t("تغيرت عضويتك؛ لن يُعتمد تقدم جديد في المعاهدة السابقة.","Membership changed; no new work will be reported to the former charter."),true)
                    button(c,t("معاينة ترحيل التقدم","Preview progress report"),active.optBoolean("canReport")){
                        charterQuote(board,forceAction("REPORT","week" to active.getLong("week")),t("ترحيل الإنجاز","Report achievement"))
                    }
                    charterStages(body,board,round,active.getJSONObject("progress"))
                }
                button(body,t("أعمال المدينة","City works")){tab=4;render()}
                button(body,t("خريطة العالم","World map")){tab=6;refresh()}
            }
            2->{
                val history=objects(board,"history")
                if(history.isEmpty())line(summary,t("لا توجد مشاركات سابقة.","No recorded enrollments."))
                for(round in history.reversed()){
                    val route=round.getString("route")
                    val h=card(body,AllianceCharterPresentation.title(route),AllianceCharterPresentation.art(route),round.getString("tag")+" • "+OccasionPresentation.date(round.getLong("openedAtMs")))
                    charterStages(h,board,round)
                }
                val pages=row(body)
                button(pages,t("السابق","Previous"),charterPages.isNotEmpty()){charterAfter=charterPages.removeAt(charterPages.lastIndex);refresh()}
                val next=board.optString("nextCursor").takeIf{!board.isNull("nextCursor")&&it.isNotEmpty()}
                button(pages,t("التالي","Next"),next!=null){charterPages.add(charterAfter);charterAfter=next;refresh()}
            }
            else->{
                val honors=board.getJSONObject("honors")
                val c=card(body,t("سجل شرف المعاهدات","Charter honors"),R.drawable.btt_art_titles)
                line(c,t("مراحل مستلمة","Claimed stages")+" "+honors.optLong("claims"))
                line(c,t("معاهدات مكتملة","Completed charters")+" "+honors.optLong("finished"))
                line(c,t("أنواع مكتملة","Distinct completed types")+" "+honors.optInt("breadth")+"/5")
                val titles=profile?.derived?.optJSONObject("royalTitles")
                for(e in objects(titles,"entries").filter{it.optString("id") in listOf("PACT_STEWARD","ALLIANCE_LEGATE","ROYAL_ENVOY")}){
                    val id=e.optString("id");val selected=titles?.optString("selected")==id
                    val h=card(body,AllianceCharterPresentation.honor(id),R.drawable.btt_art_titles,t("الإنجاز","Achievement")+" "+e.optLong("progress")+"/"+e.optLong("target"))
                    meter(h,e.optLong("progress"),e.optLong("target"))
                    button(h,if(selected)t("اللقب المختار","Selected title")else t("اختيار اللقب","Select title"),e.optBoolean("unlocked")&&!selected){quote(forceAction("SET_ROYAL_TITLE","title" to id),AllianceCharterPresentation.honor(id))}
                }
            }
        }
        if(!BuildConfig.BTT_LIVE_SERVER)button(body,t("تحديث المعاهدات","Refresh charters")){refresh()}
    }
    private fun projects() {
        val dash = data ?: return
        button(body,t("معاهدات التحالف الأسبوعية","Weekly alliance charters")){openAllianceCharters()}
        val coop = dash.optJSONObject("cooperation")
        if (coop == null) { line(body, t("انضم إلى تحالف لتمويل المشاريع.", "Join an alliance to fund projects.")); return }
        val summary = card(body, t("مستوى التحالف", "Alliance level") + " " + coop.optInt("level") + "/10", R.drawable.btt_art_project)
        line(summary, t("رصيدك", "Your balance") + ": " + amounts(dash.optJSONObject("balance")))
        line(summary, t("مساهمتك", "Your contribution") + ": " + amounts(coop.optJSONObject("personalTotal")))
        line(summary, t("إجمالي مساهمة التحالف", "Alliance contribution") + ": " + amounts(coop.optJSONObject("allianceTotal")))
        for (p in objects(coop, "projects")) {
            val id = p.getString("id")
            val name = when (id) { "GRANARY" -> t("مخازن الحبوب", "Granary"); "CARAVANSERAI" -> t("خان القوافل", "Caravanserai"); else -> t("المكتبة", "Library") }
            val c = card(body, name, when (id) { "GRANARY" -> R.drawable.btt_art_granary; "CARAVANSERAI" -> R.drawable.btt_art_caravan; else -> R.drawable.btt_art_academy },
                t("مراحل مكتملة", "Stages completed") + ": " + p.optInt("completed") + "/3 • " + t("المملكة", "Realm") + " " + p.optInt("realmRequired"))
            if (p.isNull("stage")) { line(c, t("اكتمل المشروع.", "Project completed."), true); continue }
            if (!p.optBoolean("unlocked")) line(c, t("مغلق حتى تحقق شرط المملكة والمشروع السابق.", "Locked until realm and prior project requirements are met."))
            for (key in resourcesList) {
                val funded = p.getJSONObject("funded").optLong(key); val total = p.getJSONObject("cost").optLong(key)
                line(c, resource(key) + ": $funded / $total"); meter(c, funded, total)
                val max = minOf(p.getJSONObject("remaining").optLong(key), dash.getJSONObject("balance").optLong(key), coop.optLong("maxDonation"))
                button(c, t("مساهمة ", "Contribute ") + resource(key), max > 0L && p.optBoolean("unlocked")) {
                    input(t("الكمية (الحد $max)", "Quantity (max $max)"), "", true) { value ->
                        val count = value.toLongOrNull() ?: 0L
                        if (count !in 1..max) { status = t("الكمية تتجاوز الحد.", "Quantity exceeds limit."); render() }
                        else confirm(name, t("مساهمة نهائية غير مستردة", "Final non-refundable contribution") + "\n" + resource(key) + " $count") {
                            val payload = JSONObject().put("tag", coop.getString("tag")).put("project", id).put("stage", p.getInt("stage"))
                                .put("resource", key).put("amount", count).put("expectedRevision", dash.getLong("playerRevision"))
                            mutation(t("تم اعتماد المساهمة.", "Contribution accepted.")) { it.donateAllianceProject(UUID.randomUUID().toString(), payload) }
                        }
                    }
                }
            }
        }
    }
    private fun help() {
        val dash = data ?: return
        if (dash.isNull("membership")) { line(body, t("انضم إلى تحالف لتبادل المساعدة.", "Join an alliance to exchange help.")); return }
        line(body, t("أعمالي المؤهلة", "My eligible works"), true)
        val own = objects(dash, "ownJobs")
        if (own.isEmpty()) button(body, t("فتح أعمال المدينة", "Open city works")) { tab = 4; render() }
        for (j in own) {
            val helpTitle=if(j.optString("kind") in setOf("HEAL","HEAL_GROUP")) t("علاج القوات","Troop treatment") else buildingName(j.optString("target"))
            val c = card(body, helpTitle, R.drawable.btt_art_operations, deadline = j.optLong("endsAtMs"))
            button(c, if (j.optBoolean("canRequest")) t("طلب مساعدة", "Request help") else t("تم تقديم الطلب", "Request already filed"), j.optBoolean("canRequest")) {
                val replacement = objects(dash, "requests").any { it.optString("ownerId") == dash.optString("selfId") && it.optString("jobId") != j.optString("id") }
                val explanation = if (replacement) "\n" + t("طلب جديد يستبدل طلبك السابق، ولا يمكن فتح طلب العمل السابق مرة أخرى.", "A new request replaces your prior request; you cannot reopen that prior job.") else ""
                confirm(t("طلب المساعدة", "Request help"), helpTitle + explanation) {
                    mutation(t("تم تسجيل الطلب.", "Request recorded.")) { it.requestAllianceHelp(j.getString("id")) }
                }
            }
        }
        line(body, t("طلبات الأعضاء", "Member requests"), true)
        val requests = objects(dash, "requests")
        if (requests.isEmpty()) line(body, t("لا توجد طلبات مساعدة نشطة.", "No active help requests."))
        for (j in requests) {
            val helpTitle=if(j.optString("kind") in setOf("HEAL","HEAL_GROUP")) t("علاج القوات","Troop treatment") else buildingName(j.optString("target"))
            val c = card(body, memberName(j.getString("ownerId")), R.drawable.btt_art_operations, helpTitle, deadline = j.optLong("deadline"))
            line(c, t("المساعدات", "Helps") + ": " + j.optInt("helpCount") + "/" + j.optInt("helpLimit"))
            meter(c, j.optLong("usedMs"), j.optLong("budgetMs"))
            button(c, t("تقديم مساعدة", "Give help"), j.optBoolean("canHelp")) {
                confirm(t("تقديم مساعدة", "Give help"), memberName(j.getString("ownerId"))) {
                    mutation(t("تمت المساعدة.", "Help processed.")) { it.giveAllianceHelp(j.getString("ownerId"), j.getString("jobId")) }
                }
            }
        }
    }
    private fun timeLeft(deadline: Long): String {
        val ms = if(tab==6 && world!=null)(deadline-world!!.now()).coerceAtLeast(0L) else profile?.remainingMs(deadline) ?: 0L; val seconds = (ms + 999L) / 1000L
        return String.format(Locale.US, "%d:%02d:%02d", seconds/3600, seconds/60%60, seconds%60)
    }
    private fun works() {
        val snap = profile ?: return
        val c = card(body, if(BuildConfig.BTT_LIVE_SERVER)t("شؤون المدينة","City affairs")else t("أعمال المدينة التجريبية", "Demo city works"), R.drawable.btt_art_castle)
        line(c, amounts(snap.state.optJSONObject("resources")))
        val collection = row(c)
        for (k in resourcesList) button(collection, t("جمع ", "Collect ") + resource(k)) { quote(JSONObject().put("type", "COLLECT_RESOURCE").put("resource", k), resource(k)) }
        val jobs = objects(snap.state, "jobs")
        if (jobs.isNotEmpty()&&!BuildConfig.BTT_LIVE_SERVER) line(c, t("أعد التحديث لتسوية المؤقتات لدى السيرفر.", "Refresh to settle timers on the server."))
        val sections = row(body)
        button(sections,t("العمران","Buildings"),selected=workSection==0){workSection=0;render()}
        button(sections,t("المعالم","Heritage"),selected=workSection==1){workSection=1;render()}
        button(sections,t("الأبحاث","Academy"),selected=workSection==2){workSection=2;render()}
        button(sections,t("القوات","Army"),selected=workSection==3){workSection=3;render()}
        val service=row(body)
        button(service,t("التجارة","Trade"),selected=workSection==4){workSection=4;render()}
        button(service,t("العمليات","Operations"),selected=workSection==5){workSection=5;render()}
        button(service,t("الإمداد","Logistics"),selected=workSection==6){caravanPlannerOpen=false;workSection=6;render()}
        button(body,t("المهام الميدانية","Regional commissions"),selected=workSection==7){workSection=7;refresh()}
        if(workSection==7){frontierBoard(snap);return}
        if(workSection==6){logisticsBoard(snap);return}
        if(workSection==3){militaryBoard(snap);return}
        if(workSection==4){civicBoard(snap);return}
        if(workSection==5){operationBoard(snap);return}
        for (j in jobs) {
            val b = card(body, if(j.optString("kind")=="FRONTIER")FrontierPresentation.target(j.optString("target")) else if(j.optString("kind")=="LOGISTICS")ProvincePresentation.region(j.optInt("target")) else buildingName(j.optString("target")), R.drawable.btt_art_operations, deadline = j.optLong("endsAtMs"))
            if(j.optString("kind")=="FRONTIER")button(b,t("إدارة المهمة","Manage commission")){frontierRegion=j.optString("target").substringBefore(':').toIntOrNull();workSection=7;refresh()} else if(j.optString("kind")=="LOGISTICS")button(b,t("إدارة المحطة","Manage station")){logisticsRegion=j.optInt("target");caravanPlannerOpen=false;workSection=6;render()} else button(b, t("لوحة المساعدة", "Help board")) { tab = 3; render() }
        }
        if(workSection!=0){advancedWorks(snap,workSection==1);return}
        val buildings = snap.state.getJSONObject("buildings")
        for (id in listOf("CASTLE","FARM_1","MINE_1","GOLD_1","BARRACKS_1","BARRACKS_2","ARCHERY_RANGE","HOSPITAL","ROYAL_CAMP")) {
            val b = card(body, buildingName(id), buildingArt(id), t("المستوى", "Level") + " " + buildings.optInt(id))
            if(buildings.optInt(id)<30)button(b,t("معاينة الترقية","Preview upgrade"),jobs.none{it.optString("kind") in setOf("BUILD","HAZM","FORTIFICATION","FORTIFICATION_REPAIR")}){
                quote(forceAction("UPGRADE_BUILDING","building" to id),buildingName(id))
            }else {
                val hazm=objects(snap.derived.optJSONObject("realmProgress"),"hazm").firstOrNull{it.getString("building")==id}
                val next=hazm?.optJSONObject("next")
                line(b,t("حزم","Hazm")+" "+(hazm?.optInt("current")?:0)+"/10")
                if(next!=null){
                    line(b,amounts(next.getJSONObject("cost"))+" • "+duration(next.getLong("durationMs")))
                    line(b,t("مستوى المملكة المطلوب","Required realm")+" "+next.getInt("requiredRealm"))
                    button(b,t("معاينة الحزمة","Preview Hazm"),next.optBoolean("ready")){quote(forceAction("UPGRADE_HAZM","building" to id),buildingName(id))}
                }
            }
        }
        val research = snap.state.optJSONObject("research")
        for (id in listOf("CONSTRUCTION","ECONOMY","TRAINING")) {
            val b = card(body, when(id) { "CONSTRUCTION" -> t("أبحاث البناء", "Construction research"); "ECONOMY" -> t("أبحاث الاقتصاد", "Economy research"); else -> t("أبحاث التدريب", "Training research") }, R.drawable.btt_art_academy,
                t("المستوى", "Level") + " " + (research?.optInt(id) ?: 0))
            button(b, t("معاينة البحث", "Preview research"), jobs.none { it.optString("kind") in setOf("RESEARCH","ACADEMY") }) {
                quote(JSONObject().put("type", "RESEARCH").put("branch", id), t("بحث", "Research"))
            }
        }
    }
    private fun advancedWorks(snap: StrategySnapshot, heritage: Boolean) {
        val entries=objects(snap.derived,if(heritage)"heritage" else "academy")
        if(entries.isEmpty()){line(body,t("لا توجد بيانات متاحة؛ حدّث الحالة.","No records available; refresh."));return}
        val castle=snap.state.getJSONObject("buildings").getInt("CASTLE")
        val research=snap.state.getJSONObject("research")
        val realm=snap.derived.optJSONObject("sharedRealm")?.optInt("level") ?: 0
        val jobs=objects(snap.state,"jobs")
        val occupied=jobs.any{it.optString("kind") in (if(heritage)setOf("HERITAGE") else setOf("RESEARCH","ACADEMY"))}
        val balance=snap.state.getJSONObject("resources")
        for(entry in entries){
            val id=entry.getString("id")
            val title=buildingName(id)
            val art=if(!heritage)R.drawable.btt_art_academy else when(id){
                "QANAT","GRANARY","ROYAL_RESERVOIR" -> R.drawable.btt_art_wheat_farm
                "FOUNDRY" -> R.drawable.btt_art_iron_mine
                "MINT" -> R.drawable.btt_art_gold_mine
                "BIMARISTAN" -> R.drawable.btt_art_hospital
                else -> buildingArt(id)
            }
            val c=card(body,title,art,t("المستوى","Level")+" "+entry.getInt("level")+"/"+(if(heritage)"4" else "5"),
                deadline=if(entry.optBoolean("active"))entry.optLong("endsAtMs") else null)
            val next=entry.optJSONObject("next")
            if(next==null){line(c,t("اكتمل التطوير","Maximum level reached"));continue}
            val requiredCastle=next.getInt("castle")
            val branch=next.getString("branch")
            val requiredResearch=next.getInt("basicLevel")
            line(c,buildingName("CASTLE")+" "+castle+"/"+requiredCastle+" • "+buildingName(branch)+" "+research.optInt(branch)+"/"+requiredResearch)
            val requiredRealm=next.optInt("requiredRealm")
            if(requiredRealm>0)line(c,t("المملكة","Realm")+" "+realm+"/"+requiredRealm)
            if(!next.isNull("requires")){
                val prerequisite=next.getString("requires")
                val level=entries.firstOrNull{it.optString("id")==prerequisite}?.optInt("level") ?: 0
                line(c,buildingName(prerequisite)+" "+level+"/"+next.getInt("requiresLevel"))
            }
            val cost=next.getJSONObject("resources")
            val enough=resourcesList.all{balance.getLong(it)>=cost.getLong(it)}
            line(c,amounts(cost)+" • "+duration(next.getLong("durationMs")))
            if(occupied)line(c,t("طابور العمل مشغول","Work queue occupied"))
            if(!enough)line(c,t("الرصيد غير كافٍ","Insufficient resources"))
            if(id=="CARAVANSERAI")line(c,t("الخانات المتقدمة تتطلب خان 2 وقلعة 12 ثم خان 4 وقلعة 22.","More caravan slots require inn 2/castle 12, then inn 4/castle 22."))
            button(c,t("معاينة التطوير","Preview development"),entry.optBoolean("eligible")&&!occupied&&enough){
                val action=if(heritage)JSONObject().put("type","BUILD_HERITAGE").put("project",id)
                    else JSONObject().put("type","STUDY_ACADEMY").put("study",id)
                quote(action,title)
            }
        }
    }
    private fun soldierName(id:String)=when(id) {
        "INFANTRY"->t("المشاة","Infantry");"CAVALRY"->t("الفرسان","Cavalry");"ARCHER"->t("الرماة","Archers");else->t("وحدات قديمة","Legacy units")
    }
    private fun soldierArt(id:String)=when(id) {
        "INFANTRY"->R.drawable.btt_art_infantry;"CAVALRY"->R.drawable.btt_art_cavalry;"ARCHER"->R.drawable.btt_art_archery;else->R.drawable.btt_art_legion
    }
    private fun heroTitle(id:Int):String {
        val ar=listOf("صقر البيداء","ضرغام الليل","غضب الجبال","رعد الصحراء","سيف العاصفة","كاسر الأمواج","أميرة الحرب","ساحرة المجد","بطل المملكة","قائد المملكة")
        val en=listOf("Desert Falcon","Night Lion","Mountain Wrath","Desert Thunder","Storm Sword","Wave Breaker","War Princess","Glory Witch","Royal champion","Royal commander")
        return if(id in 1..10) t(ar[id-1],en[id-1]) else t("بلا بطل","No hero")
    }
    private fun heroArt(id:Int)=listOf(R.drawable.img_hero_1,R.drawable.img_hero_2,R.drawable.img_hero_3,R.drawable.img_hero_4,R.drawable.img_hero_5,R.drawable.img_hero_6,R.drawable.img_hero_7,R.drawable.img_hero_8,R.drawable.img_hero_9,R.drawable.img_hero_10).getOrNull(id-1) ?: R.drawable.btt_art_heroes
    private fun gearName(id:Int)=when(id) {
        1->t("السيف الملكي","Royal sword");2->t("الفأس الملكية","Royal axe");3->t("الدرع الملكي","Royal shield");4->t("الرمح الملكي","Royal spear");else->t("غير مجهز","None")
    }
    private fun forceAction(type:String,vararg fields:Pair<String,Any>)=JSONObject().put("type",type).apply{for((key,value) in fields)put(key,value)}
    private fun chooseArmy(title:String,options:List<String>,select:(Int)->Unit) {
        if(options.isEmpty()||busy||pending)return
        AlertDialog.Builder(this).setTitle(title).setItems(options.toTypedArray()){_,index->
            if(live&&!busy&&!pending&&index in options.indices)try{select(index)}catch(e:Exception){uiError(e)}
        }.setNegativeButton(t("إغلاق","Close"),null).show()
    }
    private fun forceQuantity(title:String,max:Int,minimum:Int=1,initial:Int=minOf(10,max),select:(Int)->Unit) {
        if(max<minimum||busy||pending)return
        val edit=EditText(this).apply {
            inputType=InputType.TYPE_CLASS_NUMBER; filters=arrayOf<InputFilter>(InputFilter.LengthFilter(5));setSingleLine(true);setText(initial.coerceIn(minimum,max).toString())
        }
        val dialog=AlertDialog.Builder(this).setTitle(title).setMessage("$minimum – $max").setView(edit)
            .setNegativeButton(t("إلغاء","Cancel"),null).setPositiveButton(t("معاينة","Preview"),null).create()
        dialog.setOnShowListener{dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener{
            val value=edit.text.toString().trim().toIntOrNull()
            if(value==null||value !in minimum..max)edit.error="$minimum – $max"
            else {dialog.dismiss();try{select(value)}catch(e:Exception){uiError(e)}}
        }}
        dialog.show()
    }
    private fun forceBlock(id:String)=when(id) {
        "QUEUE_BUSY"->t("الطابور مشغول","Queue occupied");"TIER_LOCKED"->t("الدرجة مغلقة","Tier locked");"CAMP_CAPACITY"->t("المعسكر ممتلئ","Camp full")
        "NOT_ENOUGH_WOUNDED"->t("لا توجد وحدات مصابة","No wounded units");"NOT_ENOUGH_AVAILABLE"->t("وحدات متاحة غير كافية","Not enough available units")
        "INSUFFICIENT_RESOURCES"->t("الرصيد غير كافٍ","Insufficient resources");"FORMATION_OR_HERO_AWAY"->t("التشكيل أو البطل في رحلة","Formation or hero away")
        "FORTIFICATION_REQUIREMENTS" -> t("مستوى القلعة أو المعسكر غير كافٍ","Castle or camp level insufficient")
        "FORTIFICATION_MAX" -> t("التحصينات في أعلى مستوى","Fortifications at maximum level")
        "FORTIFICATION_REPAIR_UNNEEDED" -> t("لا تحتاج التحصينات إلى إصلاح","Fortifications do not need repairs")
        "GARRISON_ALREADY_STATIONED" -> t("توجد حامية دائمة","Standing garrison already assigned")
        "GARRISON_REPLENISH_UNAVAILABLE" -> t("لا يوجد نقص قابل للتعويض الآن","No replenishment available")
        "GARRISON_RELEASE_UNAVAILABLE" -> t("الحامية غير متاحة لفك الحجز","Garrison cannot be released")
        "EMPTY_FORMATION"->t("التشكيل فارغ","Empty formation");"FORMATION_CAPACITY"->t("السعة غير كافية","Formation capacity");"HERO_REQUIRED"->t("يجب تعيين بطل","Assign a hero")
        else->t("تحقق من الشروط","Check requirements")
    }
    private fun arrayStrings(o:JSONObject,key:String):List<String> {
        val a=o.optJSONArray(key)?:return emptyList();return (0 until a.length()).map{a.getString(it)}
    }
    private fun militaryBoard(snap:StrategySnapshot) {
        val board=snap.derived.optJSONObject("military")
        if(board==null){line(body,t("حدّث السيرفر إلى الإصدار المطابق.","Update the server to the matching version."));return}
        val commandNav=row(body)
        button(commandNav,t("قيادة الجيش","Army command"),selected=armySection==8){armySection=8;render()}
        button(commandNav,t("التقارير","Reports"),selected=armySection==9){armySection=9;render()}
        button(body,t("خطة الجاهزية العسكرية","Army readiness plan"),selected=armySection==10){armySection=10;render()}
        button(body,t("خطة القيادة المشتركة","Joint command plan"),selected=armySection==11){armySection=11;render()}
        val titles=listOf(t("القوات","Forces"),t("الأبطال","Heroes"),t("المعدات","Equipment"),t("التشكيلات","Formations"),t("الرحلات","Journeys"),t("الراية","Banner"))
        for(range in listOf(0..2,3..5)){val nav=row(body);for(i in range)button(nav,titles[i],selected=armySection==i){armySection=i;render()}}
        button(body,t("مسيرات القلاع والدفاع","City marches & defense"),selected=armySection==6){armySection=6;render()}
        button(body,t("الحشود والفيالق المشتركة","Alliance rallies"),selected=armySection==7){armySection=7;refresh()}
        when(armySection){0->personnelBoard(snap,board);1->heroBoard(snap,board);2->equipmentBoard(snap,board);3->formationBoard(snap,board);4->journeyBoard(snap);5->trialBoard(snap);6->cityWarBoard(snap);7->rallyBoard(snap);8->commandBoard(snap,board);9->commandReportsBoard(snap,board);10->modernizationBoard(snap);11->commandPlannerBoard(snap)}
    }
    private fun commandKind(k:CorpsKind)=when(k){
        CorpsKind.CITY->t("مسير القلعة","Castle march")
        CorpsKind.RALLY->t("حشد التحالف","Alliance rally")
        CorpsKind.SUPPORT->t("تعزيز الحليف","Allied reinforcement")
        CorpsKind.GARRISON->t("حامية القلعة","Standing garrison")
        CorpsKind.FRONTIER->t("مهمة إقليمية","Provincial mission")
        CorpsKind.WILDLIFE->t("صيد البرية","Wildlife hunt")
        CorpsKind.CONTEST->t("منافسة الأرض","Land contest")
        CorpsKind.PALACE->t("احتلال القصر","Palace occupation")
        CorpsKind.JOURNEY->t("رحلة ملكية","Royal journey")
        CorpsKind.TRIAL->t("تحدي الراية","Banner trial")
    }
    private fun commandArt(k:CorpsKind)=when(k){
        CorpsKind.CITY,CorpsKind.RALLY->R.drawable.btt_art_battle
        CorpsKind.PALACE->R.drawable.btt_art_palace
        CorpsKind.SUPPORT,CorpsKind.GARRISON,CorpsKind.CONTEST->R.drawable.btt_art_legion
        CorpsKind.FRONTIER,CorpsKind.WILDLIFE->R.drawable.btt_art_world
        CorpsKind.JOURNEY->R.drawable.btt_art_caravan
        CorpsKind.TRIAL->R.drawable.btt_art_governance
    }
    private fun commandPhaseName(p:CorpsPhase)=when(p){
        CorpsPhase.OUTBOUND->t("في طريق الذهاب","Outbound")
        CorpsPhase.RETURNING->t("في طريق العودة","Returning")
        CorpsPhase.ASSEMBLY->t("تجميع الحشد","Assembling")
        CorpsPhase.STATIONED->t("متمركز","Stationed")
        CorpsPhase.DEFENDING->t("دفاع محجوز","Defense reserved")
        CorpsPhase.WORKING->t("تنفيذ المهمة","Mission in progress")
        CorpsPhase.RESERVED->t("محجوز للمنافسة","Reserved for contest")
        CorpsPhase.AWAITING->t("بانتظار تحديث السيرفر","Awaiting server update")
    }
    private fun commandPhaseLine(d:CorpsDuty,now:Long):String{
        val phase=d.phaseAt(now)
        val deadline=d.deadline
        return commandPhaseName(phase)+(if(deadline!=null && now<deadline)" • "+duration(deadline-now) else "")
    }
    private fun commandSnapshot(snap:StrategySnapshot,board:JSONObject):CorpsCommandSnapshot? {
        if(!board.has("command"))return null
        return CorpsCommandSnapshot(board,snap.serverMs)
    }
    private fun commandManage(kind:CorpsKind,region:Int?,target:WorldPoint?){
        tab=4;workSection=3
        when(kind){
            CorpsKind.CITY,CorpsKind.SUPPORT,CorpsKind.GARRISON->{armySection=6;render()}
            CorpsKind.RALLY->{armySection=7;refresh()}
            CorpsKind.FRONTIER->{workSection=7;frontierRegion=region;refresh()}
            CorpsKind.WILDLIFE,CorpsKind.CONTEST->{
                if(target!=null){
                    tab=6
                    val x=target.x.toInt();val y=target.y.toInt()
                    sectorChoice=SectorRequest(x/32,y/32);sectorPages.clear();worldPose=WorldCameraPose(target.x,target.y,1.65f)
                    refresh(after={if(tab==6 && world?.request?.cx==x/32 && world?.request?.cy==y/32)openWorldTile(x,y)})
                }else {tab=6;refresh()}
            }
            CorpsKind.PALACE->{tab=7;kingdomSection=0;refresh()}
            CorpsKind.JOURNEY->{armySection=4;render()}
            CorpsKind.TRIAL->{armySection=5;render()}
        }
    }
    private fun commandLocate(point:WorldPoint){
        tab=6;locate(point)
    }
    private fun commandBoard(snap:StrategySnapshot,board:JSONObject){
        val command=commandSnapshot(snap,board)
        if(command==null){line(body,t("يلزم تحديث الخادم لعرض مركز القيادة.","Update the server to display the command center."));return}
        val totals=board.getJSONObject("totals")
        val camp=board.getJSONObject("camp")
        val head=card(body,t("ديوان قيادة الجيش","Army command hall"),R.drawable.btt_art_legion,t("حالة معتمدة من السيرفر","Server-confirmed snapshot"))
        val occupied=camp.getLong("occupied")+camp.getLong("reserved")
        line(head,t("سعة المعسكر","Camp capacity")+" "+occupied+" / "+camp.getLong("capacity"),true);meter(head,occupied,camp.getLong("capacity"))
        fun counts(ar:String,en:String,key:String)=t(ar,en)+" "+totals.getLong(key)
        line(head,counts("متاح","Available","available")+" • "+counts("مصاب","Wounded","wounded"))
        line(head,counts("خارج القلعة أو محجوز","Deployed / reserved","away")+" • "+counts("حامية","Garrison","stationed"))
        line(head,counts("تدريب","Training","training")+" • "+counts("علاج","Healing","healing")+" • "+counts("ترقية","Promoting","promoting"))
        val nav=row(head)
        button(nav,t("القوات والعلاج","Forces & treatment")){armySection=0;render()}
        button(nav,t("الخريطة","World map")){tab=6;refresh()}
        if(!BuildConfig.BTT_LIVE_SERVER)button(nav,t("تحديث","Refresh")){refresh()}
        defenseReadinessCard(snap,board,true)
        val templates=objects(board,"formations")
        for(s in command.slots){
            val f=templates.single{it.getInt("slot")==s.slot}
            val duty=command.duties.firstOrNull{it.slot==s.slot}
            val hero=duty?.hero ?: f.getInt("hero")
            val art=if(hero>0)heroArt(hero) else R.drawable.btt_art_legion
            val status=if(duty!=null)commandKind(duty.kind) else if(f.getBoolean("operational"))t("متاح للإرسال","Available for dispatch") else t("غير جاهز","Not ready")
            val c=card(body,t("الفيلق","Corps")+" "+s.slot,art,status)
            line(c,heroTitle(hero))
            if(duty!=null){
                val phase=label(commandPhaseLine(duty,serverNow()),14f,true);c.addView(phase);commandPhaseLabels.add(phase to duty)
                line(c,t("الوحدات المحجوزة","Committed troops")+" "+duty.unitCount)
                if(duty.pendingWounded>0L)line(c,t("وحدات تنتظر التسوية","Wounded pending settlement")+" "+duty.pendingWounded)
                for((key,n) in duty.units.toSortedMap())line(c,soldierName(key.substringBefore(':'))+" T"+key.substringAfter(':')+" × "+n)
                duty.target?.let{line(c,t("الهدف","Target")+" "+coordinateText(it.x.toInt(),it.y.toInt()))}
                val links=row(c)
                button(links,t("إدارة الالتزام","Manage duty")){commandManage(duty.kind,duty.region,duty.target)}
                duty.position?.let{p->button(links,t("آخر موقع مرصود","Last known location")){commandLocate(p)}}
                line(c,t("التشكيل مقفل حتى انتهاء الحجز على السيرفر.","Preset locked until server releases the duty."))
            }else{
                line(c,t("القالب","Preset")+" "+f.getInt("count")+"/"+f.getInt("capacity")+" • "+t("قوة الوحدات","Unit power")+" "+f.getLong("power"))
                meter(c,f.getLong("count"),f.getLong("capacity"))
                val blockers=arrayStrings(f,"blockers")
                if(blockers.isNotEmpty())line(c,blockers.joinToString(" • "){forceBlock(it)})
                if(s.heroCommittedSlot!=null)line(c,t("البطل ملتزم بالفيلق","Hero committed to corps")+" "+s.heroCommittedSlot)
                val links=row(c)
                button(links,t("إعداد التشكيل","Prepare preset")){armySlot=s.slot;armySection=3;render()}
                if(hero>0)button(links,t("البطل والمعدات","Hero & equipment")){armyHero=hero;armySection=1;render()}
            }
        }
        for(duty in command.duties.filter{it.slot==0}){
            val c=card(body,t("تهديد للقلعة دون فيلق محجوز","Castle threat without a reserved corps"),commandArt(duty.kind),commandKind(duty.kind))
            val phase=label(commandPhaseLine(duty,serverNow()),14f,true);c.addView(phase);commandPhaseLabels.add(phase to duty)
            button(c,t("الدفاع والتعزيزات","Defense & reinforcement")){armySection=6;render()}
        }
        button(body,t("سجل تقارير الجيش","Army report archive")){armySection=9;render()}
    }
    private fun commandReportStatus(code:String)=when(code){
        "VICTORY"->t("انتصار","Victory");"DEFEAT"->t("هزيمة","Defeat")
        "RECALLED"->t("استدعاء","Recalled");"CANCELLED"->t("ملغى","Cancelled")
        "COMPLETE","SUCCESS"->t("مكتمل","Completed");"RETRY"->t("إعادة المحاولة","Retry")
        "EXPIRED"->t("منتهي","Expired");"LATE"->t("وصول متأخر","Late arrival");"LEFT"->t("مغادرة الحشد","Left rally")
        "CLAIMED"->t("استُلمت المكافأة","Reward claimed");"UNCLAIMED"->t("مكافأة غير مستلمة","Reward unclaimed")
        else->when(code){
            "RETURNED"->t("عاد التعزيز","Reinforcement returned")
            "DISMISSED"->t("أُعيد التعزيز","Reinforcement dismissed")
            "STATION_EXPIRED"->t("انتهى التمركز","Station expired")
            else->t("تقرير مسجل","Recorded report")
        }
    }
    private fun reportRealm():String?=profile?.state?.optJSONObject("home")?.optString("realm")?.takeIf{it.isNotEmpty()}
    private fun reportCanLocate(r:CorpsReport)=canLocateMilitaryReport(r.dossier?.realm,reportRealm(),r.target!=null)

    private fun reportSummary(c:LinearLayout,r:CorpsReport){
        line(c,utc(r.atMs)+(if(r.defender)" • "+t("دفاع","Defense") else ""))
        r.unitCount?.let{line(c,t("القوات","Troops")+" "+it)}
        r.wounded?.let{line(c,t("المصابون في التقرير","Reported wounded")+" "+it)}
        r.ownScore?.let{line(c,t("التقييم المثبت في التقرير","Recorded score")+" "+it)}
        r.target?.let{line(c,coordinateText(it.x.toInt(),it.y.toInt()))}
        r.region?.let{line(c,ProvincePresentation.region(it))}
        if(r.kind==CorpsKind.JOURNEY && r.detail!=null)line(c,expeditionSite(r.detail))
        if(r.kind==CorpsKind.TRIAL && r.detail!=null)line(c,t("مرحلة","Stage")+" "+r.detail.substringAfterLast('_'))
        if(r.kind==CorpsKind.WILDLIFE && r.detail!=null)line(c,t("الدرجة","Tier")+" "+r.detail)
        r.dossier?.realm?.let{realm->
            line(c,t("مملكة التقرير","Report kingdom")+" • "+realm.substringAfterLast("-")+
                (if(realm!=reportRealm())" • "+t("مملكة سابقة","Previous kingdom") else ""))
        }
    }
    private fun signedReportResources(values:Map<String,Long>):String=resourcesList.joinToString(" • "){k->
        val value=values.getValue(k);resource(k)+" "+(if(value>0)"+" else "")+value
    }
    private fun showMilitaryDossier(r:CorpsReport){
        val stack=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(12),dp(8),dp(12),dp(12))}
        reportSummary(stack,r)
        r.groupScore?.let{line(stack,t("تقييم الحشد","Rally score")+" "+it)}
        r.opponentScore?.let{line(stack,t("تقييم الطرف الآخر","Opponent score")+" "+it)}
        val d=r.dossier
        if(d!=null){
            d.wildJourney?.let{journey->
                val history=card(stack,t("مسار المهمة المعتمد","Confirmed mission timeline"),R.drawable.btt_art_monster,
                    t("الفيلق","Corps")+" "+journey.slot+" • "+heroTitle(journey.hero))
                line(history,t("المغادرة","Departure")+" • "+utc(journey.start))
                if(journey.recalled==null){
                    line(history,t("الوصول إلى الهدف","Target arrival")+" • "+utc(journey.arrival))
                    line(history,t("نهاية المواجهة","Encounter ends")+" • "+utc(journey.workEnd))
                }else line(history,t("الاستدعاء","Recall")+" • "+utc(journey.recalled))
                line(history,t("العودة إلى القلعة","Return to castle")+" • "+utc(journey.returned),true)
                if(journey.outboundBoostCount+journey.returnBoostCount>0)line(history,t("تسريعات الذهاب / العودة","Outbound / return boosts")+" • "+journey.outboundBoostCount+" / "+journey.returnBoostCount)
            }
            d.from?.let{line(stack,t("نقطة الانطلاق المسجلة","Recorded origin")+" • "+coordinateText(it.x.toInt(),it.y.toInt()))}
            if(r.kind==CorpsKind.SUPPORT && r.detail!=null)line(stack,t("نوع التعزيز","Support type")+" • "+dispatchKind(r.detail))
            d.resourceDelta?.let{line(stack,t("الموارد المعتمدة في التقرير","Recorded resource change")+" • "+signedReportResources(it),true)}
            d.overflow?.let{line(stack,t("فائض غير مضاف","Uncredited overflow")+" • "+signedReportResources(it))}
            d.cargoCapacity?.let{line(stack,t("سعة الحمولة في التقرير","Recorded cargo capacity")+" "+it)}
            val data=JSONObject()
            d.breakdown?.let{data.put("breakdown",it)}
            d.fortWear?.let{data.put("fortWear",it)}
            d.match?.let{data.put("match",it)}
            d.troopReceipt?.let{data.put("troopReceipt",it)}
            r.ownScore?.let{data.put("ownScore",it)};r.groupScore?.let{data.put("groupScore",it)}
            battleBreakdown(stack,data)
        }else line(stack,t("هذا تقرير قديم محدود التفاصيل.","This older report has limited detail."))
        line(stack,t("التقرير للقراءة فقط؛ لا يضيف مكافآت أو يغير القوات.","Read-only report; it does not grant rewards or modify troops."))
        AlertDialog.Builder(this).setTitle(commandKind(r.kind)+" • "+commandReportStatus(r.status))
            .setView(ScrollView(this).apply{addView(stack)}).setPositiveButton(t("إغلاق","Close"),null).show()
    }
    private fun openReportMail(r:CorpsReport){
        val ref=r.dossier?.ref ?: return
        mailSelectedRef=ref;mailPage=0;mailSection=1;tab=5;refresh()
    }
    private fun reportNavigation(c:LinearLayout,r:CorpsReport,fromMail:Boolean){
        val nav=row(c)
        button(nav,t("التفاصيل","Details")){showMilitaryDossier(r)}
        if(!fromMail && r.dossier!=null)button(nav,t("فتح البريد","Open mail")){openReportMail(r)}
        if(fromMail)button(nav,t("أرشيف الجيش","Army archive")){tab=4;workSection=3;armySection=9;commandReportFilter=0;commandReportPage=0;render()}
        if(r.target!=null){
            button(c,t("عرض موقع التقرير","Locate report"),reportCanLocate(r)){
                if(reportCanLocate(r))commandLocate(r.target)
            }
            if(!reportCanLocate(r))line(c,t("لا يمكن فتح إحداثيات تقرير من مملكة غير مؤكدة أو سابقة.","Coordinates from an unconfirmed or previous kingdom cannot be opened."))
        }
        if(!fromMail && r.kind !in setOf(CorpsKind.WILDLIFE,CorpsKind.CONTEST)){
            button(c,t("فتح السجل الأصلي","Open original records")){
                commandManage(r.kind,if(r.kind==CorpsKind.FRONTIER)null else r.region,null)
            }
        }
    }
    private fun commandReportsBoard(snap:StrategySnapshot,board:JSONObject){
        val command=commandSnapshot(snap,board)
        if(command==null){line(body,t("يلزم تحديث الخادم.","Update the server."));return}
        val head=card(body,t("الأرشيف الميداني الخاص","Private field archive"),R.drawable.btt_art_mail,t("أحدث 24 تقريرًا من سجل السيرفر","Latest 24 server records"))
        if(!BuildConfig.BTT_LIVE_SERVER)button(head,t("تحديث التقارير","Refresh reports")){refresh()}
        val filters=row(head)
        listOf(t("الكل","All"),t("الحروب","Wars"),t("المهام","Missions")).forEachIndexed{i,title->
            button(filters,title,selected=commandReportFilter==i){commandReportFilter=i;commandReportPage=0;render()}
        }
        val records=command.reports.filter{r->
            val war=r.kind in setOf(CorpsKind.CITY,CorpsKind.RALLY,CorpsKind.SUPPORT)
            when(commandReportFilter){1->war;2->!war;else->true}
        }
        if(records.isEmpty()){line(head,t("لا توجد تقارير بعد.","No reports yet."));return}
        val page=archivePage(records.size,commandReportPage,6);commandReportPage=page.index
        for(r in records.subList(page.from,page.until)){
            val c=card(body,commandKind(r.kind),commandArt(r.kind),commandReportStatus(r.status))
            reportSummary(c,r);reportNavigation(c,r,false)
        }
        val pager=row(body)
        button(pager,t("السابق","Previous"),page.index>0){commandReportPage--;render()}
        pager.addView(label("${page.index+1} / ${page.total}",12f),LinearLayout.LayoutParams(0,-2,1f))
        button(pager,t("التالي","Next"),page.index+1<page.total){commandReportPage++;render()}
    }
    private fun rallyReason(code:String)=when(code) {
        "RALLY_SAME_CORPS" -> t("اختر فيلقًا مختلفًا","Select another corps")
        "RALLY_MEMBERSHIP_CHANGED" -> t("تغيّرت العضوية، حدّث المجلس","Membership changed, refresh")
        "RALLY_NOT_MEMBER","RALLY_STAFF_REQUIRED" -> t("يتطلب عضوية التحالف وصلاحية القيادة لفتح الحشد أو إطلاقه","Alliance membership and command permission required")
        "RALLY_ACTIVE","RALLY_PARTY_BUSY" -> t("هناك حشد أو مسير قائم","An active rally or march exists")
        "RALLY_CAPACITY" -> t("بلغ الحشد حد الفيالق أو الجنود","Rally corps or troop capacity reached")
        "RALLY_CASTLE_REQUIRED" -> t("يتطلب مستوى قلعة 8","Castle level 8 required")
        "RALLY_RANGE" -> t("الموقع خارج نطاق الحشد","Target beyond rally range")
        "RALLY_LAUNCH_NOT_READY" -> t("يلزم فيلقان على الأقل ومرور دقيقتين قبل الإطلاق","Two corps and two minutes required before launch")
        "RALLY_ASSEMBLY_CLOSED","RALLY_REVISION_CONFLICT","RALLY_SYNC_REQUIRED","RALLY_RECALL_NOT_READY" -> t("تغيرت مرحلة الحشد. حدّث المجلس","Rally phase changed. Refresh the board")
        "RALLY_MEMBERSHIP_LOCKED" -> t("تنتهي المشاركة في الحشد قبل مغادرة التحالف","Finish the rally commitment before leaving the alliance")
        "RALLY_ALREADY_JOINED" -> t("لا يمكن الانضمام مجددًا للحشد نفسه","Cannot rejoin this rally")
        else -> t("تعذر اعتماد الحشد. حدّث الحالة وتحقق من الشروط","Rally unavailable. Check requirements and refresh")
    }
    private fun rallyOutcome(code:String)=when(code) {
        "VICTORY" -> t("انتصار","Victory")
        "DEFEAT" -> t("هزيمة","Defeat")
        "CANCELLED" -> t("إلغاء الحشد","Cancelled")
        "LEFT" -> t("مغادرة الحشد","Left rally")
        "EXPIRED" -> t("انتهاء التجمع","Assembly expired")
        "RECALLED" -> t("استدعاء قبل المواجهة","Recalled before combat")
        else -> t("مغلق","Closed")
    }
    private fun marchBoostButton(parent:LinearLayout,active:JSONObject,actionType:String,idKey:String,phase:String) {
        val options=objects(active,"speedups")
        if (options.isEmpty()) return
        val title=if (phase=="RETURN") t("تسريع العودة","Accelerate return") else t("تسريع الذهاب","Accelerate outbound")
        val deadline=if (phase=="RETURN") active.optLong("returnAtMs") else active.optLong("arriveAtMs")
        button(parent,title,serverNow()<deadline) {
            chooseArmy(title,options.map { q ->
                itemName(q.getString("item"))+" • "+q.getInt("percent")+"% • "+t("يوفر","Saves")+" "+duration(q.getLong("savedMs"))+" • "+t("متاح","Available")+" "+q.getInt("count")
            }) { index ->
                val q=options[index]
                quote(forceAction(actionType,idKey to active.getString("id"),"phase" to phase,"item" to q.getString("item")),title)
            }
        }
    }
    private fun dispatchReason(code:String)=when {
        code.startsWith("RALLY_")->rallyReason(code)
        code.startsWith("MARCH_")->marchReason(code)
        code.startsWith("SUPPORT_")->supportReason(code)
        else->forceBlock(code)
    }

    /** One timer per visible panel. No periodic server reads or automatic orders. */
    private fun countdownWhileAttached(view:View,update:()->Boolean){
        val tick=object:Runnable{
            override fun run(){
                if(!view.isAttachedToWindow || !live)return
                if(update())view.postDelayed(this,1000L)
            }
        }
        view.addOnAttachStateChangeListener(object:View.OnAttachStateChangeListener{
            override fun onViewAttachedToWindow(v:View){v.removeCallbacks(tick);tick.run()}
            override fun onViewDetachedFromWindow(v:View){v.removeCallbacks(tick)}
        })
        if(view.isAttachedToWindow)tick.run()
    }

    private fun rallyLaunchControl(parent:LinearLayout,r:JSONObject,plan:JSONObject,launch:()->Unit){
        val earliest=plan.getLong("launchAtMs")
        val end=r.getLong("expiresAtMs")
        val missing=plan.getInt("missing")
        val control=label("",14f,true).apply{minHeight=dp(48);background=bg(true);isEnabled=false}
        parent.addView(control,LinearLayout.LayoutParams(-1,-2))
        control.setOnClickListener{
            if(live && !pending && !busy && assemblyReady(serverNow(),earliest,end,missing))launch()
        }
        countdownWhileAttached(control){
            val now=serverNow()
            control.isEnabled=!busy && !pending && assemblyReady(now,earliest,end,missing)
            control.alpha=if(control.isEnabled)1f else .65f
            control.text=when{
                now>=end->t("انتهى التجميع، حدّث المجلس","Assembly ended, refresh")
                missing>0->t("فيالق مطلوبة للإطلاق","Corps needed to launch")+" "+missing
                now<earliest->t("يتاح الإطلاق بعد","Launch available in")+" "+duration(earliest-now)
                else->t("إطلاق الحشد","Launch rally")+" • "+t("وصول متوقع","Estimated arrival")+" "+utc(now+plan.getLong("durationMs"))
            }
            now<end
        }
    }

    private fun compareDispatch(title:String,source:JSONObject,key:String,action:(Int)->JSONObject){
        val snapshot=profile ?: return
        if(pending||busy||!live)return
        if(snapshot.revision!=source.optLong("playerRevision",-1)){refresh();return}
        val assembly=source.optJSONObject("rally")
        fun point(value:JSONObject?):WorldPoint? {
            val x=value?.optInt("x",-1) ?: -1
            val y=value?.optInt("y",-1) ?: -1
            return if(x in 0..999 && y in 0..999) WorldPoint(x.toFloat(),y.toFloat()) else null
        }
        val origin=point(snapshot.state.optJSONObject("home"))
        val target=point(assembly?.optJSONObject("target")) ?: point(source)
        val cutoff=assembly?.optLong("expiresAtMs")
        val options=objects(source,key)
        if(options.isEmpty())return
        val corps=objects(snapshot.derived.optJSONObject("military"),"formations").associateBy{it.getInt("slot")}
        val rows=options.map{q->
            val cost=q.getJSONObject("cost")
            val battle=if(key=="reinforcementOptions")q.optJSONObject("battle") else null
            DispatchChoice(q.getInt("slot"),q.getLong("score"),q.optLong("groupMs",q.getLong("durationMs")),
                cost.getLong("wheat"),cost.getLong("iron"),cost.getLong("gold"),q.getBoolean("eligible"),
                battle?.getLong("endsAtMs"),cutoff)
        }
        val base=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(10),dp(6),dp(10),dp(8))}
        val tabs=row(base)
        val content=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val scroll=ScrollView(this).apply{addView(content)}
        base.addView(scroll,LinearLayout.LayoutParams(-1,-2))
        val dialog=AlertDialog.Builder(this).setTitle(title).setView(base)
            .setNegativeButton(t("إغلاق","Close"),null).create()
        val peak=rows.maxOf{it.score}.coerceAtLeast(1)
        val support=key=="reinforcementOptions" || key=="stationOptions"
        fun show(order:DispatchOrder){
            content.removeAllViews()
            tabs.removeAllViews()
            for(mode in DispatchOrder.entries){
                val text=when(mode){
                    DispatchOrder.POWER->t("الأقوى","Power")
                    DispatchOrder.SPEED->t("الأسرع","Speed")
                    DispatchOrder.SUPPLY->t("أقل مؤونة","Supply")
                }
                button(tabs,text,selected=order==mode){show(mode)}
            }
            if(order==DispatchOrder.SUPPLY)line(content,t("حسب القمح ثم الحديد ثم الذهب","By wheat, then iron, then gold"))
            if(key=="swapOptions")line(content,t("تدفع فرق زيادة القوات فقط. تقليل العدد لا يعيد المؤونة ولا يمدّد التجميع.","Only increases cost extra. Reducing troops gives no refund or extra time."))
            if(key=="rallyOptions")line(content,t("مدة المسير بعد الإطلاق تتغير بانضمام فيالق أخرى.","Travel after launch can change as others join."))
            for(choice in sortedChoices(rows,order,serverNow())){
                val slot=choice.slot
                val q=options.single{it.getInt("slot")==slot}
                val box=card(content,t("الفيلق","Corps")+" "+slot,R.drawable.btt_art_legion,
                    heroTitle(q.getInt("hero"))+" • "+t("الجنود","Troops")+" "+q.getInt("count"))
                val formation=corps[slot]
                if(formation!=null && formation.getInt("count")==q.getInt("count") && q.getInt("count")>0){
                    val ranks=ArmyRanks.fromUnits(objects(formation,"units").associate{it.getString("key") to it.getLong("count")})
                    val preview=ArmyPreviewPanel(this,::soldierName)
                    box.addView(preview,LinearLayout.LayoutParams(-1,-2))
                    preview.showPlan(ranks,origin,target)
                }
                line(box,(if(support)t("مساهمة الدفاع","Defense contribution") else t("تقييم الهجوم","Attack score"))+" "+choice.score,true)
                meter(box,choice.score,peak)
                if(q.getInt("count")>0){
                    line(box,t("مدة المسير","Travel time")+" "+duration(q.getLong("durationMs")))
                    if(q.has("groupMs")){
                        line(box,t("مدة الحشد بعد الإطلاق","Group travel after launch")+" "+duration(choice.durationMs))
                        val previous=assembly?.optJSONObject("assembly")?.optLong("durationMs")
                        if(previous!=null && previous!=choice.durationMs){
                            line(box,(if(choice.durationMs>previous)t("تأخير المجموعة","Group delayed by") else t("توفير للمجموعة","Group faster by"))+" "+duration(kotlin.math.abs(choice.durationMs-previous)))
                        }
                        val free=q.getLong("roomAfter")
                        line(box,(if(free>=0)t("أماكن متبقية","Free troop capacity") else t("فائض عن السعة","Over capacity"))+" "+kotlin.math.abs(free))
                    }
                }
                line(box,amounts(q.getJSONObject("cost")))
                if(!choice.eligible)line(box,blockers(q,"blockers").map{dispatchReason(it)}.distinct().joinToString(" • "))
                else {
                    val margin=label("",13f,true)
                    box.addView(margin)
                    button(box,t("معاينة الأمر","Preview order")){
                        if(profile?.revision!=snapshot.revision || !choice.ready(serverNow())){
                            dialog.dismiss();refresh()
                        }else if(!busy && !pending){
                            dialog.dismiss()
                            val command=action(slot)
                            if(BuildConfig.BTT_LIVE_SERVER&&source.optJSONObject("cityTarget")!=null&&key in setOf("attackOptions","reinforcementOptions","stationOptions","rallyOptions"))
                                confirmTileDispatch(source,q,command,title)
                            else quote(command,title)
                        }
                    }
                    val send=box.getChildAt(box.childCount-1)
                    fun status():Boolean {
                        val now=serverNow()
                        val slack=choice.slack(now)
                        val ready=choice.ready(now)
                        send.isEnabled=ready
                        send.alpha=if(ready)1f else .5f
                        margin.text=when{
                            !ready->t("انتهت مهلة الإرسال، حدّث البيانات","Dispatch window closed, refresh")
                            slack!=null->t("مهلة الإرسال قبل فوات الدفاع","Time left to send in time")+" "+duration(slack)
                            choice.assemblyEndMs!=null->t("باقي التجميع","Assembly left")+" "+duration(choice.assemblyEndMs-now)
                            else->t("وصول تقديري عند الإرسال الآن","Estimated arrival if sent now")+" "+utc(now+choice.durationMs)
                        }
                        if(key=="rallyOptions")margin.visibility=View.GONE
                        return ready && key!="rallyOptions"
                    }
                    status()
                    countdownWhileAttached(margin){status()}
                }
            }
            scroll.scrollTo(0,0)
        }
        show(DispatchOrder.POWER)
        dialog.show()
        dialog.window?.setLayout(-1,(resources.displayMetrics.heightPixels*.88f).toInt())
    }

    private fun rallyBoard(snap:StrategySnapshot) {
        val head=card(body,t("قيادة الحشود","Rally command"),R.drawable.btt_art_legion)
        if (!BuildConfig.BTT_STAGE_PREVIEW && !BuildConfig.BTT_LIVE_SERVER && !externalEmulator) line(head, t("تدريب محلي بالقواعد نفسها؛ لا يُنقل إلى السيرفر الحقيقي.", "Local practice uses the same rules; progress is not transferred to the live server."))
        button(head,t("خريطة المملكة","World map")){tab=6;refresh()}
        button(head,t("إعداد الفيالق","Manage corps")){armySection=3;render()}
        val personal=snap.derived.optJSONObject("rally")
        val active=personal?.optJSONObject("active")
        if (active!=null) {
            val phase=active.optString("phase")
            val end=when(phase) {"RETURNING"->active.optLong("returnAtMs");"MARCHING","READY"->active.optLong("arriveAtMs");else->0L}
            val label=when(phase) {"RETURNING"->t("عودة الفيلق","Corps returning");"MARCHING"->t("مسير الحشد","Rally marching");"READY"->t("بانتظار اعتماد النتيجة","Awaiting settlement");else->t("الفيلق في التجمع","Corps assembling")}
            val c=card(body,label,R.drawable.btt_art_battle,"",end.takeIf{it>0L})
            val units=active.getJSONObject("units")
            line(c,t("القوات المحجوزة","Reserved troops")+" "+units.keys().asSequence().sumOf{units.getLong(it)}+" • "+heroTitle(active.optInt("hero")))
            battleBreakdown(c,active)
            if (active.optString("role")=="DEFENDER") line(c,t("دفاع ضد حشد وارد","Defending against incoming rally"),true)
            if (active.optString("role")=="MEMBER" && phase=="RETURNING") marchBoostButton(c,active,"BOOST_RALLY_MARCH","rallyId","RETURN")
        }
        val response=allianceRally
        val r=response?.optJSONObject("rally")
        if (r==null) line(head,t("لا يوجد حشد في تحالفك. قائد التحالف أو الضابط يفتح حشدًا من خريطة المملكة.","No alliance rally. A leader or officer may open one from the map."))
        else {
            val phase=r.getString("phase")
            val deadline=when(phase) {"ASSEMBLY"->r.optLong("expiresAtMs");"MARCHING"->r.optLong("arriveAtMs");else->0L}
            val c=card(body,when(phase) {"ASSEMBLY"->t("تجميع الفيالق","Corps assembly");"MARCHING"->t("الحشد في الطريق","Rally underway");else->rallyOutcome(r.optString("outcome"))},R.drawable.btt_art_battle,"",deadline.takeIf{it>0L})
            val p=r.getJSONObject("target")
            line(c,t("الهدف","Target")+" • "+coordinateText(p.getInt("x"),p.getInt("y")))
            line(c,t("الفيالق","Corps")+" "+r.getInt("members")+"/"+r.getInt("maxMembers")+" • "+t("الجنود","Troops")+" "+r.getInt("units")+"/"+r.getInt("capacity"))
            meter(c,r.getLong("units"),r.getLong("capacity"))
            line(c,t("تقييم الحشد","Rally score")+" "+r.getLong("score"))
            for (e in objects(r,"entries")) line(c,memberName(e.getString("identity"))+" • "+t("فيلق","Corps")+" "+e.getInt("slot")+" • "+e.getInt("count")+" • "+heroTitle(e.getInt("hero")))
            fun action(type:String)=forceAction(type,"rallyId" to r.getString("id"),"rallyRevision" to r.getLong("revision"))
            if (phase=="MARCHING" && r.optBoolean("captainMe") && active!=null && active.optString("id")==r.optString("id")) {
                marchBoostButton(c,active,"BOOST_RALLY_MARCH","rallyId","OUTBOUND")
                if (r.optBoolean("canRecall") && serverNow()<deadline) {
                    button(c,t("استدعاء الحشد","Recall rally")){quote(action("RECALL_RALLY"),t("استدعاء جميع الفيالق","Recall all corps"))}
                }
            }
            if (phase=="ASSEMBLY" && serverNow()<deadline) {
                val schedule=r.optJSONObject("assembly")
                if(schedule!=null){
                    line(c,t("سعة الجنود المتبقية","Remaining troop capacity")+" "+schedule.getInt("freeUnits")+" • "+t("خانات الفيالق","Free corps slots")+" "+schedule.getInt("freeMembers"))
                    line(c,t("مدة المسير الجماعي","Group travel time")+" "+duration(schedule.getLong("durationMs")))
                    if(!r.optBoolean("captainMe") && schedule.getInt("missing")>0)line(c,t("فيالق مطلوبة","Corps needed")+" "+schedule.getInt("missing"))
                }
                if(r.optBoolean("mine") && objects(response,"swapOptions").isNotEmpty()){
                    button(c,t("تبديل فيلقي قبل الانطلاق","Change my corps before launch")){
                        compareDispatch(t("تبديل الفيلق","Change corps"),response,"swapOptions"){slot->action("SWAP_RALLY_CORPS").put("slot",slot)}
                    }
                }
                if(!r.optBoolean("mine") && objects(response,"joinOptions").isNotEmpty()){
                    button(c,t("مقارنة الفيالق للانضمام","Compare joining corps")){
                        compareDispatch(t("الانضمام للحشد","Join rally"),response,"joinOptions"){slot->action("JOIN_RALLY").put("slot",slot)}
                    }
                }
                if (r.optBoolean("captainMe")) {
                    if(schedule!=null)rallyLaunchControl(c,r,schedule){quote(action("LAUNCH_RALLY"),t("إطلاق الحشد","Launch rally"))}
                    else button(c,t("إطلاق الحشد","Launch rally"),r.optBoolean("canLaunch")){quote(action("LAUNCH_RALLY"),t("إطلاق الحشد","Launch rally"))}
                    button(c,t("إلغاء الحشد","Cancel rally")){quote(action("CANCEL_RALLY"),t("إلغاء الحشد","Cancel rally"))}
                } else if (r.optBoolean("mine")) button(c,t("سحب الفيلق","Withdraw corps")){quote(action("LEAVE_RALLY"),t("مغادرة الحشد","Leave rally"))}
                else for (q in objects(response,"joinOptions")) {
                    val slot=q.getInt("slot")
                    button(c,t("ضم الفيلق","Join with corps")+" "+slot+" • "+amounts(q.optJSONObject("cost")),q.optBoolean("eligible")){
                        quote(action("JOIN_RALLY").put("slot",slot),t("الانضمام للحشد","Join rally"))
                    }
                    if (!q.optBoolean("eligible")) line(c,blockers(q,"blockers").joinToString(" • "){if (it.startsWith("RALLY_")) rallyReason(it) else if (it.startsWith("MARCH_")) marchReason(it) else forceBlock(it)})
                }
            }
        }
        if(!BuildConfig.BTT_LIVE_SERVER)button(head,t("تحديث الحشود","Refresh rallies")){refresh()}
        for (e in objects(personal,"reports").asReversed()) {
            val c=card(body,rallyOutcome(e.getString("outcome")),R.drawable.btt_art_battle,utc(e.getLong("atMs")))
            battleBreakdown(c,e)
            line(c,t("قوة فيلقك","Own corps score")+" "+e.getLong("ownScore")+" • "+t("تقييم المجموعة","Group score")+" "+e.getLong("groupScore"))
            line(c,t("الجنود","Troops")+" "+e.getInt("units")+" • "+t("للعلاج","For treatment")+" "+e.getInt("wounded"))
            button(c,t("إدارة القوات والعلاج","Forces and treatment")){armySection=0;render()}
        }
    }
    private fun marchReason(code:String)=when(code){
        "MARCH_TARGET_UNAVAILABLE" -> t("القلعة غير متاحة أو لم تسجل ملكيتها بعد","Castle unavailable or not yet registered")
        "MARCH_TARGET_CHANGED" -> t("تغير مالك الموقع. حدّث الخريطة","Castle occupant changed; refresh the map")
        "MARCH_CASTLE_REQUIRED" -> t("يتطلب مستوى قلعة 8 للطرفين","Castle level 8 required for both cities")
        "MARCH_LEVEL_GAP" -> t("الفارق بين مستويي القلعتين أكبر من الحد المسموح","Castle level gap exceeds the limit")
        "MARCH_RANGE" -> t("القلعة خارج نطاق المسير","Castle beyond march range")
        "MARCH_PARTY_BUSY" -> t("أحد الطرفين مرتبط بحشد أو دفاع قائم","One side has an active rally or defense")
        "MARCH_FLEET_FULL" -> t("بلغت حد الفيالق الصادرة؛ انتظر عودة أحدها أو طوّر القيادة","Outgoing corps limit reached; await a return or develop command")
        "MARCH_TARGET_ALREADY_BOOKED" -> t("يوجد فيلق مخصص لهذا الهدف بالفعل","A corps is already assigned to this target")
        "MARCH_COOLDOWN" -> t("أحد الطرفين في فترة الحماية","One side is in a cooldown period")
        "MARCH_SHIELDED" -> t("توجد حماية قلعة سارية","An active city shield prevents the march")
        "MARCH_PACT_OR_ALLY" -> t("العضوية المشتركة أو المعاهدة تمنع الهجوم","Alliance membership or pact prevents attack")
        "MARCH_SYNC_REQUIRED" -> t("وصل الجيش؛ حدّث لاعتماد النتيجة","Army arrived; refresh to settle the result")
        "PALACE_SIEGE_TRAVEL_REQUIRED","PALACE_SIEGE_DUTY_CHANGED","MARCH_BOOST_PHASE","MARCH_BOOST_NOT_READY" -> t("تغيرت مرحلة المسير؛ حدّث الحالة","March phase changed; refresh")
        "MARCH_BOOST_ITEM_NOT_OWNED" -> t("لا يتوفر عنصر التسريع في المخزون","Speedup item unavailable")
        "MARCH_BOOST_MINIMUM" -> t("الوقت المتبقي أقل من حد التسريع","Remaining time is too short to accelerate")
        "MARCH_BOOST_LIMIT" -> t("بلغت حد التسريع لهذه المرحلة","Acceleration limit reached for this leg")
        "MARCH_NOT_READY" -> t("تغيرت مرحلة المسير. حدّث الحالة","March phase changed; refresh")
        else -> t("لا يمكن اعتماد إجراء المسير. حدّث الحالة","March action unavailable; refresh")
    }
    private fun marchOutcome(code:String)=when(code){
        "VICTORY" -> t("انتصار","Victory")
        "DEFEAT" -> t("هزيمة","Defeat")
        else -> t("استدعاء قبل الوصول","Recalled before arrival")
    }
    private fun supportReason(code:String)=when(code) {
        "SUPPORT_ALLIANCE_REQUIRED" -> t("التعزيز لحلفاء التحالف فقط","Reinforcements require the same alliance")
        "SUPPORT_NO_THREAT" -> t("لا يوجد دفاع قائم يمكن تعزيزه","No active defense can be reinforced")
        "SUPPORT_STATION_THREAT" -> t("القلعة تواجه هجومًا؛ استخدم التعزيز المباشر","Castle has an incoming attack; use direct reinforcement")
        "SUPPORT_STATION_EXTEND_UNAVAILABLE" -> t("لا يمكن تمديد التمركز الآن؛ تحقق من المدة والمؤونة وحالة القلعة","Cannot extend the station now; check its duration, supplies and target")
        "SUPPORT_SYNC_REQUIRED" -> t("انتهى عقد التمركز؛ حدّث الحالة","Station contract expired; refresh status")
        "SUPPORT_TOO_LATE" -> t("لن يصل الفيلق قبل مواجهة القلعة","Corps cannot arrive before the battle")
        "SUPPORT_CAPACITY" -> t("بلغت القلعة سعة التعزيزات","Reinforcement capacity reached")
        "SUPPORT_BUSY" -> t("القلعة أو فيلقها ملتزم بعمل عسكري","City or corps has an active commitment")
        "SUPPORT_MEMBERSHIP_LOCKED" -> t("يجب إنهاء التعزيز القائم قبل تغيير العضوية","Finish active reinforcement before changing membership")
        "SUPPORT_RANGE" -> t("القلعة خارج نطاق التعزيز","Castle beyond support range")
        "SUPPORT_CASTLE_REQUIRED" -> t("يتطلب مستوى قلعة 8 للطرفين","Castle level 8 required for both")
        else -> t("تعذر اعتماد التعزيز. حدّث الحالة","Reinforcement unavailable; refresh")
    }
    private fun supportOutcome(code:String)=when(code) {
        "VICTORY" -> t("دفاع ناجح","Defense victory")
        "DEFEAT" -> t("دفاع خاسر","Defense defeat")
        "LATE" -> t("عودة دون مشاركة — فات الموعد","Returned without joining — late")
        "EXPIRED" -> t("انتهت مدة تمركز الحليف","Station contract expired")
        "DISMISSED" -> t("إرجاع بواسطة الحليف","Dismissed by ally")
        "CANCELLED" -> t("إلغاء المواجهة","Battle cancelled")
        else -> t("استدعاء الفيلق","Recalled")
    }
    private fun supportBoard(snap:StrategySnapshot) {
        val board=snap.derived.optJSONObject("reinforcements") ?: return
        val header=card(body,t("تعزيزات التحالف","Alliance reinforcements"),R.drawable.btt_art_legion)
        val threat=board.optJSONObject("threat")
        if (threat!=null) line(header,t("موعد الدفاع","Defense deadline")+" • "+utc(threat.getLong("endsAtMs")),true)
        val active=board.optJSONObject("active")
        if (active!=null) {
            val phase=active.getString("phase")
            val standing=active.optString("kind")=="STANDING"
            val expiry=active.optLong("stationUntilMs")
            val expired=standing&&phase!="RETURNING"&&expiry<=serverNow()
            val end=if (phase=="RETURNING") active.optLong("returnAtMs") else if(standing&&phase=="STATIONED") expiry else active.optLong("arriveAtMs")
            val name=when(phase) {
                "RETURNING" -> t("عودة التعزيز","Reinforcement returning")
                "STATIONED" -> t("تعزيز متمركز لدى الحليف","Reinforcement stationed")
                else -> t("التعزيز في الطريق","Reinforcement marching")
            }
            val c=card(body,name,R.drawable.btt_art_legion,"",end.takeIf{phase!="STATIONED"||standing})
            val target=active.getJSONObject("to");val units=active.getJSONObject("units")
            line(c,coordinateText(target.getInt("x"),target.getInt("y"))+" • "+heroTitle(active.optInt("hero"))+" • "+t("الجنود","Troops")+" "+units.keys().asSequence().sumOf{units.getLong(it)})
            if(standing&&phase!="RETURNING") {
                line(c,t("ينتهي عقد التمركز","Station expires")+" • "+utc(expiry),true)
                if(expired) if(!BuildConfig.BTT_LIVE_SERVER)button(c,t("تحديث انتهاء التمركز","Refresh expired station")){refresh()}
                val extend=active.optJSONObject("extension")
                if(extend!=null && extend.optBoolean("eligible")&&!expired) {
                    line(c,t("مؤونة تمديد 24 ساعة","24h extension supplies")+" • "+amounts(extend.optJSONObject("cost")))
                    button(c,t("تمديد تمركز الحليف","Extend station")){quote(forceAction("EXTEND_REINFORCEMENT","reinforcementId" to active.getString("id")),t("تمديد عقد التمركز","Extend station contract"))}
                }
            }
            battleBreakdown(c,active)
            marchBoostButton(c,active,"BOOST_REINFORCEMENT","reinforcementId",if (phase=="RETURNING") "RETURN" else "OUTBOUND")
            if (phase!="RETURNING"&&!expired) button(c,t("استدعاء التعزيز","Recall reinforcement")){quote(forceAction("RECALL_REINFORCEMENT","reinforcementId" to active.getString("id")),t("استدعاء التعزيز","Recall reinforcement"))}
            button(c,t("تحديد الموقع","Locate")){tab=6;locate(WorldPoint(target.getInt("x").toFloat(),target.getInt("y").toFloat()))}
        }
        for (entry in objects(board,"incoming")) {
            val c=card(body,t("تعزيز حليف","Allied reserve"),R.drawable.btt_art_legion,"",entry.getLong("arriveAtMs").takeIf{it>serverNow()})
            val from=entry.getJSONObject("from")
            line(c,coordinateText(from.getInt("x"),from.getInt("y"))+" • "+t("القوات","Troops")+" "+entry.getInt("count")+" • "+t("قوة الدعم","Support score")+" "+entry.getLong("score"))
            line(c,if(entry.optString("kind")=="STANDING"&&entry.optLong("stationUntilMs")<=serverNow())t("انتهى الموعد — حدّث للتحقق","Contract due — refresh to verify")
            else if (entry.getLong("arriveAtMs")<=serverNow()) t("وصل وفق آخر موعد معتمد","Arrived at last verified deadline") else t("قادم","Incoming"))
            if(entry.optString("kind")=="STANDING") line(c,t("عقد تمركز حتى","Station contract until")+" • "+utc(entry.optLong("stationUntilMs")))
            button(c,t("إرجاع التعزيز","Dismiss reinforcement")){quote(forceAction("DISMISS_REINFORCEMENT","reinforcementId" to entry.getString("id")),t("إرجاع تعزيز الحليف","Dismiss allied reserve"))}
        }
        if (active==null && objects(board,"incoming").isEmpty()) line(header,t("اختر قلعة حليف للتمركز الاستباقي أو تعزيز دفاع قائم","Choose an allied castle for a standing reserve or active defense"))
        for (r in objects(board,"reports").asReversed()) {
            val c=card(body,supportOutcome(r.optString("outcome")),R.drawable.btt_art_battle,utc(r.getLong("atMs")))
            if(r.optString("kind")=="STANDING") line(c,t("تمركز استباقي","Standing reserve"))
            battleBreakdown(c,r)
            line(c,t("الجنود","Troops")+" "+r.getInt("count")+" • "+t("للعلاج","For treatment")+" "+r.getInt("wounded"))
        }
    }
    // The calculator is on the game server; this card only renders the latest verified snapshot.
    private fun defenseReadinessCard(snap:StrategySnapshot,board:JSONObject,shortcut:Boolean) {
        val d=board.optJSONObject("defense") ?: return
        if(d.optInt("schema")!=1 || d.optLong("playerRevision",-1)!=snap.revision || d.optLong("observedAtMs",-1)!=snap.serverMs ||
            d.optString("realm")!=snap.state.optJSONObject("home")?.optString("realm"))return
        val threat=d.optJSONObject("threat")
        val mode=when(d.optString("mode")){
            "COMMITTED"->t("دفاع محجوز للمعركة","Committed defense")
            "STANDING"->t("حامية متمركزة","Standing garrison")
            "PRESET"->t("تشكيل دفاع جاهز للحجز","Ready defensive preset")
            "WALLS"->t("الأسوار فقط","Walls only")
            else->return
        }
        val c=card(body,t("جاهزية دفاع القلعة","Castle defense readiness"),R.drawable.btt_art_battle,mode,
            threat?.optLong("cutoffMs")?.takeIf{it>0L})
        line(c,t("آخر تحقق","Last verified")+" • "+utc(snap.serverMs))
        line(c,t("قواتك للدفاع","Own defensive troops")+" • "+d.getLong("ownUnits")+
            (if(d.getInt("slot")>0)" • "+t("الفيلق","Corps")+" "+d.getInt("slot") else ""),true)
        if(d.getInt("hero")>0)line(c,heroTitle(d.getInt("hero")))
        if(d.optString("mode")=="WALLS"&&d.optInt("configuredSlot")>0)
            line(c,t("التشكيل المختار غير جاهز للحجز؛ لا يُحتسب في الدفاع.","Selected preset cannot be reserved; excluded from defense."))
        if(threat!=null){
            line(c,if(threat.optString("kind")=="RALLY")t("حشد وارد","Incoming rally") else t("مسير وارد","Incoming march"),true)
            line(c,t("تقييم دفاع مثبت","Frozen defense score")+" • "+threat.getLong("frozenBaseScore"))
            line(c,t("دعم الحلفاء المؤهل عند الموعد","Allied support eligible at cutoff")+" • "+threat.getLong("eligibleAlliedUnits")+
                " • "+t("التقييم","Score")+" "+threat.getLong("eligibleAlliedScore"))
            line(c,t("المجموع قبل تأثير المواجهة","Combined before matchup")+" • "+threat.getLong("combinedUnadjustedScore"),true)
            line(c,t("النتيجة لا تُعرف قبل تسوية الخادم؛ قد تتغير مواعيد الدعم والمسير قبلها.","Outcome is unknown until server settlement; travel and support deadlines may change."))
            if(threat.optBoolean("settlementDue"))line(c,t("انتهى الموعد؛ انتظر تأكيد الخادم.","Deadline reached; await server confirmation."),true)
        }else{
            line(c,t("تقييم دفاع المدينة","City defense score")+" • "+d.getLong("cityScore")+
                " • "+t("ضد الحشد","Vs rally")+" "+d.getLong("rallyScore"))
            line(c,t("لا يوجد تهديد مؤكد في آخر لقطة.","No verified threat in the last snapshot."))
        }
        if(!d.isNull("shieldUntilMs"))line(c,t("درع الحماية حتى","Shield until")+" • "+utc(d.getLong("shieldUntilMs")))
        val reserves=objects(d,"reserves")
        for(r in reserves){
            val status=when(r.optString("status")){
                "ARRIVED"->t("وصل","Arrived")
                "TRAVELING"->t("في الطريق","Traveling")
                "EXPIRY_DUE"->t("انتهى العقد — تحقق من التسوية","Contract due — verify settlement")
                else->t("غير مؤكد","Unverified")
            }
            val cutoff=when(r.optString("cutoffStatus")){
                "ELIGIBLE"->t("مؤهل للدفاع عند الموعد","Eligible at battle cutoff")
                "LATE"->t("الوصول بعد المعركة","Arrival after battle")
                "EXPIRES"->t("ينتهي العقد قبل المعركة أو عندها","Contract expires by battle cutoff")
                "OTHER_BATTLE"->t("مرتبط بمعركة أخرى","Assigned to another battle")
                else->""
            }
            line(c,t("تعزيز حليف","Allied reserve")+" • "+r.getLong("count")+" • "+status,true)
            line(c,t("موعد الوصول","Arrival")+" • "+utc(r.getLong("arriveAtMs")))
            if(!r.isNull("stationUntilMs"))line(c,t("انتهاء العقد","Contract expiry")+" • "+utc(r.getLong("stationUntilMs")))
            if(cutoff.isNotEmpty())line(c,cutoff)
        }
        if(reserves.isNotEmpty())line(c,t("التعزيزات تظل ملك الحلفاء ولا تزيد معسكرك.","Allied reserves remain theirs and do not increase your camp."))
        val nav=row(c)
        if(shortcut)button(nav,t("إدارة الدفاع","Manage defense")){armySection=6;render()}
        if(threat?.optString("kind")=="RALLY")button(nav,t("الحشود","Rallies")){armySection=7;refresh()}
        if(!BuildConfig.BTT_LIVE_SERVER)button(nav,t("تحديث","Refresh")){refresh()}
    }
    private fun cityWarBoard(snap:StrategySnapshot) {
        val board=snap.derived.optJSONObject("cityWar") ?: run{line(body,t("حدّث السيرفر إلى الإصدار المطابق","Update the server to the matching version"));return}
        val header=card(body,t("قيادة المسيرات","March command"),R.drawable.btt_art_battle)
        val cooldown=board.optLong("cooldownUntilMs")
        if (cooldown>serverNow()) line(header,t("الحماية حتى","Cooldown until")+" • "+utc(cooldown),true)
        button(header,t("خريطة المملكة","World map")){tab=6;refresh()}
        snap.derived.optJSONObject("military")?.let{defenseReadinessCard(snap,it,false)}
        fortificationBoard(snap)
        val vault=snap.derived.optJSONObject("military")?.optJSONObject("treasuryProtection")
        if(vault!=null) {
            val pc=card(body,t("حماية مخازن القلعة","Treasury protection"),R.drawable.btt_art_camp)
            line(pc,t("محمي","Protected")+" • "+amounts(vault.optJSONObject("protected")))
            line(pc,t("فوق حد الحماية","Exposed")+" • "+amounts(vault.optJSONObject("exposed")))
            line(pc,t("حد النقل عند خسارة الدفاع","Transfer limit after defense defeat")+" "+vault.optInt("exposedPercent")+"%")
        }
        supportBoard(snap)
        val activeMarches=if (board.has("activeMarches")) objects(board,"activeMarches") else listOfNotNull(board.optJSONObject("active"))
        board.optJSONObject("command")?.let { command ->
            val used=command.optInt("used");val limit=command.optInt("limit",1)
            line(header,t("الفيالق الصادرة","Outgoing corps")+" $used/$limit • "+t("خانات حرة","Free slots")+" "+command.optInt("free"))
            meter(header,used.toLong(),limit.toLong())
            if (limit<3) {
                val req=command.optJSONObject("requirements")?.optJSONObject(if (limit==1) "second" else "third")
                if (req!=null) line(header,t("فتح خانة إضافية: القلعة","Next slot: castle")+" "+req.optInt("castle")+" • "+t("المعسكر","Camp")+" "+req.optInt("camp")+(if (req.has("research")) " • "+t("بحث التدريب","Training research")+" "+req.optInt("research") else ""))
            }
            if (command.optBoolean("incoming")) line(header,t("يوجد دفاع قائم؛ إطلاق مسير جديد متوقف مؤقتًا","Incoming defense; new departures temporarily blocked"),true)
        }
        for (active in activeMarches){
            val arriving=active.getLong("arriveAtMs")
            val returning=!active.isNull("returnAtMs")
            val deadline=if (returning) active.getLong("returnAtMs") else arriving
            val attacker=active.getString("role")=="ATTACKER"
            val phase=if (returning) t("عودة القوات","Returning forces") else if (serverNow()>=arriving) t("وصلت القوات — حدّث لاعتماد النتيجة","Arrived — refresh to settle") else if (attacker) t("الجيش في الطريق","Marching to city") else t("مسير وارد إلى قلعتك","Incoming march")
            val c=card(body,phase+" • "+t("فيلق","Corps")+" "+active.getInt("slot"),R.drawable.btt_art_battle,"",deadline)
            val from=active.getJSONObject("from"); val to=active.getJSONObject("to")
            line(c,coordinateText(from.getInt("x"),from.getInt("y"))+" → "+coordinateText(to.getInt("x"),to.getInt("y")))
            val units=active.getJSONObject("units")
            line(c,t("القوات المحجوزة","Reserved troops")+" "+units.keys().asSequence().sumOf{units.getLong(it)}+" • "+t("التقييم","Score")+" "+active.getLong("score"))
            battleBreakdown(c,active)
            line(c,heroTitle(active.optInt("hero"))+" • "+t("سرعة المسير","March speed")+" "+active.optInt("speed",8))
            button(c,t("تحديد الموقع","Locate")){tab=6;locate(WorldPoint(to.getInt("x").toFloat(),to.getInt("y").toFloat()))}
            if (attacker) marchBoostButton(c,active,"BOOST_CITY_MARCH","marchId",if (returning) "RETURN" else "OUTBOUND")
            if (attacker&&!returning&&serverNow()<arriving) button(c,t("استدعاء الجيش","Recall army")){
                quote(forceAction("RECALL_CITY_MARCH","marchId" to active.getString("id")),t("استدعاء الجيش قبل الوصول","Recall army before arrival"))
            }
            if(!BuildConfig.BTT_LIVE_SERVER)button(c,t("تحديث حالة المسير","Refresh march status")){refresh()}
        }
        val g=card(body,t("حامية القلعة","City garrison"),R.drawable.btt_art_camp)
        standingGarrisonBoard(g,board,snap)
        line(g,t("اختر تشكيل الدفاع قبل بدء المعركة؛ يُحجز إذا كان جاهزًا. الأسوار تدافع حتى في غياب تشكيل جاهز.","Choose the defensive formation before battle; it is reserved if ready. Walls still defend without a ready formation."))
        val garrison=board.getInt("garrison")
        for (slot in 0..3) button(g,if (slot==0) t("الأسوار فقط","Walls only") else t("التشكيل","Formation")+" "+slot,activeMarches.isEmpty()&&snap.state.optJSONObject("rallyDuty")==null&&board.optJSONObject("standing")?.optJSONObject("active")==null&&snap.state.getJSONObject("buildings").getInt("CASTLE")>=8,selected=garrison==slot){
            quote(forceAction("SET_CITY_GARRISON","slot" to slot),t("اعتماد حامية القلعة","Set city garrison"))
        }
        button(g,t("إعداد التشكيلات","Manage formations")){armySection=3;render()}
        for (r in objects(board,"reports").asReversed()){
            val c=card(body,marchOutcome(r.getString("outcome")),R.drawable.btt_art_battle,utc(r.getLong("atMs")))
            val from=r.getJSONObject("from");val to=r.getJSONObject("to")
            line(c,(if (r.getString("role")=="ATTACKER") t("هجوم","Attack") else t("دفاع","Defense"))+" • "+coordinateText(from.getInt("x"),from.getInt("y"))+" → "+coordinateText(to.getInt("x"),to.getInt("y")))
            battleBreakdown(c,r)
            line(c,t("تقييمك","Your score")+" "+r.getLong("ownScore")+" / "+r.getLong("otherScore"))
            line(c,t("القوات","Troops")+" "+r.getInt("units")+" • "+t("للعلاج","For treatment")+" "+r.getInt("wounded"))
            button(c,t("إدارة العلاج والقوات","Manage treatment & forces")){armySection=0;render()}
        }
    }
    private fun treatmentLabel(id:String)=when(id){
        "FAST" -> t("الأسرع علاجًا","Fastest recovery")
        "ELITE" -> t("الأعلى قوة","Highest power")
        else -> t("توزيع متوازن","Balanced recovery")
    }
    private fun treatmentLines(units:JSONObject?):String {
        if(units==null)return ""
        return units.keys().asSequence().map{key->soldierName(key.substringBefore(':'))+" T"+key.substringAfter(':')+" × "+units.optLong(key)}.joinToString("\n")
    }
    private fun hospitalBoard(board:JSONObject) {
        val h=board.optJSONObject("hospital") ?: return
        val c=card(body,t("دار الشفاء","Hospital"),R.drawable.btt_art_hospital)
        val capacity=h.optLong("capacity")
        line(c,t("السعة","Ward capacity")+" "+capacity+" • "+t("داخل السعة","Admitted")+" "+h.optLong("admitted")+" • "+t("قيد العلاج","In treatment")+" "+h.optLong("healing"))
        meter(c,h.optLong("admitted")+h.optLong("healing"),capacity)
        line(c,t("بانتظار العلاج","Waiting")+" "+h.optLong("overflow")+" • "+t("في طريق العودة","Returning for treatment")+" "+h.optLong("incoming"))
        h.optJSONObject("palaceArrival")?.let{arrival->
            line(c,t("دفعة علاج فيلق القصر","Incoming palace treatment")+" • "+arrival.optLong("count"),true)
            line(c,t("موعد الوصول","Arrival")+" • "+utc(arrival.optLong("returnAtMs")))
            line(c,treatmentLines(arrival.optJSONObject("units")))
            arrival.optJSONObject("cost")?.let{line(c,t("مؤونة العلاج الأساسية","Base treatment supplies")+" • "+amounts(it))}
            line(c,t("إجمالي وقت العلاج الأساسي (قبل الخصائص)","Total base treatment time (before modifiers)")+" • "+duration(arrival.optLong("durationMs")))
        }
        if(h.optLong("incoming")>0&&h.optLong("overflowIfArrivedNow")>0)
            line(c,t("انتظار متوقع وفق السعة الحالية إن وصلت جميع القوات الآن","Expected overflow if all incoming troops arrived now")+" • "+h.optLong("overflowIfArrivedNow"))
        if(h.optLong("overflow")>0) line(c,t("لا تفقد القوات الزائدة؛ تنتظر دور العلاج.","Overflow units are retained until treatment."))
        for(q in objects(h,"options")) {
            val policy=q.optString("priority");val n=q.optInt("max")
            if(n>0 && q.optBoolean("eligible")) {
                button(c,treatmentLabel(policy)+" • "+n) {
                    forceQuantity(treatmentLabel(policy),n,initial=n){amount->quote(forceAction("HEAL_GROUP","priority" to policy,"amount" to amount),t("علاج مجموعة قوات","Treat troop group"))}
                }
            }
        }
        if(h.optJSONObject("active")!=null)line(c,t("عملية علاج جارية؛ راجع العمليات أدناه.","Treatment in progress; see active operations below."))
    }
    private fun editPersonnelPlan(snap:StrategySnapshot,board:JSONObject){
        if(busy || pending || !live)return
        val all=objects(board,"tiers")
        val h=board.getJSONObject("hospital")
        val types=listOf("INFANTRY","CAVALRY","ARCHER")
        val options=mutableListOf<PersonnelOrderOption>()
        fun addOption(troop:String,kind:String,tier:Int,target:Int,q:JSONObject){
            val max=q.optInt("max");if(max<=0 || !q.optBoolean("eligible"))return
            val cost=q.getJSONObject("costPerUnit")
            options.add(PersonnelOrderOption("$troop:$kind:$tier",troop,kind,tier,target,max,listOf("wheat","iron","gold").associateWith{cost.getLong(it)}))
        }
        for(troop in types){
            val rows=all.filter{it.getString("troop")==troop}
            val highest=rows.filter{it.getBoolean("unlocked")}.maxOfOrNull{it.getInt("tier")}?:0
            for(e in rows){
                val tier=e.getInt("tier")
                addOption(troop,"TRAIN",tier,tier,e.getJSONObject("train"))
                objects(e,"promotions").firstOrNull{it.getInt("toTier")==highest}?.let{addOption(troop,"PROMOTE",tier,highest,it)}
            }
        }
        for(e in all)addOption(e.getString("troop"),"HEAL",e.getInt("tier"),e.getInt("tier"),e.getJSONObject("heal"))
        val bank=snap.state.getJSONObject("resources")
        val limit=minOf(h.getLong("capacity"),h.getLong("limit"),10000L).toInt()
        val draft=PersonnelPlanDraft(options,board.getJSONObject("camp").getLong("free"),limit,listOf("wheat","iron","gold").associateWith{bank.getLong(it)})
        if(options.isEmpty()){status=t("لا توجد عملية متاحة حاليًا.","No available personnel work.");render();return}
        val stack=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(14),dp(10),dp(14),dp(10))}
        line(stack,t("اختر عملية واحدة لكل ثكنة، وعلاج درجات محددة في المستشفى. تعتمد جميعها معًا أو لا تعتمد أي عملية.","Choose one order per barracks and exact hospital stacks. All orders commit together or none do."))
        fun entry()=EditText(this).apply{
            inputType=InputType.TYPE_CLASS_NUMBER;filters=arrayOf<InputFilter>(InputFilter.LengthFilter(5));setSingleLine(true)
            setText("0");setTextSize(16f);gravity=Gravity.CENTER
        }
        val barracks=linkedMapOf<String,Triple<List<PersonnelOrderOption>,Spinner,EditText>>()
        for(troop in types){
            val troopOptions=options.filter{it.troop==troop && it.kind!="HEAL"}
            line(stack,soldierName(troop),true)
            if(troopOptions.isEmpty()){line(stack,t("لا توجد عملية متاحة.","No available order."));continue}
            val r=row(stack)
            val picker=Spinner(this)
            picker.adapter=ArrayAdapter(this,android.R.layout.simple_spinner_item,listOf(t("بلا عملية","No order"))+troopOptions.map{o->
                (if(o.kind=="TRAIN")t("تدريب","Train")+" T"+o.tier else t("ترقية","Promote")+" T"+o.tier+" → T"+o.targetTier)+" • "+o.max
            }).apply{setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)}
            r.addView(picker,LinearLayout.LayoutParams(0,dp(48),1f))
            val count=entry();r.addView(count,LinearLayout.LayoutParams(dp(84),-2))
            barracks[troop]=Triple(troopOptions,picker,count)
        }
        val heal=linkedMapOf<PersonnelOrderOption,EditText>()
        line(stack,t("علاج محدد بالدرجة","Exact hospital treatment"),true)
        line(stack,t("حد العلاج المشترك","Shared treatment limit")+" "+limit)
        for(o in options.filter{it.kind=="HEAL"}){
            val r=row(stack);r.addView(label(soldierName(o.troop)+" T"+o.tier+" • "+o.max,14f),LinearLayout.LayoutParams(0,-2,1f))
            val count=entry();r.addView(count,LinearLayout.LayoutParams(dp(84),-2));heal[o]=count
        }
        if(heal.isEmpty())line(stack,t("لا يوجد علاج متاح.","No treatment available."))
        val feedback=label("",14f,true);stack.addView(feedback)
        val dialog=AlertDialog.Builder(this).setTitle(t("خطة تجهيز الجيش","Army work plan"))
            .setView(ScrollView(this).apply{addView(stack)}).setNegativeButton(t("إلغاء","Cancel"),null)
            .setPositiveButton(t("معاينة الخطة","Preview plan"),null).create()
        fun selections():Map<String,Int>?{
            val chosen=linkedMapOf<String,Int>()
            for((_,triple) in barracks){
                val (opts,picker,count)=triple;val n=count.text.toString().trim().toIntOrNull()?:return null
                if(n<0)return null
                if(n>0){val o=opts.getOrNull(picker.selectedItemPosition-1)?:return null;chosen[o.key]=n}
            }
            for((o,count) in heal){val n=count.text.toString().trim().toIntOrNull()?:return null;if(n<0)return null;if(n>0)chosen[o.key]=n}
            return chosen
        }
        fun validate():Map<String,Int>?{
            val selected=selections()
            val result=selected?.let{draft.check(it)}
            feedback.text=if(result==null)t("أدخل كمية صحيحة واختر العملية.","Choose an order and enter a valid amount.") else
                t("تدريب جديد","New training")+" "+result.training+" / "+draft.free+" • "+t("علاج","Healing")+" "+result.healing+" / "+limit+"\n"+
                result.cost.entries.joinToString(" • "){resource(it.key)+" "+it.value}+"\n"+when(result.reason){
                    ""->t("جاهزة للمعاينة","Ready to preview")
                    "EMPTY"->t("اختر عملية واحدة على الأقل.","Choose at least one order.")
                    "CAMP"->t("تجاوز سعة المعسكر.","Camp capacity exceeded.")
                    "HOSPITAL"->t("تجاوز سعة العلاج.","Hospital capacity exceeded.")
                    "RESOURCES"->t("الموارد الإجمالية غير كافية.","Combined resources insufficient.")
                    else->t("راجع الكميات والعمليات.","Check quantities and queues.")
                }
            val valid=result?.valid==true
            dialog.getButton(AlertDialog.BUTTON_POSITIVE)?.isEnabled=valid
            return if(valid)selected else null
        }
        dialog.setOnShowListener{
            val watcher=object:TextWatcher{
                override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int){}
                override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int){}
                override fun afterTextChanged(s:Editable?){validate()}
            }
            for((_,p,e) in barracks.values){
                e.addTextChangedListener(watcher)
                p.onItemSelectedListener=object:AdapterView.OnItemSelectedListener{
                    override fun onItemSelected(parent:AdapterView<*>?,view:View?,position:Int,id:Long){validate()}
                    override fun onNothingSelected(parent:AdapterView<*>?){validate()}
                }
            }
            heal.values.forEach{it.addTextChangedListener(watcher)}
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener{
                val selected=validate()?:return@setOnClickListener
                if(busy || pending || !live)return@setOnClickListener
                if(profile?.revision!=snap.revision){dialog.dismiss();refresh();return@setOnClickListener}
                val orders=JSONObject();val treatment=JSONObject()
                for((key,n) in selected){
                    val o=options.single{it.key==key}
                    if(o.kind=="HEAL")treatment.put(o.troop+":"+o.tier,n)
                    else orders.put(o.troop,JSONObject().put("kind",o.kind).put("tier",o.tier).put("amount",n))
                }
                dialog.dismiss();quote(forceAction("START_PERSONNEL_PLAN","barracks" to orders,"treatment" to treatment),t("اعتماد خطة تجهيز الجيش","Approve personnel plan"))
            }
            validate()
        }
        dialog.show()
    }
    private fun promotionSourceText(j:JSONObject):String {
        val target=j.getString("target").substringAfter(':')
        val manifest=j.optJSONObject("promotionSources")
        return if(manifest!=null)treatmentLines(manifest)+" → T"+target
        else "T"+j.optString("source").substringAfter(':')+" → T"+target
    }
    private fun modernizationBoard(snap:StrategySnapshot){
        val m=snap.derived.optJSONObject("modernization")?:return
        button(body,t("إدارة الطوابير والتسريعات","Queue & speedup desk")){tab=4;workSection=5;operationSection=2;render()}
        val unified=m.getJSONObject("readiness")
        val command=card(body,t("خطة الجاهزية العسكرية","Army readiness plan"),R.drawable.btt_art_camp)
        line(command,t("علاج ثم ترقية الدرجات القديمة ثم تدريب في الثكنات الحرة","Treatment first, then modernization and training in free barracks"))
        line(command,t("العلاج","Treatment")+" "+unified.getLong("treatCount")+" • "+t("الترقية","Promotion")+" "+unified.getLong("promoteCount")+" • "+t("التدريب","Training")+" "+unified.getLong("trainCount"),true)
        line(command,amounts(unified.getJSONObject("cost"))+" • "+duration(unified.getLong("durationMs")))
        if(unified.getLong("totalWork")>0)button(command,t("معاينة خطة الجاهزية","Preview readiness plan")){
            quote(forceAction("START_MODERNIZATION","groups" to unified.getJSONObject("groups"),"training" to unified.getJSONObject("training"),"treatment" to unified.getJSONObject("treatment")),t("اعتماد خطة الجاهزية","Approve readiness plan"))
        }
        val combined=m.getJSONObject("combined")
        if(combined.getLong("count")>0){
            line(command,t("ترقية جماعية فقط","Promotion only")+" • "+combined.getLong("count")+" • "+t("القوة بعد الإتمام","Power on completion")+" +"+combined.getLong("powerGain"))
            button(command,t("معاينة ترقية جميع الثكنات","Preview all-barracks promotion")){
                quote(forceAction("START_MODERNIZATION","groups" to combined.getJSONObject("groups")),t("ترقية الدرجات القديمة","Modernize old tiers"))
            }
        }
        for(r in objects(m,"rows")){
            val troop=r.getString("troop");val building=r.getString("building");val tier=r.getInt("targetTier")
            val c=card(body,buildingName(building)+" • "+r.getInt("level"),buildingArt(building),soldierName(troop)+" • T"+tier)
            val stat=r.getJSONObject("stats")
            line(c,t("الهجوم","Attack")+" "+stat.getInt("attack")+" • "+t("الدفاع","Defense")+" "+stat.getInt("defense")+" • "+t("الحيوية","Health")+" "+stat.getInt("health"))
            line(c,t("السرعة","Speed")+" "+stat.getInt("speed")+" • "+t("الحمولة","Load")+" "+stat.getInt("load")+" • "+t("القوة","Power")+" "+stat.getInt("power"))
            r.optJSONObject("nextTier")?.let{next->
                line(c,t("فتح الدرجة التالية","Next tier unlock")+" T"+next.getInt("tier")+" • "+buildingName(building)+" "+next.getInt("requiredNormal")+
                    (if(next.getInt("requiredHazm")>0)" • "+t("حزم","Hazm")+" "+next.getInt("requiredHazm")else ""))
                r.optJSONObject("development")?.let{dev->
                    val route=dev.getJSONObject("normal")
                    route.optJSONObject("active")?.let{active->line(c,t("تنتهي عملية البناء الحالية","Current construction ends")+" • "+utc(active.getLong("endsAtMs")))}
                    if(route.optInt("stepCount")>0){
                        line(c,t("مسار فتح الدرجة","Tier development route")+" • "+route.getInt("stepCount")+" • "+t("وقت الإنشاء الأساسي","Base construction time")+" "+duration(route.getLong("durationMs")),true)
                        for(step in objects(route,"steps"))line(c,buildingName(step.getString("building"))+" → "+step.getInt("level"))
                        line(c,t("مؤونة الإنشاءات الكلية","Total building supplies")+" • "+amounts(route.getJSONObject("cost")))
                        if(route.optInt("researchMissing")>0)line(c,t("بحث البناء المطلوب","Construction research required")+" "+route.getInt("constructionResearch"))
                        if(route.optInt("medalsMissing")>0)line(c,t("أوسمة تطوير ناقصة","Missing development medals")+" "+route.getInt("medalsMissing"))
                    }
                    if(dev.optInt("hazmRemaining")>0)line(c,t("الحزم المتبقية لفتح الدرجة","Hazm steps remaining")+" "+dev.getInt("hazmRemaining"))
                }
                button(c,t("شروط تطوير المباني","Building requirements")){tab=4;workSection=0;render()}
            } ?: line(c,t("أعلى درجة مفتوحة","Highest tier unlocked"))
            val training=r.getJSONObject("training")
            val max=training.getInt("available")
            line(c,t("سعة دفعة التدريب","Training batch")+" "+training.getInt("limit")+" • "+t("المتاح الآن","Available now")+" "+max+" • "+t("سرعة التدريب","Training bonus")+" +"+training.getInt("trainSpeed")+"%")
            if(max>0)line(c,t("مؤونة الوحدة","Supplies per unit")+" • "+amounts(training.getJSONObject("unit").getJSONObject("cost"))+" • "+t("مدة الدفعة القصوى","Max batch duration")+" "+duration(training.getLong("effectiveMs")))
            if(max>0)button(c,t("تدريب أعلى درجة","Train highest tier")+" T"+tier){
                forceQuantity(t("تدريب أعلى درجة","Train highest tier"),max){n->quote(forceAction("TRAIN","troop" to troop,"tier" to tier,"amount" to n),soldierName(troop)+" T"+tier)}
            }
            line(c,t("الدرجات الأدنى المتاحة","Available lower tiers")+" "+r.getLong("totalAvailable")+" • "+t("بحاجة للعلاج","Awaiting treatment")+" "+r.getLong("totalWounded"))
            val proposal=r.optJSONObject("proposal");val q=r.optJSONObject("quote")
            if(proposal!=null&&q!=null){
                line(c,treatmentLines(proposal.getJSONObject("units"))+" → T"+tier,true)
                line(c,amounts(q.getJSONObject("cost"))+" • "+duration(r.getLong("effectiveMs")))
                line(c,t("القوة المكتسبة بعد الإتمام","Power gained on completion")+" +"+q.getLong("powerGain"))
                button(c,t("معاينة ترقية الثكنة","Preview barracks promotion")){
                    quote(forceAction("START_MODERNIZATION","groups" to JSONObject().put(troop,proposal)),soldierName(troop)+" → T"+tier)
                }
            }else if(r.getBoolean("busy"))line(c,t("طابور الثكنة مشغول","Barracks queue occupied"))
        }
    }
    private fun personnelBoard(snap:StrategySnapshot,board:JSONObject) {
        val camp=board.getJSONObject("camp");val counts=board.getJSONObject("totals")
        val c=card(body,t("سجل المعسكر","Camp ledger"),R.drawable.btt_art_camp)
        val occupied=camp.getLong("occupied");val reserved=camp.getLong("reserved");val capacity=camp.getLong("capacity")
        line(c,t("الإشغال","Occupied")+" $occupied + "+t("حجز التدريب","Training reserved")+" $reserved / $capacity");meter(c,occupied+reserved,capacity)
        line(c,t("متاح","Available")+" "+counts.getLong("available")+" • "+t("مصاب","Wounded")+" "+counts.getLong("wounded"))
        line(c,t("مرابط في القلعة","Stationed at castle")+" "+counts.optLong("stationed"))
        line(c,t("علاج","Healing")+" "+counts.getLong("healing")+" • "+t("ترقية","Promoting")+" "+counts.getLong("promoting")+" • "+t("بعيد","Away")+" "+counts.getLong("away"))
        line(c,t("سعة حرة","Free capacity")+" "+camp.getLong("free"))
        if(board.getLong("overCapacity")>0)line(c,t("السعة أقل من العدد المحجوز؛ لا تُحذف وحدات.","Capacity below commitments; no units removed."))
        button(c,t("خطة تدريب وترقية وعلاج موحّدة","Combined training, promotion & treatment")){editPersonnelPlan(snap,board)}
        button(c,t("خطة الجاهزية العسكرية","Army readiness plan")){armySection=10;render()}
        hospitalBoard(board)
        val all=objects(board,"tiers");val types=listOf("INFANTRY","CAVALRY","ARCHER","SIEGE").filter{type->all.any{it.getString("troop")==type}}
        if(armyTroop !in types)armyTroop=types.firstOrNull()?:"INFANTRY"
        button(c,t("الفئة","Troop class")+" • "+soldierName(armyTroop)){chooseArmy(t("فئة القوات","Troop class"),types.map(::soldierName)){armyTroop=types[it];render()}}
        for(e in all.filter{it.getString("troop")==armyTroop}){
            val tier=e.getInt("tier");val troop=e.getString("troop");val n=e.getJSONObject("counts");val stat=e.getJSONObject("stats")
            val b=card(body,soldierName(troop)+" T$tier",soldierArt(troop),if(e.getBoolean("unlocked")) t("مفتوحة","Unlocked") else t("التدريب مغلق","Training locked"))
            line(b,t("متاح","Available")+" "+n.getLong("available")+" • "+t("مصاب","Wounded")+" "+n.getLong("wounded"))
            if(n.optLong("stationed")>0) line(b,t("مرابط","Stationed")+" "+n.optLong("stationed"))
            line(b,t("تدريب","Training")+" "+n.getLong("training")+" • "+t("علاج","Healing")+" "+n.getLong("healing")+" • "+t("ترقية","Promoting")+" "+n.getLong("promoting")+" • "+t("رحلات","Away")+" "+n.getLong("away"))
            line(b,t("قوة","Power")+" "+stat.getInt("power")+" • "+t("هجوم","Attack")+" "+stat.getInt("attack")+" • "+t("دفاع","Defense")+" "+stat.getInt("defense"))
            line(b,t("الحيوية","Health")+" "+stat.getInt("health")+" • "+t("السرعة","Speed")+" "+stat.getInt("speed")+" • "+t("الحمولة","Load")+" "+stat.getInt("load"))
            if(!e.getBoolean("unlocked"))line(b,buildingName(e.getString("building"))+" "+e.getInt("requiredNormal")+(if(e.getInt("requiredHazm")>0) " • "+t("حزم","Hazm")+" "+e.getInt("requiredHazm") else ""))
            val train=e.getJSONObject("train");val heal=e.getJSONObject("heal");val r=row(b)
            button(r,t("تدريب","Train")+" ("+train.getInt("max")+")",train.getBoolean("eligible")){
                forceQuantity(t("تدريب","Train")+" T$tier",train.getInt("max")){q->quote(forceAction("TRAIN","troop" to troop,"tier" to tier,"amount" to q),soldierName(troop)+" T$tier")}
            }
            button(r,t("علاج","Heal")+" ("+heal.getInt("max")+")",heal.getBoolean("eligible")){
                forceQuantity(t("علاج","Heal")+" T$tier",heal.getInt("max")){q->quote(forceAction("HEAL","troop" to troop,"tier" to tier,"amount" to q),t("علاج الوحدات","Heal units"))}
            }
            if(e.getBoolean("unlocked")&&!train.getBoolean("eligible"))line(b,arrayStrings(train,"blockers").joinToString(" • "){forceBlock(it)})
            val highest=all.filter{it.getString("troop")==troop&&it.getBoolean("unlocked")}.maxOfOrNull{it.getInt("tier")}?:0
            val promote=objects(e,"promotions").filter{it.getBoolean("eligible")&&it.getInt("toTier")==highest}
            if(promote.isNotEmpty())button(b,t("ترقية وحدات موجودة","Promote existing units")){
                chooseArmy(t("اختر الدرجة الجديدة","Choose target tier"),promote.map{"T"+it.getInt("toTier")+" • "+t("الحد","Max")+" "+it.getInt("max")}){i->
                    val option=promote[i];val target=option.getInt("toTier")
                    forceQuantity("T$tier → T$target",option.getInt("max")){q->quote(forceAction("PROMOTE","troop" to troop,"tier" to tier,"toTier" to target,"amount" to q),t("ترقية الوحدات","Promote units"))}
                }
            }
        }
        characterJobs(snap,objects(board,"jobs").filter{it.getString("kind") in setOf("TRAIN","PROMOTE","HEAL","HEAL_GROUP")})
    }
    private fun characterJobs(snap:StrategySnapshot,jobs:List<JSONObject>) {
        if(jobs.isEmpty())return
        line(body,t("العمليات الجارية","Active operations"),true)
        val speed=snap.derived.optJSONObject("speedupOptions")
        for(j in jobs){
            val kind=j.getString("kind");val target=j.getString("target");val id=j.getString("id")
            val name=when(kind){"HEAL_GROUP"->t("علاج مجموعة قوات","Group treatment");"HERO"->heroTitle(target.toInt());"WEAPON"->gearName(target.toInt());else->soldierName(target.substringBefore(':'))+" T"+target.substringAfter(':')}
            val action=when(kind){"TRAIN"->t("تدريب","Training");"HEAL","HEAL_GROUP"->t("علاج","Healing");"PROMOTE"->t("ترقية","Promotion");else->t("تطوير","Development")}
            val c=card(body,name,R.drawable.btt_art_operations,action+" • "+j.getInt("amount"),j.getLong("endsAtMs"))
            if(kind=="HEAL_GROUP")line(c,treatmentLines(j.optJSONObject("treatment")))
            if(kind=="PROMOTE")line(c,promotionSourceText(j))
            val options=objects(speed,id);val r=row(c)
            button(r,t("تسريع","Speed up"),options.isNotEmpty()){chooseArmy(t("التسريعات المتاحة","Available speedups"),options.map{itemName(it.getString("item"))+" × "+it.getInt("count")}){i->quote(forceAction("SPEEDUP","jobId" to id,"item" to options[i].getString("item")),t("تسريع العملية","Speed up operation"))}}
            button(r,t("إلغاء العمل","Cancel work")){quote(forceAction("CANCEL_JOB","jobId" to id),t("إلغاء العمل","Cancel work"))}
        }
    }
    private fun gateLine(c:LinearLayout,gate:JSONObject) {
        line(c,buildingName("CASTLE")+" "+gate.getInt("currentCastle")+"/"+gate.getInt("castle")+" • "+t("المملكة","Realm")+" "+gate.getInt("currentRealm")+"/"+gate.getInt("realm"))
    }
    private fun heroBoard(snap:StrategySnapshot,board:JSONObject) {
        val cmd=snap.state.getJSONObject("commander");val command=card(body,t("القائد","Commander"),R.drawable.btt_art_legion,t("المستوى","Level")+" "+cmd.getInt("level"))
        line(command,t("الخبرة","XP")+" "+cmd.getLong("xp")+" • "+t("نقاط المهارة","Skill points")+" "+cmd.getInt("points"))
        val r=row(command)
        for(branch in listOf("ECONOMY","CONSTRUCTION","TRAINING"))button(r,buildingName(branch)+" "+cmd.getJSONObject("skills").getInt(branch),cmd.getInt("points")>0&&cmd.getJSONObject("skills").getInt(branch)<20){quote(forceAction("COMMANDER_SKILL","branch" to branch),buildingName(branch))}
        button(command,t("المؤونة اليومية","Daily supplies"),snap.derived.optJSONObject("vipStatus")?.optBoolean("supplyAvailable")==true){quote(forceAction("CLAIM_SUPPLY"),t("المؤونة اليومية","Daily supplies"))}
        button(command,t("كتاب خبرة القائد","Commander XP book"),snap.state.getJSONObject("inventory").optInt("XP_BOOK")>0){quote(forceAction("XP_BOOK"),t("خبرة القائد","Commander XP"))}
        val heroes=snap.derived.getJSONObject("heroDossiers");val id=armyHero;val h=heroes.getJSONObject(id.toString())
        val unlocked=h.getBoolean("unlocked")
        val c=card(body,heroTitle(id),heroArt(id),if(unlocked) t("مستوى","Level")+" "+h.getInt("level")+"/"+h.getInt("levelCap") else t("غير مجند","Not recruited"))
        button(c,t("اختيار بطل","Choose hero")){chooseArmy(t("سجل الأبطال","Hero roster"),(1..10).map{heroTitle(it)+" • "+(if(heroes.getJSONObject(it.toString()).getBoolean("unlocked")) t("مجند","Recruited") else t("مغلق","Locked"))}){armyHero=it+1;render()}}
        gateLine(c,h.getJSONObject("gate"));line(c,t("الشظايا","Shards")+" "+h.getLong("shards")+"/"+h.getLong("shardsRequired"))
        commandSnapshot(snap,board)?.duties?.firstOrNull{it.hero==id && it.slot>0}?.let{d->
            line(c,t("يقود الفيلق","Commands corps")+" "+d.slot+" • "+commandKind(d.kind))
            button(c,t("فتح الالتزام الحالي","Open current duty")){commandManage(d.kind,d.region,d.target)}
        }

        if(!unlocked)button(c,t("تجنيد","Recruit"),h.getBoolean("canRecruit")){quote(forceAction("RECRUIT_HERO","hero" to id),heroTitle(id))}
        else {
            line(c,t("النجوم","Stars")+" "+h.getInt("stars")+"/6 • "+t("المهارة","Skill")+" "+h.getInt("skill")+"/10")
            line(c,t("الخبرة","XP")+" "+h.getLong("xp")+"/"+h.getLong("xpRequired"));if(h.getBoolean("away"))line(c,t("البطل في رحلة","Hero away"))
            val stats=h.getJSONObject("stats")
            line(c,t("الصحة","Health")+" "+stats.getInt("health")+" • "+t("الهجوم","Attack")+" "+stats.getInt("attack")+" • "+t("الدفاع","Defense")+" "+stats.getInt("defense"))
            line(c,t("المعدات","Equipment")+" • "+gearName(stats.getInt("weaponId")))
            objects(board.optJSONObject("characters"),"heroes").firstOrNull{it.optInt("id")==id}?.let{record->
                record.optJSONObject("equipmentBonus")?.let{b->line(c,t("إضافة السلاح","Equipment contribution")+" • "+t("صحة","Health")+" +"+b.getInt("health")+" • "+t("هجوم","Attack")+" +"+b.getInt("attack")+" • "+t("دفاع","Defense")+" +"+b.getInt("defense"))}
                val presets=record.optJSONArray("presets")
                if(presets!=null && presets.length()>0)line(c,t("قوالب الفيالق","Corps presets")+" • "+(0 until presets.length()).joinToString(", "){presets.getInt(it).toString()})
                record.optJSONObject("duty")?.let{d->
                    if(!d.isNull("lockedScore"))line(c,t("تقييم المهمة المثبت","Locked mission score")+" "+d.getLong("lockedScore"))
                    line(c,t("المعدات محمية حتى انتهاء الالتزام. الخصائص الحالية ليست إعادة حساب للمواجهة القائمة.","Equipment is locked until release. Current stats do not recalculate the active encounter."),true)
                }
            }
            button(c,t("توزيع أسلحة الأبطال","Hero loadouts")){armySection=2;render()}
            val acts=row(c)
            button(acts,t("تطوير","Upgrade"),h.getBoolean("canUpgrade")){quote(forceAction("UPGRADE_HERO","hero" to id),heroTitle(id))}
            button(acts,t("كتاب خبرة","XP book")+" ("+h.getInt("books")+")",h.getBoolean("canXp")){quote(forceAction("HERO_XP","hero" to id),heroTitle(id))}
            val abilities=row(c)
            button(abilities,t("رفع النجوم","Stars"),h.getBoolean("canStar")){quote(forceAction("STAR_HERO","hero" to id),heroTitle(id))}
            button(abilities,t("رفع المهارة","Skill"),h.getBoolean("canSkill")){quote(forceAction("HERO_SKILL","hero" to id),heroTitle(id))}
            h.optJSONObject("starRequirement")?.let{q->line(c,t("النجمة التالية","Next star")+" • "+t("مستوى","Level")+" "+q.getInt("level")+" • "+buildingName("CASTLE")+" "+q.getInt("castle")+" • "+t("شظايا","Shards")+" "+q.getInt("shards"))}
            h.optJSONObject("skillRequirement")?.let{q->line(c,t("المهارة التالية","Next skill")+" • "+t("مستوى","Level")+" "+q.getInt("level")+" • "+t("نجوم","Stars")+" "+q.getInt("stars")+" • "+resource("gold")+" "+q.getInt("gold"))}
            button(c,if(h.getBoolean("active")) t("إزالة تعيين المدينة","Remove city assignment") else t("تعيين لإدارة المدينة","Assign to city")){val selected=if(h.getBoolean("active")) 0 else id;quote(forceAction("EQUIP_HERO","hero" to selected),heroTitle(id))}
        }
        for(m in objects(board,"milestones").filter{it.getInt("hero")==id}){
            val b=card(body,t("استحقاق القلعة","Castle milestone"),R.drawable.btt_art_governance,buildingName("CASTLE")+" "+m.getInt("castle"))
            line(b,t("شظايا","Shards")+" "+m.getInt("shards")+" • "+itemName(m.getString("item"))+" × "+m.getInt("count"))
            button(b,if(m.getBoolean("claimed")) t("مستلم","Claimed") else t("استلام","Claim"),m.getBoolean("ready")){quote(forceAction("CLAIM_MILESTONE","milestone" to m.getString("id")),t("استحقاق القلعة","Castle milestone"))}
        }
        for(honor in objects(h,"honors")){
            val b=card(body,t("وسام البطل","Hero honor"),R.drawable.btt_art_governance,t("شظايا","Shards")+" "+honor.getInt("shards"));gateLine(b,honor.getJSONObject("gate"))
            line(b,buildingName(honor.getString("branch"))+" "+honor.getInt("currentResearch")+"/"+honor.getInt("research")+" • "+t("حزم","Hazm")+" "+honor.getInt("currentHazm")+"/"+honor.getInt("hazm"))
            button(b,t("استلام الوسام","Claim honor"),honor.getBoolean("ready")){quote(forceAction("CLAIM_HERO_HONOR","honor" to honor.getString("id")),heroTitle(id))}
        }
        for(ch in objects(snap.derived,"royalChapters").filter{it.optInt("hero")==id}){
            val b=card(body,t("فصل ملكي","Royal chapter"),R.drawable.btt_art_governance,buildingName("CASTLE")+" "+ch.getInt("castle"))
            line(b,t("شظايا","Shards")+" "+ch.getInt("shards"))
            for(req in objects(ch,"requirements")){line(b,counterName(req.getString("key"))+" "+req.getLong("progress")+"/"+req.getLong("target"));meter(b,req.getLong("progress"),req.getLong("target"))}
            button(b,t("استلام استحقاق الفصل","Claim chapter"),ch.getBoolean("ready")){quote(forceAction("CLAIM_ROYAL_CHAPTER","chapter" to ch.getString("id")),heroTitle(id))}
        }
        characterJobs(snap,objects(board,"jobs").filter{it.getString("kind")=="HERO"})
    }
    private fun editEquipmentPlan(snap:StrategySnapshot,board:JSONObject){
        val data=board.optJSONObject("characters") ?: return
        val assignment=data.getJSONObject("assignments")
        val original=assignment.keys().asSequence().associate{it.toInt() to assignment.getInt(it)}.toSortedMap()
        val heroes=objects(data,"heroes")
        val weapons=objects(data,"weapons")
        val draft=runCatching{EquipmentPlanDraft(original,weapons.filter{it.getBoolean("owned")}.map{it.getInt("id")}.toSet(),heroes.filter{it.getBoolean("locked")}.map{it.getInt("id")}.toSet())}.getOrNull()
        if(draft==null || original.isEmpty()){status=t("تعذر اعتماد سجل التجهيز.","Unable to verify equipment roster.");refresh();return}
        val stack=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(16),dp(12),dp(16),dp(12))}
        line(stack,t("وزّع الأسلحة على جميع الأبطال ثم عاين الحفظ. لا يمكن وضع السلاح نفسه لدى بطلين.","Assign weapons across heroes and preview. Each weapon can have only one owner."))
        val choices=(listOf(0)+draft.owned.sorted())
        val pickers=linkedMapOf<Int,Spinner>()
        for((id,weapon) in original){
            val r=row(stack)
            r.addView(ImageView(this).apply{setImageResource(heroArt(id));scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(dp(44),dp(44)))
            r.addView(label(heroTitle(id)+(if(id in draft.locked)" • "+t("محجوز","Committed") else ""),14f,true),LinearLayout.LayoutParams(0,-2,1f))
            val picker=Spinner(this)
            picker.adapter=ArrayAdapter(this,android.R.layout.simple_spinner_item,choices.map(::gearName)).apply{setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)}
            r.addView(picker,LinearLayout.LayoutParams(dp(144),dp(48)))
            picker.setSelection(choices.indexOf(weapon));picker.isEnabled=id !in draft.locked;pickers[id]=picker
        }
        val feedback=label("",13f,true);stack.addView(feedback)
        val dialog=AlertDialog.Builder(this).setTitle(t("توزيع الأسلحة","Equipment loadouts"))
            .setView(ScrollView(this).apply{addView(stack)})
            .setNegativeButton(t("إلغاء","Cancel"),null).setPositiveButton(t("معاينة","Preview"),null).create()
        fun next()=pickers.mapValues{(_,p)->choices.getOrElse(p.selectedItemPosition){0}}
        fun validate():Boolean{
            val n=next();val valid=draft.valid(n)
            feedback.text=when{
                n==original->t("لم يتغير التوزيع.","No changes.")
                n.values.filter{it>0}.distinct().size!=n.values.count{it>0}->t("أزل تكرار السلاح قبل الحفظ.","Resolve duplicate weapons before saving.")
                valid->t("التوزيع جاهز للمعاينة.","Ready to preview.")
                else->t("التوزيع غير صالح.","Invalid loadout.")
            }
            dialog.getButton(AlertDialog.BUTTON_POSITIVE)?.isEnabled=valid
            return valid
        }
        dialog.setOnShowListener{
            for(p in pickers.values)p.onItemSelectedListener=object:AdapterView.OnItemSelectedListener{
                override fun onItemSelected(parent:AdapterView<*>?,view:View?,position:Int,id:Long){validate()}
                override fun onNothingSelected(parent:AdapterView<*>?){validate()}
            }
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener{
                if(!validate() || busy || pending || !live)return@setOnClickListener
                if(profile?.revision!=snap.revision){dialog.dismiss();refresh();return@setOnClickListener}
                val loadouts=JSONObject();next().forEach{(id,weapon)->loadouts.put(id.toString(),weapon)}
                dialog.dismiss();quote(forceAction("SET_HERO_LOADOUTS","loadouts" to loadouts),t("اعتماد توزيع الأسلحة","Apply equipment loadouts"))
            }
            validate()
        }
        dialog.show()
    }
    private fun equipmentBoard(snap:StrategySnapshot,board:JSONObject) {
        val weapons=snap.derived.getJSONObject("weaponDossiers");val heroes=snap.derived.getJSONObject("heroDossiers")
        val registry=board.optJSONObject("characters")
        val roster=objects(registry,"heroes")
        val head=card(body,t("تجهيز الأبطال","Hero loadouts"),R.drawable.btt_art_equipment,t("توزيع فريد لكل سلاح","Unique weapon assignment"))
        button(head,t("تعديل التوزيع كاملًا","Edit complete loadout"),registry!=null&&roster.any{!it.optBoolean("locked")}){editEquipmentPlan(snap,board)}
        for(h in roster){line(head,heroTitle(h.getInt("id"))+" • "+gearName(h.getInt("weapon"))+(if(h.getBoolean("locked"))" • "+t("محجوز","Committed") else ""))}
        for(id in 1..4){
            val w=weapons.getJSONObject(id.toString());val owned=w.getBoolean("owned")
            val c=card(body,gearName(id),R.drawable.btt_art_equipment,if(owned) t("المستوى","Level")+" "+w.getInt("level")+"/"+w.getInt("levelCap") else t("غير مملوك","Not owned"))
            gateLine(c,w.getJSONObject("gate"));line(c,t("مواد الحدادة","Forge materials")+" "+w.getInt("forgeMaterials")+"/"+w.getInt("forgeRequired"))
            if(!owned)button(c,t("صناعة","Craft"),w.getBoolean("canCraft")){quote(forceAction("CRAFT_WEAPON","weapon" to id),gearName(id))}
            else {
                val owner=w.getInt("assignedHero")
                line(c,t("المجهز لدى","Assigned to")+" • "+heroTitle(owner)+" • "+t("صقل","Refine")+" "+w.getInt("refine")+"/10")
                line(c,t("مواد الصقل","Refine materials")+" "+w.getInt("refineMaterials")+"/"+w.getInt("refineMaterialRequired")+" • "+t("المستوى المطلوب","Required level")+" "+w.getInt("refineRequirement"))
                val r=row(c)
                button(r,t("تطوير","Upgrade"),w.getBoolean("canUpgrade")){quote(forceAction("UPGRADE_WEAPON","weapon" to id),gearName(id))}
                button(r,t("صقل","Refine"),w.getBoolean("canRefine")){quote(forceAction("REFINE_WEAPON","weapon" to id),gearName(id))}
                val locked=owner>0 && heroes.getJSONObject(owner.toString()).getBoolean("away")
                val eligible=(1..10).filter{heroes.getJSONObject(it.toString()).getBoolean("unlocked")&&!heroes.getJSONObject(it.toString()).getBoolean("away")}
                if(locked)line(c,t("السلاح محجوز مع بطله.","Weapon committed with its hero."),true)
                button(c,t("تعيين أو نقل للبطل","Assign or transfer"),eligible.isNotEmpty()&&!locked){
                    chooseArmy(gearName(id),eligible.map(::heroTitle)){i->val hero=eligible[i];quote(forceAction("ASSIGN_WEAPON","hero" to hero,"weapon" to id),gearName(id)+" → "+heroTitle(hero))}
                }
                if(owner>0)button(c,t("إزالة التجهيز","Unequip"),!locked){quote(forceAction("ASSIGN_WEAPON","hero" to owner,"weapon" to 0),gearName(id))}
            }
        }
        characterJobs(snap,objects(board,"jobs").filter{it.getString("kind")=="WEAPON"})
    }
    private fun standingGarrisonBoard(c:LinearLayout,board:JSONObject,snap:StrategySnapshot) {
        val standing=board.optJSONObject("standing") ?: return
        val active=standing.optJSONObject("active")
        if(standing.optBoolean("committed")) {
            line(c,t("الحامية الدائمة محجوزة في دفاع قائم؛ ستعود الوحدات السليمة إلى الحامية.","Standing garrison committed to defense; surviving units will return to it."),true)
            return
        }
        if(active!=null) {
            val ref=standing.optJSONObject("replenish")
            val n=standing.optLong("stationed")
            line(c,t("الحامية الدائمة","Standing garrison")+" • "+heroTitle(active.optInt("hero"))+" • "+t("فيلق","Corps")+" "+active.optInt("slot"))
            line(c,t("مرابطون","Stationed")+" "+n+" / "+(ref?.optLong("target")?:n))
            val preview=armyPreview(c)
            val units=active.getJSONObject("units")
            preview(ArmyRanks.fromUnits(units.keys().asSequence().associateWith{units.getLong(it)}))
            line(c,t("تقييم الدفاع الحالي","Current defense score")+" "+standing.optLong("defenseScore"))
            for(key in active.getJSONObject("units").keys()) {
                val parts=key.split(":")
                if(parts.size==2) line(c,soldierName(parts[0])+" T"+parts[1]+" × "+active.getJSONObject("units").getLong(key))
            }
            if(ref!=null && ref.optLong("missing")>0) {
                line(c,t("النقص","Missing")+" "+ref.optLong("missing")+" • "+t("جاهز للتعويض","Available to replenish")+" "+ref.optLong("count"))
                button(c,t("استكمال الحامية","Replenish garrison"),ref.optBoolean("eligible")){quote(forceAction("REPLENISH_CITY_GARRISON"),t("استكمال الحامية","Replenish garrison"))}
            }
            button(c,t("فك حجز الحامية","Release standing garrison"),standing.optBoolean("canRelease")){quote(forceAction("RELEASE_CITY_GARRISON"),t("إعادة الحامية إلى القوات المتاحة","Release garrison to available troops"))}
        } else {
            line(c,t("يمكن حجز قوات داخل القلعة بصورة دائمة؛ لا تتاح لمسيرات أخرى حتى فك الحجز.","Reserve troops at the castle permanently; they cannot depart until released."))
            for(q in objects(standing,"options")) {
                val slot=q.optInt("slot")
                button(c,t("تمركز الفيلق","Station corps")+" "+slot+" • "+q.optInt("count"),q.optBoolean("eligible")){quote(forceAction("STATION_CITY_GARRISON","slot" to slot),t("تمركز حامية دائمة","Station standing garrison"))}
                val blockers=arrayStrings(q,"blockers")
                if(blockers.isNotEmpty()) line(c,blockers.joinToString(" • "){forceBlock(it)})
            }
        }
        val planning=standing.optJSONObject("planning") ?: return
        val strength=standing.optJSONObject("strength")
        val slots=planning.optJSONArray("slots") ?: return
        val leaders=planning.optJSONArray("heroes") ?: return
        val supply=planning.optJSONObject("supply") ?: return
        if(strength!=null && (active!=null || slots.length()>0)){
            line(c,t("دفاع القلعة المتوقع","Projected city defense")+" "+strength.getLong("defense"),true)
            line(c,t("الدفاع الميداني","Field defense")+" "+strength.getLong("field")+" • "+t("الأسوار","Walls")+" "+strength.getLong("walls")+" • "+t("التحصينات","Fortification")+" +"+strength.getLong("fortBonus"))
            line(c,doctrineName(strength.getString("doctrine"))+" • "+t("قائد","Commander")+" "+heroTitle(strength.getInt("hero")))
        }
        val ready=slots.length()>0 && leaders.length()>0 &&
            supply.keys().asSequence().sumOf{supply.getLong(it)}>=planning.getLong("minUnits") && planning.getInt("capacity")>=planning.getInt("minUnits")
        button(c,t("إدارة تشكيل الحامية","Manage garrison formation"),ready){
            if(profile?.revision!=snap.revision){refresh();return@button}
            val military=snap.derived.optJSONObject("military") ?: return@button
            val formations=objects(military,"formations").filter{f->(0 until slots.length()).any{slots.getInt(it)==f.getInt("slot")}}
            if(formations.isNotEmpty())chooseArmy(t("اختر فيلق الحامية","Choose garrison corps"),formations.map{f->
                t("فيلق","Corps")+" "+f.getInt("slot")+(if(active?.optInt("slot")==f.getInt("slot"))" • "+t("الحامية الحالية","Current garrison") else "")
            }){i->editFormationPlan(snap,military,formations[i],planning)}
        }
        if(!ready)line(c,t("يتطلب قائدًا متاحًا وفيلقًا غير مشغول وقلعة مؤهلة و","Requires an available commander, free corps, eligible castle and ")+planning.getInt("minUnits")+" "+t("جندي على الأقل","troops minimum"))
    }
    private fun doctrineName(id:String)=when(id) {
        "INFANTRY_GUARD" -> t("حرس المشاة","Infantry guard")
        "CAVALRY_WING" -> t("جناح الفرسان","Cavalry wing")
        "ARCHER_RANK" -> t("صف الرماة","Archer rank")
        "COMBINED_ARMS" -> t("الفيلق المختلط","Combined arms")
        "ADAPTIVE" -> t("العقيدة التكيفية","Adaptive doctrine")
        else -> t("متوازن","Balanced")
    }
    private fun battleBreakdown(c:LinearLayout,data:JSONObject) {
        data.optJSONObject("troopReceipt")?.let{receipt->
            line(c,t("كشف جنودي حسب الدرجة","My troop receipt by tier"),true)
            if(receipt.length()==0)line(c,t("دفاع بالأسوار دون جنود","Walls-only defense"))
            for(kind in listOf("INFANTRY","CAVALRY","ARCHER")){
                for(tier in 1..10){
                    val r=receipt.optJSONObject("$kind:$tier") ?: continue
                    val sent=r.getLong("sent");val wounded=r.getLong("wounded")
                    val strip=row(c)
                    strip.addView(ImageView(this).apply{setImageResource(soldierArt(kind));scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(dp(36),dp(36)))
                    strip.addView(label(soldierName(kind)+" T"+tier+" • "+sent+"\n"+t("سليم","Healthy")+" "+(sent-wounded)+" • "+t("مصاب","Wounded")+" "+wounded,13f),LinearLayout.LayoutParams(0,-2,1f))
                }
            }
        }
        val loot=data.optJSONObject("loot")
        if(loot!=null) line(c,(if(data.optString("role")=="DEFENDER") t("الموارد المنقولة من القلعة","Resources transferred from castle") else t("الموارد المكتسبة","Resources acquired"))+" • "+amounts(loot.optJSONObject("resources")))
        val wear=data.optJSONObject("fortWear")
        if(wear!=null) line(c,t("حالة التحصينات قبل الحسم وبعده","Fortification condition before and after settlement")+" "+(wear.optLong("before")/100.0)+"% → "+(wear.optLong("after")/100.0)+"%",true)
        val match=data.optJSONObject("match")
        if(match!=null) {
            line(c,t("الحسم التكتيكي","Matchup result"),true)
            line(c,t("الهجوم الفعلي","Effective attack")+" "+match.optLong("attackEffective")+" • "+t("تغير","Change")+" "+match.optLong("attackDelta"))
            line(c,t("الدفاع الفعلي","Effective defense")+" "+match.optLong("defenseEffective")+" • "+t("تغير","Change")+" "+match.optLong("defenseDelta"))
        }
        val b=data.optJSONObject("breakdown") ?: return
        line(c,doctrineName(b.optString("doctrine"))+" • "+t("الأساس","Base")+" "+b.optLong("base")+" • "+t("التشكيل","Doctrine")+" +"+b.optLong("doctrineBonus"))
        if(b.optLong("walls")>0) line(c,t("الأسوار","Walls")+" "+b.optLong("walls")+" • "+t("التحصينات","Fortifications")+" +"+b.optLong("fortificationBonus"))
        if(b.has("fortificationCondition")) line(c,t("حالة التحصينات عند الحجز","Condition at commitment")+" "+(b.optLong("fortificationCondition")/100.0)+"%")
        line(c,t("النتيجة المثبتة عند الإرسال","Locked score")+" "+b.optLong("score")+" • "+b.optInt("scalePercent")+"%")
        val mode=b.optString("mode")
        val combined=if(mode=="CITY_DEFENSE")data.optLong("ownScore",b.optLong("score")) else if(mode=="RALLY_DEFENSE")data.optLong("groupScore",b.optLong("score")) else b.optLong("score")
        if(combined>b.optLong("score")) line(c,t("تعزيزات الحلفاء الواصلة","Arrived allied support")+" +"+(combined-b.optLong("score")))
    }
    private fun fortificationBoard(snap:StrategySnapshot) {
        val q=snap.derived.optJSONObject("military")?.optJSONObject("warCorps")?.optJSONObject("fortification") ?: return
        val level=q.optInt("level")
        val c=card(body,t("تحصينات القلعة","City fortifications"),R.drawable.btt_art_camp,"$level/10")
        meter(c,level.toLong(),10L)
        line(c,t("قوة التحصينات","Fortification power")+" "+q.optLong("power"))
        line(c,t("تعزز الأسوار والحامية المحلية فقط؛ لا تنتقل التحصينات مع التعزيزات.","Improves city walls and local garrison only; fortifications do not travel with reinforcements."))
        val condition=q.optLong("condition",10000L)
        line(c,t("سلامة التحصينات","Fortification condition")+" "+(condition/100.0)+"%")
        meter(c,condition,10000L)
        line(c,t("تعزيز الأسوار الحالي","Current wall bonus")+" +"+(level*12*condition/10000.0)+"% • "+t("دفاع الحامية","Garrison defense")+" +"+(level*2*condition/10000.0)+"%")
        val repair=q.optJSONObject("repair")
        val repairJob=repair?.optJSONObject("active")
        val job=q.optJSONObject("active")?:repairJob
        if(job!=null) {
            line(c,(if(repairJob!=null) t("اكتمال الإصلاح","Repair completion") else t("اكتمال الترقية","Upgrade completion"))+" • "+utc(job.getLong("endsAtMs")),true)
            val speeds=snap.derived.optJSONObject("speedupOptions")?.optJSONArray(job.getString("id"))
            if(speeds!=null && speeds.length()>0) {
                val options=(0 until speeds.length()).map{speeds.getJSONObject(it)}
                button(c,t("تسريع التحصينات","Accelerate fortification")) {
                    chooseArmy(t("أدوات التسريع","Speedup tools"),options.map{itemName(it.getString("item"))+" • "+duration(it.optLong("effectiveMs"))}){i ->
                        quote(forceAction("SPEEDUP","jobId" to job.getString("id"),"item" to options[i].getString("item")),t("تسريع التحصينات","Accelerate fortification"))
                    }
                }
            }
            button(c,t("إلغاء البناء","Cancel construction")){quote(forceAction("CANCEL_JOB","jobId" to job.getString("id")),t("إلغاء التحصينات","Cancel fortification"))}
        } else {
            if(repair!=null && repair.optLong("damage")>0) {
                line(c,t("تكلفة إصلاح الضرر الحالي","Repair current damage")+" • "+amounts(repair.optJSONObject("resources"))+" • "+duration(repair.optLong("durationMs")))
                button(c,t("معاينة إصلاح التحصينات","Preview repairs"),repair.optBoolean("eligible")){quote(forceAction("REPAIR_FORTIFICATION"),t("إصلاح التحصينات","Repair fortifications"))}
            }
            if(level<10) {
            val cost=q.optJSONObject("resources")
            line(c,t("المستوى التالي يتطلب قلعة","Next level requires castle")+" "+q.optInt("castle")+" • "+t("معسكر","Camp")+" "+q.optInt("camp"))
            if(cost!=null) line(c,listOf("wheat","iron","gold").joinToString(" • "){resource(it)+" "+cost.optLong(it)})
            line(c,t("المدة الأساسية","Base duration")+" "+duration(q.optLong("durationMs")))
            val blockers=arrayStrings(q,"blockers")
            if(blockers.isNotEmpty()) line(c,blockers.joinToString(" • "){forceBlock(it)})
            button(c,t("معاينة ترقية التحصينات","Preview fortification upgrade"),q.optBoolean("eligible")){quote(forceAction("UPGRADE_FORTIFICATION"),t("ترقية التحصينات","Upgrade fortifications"))}
            }
        }
    }
    private fun formationChanges(q:JSONObject,slot:Int):String {
        val comparison=q.optJSONObject("formationComparison") ?: return ""
        require(comparison.getInt("slot")==slot)
        val before=comparison.getJSONObject("before")
        val after=comparison.getJSONObject("after")
        val metrics=listOf("attackScore" to t("تقييم الهجوم","Attack score"),
            "fieldDefenseScore" to t("الدفاع الميداني","Field defense"),
            "health" to t("الصحة","Health"),"load" to t("الحمولة","Load"),
            "speed" to t("سرعة أبطأ وحدة","Slowest unit speed"),
            "attackBonus" to t("هجوم العقيدة","Doctrine attack bonus"),
            "defenseBonus" to t("دفاع العقيدة","Doctrine defense bonus"))
        val slowest=arrayStrings(after,"slowest").joinToString("، "){
            soldierName(it.substringBefore(':'))+" T"+it.substringAfter(':')
        }
        return "\n"+t("الحالي ← المقترح","Current → proposed")+"\n"+
            metrics.joinToString("\n"){(key,title)->
                title+"  "+before.getLong(key)+t(" ← "," → ")+after.getLong(key)
            }+(if(slowest.isEmpty())"" else "\n"+t("يحدّ السرعة","Pace set by")+" "+slowest)
    }
    private fun rankSummary(ranks:ArmyRanks)=ArmyRanks.types.zip(ranks.counts)
        .filter{it.second>0}.joinToString(" • "){(kind,n)->soldierName(kind)+" "+n}

    private fun armyPreview(parent:LinearLayout): (ArmyRanks?)->Unit {
        val panel=ArmyPreviewPanel(this,::soldierName)
        parent.addView(panel,LinearLayout.LayoutParams(-1,-2))
        return panel::showRanks
    }
    private fun editFormationPlan(snap:StrategySnapshot,board:JSONObject,f:JSONObject,garrisonPlan:JSONObject?=null){
        if(busy || pending || !live)return
        val slot=f.getInt("slot")
        val command=commandSnapshot(snap,board)
        if(garrisonPlan==null && (command?.slots?.firstOrNull{it.slot==slot}?.editLocked==true || f.optBoolean("away")))return
        val old=objects(f,"units").associate{it.getString("key") to it.getInt("count")}
        val ordinarySupply=objects(board,"tiers").filter{it.getString("troop") in setOf("INFANTRY","CAVALRY","ARCHER")}
            .associate{it.getString("key") to it.getJSONObject("counts").getInt("available")}
            .filter{it.value>0 || it.key in old}
        val heroes=snap.derived.getJSONObject("heroDossiers")
        val plannedHeroes=garrisonPlan?.getJSONArray("heroes")
        val eligible=if(plannedHeroes!=null)(0 until plannedHeroes.length()).map{plannedHeroes.getInt(it)}.toSet()
            else (1..10).filter{heroes.getJSONObject(it.toString()).getBoolean("unlocked")&&!heroes.getJSONObject(it.toString()).getBoolean("away")}.toSet()
        val supplied=garrisonPlan?.getJSONObject("supply")
        val supply=if(supplied!=null)supplied.keys().asSequence().associateWith{supplied.getInt(it)} else ordinarySupply
        val minUnits=garrisonPlan?.getInt("minUnits")?:0
        val heroIds=(if(garrisonPlan==null)listOf(0) else emptyList())+eligible.sorted()
        if(heroIds.isEmpty())return
        val draft=FormationPlanDraft(f.getInt("capacity"),supply,eligible)
        val stack=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(12),dp(6),dp(12),dp(12))}
        line(stack,if(garrisonPlan!=null)t("حدد القائد والقوات. يُستبدل قالب الفيلق وتُعاد موازنة حجز الحامية عند التأكيد فقط.","Choose the commander and troops. The corps preset and garrison reservation are replaced only on confirmation.")
            else t("اختر قائد الفيلق وعدد كل درجة. لن تُحجز القوات قبل الإرسال.","Choose the hero and each tier count. Troops are not reserved until dispatch."))
        val picker=Spinner(this)
        val heroNames=heroIds.map{id->
            val committed=command?.duties?.firstOrNull{it.hero==id && id>0}
            heroTitle(id)+(if(committed!=null && garrisonPlan==null)" • "+t("محجوز بالفيلق","Committed to corps")+" "+committed.slot else "")
        }
        picker.adapter=ArrayAdapter(this,android.R.layout.simple_spinner_item,heroNames).apply{setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)}
        stack.addView(picker,LinearLayout.LayoutParams(-1,dp(48)))
        picker.setSelection(heroIds.indexOf(f.getInt("hero")).coerceAtLeast(0))
        val summary=label("",15f,true);stack.addView(summary)
        val preview=armyPreview(stack)
        val actions=row(stack)
        val inputs=linkedMapOf<String,EditText>()
        var filling=false
        for(troop in listOf("INFANTRY","CAVALRY","ARCHER")){
            val keys=supply.keys.filter{it.substringBefore(':')==troop}.sortedBy{it.substringAfter(':').toInt()}
            if(keys.isEmpty())continue
            val header=row(stack)
            header.addView(ImageView(this).apply{setImageResource(soldierArt(troop));scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(dp(40),dp(40)))
            header.addView(label(soldierName(troop),16f,true),LinearLayout.LayoutParams(0,-2,1f))
            for(key in keys){
                val r=row(stack);val cap=supply.getValue(key)
                val text=label("T"+key.substringAfter(':')+" • "+t("متاح","Available")+" "+cap,13f)
                r.addView(text,LinearLayout.LayoutParams(0,-2,1f))
                val e=EditText(this).apply{
                    inputType=InputType.TYPE_CLASS_NUMBER;filters=arrayOf<InputFilter>(InputFilter.LengthFilter(5));setSingleLine(true)
                    setText((old[key] ?: 0).toString());hint="0–"+minOf(cap,draft.capacity)
                    setTextSize(16f);gravity=Gravity.CENTER
                }
                r.addView(e,LinearLayout.LayoutParams(dp(92),-2));inputs[key]=e
            }
        }
        if(inputs.isEmpty())line(stack,t("لا توجد قوات متاحة. يمكنك حفظ قائد بلا قوات كقالب غير جاهز.","No troops available. A hero-only preset can be saved but is not ready for dispatch."))
        val scroll=ScrollView(this).apply{isFillViewport=false;addView(stack)}
        val dialog=AlertDialog.Builder(this).setTitle((if(garrisonPlan!=null)t("تشكيل الحامية","Garrison formation") else t("تجهيز الفيلق","Prepare corps"))+" "+slot).setView(scroll)
            .setNegativeButton(t("إلغاء","Cancel"),null).setNeutralButton(t("تفريغ","Clear"),null).setPositiveButton(t("معاينة الحفظ","Preview save"),null).create()
        fun hero()=heroIds.getOrElse(picker.selectedItemPosition){0}
        fun texts()=inputs.mapValues{(_,e)->e.text.toString()}
        fun validate():FormationPlanDraft.Check{
            val result=draft.check(hero(),texts())
            summary.text=t("إجمالي التشكيل","Preset total")+" "+result.total+" / "+draft.capacity+
                (if(result.capacityExceeded)" • "+t("تجاوز السعة","Capacity exceeded") else "")+
                (if(garrisonPlan!=null && result.total<minUnits)" • "+t("الحد الأدنى","Minimum")+" "+minUnits else "")
            for((key,e) in inputs){
                if(key in result.invalidKeys)e.error="0–"+minOf(supply.getValue(key),draft.capacity)
                else if(e.error!=null)e.error=null
            }
            val ranks=if(result.valid) ArmyRanks.fromUnits(texts().mapValues{it.value.trim().toLong()}) else null
            preview(ranks)
            dialog.getButton(AlertDialog.BUTTON_POSITIVE)?.isEnabled=if(garrisonPlan!=null)result.canStation(hero(),minUnits) else result.valid
            return result
        }
        val choices=(1..7).map{mask->ArmyRanks.types.take(3).filterIndexed{i,_->(mask and (1 shl i))!=0}}
            .filter{group->group.size<=draft.capacity && group.all{type->supply.any{it.key.startsWith("$type:") && it.value>0}}}
        fun applyCounts(values:Map<String,Int>){
            filling=true
            try { inputs.forEach{(key,edit)->edit.setText((values[key]?:0).toString())} }
            finally { filling=false }
            validate()
        }
        button(actions,t("تعبئة تلقائية","Auto-fill"),choices.isNotEmpty()){
            chooseArmy(t("توزيع متوازن بأعلى الدرجات","Balanced by class, highest tiers first"),
                choices.map{it.joinToString(" + "){kind->soldierName(kind)}}){index->
                applyCounts(draft.fillRanks(choices[index].toSet()))
            }
        }
        button(actions,t("استعادة الأعداد","Reset counts")){applyCounts(old)}
        dialog.setOnShowListener{
            val watcher=object:TextWatcher{
                override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int){}
                override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int){}
                override fun afterTextChanged(s:Editable?){if(!filling)validate()}
            }
            inputs.values.forEach{it.addTextChangedListener(watcher)}
            picker.onItemSelectedListener=object:AdapterView.OnItemSelectedListener{
                override fun onItemSelected(parent:AdapterView<*>?,view:View?,position:Int,id:Long){validate()}
                override fun onNothingSelected(parent:AdapterView<*>?){validate()}
            }
            dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener{
                applyCounts(emptyMap());picker.setSelection(0)
            }
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener{
                val result=validate()
                if(!result.valid || (garrisonPlan!=null && !result.canStation(hero(),minUnits)) || busy || pending || !live)return@setOnClickListener
                if(profile?.revision!=snap.revision){dialog.dismiss();refresh();return@setOnClickListener}
                val canonical=draft.unitsForSave(hero(),texts())?:return@setOnClickListener
                val units=JSONObject().apply{canonical.forEach{(key,n)->put(key,n)}}
                dialog.dismiss()
                if(garrisonPlan!=null)quote(forceAction("SET_GARRISON_PLAN","slot" to slot,"hero" to hero(),"units" to units),t("تأكيد تشكيل الحامية","Confirm garrison formation"))
                else quote(forceAction("SET_FORMATION_PLAN","slot" to slot,"hero" to hero(),"units" to units),t("حفظ التشكيل كاملًا","Save complete formation"))
            }
            validate()
        }
        dialog.show()
    }
    private fun planSeveral(snap:StrategySnapshot,board:JSONObject){
        val templates=objects(board,"formations").associateBy{it.getInt("slot")}
        val command=commandSnapshot(snap,board) ?: return
        val eligible=command.slots.filter{!it.editLocked && it.heroCommittedSlot==null}.map{it.slot}
        val groups=listOf(listOf(1,2,3),listOf(1,2),listOf(1,3),listOf(2,3)).filter{group->
            val leaders=group.mapNotNull{templates[it]?.optInt("hero")}.filter{it>0}
            group.all{it in eligible && it in templates} && leaders.distinct().size==leaders.size
        }
        fun warn(text:String){AlertDialog.Builder(this).setMessage(text).setPositiveButton(t("حسنًا","OK"),null).show()}
        if(groups.isEmpty()){
            warn(t("اختر قائدًا مختلفًا لكل فيلق وتأكد من تفرّغ فيلقين على الأقل.","Choose distinct commanders and free at least two corps."))
            return
        }
        val stock=objects(board,"tiers").filter{it.getString("troop") in ArmyRanks.types.take(3)}
            .associate{it.getString("key") to it.getJSONObject("counts").getInt("available")}
        val reserves=listOf(0,10,25,50)
        val styles=listOf<String?>(null,"INFANTRY","CAVALRY","ARCHER")
        val stack=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(12),dp(8),dp(12),dp(12))}
        fun selector(title:String,options:List<String>):Spinner {
            line(stack,title,true)
            return Spinner(this).also{v->
                v.adapter=ArrayAdapter(this,android.R.layout.simple_spinner_item,options).apply{
                    setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
                }
                stack.addView(v,LinearLayout.LayoutParams(-1,dp(48)))
            }
        }
        val selected=selector(t("الفيالق","Corps"),groups.map{it.joinToString(" + ")})
        val reserve=selector(t("احتياطي من كل درجة","Reserve per tier"),reserves.map{"$it%"})
        val style=selector(t("توزيع القوات","Troop mix"),styles.map{arm->
            if(arm==null)t("متوازن","Balanced") else t("أولوية","Focus")+" • "+soldierName(arm)
        })
        line(stack,t("تُوزّع أعلى الدرجات أولًا. تبقى القادة والعقائد الحالية. الاحتياطي خاص بهذه الخطة ولا يحجز قوات.","Highest tiers first. Current commanders and doctrines stay in place. This reserve applies to this draft and does not lock units."))
        val results=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        stack.addView(results)
        val dialog=AlertDialog.Builder(this).setTitle(t("توزيع الجيش","Distribute army"))
            .setView(ScrollView(this).apply{addView(stack)}).setNegativeButton(t("إلغاء","Cancel"),null)
            .setPositiveButton(t("معاينة الحفظ","Preview save"),null).create()
        fun draft():CorpsDistribution {
            val group=groups[selected.selectedItemPosition.coerceAtLeast(0)]
            return distributeCorps(group,group.minOf{templates.getValue(it).getInt("capacity")},stock,
                reserves[reserve.selectedItemPosition.coerceAtLeast(0)],styles[style.selectedItemPosition.coerceAtLeast(0)])
        }
        fun update(){
            val plan=draft()
            results.removeAllViews()
            val valid=plan.plans.values.none{it.isEmpty()}
            dialog.getButton(AlertDialog.BUTTON_POSITIVE)?.isEnabled=valid
            if(!valid)line(results,t("القوات لا تكفي لكل فيلق. خفّض الاحتياطي أو اختر فيلقين.","Not enough units. Reduce the reserve or select two corps."))
            for((slot,units) in plan.plans){
                val r=ArmyRanks.fromUnits(units.mapValues{it.value.toLong()})
                line(results,t("الفيلق","Corps")+" "+slot+" • "+heroTitle(templates.getValue(slot).getInt("hero"))+" • "+r.total,true)
                if(r.total>0){armyPreview(results).invoke(r)}
            }
            val home=ArmyRanks.fromUnits(plan.remaining.mapValues{it.value.toLong()})
            line(results,t("المتبقي خارج الخطة","Outside this plan")+" • "+home.total,true)
            if(home.total>0)line(results,rankSummary(home))
        }
        dialog.setOnShowListener{
            val change=object:AdapterView.OnItemSelectedListener{
                override fun onItemSelected(parent:AdapterView<*>?,view:View?,position:Int,id:Long){update()}
                override fun onNothingSelected(parent:AdapterView<*>?){}
            }
            listOf(selected,reserve,style).forEach{it.onItemSelectedListener=change}
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener{
                if(!live||busy||pending)return@setOnClickListener
                if(profile?.revision!=snap.revision){dialog.dismiss();refresh();return@setOnClickListener}
                val plans=JSONObject()
                for((slot,units) in draft().plans)plans.put(slot.toString(),JSONObject(units))
                dialog.dismiss()
                quote(forceAction("SET_CORPS_GROUP","reserve" to reserves[reserve.selectedItemPosition],"plans" to plans),
                    t("تأكيد توزيع الجيش","Confirm distribution"))
            }
            update()
        }
        dialog.show()
    }

    private fun groupSummary(q:JSONObject,action:JSONObject):String {
        val plans=action.getJSONObject("plans")
        val changes=objects(q,"corpsGroup")
        require(changes.map{it.getInt("slot").toString()}.toSet()==plans.keys().asSequence().toSet() && changes.size==plans.length())
        return "\n"+t("احتياطي كل درجة","Reserve per tier")+" "+action.getInt("reserve")+"%"+
            changes.joinToString(""){change->
                val slot=change.getInt("slot")
                val after=change.getJSONObject("after")
                val units=plans.getJSONObject(slot.toString())
                val rows=units.keys().asSequence().toList().sorted().joinToString(" • "){key->
                    soldierName(key.substringBefore(':'))+" T"+key.substringAfter(':')+" × "+units.getInt(key)
                }
                "\n\n"+t("الفيلق","Corps")+" "+slot+" • "+after.getInt("count")+"\n"+rows+
                    "\n"+t("هجوم","Attack")+" "+after.getLong("attackScore")+" • "+t("دفاع ميداني","Field defense")+" "+after.getLong("fieldDefenseScore")+
                    "\n"+t("سرعة","Speed")+" "+after.getLong("speed")+" • "+t("حمولة","Load")+" "+after.getLong("load")
            }+"\n"+t("سيتم استبدال القوالب المختارة معًا دون إرسال القوات.","Replaces the selected presets together without dispatching troops.")
    }
    private fun commandRows(q:JSONObject):List<String>{
        val lines=mutableListOf<String>()
        for(r in objects(q,"rows")){
            val old=r.getJSONObject("before");val next=r.getJSONObject("after")
            lines.add(t("الفيلق","Corps")+" "+r.getInt("slot")+" • "+heroTitle(r.getInt("hero"))+" • "+gearName(r.getInt("weapon")))
            lines.add(doctrineName(r.getString("doctrine"))+" • "+t("القوات","Units")+" "+next.getLong("count"))
            lines.add(treatmentLines(r.getJSONObject("units")))
            lines.add(t("الهجوم","Attack")+" "+old.getLong("attackScore")+" → "+next.getLong("attackScore")+" • "+t("الدفاع الميداني","Field defense")+" "+old.getLong("fieldDefenseScore")+" → "+next.getLong("fieldDefenseScore"))
            lines.add(t("الحيوية","Health")+" "+old.getLong("health")+" → "+next.getLong("health"))
            lines.add(t("تقييم الرحلة","Journey score")+" "+r.getLong("journeyBefore")+" → "+r.getLong("journeyAfter")+" • "+t("السرعة","Speed")+" "+next.getLong("speed")+" • "+t("الحمولة","Load")+" "+next.getLong("load"))
            val totals=r.getJSONObject("propertyTotals")
            lines.add(listOf("INFANTRY","CAVALRY","ARCHER").joinToString(" • "){k->soldierName(k)+" +"+totals.getInt(k)+"%"})
        }
        for(e in objects(q,"equipment"))lines.add(heroTitle(e.getInt("hero"))+" • "+gearName(e.getInt("before"))+" → "+gearName(e.getInt("after")))
        for(r in objects(q,"otherCorps"))lines.add(t("تأثير المعدات على قالب آخر","Equipment effect on another preset")+" "+r.getInt("slot")+" • "+r.getJSONObject("before").getLong("attackScore")+" → "+r.getJSONObject("after").getLong("attackScore"))
        for(e in objects(q,"cityProperties"))lines.add(t("خاصية المدينة","City property")+" "+e.getString("key")+" "+e.getInt("before")+"% → "+e.getInt("after")+"%")
        return lines
    }
    private fun commandPlannerBoard(snap:StrategySnapshot){
        val p=snap.derived.optJSONObject("commandPlanner")?:return
        val head=card(body,t("الجاهزية المشتركة","Joint readiness"),R.drawable.btt_art_legion)
        line(head,t("تقارن الفيالق معًا من مخزون القوات الفعلي، لا من مجموع قوالب مكررة.","Corps are checked together against actual available stock, not duplicate presets."))
        for(g in objects(p,"current")){
            val group=g.getJSONArray("group");if(group.length()<2)continue
            val name=(0 until group.length()).joinToString(" + "){group.getInt(it).toString()}
            val c=card(body,t("الفيالق","Corps")+" "+name,R.drawable.btt_art_legion,if(g.getBoolean("ready"))t("جاهزة معًا","Jointly ready")else t("غير جاهزة معًا","Not jointly ready"))
            line(c,t("المطلوب","Requested")+" "+g.getLong("count")+" • "+t("المتاح","Available")+" "+g.getLong("available"))
            for(b in objects(g,"blockers"))line(c,t("الفيلق","Corps")+" "+b.getInt("slot")+" • "+(CommandPlanPresentation.error(b.getString("reason"))?:b.getString("reason")))
            for(r in objects(g,"tiers"))line(c,soldierName(r.getString("key").substringBefore(':'))+" T"+r.getString("key").substringAfter(':')+" • "+t("النقص","Deficit")+" "+r.getLong("deficit"))
        }
        val options=objects(p,"options")
        if(options.isEmpty())line(head,t("لا توجد قوات أو قادة متاحون لهذا التخطيط.","No troops or commanders are available for this plan."))
        val active=commandPlanChoice.coerceIn(0,(options.size-1).coerceAtLeast(0))
        for((i,o) in options.withIndex()){
            val g=o.getJSONObject("readiness")
            val c=card(body,CommandPlanPresentation.profile(o.getString("profile")),R.drawable.btt_art_camp,t("احتياطي كل درجة","Reserve per tier")+" "+o.getInt("reserve")+"%")
            line(c,t("داخل الخطة","In plan")+" "+g.getLong("count")+" • "+t("خارج الخطة","Outside plan")+" "+g.getLong("remaining"),true)
            if(i!=active){
                button(c,t("عرض تفاصيل الخطة","Show plan details")){commandPlanChoice=i;render()}
                continue
            }
            for(r in objects(o,"rows")){
                val u=r.getJSONObject("units")
                val ranks=ArmyRanks.fromUnits(u.keys().asSequence().associateWith{u.getLong(it)})
                line(c,t("الفيلق","Corps")+" "+r.getInt("slot")+" • "+heroTitle(r.getInt("hero")),true)
                armyPreview(c).invoke(ranks)
            }
            for(l in commandRows(o))line(c,l)
            button(c,t("معاينة اعتماد القادة والمعدات والتشكيلات","Preview entire command plan")){
                quote(forceAction("SET_COMMAND_PLAN","slots" to o.getJSONObject("slots"),"loadouts" to o.getJSONObject("loadouts"),"reserve" to o.getInt("reserve")),t("حفظ خطة القيادة","Save command plan"))
            }
        }
    }
    private fun formationBoard(snap:StrategySnapshot,board:JSONObject) {
        button(body,t("خطة القيادة المشتركة","Joint command plan")){armySection=11;render()}
        button(body,t("توزيع الجيش على عدة فيالق","Distribute across corps")){planSeveral(snap,board)}
        val templates=objects(board,"formations");val tabs=row(body)
        for(i in 1..3)button(tabs,t("تشكيل","Slot")+" $i",selected=armySlot==i){armySlot=i;render()}
        val slot=armySlot;val f=templates.firstOrNull{it.getInt("slot")==slot}?:return
        val c=card(body,t("تشكيل","Formation")+" $slot",R.drawable.btt_art_legion,if(f.getBoolean("operational")) t("جاهز للرحلة","Journey ready") else t("غير جاهز","Not ready"))
        line(c,t("الوحدات","Units")+" "+f.getInt("count")+"/"+f.getInt("capacity")+" • "+t("قوة","Power")+" "+f.getLong("power")+" • "+t("تقييم الرحلة","Journey score")+" "+f.getLong("score"))
        if(f.getInt("count")>0){
            val ranks=ArmyRanks.fromUnits(objects(f,"units").associate{it.getString("key") to it.getLong("count")})
            armyPreview(c).invoke(ranks)
        }
        meter(c,f.getLong("count"),f.getLong("capacity"));val blockers=arrayStrings(f,"blockers");if(blockers.isNotEmpty())line(c,blockers.joinToString(" • "){forceBlock(it)})
        line(c,t("القوالب لا تحجز وحدات قبل إرسال الرحلة.","Presets do not reserve units until dispatch."))
        val war=board.optJSONObject("warCorps")
        val terms=objects(war,"corps").firstOrNull { it.optInt("slot")==slot }
        if (terms!=null) {
            val wc=card(body,t("الخصائص الفعلية للفيلق","Effective corps properties"),R.drawable.btt_art_legion)
            line(wc,heroTitle(terms.optInt("hero"))+" • "+t("السلاح","Weapon")+" "+terms.optInt("weapon"))
            line(wc,t("الهجوم","Attack")+" "+terms.optLong("attack")+" • "+t("الدفاع","Defense")+" "+terms.optLong("defense")+" • "+t("الصحة","Health")+" "+terms.optLong("health"))
            line(wc,t("تقييم الهجوم","Attack score")+" "+terms.optLong("attackScore")+" • "+t("تقييم الدفاع","Defense score")+" "+terms.optLong("defenseScore"))
            val doctrine=terms.optJSONObject("doctrine")
            if(doctrine!=null) {
                val selected=doctrine.optString("doctrine")
                line(wc,doctrineName(selected)+" • "+t("هجوم إضافي","Attack bonus")+" +"+doctrine.optLong("attackBonus")+" • "+t("دفاع إضافي","Defense bonus")+" +"+doctrine.optLong("defenseBonus"))
                val choices=objects(war,"doctrines")
                button(wc,t("اختيار عقيدة الفيلق","Select corps doctrine"),!terms.optBoolean("doctrineLocked")&&choices.isNotEmpty()) {
                    chooseArmy(t("عقيدة الفيلق","Corps doctrine"),choices.map{doctrineName(it.optString("doctrine"))+" • "+(if(it.optBoolean("matchup")) t("تفاعل ±12%","Matchup ±12%") else t("هجوم","ATK")+" +"+it.optInt("attackMax")+"% / "+t("دفاع","DEF")+" +"+it.optInt("defenseMax")+"%")}){i ->
                        val id=choices[i].getString("doctrine");quote(forceAction("SET_WAR_DOCTRINE","slot" to slot,"doctrine" to id),doctrineName(id))
                    }
                }
                line(wc,t("التخصص يفيد الفئة المختارة؛ المختلط يكافئ توزيع القوات على الأنواع الثلاثة.","Specialization benefits its troop class; combined arms rewards all three classes."))
                if(selected=="ADAPTIVE") line(wc,t("تتغير نقاط الجنود فقط عند الحسم وفق توزيع فئات الطرفين؛ الحد ±12% ولا يظهر خصمك قبل المعركة.","Troop points change at settlement based on both sides’ class distribution, bounded to ±12%; opponent details stay hidden before battle."))
            }
            line(wc,t("سرعة أبطأ وحدة","Slowest unit speed")+" "+terms.optInt("speed")+" • "+t("الحمولة","Load")+" "+terms.optLong("load"))
            war?.optJSONObject("capacitySources")?.let { v -> line(wc,t("السعة: أساس / قلعة / قائد / بحث","Capacity: base / castle / commander / research")+" "+v.optInt("base")+" / "+v.optInt("castle")+" / "+v.optInt("commander")+" / "+v.optInt("research")) }
            for (src in objects(terms,"propertySources")) {
                val source=src.optString("source")
                val name=when {
                    source=="HERO" -> t("البطل","Hero")
                    source=="WEAPON" -> t("السلاح","Weapon")
                    source=="SKIN" -> t("الزينة","Decoration")
                    source=="VIP" -> t("الامتياز","Privilege")
                    source.startsWith("ACADEMY:") -> t("الأكاديمية","Academy")
                    source.startsWith("HERITAGE:") -> t("الإرث","Heritage")
                    source.startsWith("PROVINCE") -> t("الإقليم","Province")
                    else -> t("خصائص المملكة","Kingdom properties")
                }
                line(wc,name+" • "+soldierName(src.optString("property"))+" +"+src.optInt("value")+"%")
            }
            for (u in objects(terms,"rows")) line(wc,soldierName(u.getString("type"))+" T"+u.getInt("tier")+" × "+u.getInt("count")+" • +"+u.getInt("bonus")+"%")
        }
        val command=commandSnapshot(snap,board)
        val duty=command?.duties?.firstOrNull{it.slot==slot}
        val locked=duty!=null || f.getBoolean("away")
        line(c,heroTitle(f.getInt("hero")))
        if(locked){
            line(c,t("التشكيل محجوز في مهمة ولا يمكن تعديله.","The preset is committed and cannot be edited."))
            if(duty!=null)button(c,t("فتح المهمة الحالية","Open current duty")){commandManage(duty.kind,duty.region,duty.target)}
        }else button(c,t("تجهيز التشكيل كاملًا","Configure complete formation")){editFormationPlan(snap,board,f)}
        for(u in objects(f,"units")){
            val troop=u.getString("troop");val tier=u.getInt("tier")
            card(body,soldierName(troop)+" T$tier",soldierArt(troop),t("محدد","Planned")+" "+u.getInt("count")+" • "+t("متاح","Available")+" "+u.getInt("available"))
        }
        button(body,t("ديوان قيادة الجيش","Army command hall")){armySection=8;render()}
    }
    private fun expeditionSite(id:String)=when(id) {
        "MOON_GARDEN"->t("الحدائق الملكية","Royal gardens");"CRYSTAL_CAVE"->t("كهوف الجبل","Mountain caves");"PHOENIX_LIBRARY"->t("المكتبة القديمة","Ancient library")
        "DRAGON_SANCTUARY"->t("الحصن القديم","Old fortress");"STAR_TEMPLE"->t("المرصد","Observatory");"CROWN_ARCHIVE"->t("الأرشيف الملكي","Royal archive")
        "CELESTIAL_GATE"->t("معبر القوافل","Caravan pass");else->t("أطلس المملكة","Kingdom atlas")
    }
    private fun journeyBoard(snap:StrategySnapshot) {
        val a=snap.derived.getJSONObject("adventures");val active=objects(a,"active")
        val head=card(body,t("الرحلات الملكية","Royal journeys"),R.drawable.btt_art_world,t("الخانات","Slots")+" "+active.size+"/"+a.getInt("limit"))
        line(head,t("الوحدات خارج المدينة","Units away")+" "+a.getInt("away"))
        for(j in active){
            val c=card(body,expeditionSite(j.getString("site")),R.drawable.btt_art_caravan,heroTitle(j.getInt("hero")),j.getLong("endsAtMs"))
            line(c,t("تشكيل","Formation")+" "+j.getInt("slot")+" • "+t("تقييم","Score")+" "+j.getLong("score"))
            button(c,t("إلغاء الرحلة","Cancel journey")){quote(forceAction("CANCEL_ROYAL_JOURNEY","jobId" to j.getString("id")),t("إلغاء الرحلة","Cancel journey"))}
        }
        for(s in objects(a,"sites")){
            val id=s.getString("id");val b=card(body,expeditionSite(id),R.drawable.btt_art_world,buildingName("CASTLE")+" "+s.getInt("castle"))
            line(b,t("الوحدات اللازمة","Required units")+" "+s.getInt("units")+" • "+t("التقييم","Score")+" "+s.getInt("score")+" • "+duration(s.getLong("durationMs")))
            val reward=s.getJSONObject("reward");gift(b,reward);line(b,heroTitle(reward.getInt("hero"))+" • "+t("شظايا","Shards")+" "+reward.getInt("shards"))
            val ready=objects(s,"formations").filter{it.getBoolean("ready")}
            if(s.getBoolean("completed"))line(b,t("مكتملة","Completed"))
            else if(s.getBoolean("active"))line(b,t("جارية","In progress"))
            else button(b,t("اختيار تشكيل وإرسال","Choose formation and dispatch"),ready.isNotEmpty()){
                chooseArmy(expeditionSite(id),ready.map{t("تشكيل","Formation")+" "+it.getInt("slot")+" • "+heroTitle(it.getInt("hero"))+" • "+it.getInt("count")}){i->quote(forceAction("START_ROYAL_JOURNEY","site" to id,"slot" to ready[i].getInt("slot")),expeditionSite(id))}
            }
        }
        line(body,t("رسائل الإنجاز","Achievement letters"),true)
        for(m in objects(a,"mail").asReversed()){
            val c=card(body,expeditionSite(m.getString("site")),R.drawable.btt_art_mail);val reward=m.getJSONObject("reward")
            gift(c,reward);line(c,heroTitle(reward.getInt("hero"))+" • "+t("شظايا","Shards")+" "+reward.getInt("shards"))
            button(c,if(m.getBoolean("claimed")) t("مستلمة","Claimed") else t("استلام المكافأة","Claim reward"),!m.getBoolean("claimed")){quote(forceAction("CLAIM_ROYAL_LETTER","site" to m.getString("site")),t("استلام الرسالة","Claim letter"))}
        }
    }

    private fun trialName(id:String):String {
        val n=id.substringAfterLast('_').toIntOrNull()?:0
        return t("تحدي الراية","Banner challenge")+" $n"
    }
    private fun trialStatus(id:String)=when(id) {
        "SUCCESS"->t("نجاح","Success");"RETRY"->t("تحتاج إعادة المحاولة","Retry required");"CANCELLED"->t("ملغاة","Cancelled");else->t("غير محسومة","Pending")
    }
    private fun trialBoard(snap:StrategySnapshot) {
        val b=snap.derived.optJSONObject("trials")?:run{line(body,t("حدّث السيرفر.","Update the server."));return}
        val summary=card(body,t("تحديات الراية","Banner challenges"),R.drawable.btt_art_legion,t("المراحل المكتملة","Stages completed")+" "+b.getInt("completed")+"/12")
        meter(summary,b.getLong("completed"),12L)
        line(summary,t("تحديات خيالية ثابتة التقييم دون مكافآت عشوائية. تُحجز الوحدات حتى العودة.","Fixed fictional challenges; units are reserved until return. Rewards are not random."))
        button(summary,t("إعداد التشكيلات","Manage formations")){armySection=3;render()}
        val active=b.optJSONObject("active")
        if(active!=null){
            val c=card(body,trialName(active.getString("stage")),R.drawable.btt_art_operations,heroTitle(active.getInt("hero")),active.getLong("endsAtMs"))
            line(c,t("التقييم المحفوظ","Locked score")+" "+active.getJSONObject("terms").getLong("score"))
            val units=active.getJSONObject("units")
            for(key in units.keys())line(c,soldierName(key.substringBefore(':'))+" T"+key.substringAfter(':')+" × "+units.getInt(key))
            button(c,t("إلغاء التحدي","Cancel challenge")){quote(forceAction("CANCEL_BANNER_TRIAL","jobId" to active.getString("id")),t("إلغاء التحدي","Cancel challenge"))}
        }
        if(b.getLong("retryAtMs")>serverNow()){
            val c=card(body,t("مهلة إعادة المحاولة","Retry cooldown"),R.drawable.btt_art_operations,deadline=b.getLong("retryAtMs"))
            line(c,t("أعد التحديث عند انتهاء المهلة.","Refresh when the cooldown finishes."))
        }
        for(st in objects(b,"stages")){
            val id=st.getString("id");val earned=st.optJSONObject("earned")
            val c=card(body,trialName(id),R.drawable.btt_art_legion,if(earned!=null)t("مكتملة","Complete") else buildingName("CASTLE")+" "+st.getInt("castle")+" • "+t("المملكة","Realm")+" "+st.getInt("realm"))
            line(c,t("الوحدات اللازمة","Required units")+" "+st.getInt("units")+" • "+t("التقييم المطلوب","Required score")+" "+st.getInt("score"))
            line(c,t("المؤونة","Supplies")+" "+amounts(st.getJSONObject("cost"))+" • "+duration(st.getLong("durationMs")))
            gift(c,st.getJSONObject("reward"))
            if(earned!=null){
                line(c,t("تقييمك","Your score")+" "+earned.getLong("score")+" • "+t("الوحدات المحوّلة للعلاج","Units needing care")+" "+earned.getInt("wounded"))
                button(c,if(earned.getBoolean("claimed")) t("مستلمة","Claimed") else t("استلام الاستحقاق","Claim entitlement"),!earned.getBoolean("claimed")){quote(forceAction("CLAIM_BANNER_TRIAL","stage" to id),trialName(id))}
            }else {
                if(!st.getBoolean("previous"))line(c,t("استلم مكافأة المرحلة السابقة أولًا.","Claim the previous stage first."))
                for(f in objects(st,"formations")){
                    val score=f.getLong("score");val slot=f.getInt("slot")
                    line(c,t("تشكيل","Slot")+" $slot • "+heroTitle(f.getInt("hero"))+" • "+f.getInt("count")+" • "+score+"/"+st.getInt("score"))
                    if(f.getBoolean("eligible")){
                        val success=f.getString("expected")=="SUCCESS"
                        if(!success)line(c,t("طوّر التشكيل لبلوغ الحد المطلوب.","Develop this formation to reach the required score."))
                        button(c,t("تشكيل","Slot")+" $slot • "+trialStatus(f.getString("expected")),success){
                            quote(forceAction("START_BANNER_TRIAL","stage" to id,"slot" to slot),trialName(id))
                        }
                    }
                }
            }
        }
        line(body,t("سجل التحديات","Challenge log"),true)
        for(r in objects(b,"history").asReversed()){
            val c=card(body,trialName(r.getString("stage")),R.drawable.btt_art_mail,trialStatus(r.getString("status")))
            line(c,t("التقييم","Score")+" "+r.getLong("score")+" • "+t("للعلاج","Care")+" "+r.getInt("wounded")+" • "+utc(r.getLong("atMs")))
        }
    }
    private fun missionLabel(id:String):String {
        val count=id.substringAfterLast('_').toIntOrNull()?:0
        return counterName(id.substringBefore('_').lowercase(Locale.ROOT))+" • "+count
    }
    private fun rewardCourtGroup(group:String) = when(group){
        "DAILY"->t("يومية","Daily");"WEEKLY"->t("أسبوعية","Weekly");"GOAL"->t("دائمة","Goal")
        "BANNER"->t("تحديات","Challenges");"TRADE"->t("تجارة","Trade");"CAMPAIGN"->t("حملة","Campaign")
        "SEASON"->t("موسمية","Season");"OCCASION"->t("مناسبة","Occasion");"CASTLE"->t("القلعة","Castle")
        "LETTER"->t("رسالة","Letter");"CHARTER"->t("ميثاق","Charter");"PROVINCE"->t("إقليم","Province")
        else->t("فصل ملكي","Royal chapter")
    }
    private fun rewardCourtName(r:JSONObject):String {
        val group=r.getString("group");val id=r.getString("subject")
        return when(group){
            "DAILY","GOAL","WEEKLY"->missionLabel(id)
            "BANNER"->trialName(id)
            "TRADE","CAMPAIGN"->civicTitle(id)
            "SEASON"->seasonName(id)+" • "+r.optInt("tier")
            "OCCASION"->OccasionPresentation.title(id)+" • "+r.optInt("tier")
            "CASTLE"->buildingName("CASTLE")+" "+id.substringAfterLast('_')
            "LETTER"->expeditionSite(id)
            "CHARTER"->t("ميثاق","Charter")+" "+id
            "PROVINCE"->ProvincePresentation.work(id)+" • "+r.optInt("tier")
            else->t("فصل ملكي","Royal chapter")+" "+id.substringAfterLast('_')
        }
    }
    private fun progressBoard(snap:StrategySnapshot) {
        val options=row(body)
        for((index,title) in listOf(t("يومية","Daily"),t("أسبوعية","Weekly"),t("دائمة","Goals"),t("مواثيق","Charters")).withIndex())
            button(options,title,selected=progressSection==index){progressSection=index;render()}
        button(body,t("خزانة الاستحقاقات","Reward treasury"),selected=progressSection==4){progressSection=4;render()}
        if(progressSection==4){
            val court=snap.derived.optJSONObject("courtRewards")?:return
            val summary=card(body,t("خزانة الاستحقاقات","Reward treasury"),R.drawable.btt_art_treasury,t("المتاحة","Available")+" "+court.optLong("count"))
            line(summary,t("استلام المكافأة من مصدرها الأصلي؛ للأقاليم المشتركة سجلها الخاص.","Claims use the original source; shared provinces have their own board."))
            val entries=objects(court,"entries")
            RewardPlanPresentation.action(entries)?.let { plan ->
                button(summary,t("معاينة استلام دفعة","Preview reward batch")+" • "+RewardPlanPresentation.total(plan)){
                    quote(plan,t("استلام دفعة استحقاقات","Claim reward batch"))
                }
            }
            for(r in entries){
                val name=rewardCourtName(r)
                val c=card(body,name,R.drawable.btt_art_treasury,t("استحقاقات","Entitlements")+" "+r.getLong("available"))
                gift(c,r.getJSONObject("reward"))
                button(c,t("استلام واحدة","Claim one")){quote(r.getJSONObject("action"),name)}
                if(r.getLong("available")>1L)RewardPlanPresentation.action(listOf(r))?.let { plan ->
                    button(c,t("معاينة استلام المتراكم","Preview backlog claim")+" • "+RewardPlanPresentation.total(plan)){quote(plan,name)}
                }
            }
            return
        }
        if(progressSection==3){
            val ch=snap.derived.optJSONObject("charters")?:return
            for(e in objects(ch,"entries")){
                val c=card(body,t("ميثاق المملكة","Royal charter")+" • "+e.getInt("stage"),R.drawable.btt_art_governance,when(e.getString("track")){"ECONOMY"->t("الاقتصاد","Economy");"KNOWLEDGE"->t("المعرفة","Knowledge");"EXPLORATION"->t("الاستكشاف","Exploration");else->t("الإرث","Legacy")})
                for(req in objects(e,"requirements")){line(c,metricName(req.getString("key"))+" "+req.getLong("current")+"/"+req.getLong("target"));meter(c,req.getLong("current"),req.getLong("target"))}
                gift(c,e.getJSONObject("reward"))
                button(c,if(e.getBoolean("claimed")) t("مستلمة","Claimed") else t("استلام","Claim"),e.getBoolean("ready")){quote(forceAction("CLAIM_CHARTER","charter" to e.getString("id")),t("استلام الميثاق","Claim charter"))}
            };return
        }
        val daily=snap.derived.optJSONObject("daily");val weekly=snap.derived.optJSONObject("weekly")
        val list=when(progressSection){0->objects(daily,"tasks");1->objects(weekly,"goals");else->objects(snap.derived,"goals")}
        if(progressSection==0&&daily!=null){card(body,t("المهام اليومية","Daily commissions"),R.drawable.btt_art_weekly,t("تجدد المهام","Daily reset"),daily.getLong("endsAtMs"));line(body,t("المكافآت المكتسبة لا تنتهي عند تجدد اليوم.","Earned rewards do not expire at reset."))}
        if(progressSection==1&&weekly!=null)card(body,t("المهام الأسبوعية","Weekly missions"),R.drawable.btt_art_weekly,t("نهاية الأسبوع","Week end"),weekly.getLong("endsAtMs"))
        for(g in list){
            val id=g.getString("id");val c=card(body,missionLabel(id),R.drawable.btt_art_goals)
            val value=g.getLong("progress");val target=g.getLong("target")
            line(c,"$value / $target");meter(c,value,target)
            val reward=g.optJSONObject("reward")
            if(reward!=null)gift(c,reward)else{line(c,amounts(g.optJSONObject("resources")));line(c,itemName(g.getString("item"))+" × "+g.getInt("count"))}
            if(progressSection==0||progressSection==1){
                val available=g.getLong("available")
                line(c,t("مكافآت متاحة","Available rewards")+" $available")
                button(c,t("استلام واحدة","Claim one"),available>0){
                    val a=if(progressSection==0)forceAction("CLAIM_DAILY","task" to id,"claimNumber" to g.getLong("claimNumber")) else forceAction("CLAIM_WEEKLY","goal" to id)
                    quote(a,missionLabel(id))
                }
            }else button(c,if(g.getBoolean("claimed")) t("مستلمة","Claimed") else t("استلام","Claim"),!g.getBoolean("claimed")&&value>=target){quote(forceAction("CLAIM_GOAL","goal" to id),missionLabel(id))}
        }
    }
    private fun metricName(id:String)=when(id){
        "castle"->buildingName("CASTLE");"realm"->t("المملكة","Realm");"farm"->buildingName("FARM_1");"mine"->buildingName("MINE_1");"goldMine"->buildingName("GOLD_1")
        "economy"->t("بحث الاقتصاد","Economy research");"construction"->t("بحث البناء","Construction research");"training"->t("بحث التدريب","Training research");"academy"->t("الأكاديمية","Academy")
        "heritage"->t("المعالم","Heritage");"deliveries"->t("التسليمات","Deliveries");"journeys"->t("الرحلات","Journeys");"heroes"->t("الأبطال","Heroes")
        "heroLevel"->t("مستوى البطل","Hero level");"equipment"->t("المعدات","Equipment");"refinement"->t("الصقل","Refinement");"hazmCastle"->t("حزم القلعة","Castle Hazm")
        "hazmTotal"->t("إجمالي الحزم","Total Hazm");"buildings30"->t("مبانٍ مستوى 30","Level 30 buildings");else->t("معالم متقدمة","Advanced works")
    }
    private fun civicTitle(id:String)=when(id){
        "GRAIN_ROAD"->t("طريق الحبوب","Grain road");"IRON_GUILD"->t("رابطة المعادن","Iron guild");"ARTISAN_FAIR"->t("سوق الحرفيين","Artisan fair")
        "SCHOLAR_CARAVAN"->t("قافلة العلماء","Scholar caravan");"ROYAL_EXCHANGE"->t("التبادل الملكي","Royal exchange");"CROWN_TREATY"->t("ميثاق التاج","Crown treaty")
        "HARVEST_CARAVAN"->t("قافلة الحصاد","Harvest caravan");"FOUNDRY_ORDER"->t("طلب المسبك","Foundry order");"SCHOLAR_ORDER"->t("طلب العلماء","Scholar order");"ROYAL_EXPORT"->t("الصادرات الملكية","Royal export")
        "BUILDERS"->t("نهضة المعمار","Builders");"HARVEST"->t("ازدهار الحصاد","Harvest");"SCHOLARS"->t("نهضة العلوم","Scholars");"HERO_SCHOOL"->t("مدرسة الأبطال","Hero school")
        "EXPLORERS"->t("رواد العالم","Explorers");else->t("أكاديمية المعسكر","Camp school")
    }
    private fun civicBoard(snap:StrategySnapshot) {
        val c=snap.derived.optJSONObject("civic")?:return
        val head=card(body,t("ديوان التجارة","Trade council"),R.drawable.btt_art_caravan,t("التسليمات الجارية","Active deliveries")+" "+c.getInt("activeDeliveries")+"/"+c.getInt("deliveryLimit"))
        val nav=row(head);button(nav,t("التسليمات","Deliveries"),selected=civicSection==0){civicSection=0;render()};button(nav,t("الحملات","Campaigns"),selected=civicSection==1){civicSection=1;render()}
        if(civicSection==0){
            for(o in objects(c,"offers")){
                val id=o.getString("id");val status=o.getString("status")
                val text=when(status){"ACTIVE"->t("قيد التسليم","In transit");"READY"->t("جاهزة للاستلام","Ready");"CLAIMED"->t("مكتملة","Claimed");"COOLDOWN"->t("مهلة التكرار","Cooldown");else->t("عرض جديد","Open offer")}
                val deadline=when(status){"ACTIVE"->o.getLong("endsAtMs");"COOLDOWN"->o.getLong("nextAtMs");else->null}
                val b=card(body,civicTitle(id),R.drawable.btt_art_caravan,text,deadline)
                line(b,buildingName("CASTLE")+" "+o.getInt("castle")+" • "+duration(o.getLong("effectiveDurationMs")))
                if(!o.isNull("previous"))line(b,t("يتطلب إكمال","Requires")+" "+civicTitle(o.getString("previous")))
                line(b,t("التكلفة","Cost")+" "+amounts(o.getJSONObject("cost")));gift(b,o.getJSONObject("reward"))
                when(status){
                    "OPEN"->button(b,t("معاينة قبول الطلب","Preview delivery"),o.getBoolean("eligible")&&o.getBoolean("affordable")){quote(forceAction("ACCEPT_DELIVERY","offer" to id),civicTitle(id))}
                    "ACTIVE"->button(b,t("إلغاء التسليم","Cancel delivery")){quote(forceAction("CANCEL_DELIVERY","offer" to id),civicTitle(id))}
                    "READY"->button(b,t("استلام مكافأة التسليم","Claim delivery")){quote(forceAction("CLAIM_DELIVERY","offer" to id),civicTitle(id))}
                }
            }
        }else for(g in objects(c,"campaigns")){
            val id=g.getString("id");val b=card(body,civicTitle(id),R.drawable.btt_art_project,buildingName("CASTLE")+" "+g.getInt("castle"))
            line(b,counterName(g.getString("counter"))+" "+g.getLong("progress"))
            if(!g.getBoolean("started"))button(b,t("بدء الحملة","Start campaign"),g.getBoolean("eligible")){quote(forceAction("START_CAMPAIGN","campaign" to id),civicTitle(id))}
            for(m in objects(g,"milestones")){
                val target=m.getLong("target");meter(b,g.getLong("progress"),target);line(b,t("المرحلة","Stage")+" "+m.getInt("tier")+" • "+target);gift(b,m.getJSONObject("reward"))
                button(b,if(m.getBoolean("claimed")) t("مستلمة","Claimed") else t("استلام","Claim"),m.getBoolean("ready")){quote(forceAction("CLAIM_CAMPAIGN","campaign" to id,"tier" to m.getInt("tier")),civicTitle(id))}
            }
        }
    }
    private fun workTitle(j:JSONObject):String {
        val kind=j.getString("kind");val target=j.getString("target")
        val name=when(kind){
            "TRAIN"->t("تدريب","Training");"PROMOTE"->t("ترقية","Promotion");"HEAL","HEAL_GROUP"->t("علاج","Treatment")
            "FORTIFICATION"->t("تحصين","Fortification");"FORTIFICATION_REPAIR"->t("إصلاح التحصين","Fortification repair");"HERITAGE"->t("التراث","Heritage");"LOGISTICS"->t("محطة قوافل","Caravan station")
            "BUILD"->t("بناء","Building");"HAZM"->t("حزم","Hazm");"HERO"->t("بطل","Hero");"WEAPON"->t("معدات","Equipment")
            "RESEARCH","ACADEMY"->t("بحث","Research");else->t("عمل","Work")
        }
        val subject=when(kind){
            "TRAIN","PROMOTE","HEAL"->soldierName(target.substringBefore(':'))+" T"+target.substringAfter(':')
            "HEAL_GROUP"->t("دار الشفاء","Hospital");"HERO"->heroTitle(target.toIntOrNull()?:0);"WEAPON"->gearName(target.toIntOrNull()?:0)
            "FRONTIER"->FrontierPresentation.target(target);"LOGISTICS"->ProvincePresentation.region(target.toIntOrNull()?:0)
            "RESEARCH"->when(target){"CONSTRUCTION"->t("البناء","Construction");"ECONOMY"->t("الاقتصاد","Economy");"TRAINING"->t("التدريب","Training");else->target}
            "FORTIFICATION","FORTIFICATION_REPAIR"->t("الأسوار","Walls")
            else->buildingName(target)
        }
        return "$name • $subject"
    }
    private fun workDesk(snap:StrategySnapshot,history:Boolean){
        val d=snap.derived.optJSONObject("workOrders")?:return
        if(history){
            val rows=objects(d,"history")
            if(rows.isEmpty())line(body,t("لا توجد إيصالات جديدة بعد","No new receipts yet"))
            for(j in rows){
                val done=j.getString("status")=="COMPLETE"
                val c=card(body,workTitle(j),R.drawable.btt_art_operations,if(done)t("مكتمل","Completed")else t("ملغى","Cancelled"))
                line(c,utc(j.getLong("atMs"))+" • "+t("الكمية","Amount")+" "+j.getLong("amount"))
                j.optJSONObject("units")?.let{line(c,treatmentLines(it))}
                line(c,t("تكلفة العملية","Original cost")+" • "+amounts(j.getJSONObject("cost")))
                if(!done)line(c,t("المسترد","Refund")+" • "+amounts(j.getJSONObject("refund")))
            }
            return
        }
        d.optJSONObject("shared")?.let{plan->
            val c=card(body,t("التسريع المشترك","Shared speedup plan"),R.drawable.btt_art_speed)
            line(c,t("الوقت الإجمالي المختصر","Total time saved")+" • "+duration(plan.getLong("effectiveMs")))
            button(c,t("معاينة التسريع المشترك","Preview shared speedup")){quote(forceAction("SPEEDUP_WORK_PLAN","orders" to plan.getJSONArray("orders")),t("تسريع الطوابير","Speed up queues"))}
        }
        val f=card(body,t("توقعات جاهزية القوات","Army readiness forecast"),R.drawable.btt_art_camp)
        for(r in objects(d,"horizons"))line(f,t("خلال ساعات","Hours ahead")+" "+r.getInt("hours")+" • "+t("تدريب","Train")+" "+r.getLong("trained")+" • "+t("ترقية","Promote")+" "+r.getLong("promoted")+" • "+t("علاج","Heal")+" "+r.getLong("healed"))
        val rows=objects(d,"rows")
        for(j in rows){
            val c=card(body,workTitle(j),R.drawable.btt_art_operations,deadline=j.getLong("endsAtMs"))
            line(c,t("الكمية","Amount")+" "+j.getLong("amount"))
            j.optJSONObject("units")?.let{line(c,treatmentLines(it))}
            for(key in listOf("noWaste","finish")){
                val plan=j.optJSONObject(key)?:continue
                if(key=="finish" && j.optJSONObject("noWaste")?.optInt("completed")==1)continue
                val name=if(key=="finish")t("معاينة الإتمام","Preview completion") else t("تسريع دون هدر","Speed up without waste")
                button(c,name+" • "+duration(plan.getLong("effectiveMs"))){quote(forceAction("SPEEDUP_WORK_PLAN","orders" to plan.getJSONArray("orders")),workTitle(j))}
            }
            val choices=objects(snap.derived.optJSONObject("speedupOptions"),j.getString("id"))
                .filter{WorkOrderPresentation.maxQuantity(snap.remainingMs(j.getLong("endsAtMs")),it.getLong("durationMs"),it.getInt("count"))>0}
            if(choices.isNotEmpty())button(c,t("اختيار عدد التسريعات","Choose speedup quantity")){
                chooseArmy(workTitle(j),choices.map{itemName(it.getString("item"))+" × "+it.getInt("count")}){i->
                    val o=choices[i];val key=o.getString("item")
                    val max=WorkOrderPresentation.maxQuantity(snap.remainingMs(j.getLong("endsAtMs")),o.getLong("durationMs"),o.getInt("count"))
                    forceQuantity(itemName(key),max,initial=1){n->
                        val order=JSONObject().put("jobId",j.getString("id")).put("endsAtMs",j.getLong("endsAtMs")).put("items",JSONObject().put(key,n))
                        quote(forceAction("SPEEDUP_WORK_PLAN","orders" to JSONArray().put(order)),workTitle(j))
                    }
                }
            }
            j.optJSONObject("refundable")?.let{refund->
                line(c,t("الاسترداد عند الإلغاء","Cancellation refund")+" • "+amounts(refund))
                button(c,t("معاينة الإلغاء","Preview cancellation")){quote(forceAction("CANCEL_JOB","jobId" to j.getString("id")),workTitle(j))}
            }
        }
        val cancellable=rows.filter{it.optJSONObject("refundable")!=null}.take(16)
        if(cancellable.size>1)button(body,t("اختيار أعمال للإلغاء","Select work to cancel")){
            val checks=BooleanArray(cancellable.size)
            val d=AlertDialog.Builder(this).setTitle(t("اختر الأعمال فقط","Select work orders")).setMultiChoiceItems(cancellable.map{workTitle(it)}.toTypedArray(),checks){_,i,on->checks[i]=on}
                .setNegativeButton(t("رجوع","Back"),null).setPositiveButton(t("معاينة","Preview")){_,_->
                    val selected=JSONArray()
                    for(i in cancellable.indices)if(checks[i]){val j=cancellable[i];selected.put(JSONObject().put("jobId",j.getString("id")).put("endsAtMs",j.getLong("endsAtMs")))}
                    if(selected.length()>0)quote(forceAction("CANCEL_WORK_PLAN","orders" to selected),t("إلغاء الأعمال المحددة","Cancel selected work"))
                }.create()
            d.show()
        }
    }
    private fun developmentChoiceTitle(o:JSONObject):String{
        val a=o.getJSONObject("action")
        val level=if(o.isNull("toLevel"))"" else " → "+o.getInt("toLevel")
        val from=if(a.optString("type")=="PROMOTE")" T"+a.getInt("tier")+" → T"+a.getInt("toTier") else ""
        val treatment=if(a.optString("type")=="HEAL_GROUP")" • "+(if(a.optString("priority")=="FAST")t("الأسرع","Fastest") else t("الأعلى قوة","Elite first"))+" × "+a.getInt("amount") else ""
        return workTitle(o)+level+from+treatment
    }
    private fun developmentBoard(snap:StrategySnapshot,a:JSONObject){
        val d=a.optJSONObject("development")?:return
        developmentDraft.bind(slot,snap.revision)
        line(body,t("اختر عملًا واحدًا من كل طابور. التكاليف النهائية تُحتسب مجتمعة عند المعاينة.","Choose one order per queue. Combined costs are calculated at preview."),true)
        for(g in objects(d,"groups")){
            val group=g.getString("group");val choices=objects(g,"choices")
            val selected=developmentDraft.get(group)
            val c=card(body,CityDevelopmentPresentation.group(group),R.drawable.btt_art_operations,selected?.let{it.label+" × "+it.amount}?:t("لم يُحدد عمل","No order selected"))
            if(choices.isEmpty())line(c,t("لا توجد أعمال متاحة حاليًا","No currently available work"))
            else button(c,t("اختيار العمل","Choose work")){
                chooseArmy(CityDevelopmentPresentation.group(group),choices.map{o->developmentChoiceTitle(o)+" • "+amounts(o.getJSONObject("cost"))+(if(o.getInt("maxAmount")>1&&o.getJSONObject("action").optString("type")!="HEAL_GROUP")t(" للوحدة"," per unit")else "")}){i->
                    if(profile?.revision!=snap.revision)return@chooseArmy
                    val o=choices[i];val max=o.getInt("maxAmount")
                    fun select(n:Int){
                        val action=JSONObject(o.getJSONObject("action").toString())
                        if(action.has("amount"))action.put("amount",n)
                        developmentDraft.select(group,action.toString(),developmentChoiceTitle(o),n,max);render()
                    }
                    if(o.getJSONObject("action").optString("type")=="HEAL_GROUP")select(max)else if(max==1)select(1)else forceQuantity(developmentChoiceTitle(o),max,initial=minOf(100,max)){n->if(profile?.revision==snap.revision)select(n)}
                }
            }
            if(selected!=null)button(c,t("إزالة الاختيار","Remove choice")){developmentDraft.clear(group);render()}
        }
        val orders=developmentDraft.orders()
        button(body,t("معاينة الخطة كاملة","Preview complete plan")+" ("+orders.size+")",orders.isNotEmpty()){
            val list=org.json.JSONArray();orders.forEach{list.put(JSONObject(it.actionJson))}
            quote(forceAction("START_DEVELOPMENT_PLAN","orders" to list),t("اعتماد الأعمال المتوازية","Start parallel development"))
        }
    }
    private fun castleRoadmapBoard(a:JSONObject){
        val d=a.optJSONObject("castleRoadmap")?:return
        val cap=d.isNull("target")
        val h=card(body,t("خارطة تطوير القلعة","Castle roadmap"),R.drawable.btt_art_governance,
            if(cap)t("اكتملت المستويات العادية","Normal levels complete")else d.getInt("current").toString()+" → "+d.getInt("target"))
        if(cap){line(h,t("تابع تطوير مستويات الحزم في مجلس المملكة.","Continue Hazm development in the kingdom council."));return}
        if(KingdomMobilityPolicy.expiresOnCastleUpgrade(d.optInt("current"),profile?.state?.optJSONObject("kingdom")?.optBoolean("freeUsed"),true))
            line(h,t("ترقية القلعة إلى 6 تنهي حق الانتقال المجاني إن لم تستخدمه.","Completing castle level 6 expires any unused free transfer."),true)
        line(h,t("التكلفة المتبقية","Remaining cost")+": "+amounts(d.getJSONObject("remainingCost")))
        line(h,t("الموارد الناقصة","Current shortfall")+": "+amounts(d.getJSONObject("missing")))
        line(h,t("ميداليات مطلوبة / ناقصة","Medals required / missing")+" "+d.getInt("medals")+" / "+d.getInt("missingMedals"))
        line(h,t("إجمالي أزمنة العمل الأساسية، وليس موعد انتهاء","Total base work time, not completion ETA")+" • "+duration(d.getLong("baseWorkMs")))
        for(j in objects(d,"steps")){
            val c=card(body,workTitle(j),R.drawable.btt_art_operations,j.getInt("from").toString()+" → "+j.getInt("to"))
            if(j.getString("status")=="RUNNING")line(c,t("قيد التنفيذ","In progress")+" • "+utc(j.getLong("endsAtMs")))
            else {
                line(c,amounts(j.getJSONObject("cost")))
                if(j.getBoolean("readyNow"))button(c,t("معاينة بدء العمل","Preview start")){quote(j.getJSONObject("action"),workTitle(j))}
                else line(c,t("بانتظار الشروط أو الطابور أو الموارد","Waiting for requirements, queue or resources"))
            }
        }
    }
    private fun operationBoard(snap:StrategySnapshot) {
        val a=snap.derived.optJSONObject("administration")?:return
        val head=card(body,t("مركز إدارة العمليات","Operations council"),R.drawable.btt_art_operations,t("الأعمال الجارية","Active jobs")+" "+a.getInt("activeJobs"))
        button(head,reminderControls.label()){reminderControls.show()}
        val nav=row(head);button(nav,t("الطوابير","Queues"),selected=operationSection==0){operationSection=0;render()};button(nav,t("الإنتاج والتوقعات","Production & forecasts"),selected=operationSection==1){operationSection=1;render()}
        val deskNav=row(head)
        button(deskNav,t("التسريعات","Speedup desk"),selected=operationSection==2){operationSection=2;render()}
        button(deskNav,t("الإيصالات","Receipts"),selected=operationSection==3){operationSection=3;render()}
        val planNav=row(head)
        button(planNav,t("خطة التطوير","Development plan"),selected=operationSection==4){operationSection=4;render()}
        button(planNav,t("خارطة القلعة","Castle roadmap"),selected=operationSection==5){operationSection=5;render()}
        if(operationSection==4){developmentBoard(snap,a);return}
        if(operationSection==5){castleRoadmapBoard(a);return}
        if(operationSection>=2){workDesk(snap,operationSection==3);return}
        if(operationSection==1){
            for(p in objects(a,"production")){
                val k=p.getString("resource");val b=card(body,resource(k),buildingArt(p.getString("building")),t("المستوى","Level")+" "+p.getInt("level"))
                line(b,t("المخزن","Stored")+" "+p.getLong("pending")+"/"+p.getLong("capacity"));meter(b,p.getLong("pending"),p.getLong("capacity"))
                line(b,t("في الساعة","Per hour")+" "+p.getDouble("perHour")+" • "+t("الوقت للامتلاء","Time to fill")+" "+duration(p.getLong("fullInMs")))
                button(b,t("جمع المورد","Collect resource"),p.getLong("pending")>0){quote(forceAction("COLLECT_RESOURCE","resource" to k),resource(k))}
            }
            line(body,t("توقعات دون تنفيذ أو دفع","Forecasts without execution or spending"),true)
            for(f in objects(a,"forecasts")){
                val b=card(body,t("بعد ساعات","Hours ahead")+" "+f.getInt("hours"),R.drawable.btt_art_governance)
                line(b,t("الرصيد","Balance")+" "+amounts(f.getJSONObject("balance")))
                line(b,t("القابل للجمع","Collectable")+" "+amounts(f.getJSONObject("pending")))
                line(b,t("أعمال مكتملة متوقعة","Projected completions")+" "+f.getInt("completed"))
            };return
        }
        val jobs=objects(snap.state,"jobs").sortedBy{it.getLong("endsAtMs")}
        if(jobs.isEmpty())line(head,t("لا توجد أعمال جارية.","No active jobs."))
        for(j in jobs){
            val k=j.getString("kind");val id=j.getString("id");val target=j.getString("target")
            val title=when(k){"FRONTIER"->FrontierPresentation.target(target);"LOGISTICS"->ProvincePresentation.region(target.toIntOrNull() ?: 0);"BANNER_TRIAL"->trialName(target);"ROYAL_JOURNEY"->expeditionSite(target);"CIVIC_DELIVERY"->civicTitle(target);"HERO"->heroTitle(target.toInt());"WEAPON"->gearName(target.toInt());"HEAL_GROUP"->t("علاج مجموعة قوات","Group treatment");"TRAIN","PROMOTE","HEAL"->soldierName(target.substringBefore(':'))+" T"+target.substringAfter(':');"EXPLORE"->t("قافلة موارد","Resource caravan");else->buildingName(target)}
            val b=card(body,title,R.drawable.btt_art_operations,deadline=j.getLong("endsAtMs"))
            val options=objects(snap.derived.optJSONObject("speedupOptions"),id)
            if(options.isNotEmpty())button(b,t("تسريع مناسب","Eligible speedup")){chooseArmy(title,options.map{itemName(it.getString("item"))+" × "+it.getInt("count")}){i->quote(forceAction("SPEEDUP","jobId" to id,"item" to options[i].getString("item")),title)}}
            button(b,t("معاينة الإلغاء","Preview cancellation")){
                val cancel=when(k){"FRONTIER"->forceAction("CANCEL_FRONTIER","jobId" to id);"BANNER_TRIAL"->forceAction("CANCEL_BANNER_TRIAL","jobId" to id);"ROYAL_JOURNEY"->forceAction("CANCEL_ROYAL_JOURNEY","jobId" to id);"EXPLORE"->forceAction("CANCEL_EXPEDITION","jobId" to id);"CIVIC_DELIVERY"->forceAction("CANCEL_DELIVERY","offer" to target);else->forceAction("CANCEL_JOB","jobId" to id)}
                quote(cancel,title)
            }
        }
    }

    private fun showAfterPreview() {
        if(!BuildConfig.BTT_LIVE_SERVER || (tab==6 && viewportMap?.isAttachedToWindow!=true) ||
            (tab!=6 && data==null))render()
    }
    private fun quote(action: JSONObject, title: String) {
        if(busy||pending)return
        val actionJson = action.toString()
        val visibleRevision = profile?.revision ?: return
        run(t("جارٍ حساب الشروط والتكلفة…", "Calculating requirements and cost…"), { g ->
            if (g.snapshot()?.revision != visibleRevision) throw StrategyApiError("ABORTED", "REVISION_CONFLICT")
            g.preview(JSONObject(actionJson))
        }) { q ->
            val quotedRevision = q.getLong("revision")
            if (quotedRevision != visibleRevision) {
                status = t("تغيرت الحالة. حدّث المجلس.", "State changed. Refresh the chamber.")
                refresh()
                return@run
            }
            showAfterPreview()
            val cost = q.getJSONObject("balanceDelta")
            val job = q.optJSONObject("job")
            val time = if (job != null) "\n" + t("المدة بالثواني", "Duration in seconds") + ": " + ((job.getLong("endsAtMs") - job.getLong("startsAtMs")) / 1000L) else ""
            val field=q.optJSONObject("fieldAction")
            val territoryDetail=field?.optJSONObject("territoryPlan")?.let{plan->
                val before=plan.getJSONObject("before");val after=plan.getJSONObject("after")
                "\n"+t("التحالف","Alliance")+" "+plan.getString("tag")+" • "+t("الأراضي","Parcels")+" "+before.getInt("used")+" → "+after.getInt("used")+"/"+after.getInt("capacity")+
                    objects(plan,"steps").joinToString(""){step->
                        "\n"+fieldTitle(step.getString("type"))+" • "+coordinateText(step.getInt("x"),step.getInt("y"))+" • "+amounts(step.getJSONObject("cost"))
                    }+"\n"+t("تُعتمد جميع القطع معًا أو تُرفض الخطة بالكامل.","All parcels commit together or the whole plan is rejected.")
            } ?: ""
            val garrisonDetail=field?.optJSONObject("garrisonComparison")?.let{comparison->
                val before=comparison.getJSONObject("before")
                val after=comparison.getJSONObject("after")
                val delta=comparison.getJSONObject("availableDelta")
                "\n"+t("قائد الحامية","Garrison commander")+" "+heroTitle(before.getInt("hero"))+" → "+heroTitle(after.getInt("hero"))+
                    listOf("count" to t("الجنود","Troops"),"defense" to t("دفاع القلعة","City defense"),"field" to t("دفاع ميداني","Field defense"),"walls" to t("الأسوار","Walls"),"fortBonus" to t("التحصينات","Fortifications")).joinToString(""){(key,label)->
                        "\n"+label+" "+before.getLong(key)+" → "+after.getLong(key)
                    }+"\n"+t("تغير القوات المتاحة (الموجب يعود للمخزون)","Available troop changes (positive returns to stock)")+
                    delta.keys().asSequence().sorted().joinToString(""){key->
                        val n=delta.getLong(key)
                        "\n"+soldierName(key.substringBefore(':'))+" T"+key.substringAfter(':')+" "+(if(n>0)"+" else "")+n
                    }+"\n"+t("الفيلق المختار يصبح قالب التعويض الجديد.","Selected corps becomes the replenishment preset.")
            } ?: ""
            val rallyDetail=field?.optJSONObject("rally")?.let{group->
                val swap=field.optJSONObject("swap")
                val plan=group.optJSONObject("assembly")
                val change=if(swap==null)"" else "\n"+t("استبدال الفيلق","Replace corps")+" "+swap.getInt("previousSlot")+" "+t("بالفيلق","with corps")+" "+swap.getInt("slot")+
                    "\n"+t("قواتي السابقة","Previous troops")+" "+swap.getInt("previousCount")+" • "+t("الجديدة","New troops")+" "+swap.getInt("count")
                val timing=when {
                    plan!=null->"\n"+t("مدة المسير بعد الإطلاق","Travel after launch")+" "+duration(plan.getLong("durationMs"))+
                        "\n"+t("سعة متبقية","Free capacity")+" "+plan.getInt("freeUnits")
                    group.optString("phase")=="MARCHING"->"\n"+t("موعد الوصول","Arrival")+" "+utc(group.getLong("arriveAtMs"))
                    else->""
                }
                change+"\n"+t("إجمالي قوات الحشد","Rally troops")+" "+group.getInt("units")+" • "+t("التقييم","Score")+" "+group.getLong("score")+timing
            } ?: ""
            val palaceDetail=if(action.optString("type")=="JOIN_PALACE_SIEGE")field?.optJSONObject("duty")?.let { d ->
                "\n"+t("الوصول","Arrival")+" • "+utc(d.getLong("arrivesAtMs"))+"\n"+t("العودة","Return")+" • "+utc(d.getLong("returnAtMs"))+"\n"+t("الهجوم","Attack")+" "+d.getLong("attack")+" • "+t("الدفاع","Defense")+" "+d.getLong("defense")+"\n"+t("حجز الفيلق حتى العودة. يمكن استدعاؤه قبل إغلاق الجولة دون مكافأة أو استرداد مؤونة.","Corps reserved until return. Recall is allowed before cutoff without reward or supply refund.")
            }?:"" else ""
            val contestDetail=field?.optJSONObject("contest")?.let{c->
                if(action.optString("type")=="RESOLVE_LAND_CONTEST")"\n"+t("الفائز المتوقع وفق النتيجة المغلقة","Winner from the closed result")+" • "+c.optString("winner")
                else "\n"+t("ينتهي الحجز","Reservation ends")+" • "+utc(c.getLong("endsAtMs"))+"\n"+t("تُحجز الوحدات حتى نهاية المدة وتعود كاملة. لا تُسترد تكاليف المشاركة.","Units are reserved until the deadline and return intact. Participation costs are not refunded.")
            } ?: ""
            val marchDetail=field?.optJSONObject("march")?.let{m ->
                val deadline=if (m.isNull("returnAtMs")) m.getLong("arriveAtMs") else m.getLong("returnAtMs")
                "\n"+t("موعد الوصول أو العودة","Arrival or return")+" • "+utc(deadline)+"\n"+t("تُحجز القوات حتى العودة. لا تُسترد مؤونة المسير عند الاستدعاء.","Troops stay reserved until return. March supplies are not refunded on recall.")
            } ?: ""
            val supportDetail=field?.optJSONObject("reinforcement")?.let { r ->
                val end=if (r.isNull("returnAtMs")) r.getLong("arriveAtMs") else r.getLong("returnAtMs")
                "\n"+t("الموعد المعتمد","Authoritative deadline")+" • "+utc(end)+"\n"+t("تبقى القوات ملكًا لمرسلها حتى العودة. لا تُسترد مؤونة التعزيز.","Troops remain their sender's property until return. Supplies are not refunded.")
            } ?: ""
            val recoveryDetail=(field?.optJSONObject("recovery")?:field?.optJSONObject("quote")?.optJSONObject("recovery"))?.let{"\n"+palaceRecoveryText(it)}?:""
            val recallDetail=if(action.optString("type")=="RECALL_PALACE_CORPS")field?.optJSONObject("recall")?.let{r->
                "\n"+t("موعد العودة الجديد","New return time")+" • "+utc(r.getLong("returnAtMs"))+
                    "\n"+t("تنتهي مشاركتك الآن، وتُحفظ السيطرة السابقة لتحالفك. لا مكافأة أو استرداد مؤونة أو إعادة تسجيل هذا الأسبوع.","Your participation ends now; prior alliance control is preserved. No reward, supply refund or re-enrollment this week.")
            }?:"" else if (action.optString("type")=="RECALL_RALLY") "\n"+t("تعود جميع الفيالق وفق مسافاتها الفعلية، دون إصابات أو استرداد المؤونة. تُلغى المواجهة ويبقى الجنود محجوزين حتى العودة.","All corps return according to distance travelled, without wounds or supply refunds. Combat is cancelled; troops remain reserved until return.") else ""
            val boostDetail=field?.optJSONObject("boost")?.let { b ->
                "\n"+t("الوقت الموفر","Time saved")+" • "+duration(b.getLong("savedMs"))+"\n"+t("الموعد الجديد","New arrival or return")+" • "+utc(b.getLong("endsAtMs"))+"\n"+
                    (if(action.optString("type")=="BOOST_PALACE_MARCH"){
                        if(action.optString("phase")=="OUTBOUND")t("يُقدم موعد وصول الفيلق فقط؛ تبقى نهاية الجولة ومدة العودة الأصلية ثابتتين.","Only the arrival advances; the round cutoff and original return duration stay fixed.")
                        else t("تتقدم عودة الفيلق دون تغيير النتيجة النهائية أو أهلية المكافأة.","Return advances without changing the final result or reward qualification.")
                    }else t("لا تتغير نتيجة المعركة أو فترة الحماية بسبب التسريع.","Acceleration does not change battle results or the cooldown."))
            } ?: ""
            val wildJourneyDetail=field?.optJSONObject("timeline")?.let{timeline->
                val encounter=field?.optJSONObject("encounter")
                if(encounter?.optInt("autoVersion")==2){
                    val recalled=encounter.has("recallAtMs")
                    (if(recalled)"\n"+t("استدعاء دون مكافأة أو استرداد مؤونة","Recall without rewards or supply refund") else "\n"+t("وصول الهدف","Target arrival")+" • "+utc(timeline.getLong("arrival"))+"\n"+t("نهاية المواجهة","Encounter ends")+" • "+utc(timeline.getLong("workEnd")))+
                        "\n"+t("عودة الفيلق والتسوية","Corps return and settlement")+" • "+utc(timeline.getLong("finishAt"))
                }else ""
            } ?: ""
            val fieldDetail=field?.optJSONObject("encounter")?.let{ "\n"+t("موعد إتمام المواجهة","Encounter ready at")+" • "+utc(it.getLong("readyAtMs"))+"\n"+t("تُحجز الوحدات حتى الموعد المعتمد؛ تُسوى المهمة تلقائيًا ولا تُسترد المؤونة عند الإلغاء.","Units stay reserved until the deadline; the encounter settles automatically, without supply refunds on cancellation.") } ?: ""
            val cargo = q.optJSONObject("expedition")?.let { "\n" + t("حمولة العودة", "Return cargo") + ": " + resource(it.getString("resource")) + " " + it.getLong("amount") } ?: ""
            val changes=q.optJSONObject("itemDelta")
            val itemText=if(changes!=null)changes.keys().asSequence().map { "\n" + itemName(it) + ": " + changes.getLong(it) }.joinToString("") else ""
            val shards=q.optJSONObject("heroShardDelta")
            val shardText=if(shards!=null)shards.keys().asSequence().map{ "\n"+heroTitle(it.toInt())+" • "+t("شظايا","Shards")+" "+shards.getLong(it) }.joinToString("") else ""
            val cancellation=if(action.optString("type")=="CANCEL_JOB") "\n"+t("تُسترد المؤونة المحددة؛ تعود الوحدات المحجوزة للترقية أو العلاج إلى حالتها السابقة.","Listed refund applies; promoting or healing units return to their previous state.") else if(action.optString("type")=="CANCEL_ROYAL_JOURNEY") "\n"+t("تعود الوحدات دون استحقاق رسالة الإنجاز.","Units return without an achievement letter.") else ""
            val cancelNote=if(action.optString("type")=="CANCEL_FRONTIER")"\n"+t("تعود الوحدات دون مكافأة أو استرداد المؤونة.","Units return without a reward or supply refund.") else if(action.optString("type")=="START_FRONTIER")"\n"+t("تثبت نقاط المهمة وتعود الوحدات عند النهاية؛ قد تحتاج وحدات إلى العلاج.","Score is locked and units return; some may require care.") else if(action.optString("type")=="CANCEL_EXPEDITION")"\n"+t("تعود المؤونة المحددة ولا تُمنح حمولة أو تقدم موسمي.", "Listed supplies are refunded; no cargo or seasonal progress.")else ""
            val projected=q.optJSONObject("projected")
            val afterCamp=projected?.optJSONObject("camp")
            val personnel=if(afterCamp!=null&&action.optString("type") in setOf("TRAIN","PROMOTE","HEAL","HEAL_GROUP","CANCEL_JOB","START_ROYAL_JOURNEY","CANCEL_ROYAL_JOURNEY","START_BANNER_TRIAL","CANCEL_BANNER_TRIAL","SPEEDUP")) "\n"+t("المعسكر بعد الإجراء","Camp after action")+" "+(afterCamp.getLong("occupied")+afterCamp.getLong("reserved"))+"/"+afterCamp.getLong("capacity")+" • "+t("حر","Free")+" "+afterCamp.getLong("free") else ""
            val trialNote=when(action.optString("type")){
                "START_BANNER_TRIAL"->t("\nالنتيجة تعتمد على التقييم المحفوظ. ستعود الوحدات وتحوّل نسبة منها للعلاج.","\nOutcome uses the locked score. Units return; some require care.")
                "CANCEL_BANNER_TRIAL"->t("\nتعود الوحدات دون مكافأة ولا تُسترد مؤونة التحدي.","\nUnits return; no reward or supply refund.")
                else->""
            }
            val treatment=job?.optJSONObject("treatment")?.let{"\n"+treatmentLines(it)}?:""
            val formationPreview=if(action.optString("type")=="SET_CORPS_GROUP"){
                groupSummary(q,action)
            }else if(action.optString("type")=="SET_FORMATION_PLAN"){
                val plan=objects(projected,"formations").singleOrNull{it.getInt("slot")==action.getInt("slot")}
                if(plan==null){status=t("تعذر اعتماد معاينة التشكيل.","Unable to verify formation preview.");refresh();return@run}
                "\n"+heroTitle(plan.getInt("hero"))+"\n"+t("عدد الوحدات","Troops")+" "+plan.getInt("count")+"/"+plan.getInt("capacity")+
                    objects(plan,"units").joinToString(""){u->"\n"+soldierName(u.getString("troop"))+" T"+u.getInt("tier")+" × "+u.getInt("count")}+
                    formationChanges(q,action.getInt("slot"))+
                    "\n"+t("يحفظ القالب فقط؛ لا يرسل جيشًا أو يحجز قوات.","Saves the preset only; does not dispatch or reserve troops.")
            }else ""

            val equipmentPreview=if(action.optString("type")=="SET_HERO_LOADOUTS"){
                val preview=q.optJSONObject("equipmentPreview")
                if(preview==null){status=t("لا توجد معاينة موثقة للتجهيز.","Equipment preview unavailable.");refresh();return@run}
                objects(preview,"changes").joinToString(""){d->"\n"+heroTitle(d.getInt("hero"))+" • "+gearName(d.getInt("before"))+" → "+gearName(d.getInt("after"))}+
                    objects(preview,"corps").joinToString(""){d->"\n"+t("الفيلق","Corps")+" "+d.getInt("slot")+" • "+t("هجوم","Attack")+" "+d.getLong("attackBefore")+" → "+d.getLong("attackAfter")+" • "+t("دفاع","Defense")+" "+d.getLong("defenseBefore")+" → "+d.getLong("defenseAfter")}+
                    "\n"+t("التقييم للقوالب المستقبلية فقط؛ لا تتغير نتائج المهام القائمة.","Scores apply to future presets only; active missions are unchanged.")
            }else ""
            val personnelPlan=if(action.optString("type") in setOf("START_PERSONNEL_PLAN","START_MODERNIZATION")){
                val plan=q.optJSONObject("personnelPlan")
                if(plan==null){status=t("تعذرت معاينة خطة الجيش.","Personnel preview unavailable.");refresh();return@run}
                val after=plan.getJSONObject("campAfter")
                objects(plan,"jobs").joinToString(""){j->
                    val kind=j.getString("kind");val target=j.getString("target")
                    val name=if(kind=="HEAL_GROUP")t("علاج محدد","Exact treatment") else soldierName(target.substringBefore(':'))+" T"+target.substringAfter(':')
                    val actionName=when(kind){"TRAIN"->t("تدريب","Train");"PROMOTE"->t("ترقية","Promote");else->t("علاج","Heal")}
                    "\n"+actionName+" • "+name+" × "+j.getInt("amount")+" • "+utc(j.getLong("endsAtMs"))+
                        "\n"+t("التكلفة","Cost")+": "+amounts(j.getJSONObject("cost"))+
                        (if(kind=="PROMOTE")"\n"+promotionSourceText(j) else "")+
                        (if(kind=="HEAL_GROUP")"\n"+treatmentLines(j.optJSONObject("treatment")) else "")
                }+"\n"+t("المعسكر بعد الحجز","Camp after reservation")+" "+(after.getLong("occupied")+after.getLong("reserved"))+"/"+after.getLong("capacity")+
                    "\n"+t("ستبدأ العمليات معًا؛ لكل عملية موعد إتمام مستقل.","All orders start together, each with its own deadline.")
            }else ""
            val caravanPlanDetail=if(action.optString("type")=="START_CARAVAN_PLAN")"\n"+CaravanPlanPresentation.quoteText(JSONObject(actionJson),q) else ""
            val developmentDetail=if(action.optString("type")=="START_DEVELOPMENT_PLAN"){
                val plan=q.optJSONObject("developmentPlan")
                if(plan==null){status=t("تعذرت معاينة التطوير","Development preview unavailable");refresh();return@run}
                objects(plan,"jobs").joinToString("\n"){j->"\n"+workTitle(j)+" × "+j.getLong("amount")+" • "+utc(j.getLong("endsAtMs"))+
                    "\n"+amounts(j.getJSONObject("cost"))+(j.optString("source").takeIf{it.isNotEmpty()}?.let{" • "+t("من الدرجة","From tier")+" T"+it.substringAfter(':')}?:"")+(j.optJSONObject("treatment")?.let{"\n"+treatmentLines(it)}?:"")}+
                    "\n"+t("الرصيد بعد اعتماد جميع الأعمال","Balance after all orders")+": "+amounts(plan.getJSONObject("balanceAfter"))+
                    "\n"+t("إما بدء جميع الأعمال معًا أو رفضها جميعًا.","All orders start together or none start.")
            }else ""
            val commandPlanDetail=if(action.optString("type")=="SET_COMMAND_PLAN"){
                val plan=q.optJSONObject("commandPlan")
                if(plan==null){status=t("تعذرت معاينة القيادة","Command plan preview unavailable");refresh();return@run}
                "\n"+commandRows(plan).joinToString("\n")+"\n"+t("تُحفظ القوالب المحددة دون إرسال القوات أو تغيير المهام الجارية.","The selected templates are saved without dispatching troops or altering active duties.")
            }else ""
            val workPlanDetail=if(action.optString("type")=="SPEEDUP_WORK_PLAN"){
                val plan=q.optJSONObject("workPlan")
                if(plan==null){status=t("تعذرت معاينة الأعمال","Work preview unavailable");refresh();return@run}
                objects(plan,"rows").joinToString(""){r->"\n"+workTitle(r)+" • "+t("الوقت المختصر","Time saved")+" "+duration(r.getLong("effectiveMs"))+
                    " • "+t("الموعد الجديد","New deadline")+" "+utc(r.getLong("newEndsAtMs"))+" • "+t("وقت غير مستخدم","Unused time")+" "+duration(r.getLong("wastedMs"))}
            }else ""
            val cancelledWork=objects(q,"cancelledWork").joinToString(""){r->"\n"+workTitle(r)+" × "+r.getLong("amount")+" • "+amounts(r.getJSONObject("refund"))+
                (r.optJSONObject("units")?.let{"\n"+treatmentLines(it)}?:"")}
            val gain=objects(q,"modernizationPreview").sumOf{it.getLong("powerGain")}
            val modernizationGain=if(gain>0)"\n"+t("القوة المكتسبة عند اكتمال الترقيات","Power gained when promotions complete")+" +"+gain else ""
            val buildingJob=listOfNotNull(job)+objects(q.optJSONObject("developmentPlan"),"jobs")
            val expiryWarn=if(KingdomMobilityPolicy.expiresOnCastleUpgrade(
                profile?.state?.optJSONObject("buildings")?.optInt("CASTLE")?:0,
                profile?.state?.optJSONObject("kingdom")?.optBoolean("freeUsed"),
                buildingJob.any{it.optString("kind")=="BUILD"&&it.optString("target")=="CASTLE"}))
                "\n"+t("عند اكتمال ترقية القلعة إلى 6 تفقد حق النقل المجاني غير المستخدم.","Completing castle level 6 expires your unused free transfer.") else ""
            val rewardDetail=if(action.optString("type")=="CLAIM_REWARD_PLAN"){
                "\n"+t("الاستحقاقات المحددة فقط:","Selected earned rewards only:")+"\n"+
                    RewardPlanPresentation.detail(JSONObject(actionJson),q){r->rewardCourtGroup(r.getString("group"))+" • "+rewardCourtName(r)}.joinToString("\n")+
                    "\n"+t("تُستلم الدفعة كاملة أو تُرفض بالكامل.","The entire batch commits or is rejected.")
            }else ""
            confirm(title, amounts(cost) + time + treatment + cargo + fieldDetail + wildJourneyDetail + contestDetail + palaceDetail + territoryDetail + garrisonDetail + rallyDetail + marchDetail + boostDetail + recallDetail + recoveryDetail + supportDetail + itemText + shardText + cancellation + cancelNote + personnel + trialNote + formationPreview + equipmentPreview + personnelPlan + modernizationGain + workPlanDetail + cancelledWork + commandPlanDetail + developmentDetail + caravanPlanDetail + rewardDetail + expiryWarn) { mutation(t("تم اعتماد العمل.", "Work accepted.")) { g ->
                if (g.snapshot()?.revision != quotedRevision) throw StrategyApiError("ABORTED", "REVISION_CONFLICT")
                g.executeAtRevision(JSONObject(actionJson),quotedRevision)
            } }
        }
    }
    private fun history() {
        val nav=row(body)
        button(nav,t("سجل التحالف","Alliance history"),selected=mailSection==0){mailSection=0;render()}
        button(nav,t("البريد الملكي","Royal dispatches"),selected=mailSection==1){mailSection=1;mailPage=0;mailSelectedRef=null;refresh()}
        val pendingClaims=compensationData?.optInt("unclaimed")?:0
        val caption=t("التعويضات والاستحقاقات","Compensations & entitlements")+(if(pendingClaims>0)" ($pendingClaims)" else "")
        button(body,caption,selected=mailSection==2){mailSection=2;compensationHistoryPage=0;refresh()}
        if(mailSection==1){mailBoard();return}
        if(mailSection==2){compensationBoard();return}
        val logs = objects(data, "history")
        if (logs.isEmpty()) line(body, t("لا توجد عمليات ظاهرة في السجل.", "No visible governance entries."))
        for (log in logs) {
            val c = card(body, commandName(log.optString("type")), R.drawable.btt_art_governance, "#" + log.optLong("revision"))
            line(c, memberName(log.optString("actor")) + if (!log.isNull("target")) " → " + memberName(log.optString("target")) else "")
            if (!log.isNull("mode")) line(c, modeName(log.optString("mode")))
        }
    }
    private fun dispatchCategory(category:String)=when(category){
        "WORK" -> t("أعمال المدينة","City works")
        "BATTLE" -> t("تقرير معركة","Battle report")
        "RALLY" -> t("تقرير حشد","Rally report")
        "SUPPORT" -> t("تقرير تعزيز","Reinforcement report")
        "WILDLIFE" -> t("تقرير البرية","Wilderness report")
        "FIELD" -> t("تقرير مهمة ميدانية","Field mission report")
        "PALACE" -> t("تقرير القصر الملكي","Royal palace report")
        "TRADE" -> t("تقرير المقايضة","Trade report")
        "COMPENSATION" -> t("إيصال تعويض","Compensation receipt")
        else -> t("تقرير قافلة","Caravan report")
    }
    private fun dispatchKind(kind:String)=when(kind){
        "PALACE_VICTORY" -> t("انتصار تحالفك المسجل","Your registered alliance won")
        "PALACE_PARTICIPATION" -> t("اكتملت مشاركتك المؤهلة","Qualified participation complete")
        "PALACE_NO_CONTEST" -> t("لم تكتمل شروط المنافسة","Competition conditions not met")
        "PALACE_UNQUALIFIED" -> t("لم يتأهل تحالفك","Your alliance did not qualify")
        "PALACE_WITHDRAWAL" -> t("تم استدعاء فيلق القصر","Palace corps recalled")
        "PALACE_RETURN_DUE" -> t("حل موعد عودة الفيلق","Corps return deadline reached")
        "MAINTENANCE","SERVICE_INTERRUPTION","CORRECTION","KINGDOM_CELEBRATION" -> compensationReason(kind)
        "BUILD","HAZM" -> t("اكتمال تطوير","Upgrade complete")
        "TRAIN" -> t("اكتمال تدريب","Training complete")
        "PROMOTE" -> t("اكتمال ترقية القوات","Promotion complete")
        "HEAL","HEAL_GROUP" -> t("اكتمال العلاج","Treatment complete")
        "RESEARCH","ACADEMY" -> t("اكتمال بحث","Research complete")
        "HERO","WEAPON" -> t("اكتمال تطوير التجهيز","Upgrade complete")
        "FORTIFICATION","FORTIFICATION_REPAIR" -> t("اكتمال أعمال التحصين","Fortification work complete")
        "EXPLORE","ROYAL_JOURNEY","FRONTIER","BANNER_TRIAL" -> t("اكتمال المهمة","Mission complete")
        "LOGISTICS","CIVIC_DELIVERY","HERITAGE" -> t("اكتمال العمل","Work complete")
        "COMPLETE","TRADED","FILLED","ACCEPTED" -> t("مكتمل","Complete")
        "CANCELLED","RECALLED" -> t("ملغى","Cancelled")
        "EXPIRED" -> t("منتهي","Expired")
        "LATE" -> t("وصول متأخر","Late arrival")
        "DISMISSED" -> t("إعادة التعزيز","Dismissed")
        "LEFT" -> t("مغادرة الحشد","Left rally")
        "WIN","VICTORY" -> t("انتصار","Victory")
        "LOSS","DEFEAT" -> t("خسارة","Defeat")
        else -> kind
    }
    private fun updateMail(entry:JSONObject,next:String){
        val m=royalDispatches?:return
        val cmd=JSONObject().put("id",entry.getString("id")).put("status",next).put("revision",m.getLong("revision"))
        mutation(t("تم تحديث البريد.","Correspondence updated.")){it.royalDispatchAction(cmd)}
    }
    private fun mailBoard(){
        val data=royalDispatches?:return
        val top=card(body,t("ديوان المراسلات","Royal correspondence"),R.drawable.btt_art_governance)
        line(top,t("غير مقروء: ","Unread: ")+data.optInt("unread")+"  •  "+t("مؤرشف: ","Archived: ")+data.optInt("archived"),true)
        line(top,t("أحدث 120 تقريرًا محفوظًا. لا تُصرف مكافآت من البريد.","Up to 120 retained reports. No rewards are granted by mail."))
        val filters=row(top)
        listOf(t("الوارد","Inbox"),t("غير مقروء","Unread"),t("الأرشيف","Archive")).forEachIndexed{i,title->
            button(filters,title,selected=mailSelectedRef==null && mailFilter==i){mailSelectedRef=null;mailFilter=i;mailPage=0;render()}
        }
        if(mailSelectedRef!=null){
            button(top,t("إظهار جميع المراسلات","Show all dispatches")){mailSelectedRef=null;mailMilitaryOnly=false;mailFilter=0;mailPage=0;render()}
        }else button(top,if(mailMilitaryOnly)t("كل أنواع البريد","All correspondence")else t("التقارير العسكرية فقط","Military reports only"),selected=mailMilitaryOnly){
            mailMilitaryOnly=!mailMilitaryOnly;mailPage=0;render()
        }
        val rows=objects(data,"messages").filter{entry->
            val legacy=entry.optString("category") in setOf("BATTLE","RALLY","SUPPORT","WILDLIFE","FIELD","PALACE")
            militaryMailMatches(entry.optJSONObject("military")?.optString("ref"),mailSelectedRef,mailMilitaryOnly,entry.optString("status"),mailFilter,legacy)
        }
        if(rows.isEmpty()){
            line(top,if(mailSelectedRef!=null)t("التقرير غير موجود ضمن آخر 120 مراسلة محفوظة.","This report is not among the retained 120 dispatches.")else t("لا توجد مراسلات هنا.","No correspondence here."))
            return
        }
        val unreadIds = rows.filter { it.optString("status") == "UNREAD" }.map { it.getString("id") }
        if (unreadIds.isNotEmpty() && mailSelectedRef == null) {
            button(top, t("تحديد مراسلات هذا التصنيف كمقروءة", "Mark filtered dispatches read") + " (" + unreadIds.size + ")") {
                val cmd = JSONObject().put("ids", org.json.JSONArray(unreadIds)).put("status", "READ").put("revision", data.getLong("revision"))
                confirm(t("تحديد كمقروء", "Mark read"),
                    t("تحديد المراسلات غير المقروءة في هذا التصنيف فقط؟ لن تُؤرشف ولن تُصرف مكافآت.", "Mark unread dispatches in this filter only? No archive or reward changes.")) {
                    mutation(t("تم تحديث حالة المراسلات.", "Dispatch status updated.")) { it.royalDispatchAction(cmd) }
                }
            }
        }
        val page=archivePage(rows.size,mailPage,10);mailPage=page.index
        for(entry in rows.subList(page.from,page.until)){
            val category=entry.optString("category")
            val dossier=parseMilitaryMail(entry,data.getLong("serverTimeMs"))
            val c=card(body,dispatchCategory(category),if(dossier!=null)commandArt(dossier.kind)else R.drawable.btt_art_governance,
                if(dossier!=null)commandReportStatus(dossier.status)else dispatchKind(entry.optString("kind")))
            val format=java.text.SimpleDateFormat("yyyy-MM-dd HH:mm",Locale.US).apply{timeZone=java.util.TimeZone.getTimeZone("UTC")}
            line(c,format.format(java.util.Date(entry.optLong("atMs")))+" UTC")
            val target=entry.optString("target")
            val subject=when {
                category=="PALACE" -> t("الأسبوع","Week")+" "+target
                else -> when(target){
                "PLAYER","KINGDOM","ALL" -> compensationScope(target)
                "ATTACKER" -> t("المهاجم","Attacker")
                "DEFENDER" -> t("المدافع","Defender")
                "MEMBER" -> t("فيلق التحالف","Alliance corps")
                "CITY" -> t("دفاع القلعة","City defense")
                "RALLY" -> t("دفاع الحشد","Rally defense")
                "STANDING" -> t("تمركز دائم","Standing support")
                "FRONTIER" -> t("مهمة إقليمية","Regional mission")
                "TRIAL" -> t("اختبار الراية","Banner trial")
                "wheat","iron","gold" -> resource(target)
                else -> if(category=="WORK")buildingName(target) else target
                }
            }
            line(c,t("موضوع: ","Subject: ")+subject)
            if(!entry.isNull("x")&&!entry.isNull("y"))line(c,coordinateText(entry.optInt("x"),entry.optInt("y")))
            if(!entry.isNull("units"))line(c,t("القوات: ","Units: ")+entry.getLong("units"))
            if(!entry.isNull("wounded"))line(c,(if(category=="PALACE")t("وحدات للعلاج: ","Units for treatment: ")else t("المصابون: ","Wounded: "))+entry.getLong("wounded"))
            if(dossier!=null)reportNavigation(c,dossier,true)
            if(category=="PALACE"){
                val week=target.toLongOrNull()
                if(week!=null&&week>=0L)button(c,t("التقرير والمكافأة","Report and reward")){
                    siegeArchiveWeek=week;tab=7;kingdomSection=0;refresh()
                }
            }
            entry.optJSONObject("resourceChange")?.let{ change ->
                line(c,t("تغير الخزينة: ","Treasury change: ")+resourcesList.joinToString(" • "){k->
                    val value=change.optLong(k)
                    resource(k)+" "+(if(value>0) "+" else "")+value
                })
            }
            val actions=row(c)
            when(entry.optString("status")){
                "ARCHIVED" -> button(actions,t("استعادة إلى الوارد","Restore to inbox")){updateMail(entry,"READ")}
                "UNREAD" -> {
                    button(actions,t("تحديد كمقروء","Mark read")){updateMail(entry,"READ")}
                    button(actions,t("أرشفة","Archive")){updateMail(entry,"ARCHIVED")}
                }
                else -> {
                    button(actions,t("غير مقروء","Mark unread")){updateMail(entry,"UNREAD")}
                    button(actions,t("أرشفة","Archive")){updateMail(entry,"ARCHIVED")}
                }
            }
        }
        val pager=row(body)
        button(pager,t("السابق","Previous"),mailPage>0){mailPage--;render()}
        pager.addView(label("${page.index+1} / ${page.total}",12f),LinearLayout.LayoutParams(0,-2,1f))
        button(pager,t("التالي","Next"),page.index+1<page.total){mailPage++;render()}
    }
    private fun compensationReason(id:String)=when(id){
        "MAINTENANCE" -> t("تعويض الصيانة","Maintenance compensation")
        "SERVICE_INTERRUPTION" -> t("تعويض انقطاع الخدمة","Service interruption compensation")
        "CORRECTION" -> t("تصحيح استحقاق","Entitlement correction")
        "KINGDOM_CELEBRATION" -> t("هدية احتفال المملكة","Kingdom celebration gift")
        else -> t("تعويض إداري","Administration compensation")
    }
    private fun compensationScope(id:String)=when(id){
        "PLAYER" -> t("استحقاق فردي","Individual entitlement")
        "KINGDOM" -> t("سكان المملكة المؤهلون","Eligible kingdom residents")
        else -> t("استحقاق عام","General entitlement")
    }
    private fun compensationBoard(){
        val info=compensationData?:return
        val panel=card(body,t("ديوان الاستحقاقات","Entitlements office"),R.drawable.btt_art_governance)
        line(panel,t("جاهز للاستلام: ","Ready to claim: ")+info.optInt("unclaimed"),true)
        val available=objects(info,"available").filter{it.optString("phase")!="CLAIMED"}
        if(available.isEmpty())line(panel,t("لا توجد حزم متاحة الآن.","No available compensations."))
        for(campaign in available){
            val id=campaign.getString("id")
            val open=campaign.optString("phase")=="OPEN" && serverNow()<campaign.optLong("endsAtMs")
            val reason=compensationReason(campaign.getString("reason"))
            val c=card(body,reason,R.drawable.btt_art_governance,compensationScope(campaign.getString("scope")))
            gift(c,campaign.getJSONObject("reward"))
            line(c,t("البداية: ","Starts: ")+utc(campaign.optLong("startsAtMs")))
            line(c,t("نهاية الاستلام: ","Claim deadline: ")+utc(campaign.optLong("endsAtMs")))
            if(open){
                button(c,t("استلام التعويض","Claim compensation")){
                    val rev=profile?.revision?:return@button
                    confirm(reason,t("سيضيف السيرفر جميع الموارد والأدوات المحددة مرة واحدة فقط.","The server awards the entire listed bundle once.")){
                        mutation(t("تم تسجيل التعويض وإضافته إلى الخزينة.","Compensation credited and recorded.")){it.claimCompensation(id,rev)}
                    }
                }
            } else line(c,t("حدّث القائمة عند حلول موعد الاستلام.","Refresh when the claim window opens."))
        }
        val receipts=objects(info,"history")
        val archive=card(body,t("إيصالات الاستلام","Claim receipts"),R.drawable.btt_art_governance)
        if(receipts.isEmpty()){line(archive,t("لم تُستلم تعويضات بعد.","No claims yet."));return}
        val size=8;compensationHistoryPage=compensationHistoryPage.coerceIn(0,(receipts.size-1)/size)
        for(receipt in receipts.drop(compensationHistoryPage*size).take(size)){
            val c=card(body,compensationReason(receipt.getString("reason")),R.drawable.btt_art_governance,t("تم الاستلام","Received"))
            line(c,utc(receipt.getLong("claimedAtMs"))+" • "+compensationScope(receipt.getString("scope")))
            gift(c,receipt.getJSONObject("reward"))
        }
        val pager=row(body)
        button(pager,t("السابق","Previous"),compensationHistoryPage>0){compensationHistoryPage--;render()}
        pager.addView(label("${compensationHistoryPage+1} / ${(receipts.size+size-1)/size}",12f),LinearLayout.LayoutParams(0,-2,1f))
        button(pager,t("التالي","Next"),(compensationHistoryPage+1)*size<receipts.size){compensationHistoryPage++;render()}
    }
    private fun serverNow(): Long = profile?.let { it.serverMs + (android.os.SystemClock.elapsedRealtime()-it.receivedElapsedMs).coerceAtLeast(0L) } ?: 0L
    private fun phaseName(phase: CaravanPhase): String = when(phase) {
        CaravanPhase.OUTBOUND -> t("في الطريق إلى المورد", "Outbound")
        CaravanPhase.GATHERING -> t("جمع الموارد", "Gathering")
        CaravanPhase.RETURNING -> t("العودة إلى المدينة", "Returning")
        CaravanPhase.COMPLETE -> t("وصلت • حدّث الحساب للتسوية", "Arrived • refresh to settle")
    }
    private fun caravanName(mode: String) = when(mode) {
        "MERCHANT" -> t("قافلة التجار", "Merchant caravan")
        "ROYAL" -> t("القافلة الملكية", "Royal caravan")
        else -> t("القافلة الصغيرة", "Small caravan")
    }
    private fun duration(ms: Long): String {
        val s=(ms.coerceAtLeast(0L)+999L)/1000L
        return String.format(Locale.US,"%d:%02d:%02d",s/3600,s/60%60,s%60)
    }
    private fun coordinateText(x: Int, y: Int) = "X: $x • Y: $y"
    private fun goSector(cx: Int, cy: Int, focus: WorldCameraPose? = null) {
        if(cx !in 0..31 || cy !in 0..31 || busy) return
        val wanted = SectorRequest(cx,cy)
        if(BuildConfig.BTT_LIVE_SERVER && tab==6 && worldExpanded && profile!=null && world!=null && !pending) {
            val confirmed = requireNotNull(profile)
            val home = confirmed.state.getJSONObject("home")
            val request = fetch().copy(sector=wanted, sectorRealm=home.getString("realm"))
            run(t("تحميل القطاع…","Loading sector…"), { g ->
                if(g.hasPending()) throw java.io.IOException("EMULATOR_OPERATION_PENDING")
                val next=SharedSectorSnapshot(g.sector(cx,cy,wanted.after))
                check(next.request.cx==cx && next.request.cy==cy)
                if(next.revision==confirmed.revision && next.home.x==home.getInt("x").toFloat() &&
                    next.home.y==home.getInt("y").toFloat() && next.json.getString("realm")==home.getString("realm")) {
                    next to null
                } else {
                    val full=capture(g,request)
                    requireNotNull(full.sector) to full
                }
            }) { (next,full) ->
                if(full!=null) accept(full) else world=next
                sectorChoice=next.request;sectorIntentRealm=null;sectorPages.clear()
                lastLiveSectorRead=android.os.SystemClock.elapsedRealtime()
                worldPose=focus?.takeIf { next.request.cx==cx && next.request.cy==cy }
                render()
            }
            return
        }
        sectorChoice = wanted; sectorIntentRealm=null; sectorPages.clear(); worldPose=focus; refresh()
    }
    private fun locate(point: WorldPoint) {
        val x=point.x.coerceIn(0f,999f); val y=point.y.coerceIn(0f,999f)
        val cx=(x+.5f).toInt().coerceIn(0,999)/32;val cy=(y+.5f).toInt().coerceIn(0,999)/32
        val focus=WorldCameraPose(x,y,1.65f)
        if(BuildConfig.BTT_LIVE_SERVER&&tab==6&&!pending){viewportMap?.let{it.centerOn(WorldPoint(x,y));return}}
        // Keep the currently loaded page when locating an object already shown on it.
        if(tab==6 && !busy && world?.request?.cx==cx && world?.request?.cy==cy){
            worldPose=focus;render()
        }else goSector(cx,cy,focus)
    }
    private fun coordinates(inspect:Boolean=false) {
        val current=world
        val navigate=BuildConfig.BTT_LIVE_SERVER && viewportMap?.isAttachedToWindow==true && current!=null && !inspect
        val entries=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(16),dp(8),dp(16),dp(8))}
        if(navigate && current!=null){
            val home=current.home
            val realm=current.json.getString("realm")
            entries.addView(label(t("المملكة","Kingdom")+" • "+realm,15f,true))
            entries.addView(label(t("قلعتي","My castle")+" • "+coordinateText(home.x.toInt(),home.y.toInt()),14f,true))
            button(entries,t("نسخ موقع قلعتي","Copy my castle location")){
                val clipboard=getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                clipboard.setPrimaryClip(android.content.ClipData.newPlainText("Kingdom location","$realm • "+coordinateText(home.x.toInt(),home.y.toInt())))
                android.widget.Toast.makeText(this,t("تم نسخ الموقع","Location copied"),android.widget.Toast.LENGTH_SHORT).show()
            }
        }
        fun field(name:String)=EditText(this).apply{hint=name;inputType=InputType.TYPE_CLASS_NUMBER;filters=arrayOf<InputFilter>(InputFilter.LengthFilter(3));setSingleLine(true)}
        val x=field("X (0–999)");val y=field("Y (0–999)")
        if(navigate)viewportMap?.cameraPose()?.let{pose->x.setText(pose.x.toInt().toString());y.setText(pose.y.toInt().toString())}
        entries.addView(x);entries.addView(y)
        val dialog=AlertDialog.Builder(this).setTitle(t("إحداثيات المملكة", "Kingdom coordinates")).setView(entries)
            .setNegativeButton(t("إلغاء", "Cancel"),null).setPositiveButton(if(navigate)t("انتقال", "Go")else t("فحص الموقع","Inspect tile"),null).create()
        dialog.setOnShowListener{dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener{
            val a=parseWorldCoordinate(x.text.toString());val b=parseWorldCoordinate(y.text.toString())
            if(a==null)x.error="0–999";if(b==null)y.error="0–999"
            if(a!=null && b!=null){
                dialog.dismiss()
                if(navigate)locate(WorldPoint(a.toFloat(),b.toFloat())) else openWorldTile(a,b)
            }
        }}
        dialog.show()
    }
    private fun frontierBoard(snap: StrategySnapshot){
        val data=snap.derived.optJSONObject("frontier") ?: return
        val home=snap.state.optJSONObject("home") ?: run{button(body,t("دخول العالم أولًا","Join world first")){tab=6;refresh()};return}
        val rs=objects(data,"regions")
        val index=(frontierRegion ?: (home.optInt("y")/250*4+home.optInt("x")/250)).coerceIn(0,15)
        val r=rs.getOrNull(index) ?: return
        val head=card(body,t("ديوان المهام الميدانية","Regional commissions"),R.drawable.btt_art_world,t("المهام المنجزة","Completed")+" "+data.optInt("totalCompleted")+"/48")
        button(head,t("اختيار الإقليم","Choose province")){chooseArmy(t("الأقاليم","Provinces"),rs.map{ProvincePresentation.region(it.optInt("region"))+" • "+it.optInt("completed")+"/3"+(if(it.isNull("site")) " • "+t("بعيد","Distant") else "")}){i->frontierRegion=i;refresh()}}
        val active=data.optJSONObject("active")
        if(active!=null){
            val end=active.optLong("endsAtMs");val c=card(body,FrontierPresentation.title(active.optInt("tier")),R.drawable.btt_art_legion,ProvincePresentation.region(active.optInt("region")),end)
            val phase=label(FrontierPresentation.phase(serverNow(),active.optLong("arrivesAtMs"),active.optLong("workEndsAtMs"),end),14f);c.addView(phase);frontierPhaseLabels.add(phase to active)
            line(c,t("التشكيل","Formation")+" "+active.optInt("slot")+" • "+t("نقاط مثبتة","Locked score")+" "+active.getJSONObject("terms").optLong("score"))
            button(c,t("عرض الوجهة","Locate destination")){val x=active.optInt("x");val y=active.optInt("y");tab=6;goSector(x/32,y/32,WorldCameraPose(x.toFloat(),y.toFloat(),1f))}
            button(c,t("معاينة الإلغاء","Preview cancellation"),serverNow()<end){quote(forceAction("CANCEL_FRONTIER","jobId" to active.getString("id")),FrontierPresentation.title(active.optInt("tier")))}
        }
        val c=card(body,ProvincePresentation.region(index),R.drawable.btt_art_world,t("المراحل","Stages")+" "+r.optInt("completed")+"/3")
        meter(c,r.optLong("completed"),3L)
        val site=r.optJSONObject("site")
        if(site!=null)button(c,t("موقع المهمة","Commission site")+" • "+coordinateText(site.optInt("x"),site.optInt("y"))){val x=site.optInt("x");val y=site.optInt("y");tab=6;goSector(x/32,y/32,WorldCameraPose(x.toFloat(),y.toFloat(),1f))}
        else line(c,t("لا موقع ضمن مدى الإمداد الحالي","No site within current logistics range"))
        val public=frontierPublic?.takeIf{it.optInt("region")==index&&it.optLong("playerRevision")==snap.revision}
        val joint=card(body,t("إنجاز الإقليم المشترك","Shared regional achievement"),R.drawable.btt_art_governance)
        if(public==null)button(joint,t("تحميل تقدم الإقليم","Load regional progress")){refresh()}
        else {
            line(joint,t("الإنجازات المبلّغة","Reported stages")+" "+public.optInt("reported")+"/"+public.optInt("completed"))
            button(joint,t("معاينة توثيق الإنجاز","Preview recording achievement"),public.optBoolean("canReport")){quote(forceAction("REPORT_FRONTIER","region" to index),ProvincePresentation.region(index))}
            for(m in objects(public,"milestones")){
                val tier=m.optInt("tier")
                line(joint,FrontierPresentation.title(tier)+" • "+m.optLong("count")+"/"+m.optLong("target"));meter(joint,m.optLong("count"),m.optLong("target"))
                if(public.optInt("communityClaimed")>=tier)line(joint,t("المكافأة مستلمة","Reward claimed"))
                else button(joint,t("استلام مكافأة التعاون","Claim community reward")+" "+tier,m.optBoolean("ready")){quote(forceAction("CLAIM_FRONTIER_COMMUNITY","region" to index,"tier" to tier),FrontierPresentation.title(tier))}
            }
        }
        for(st in objects(r,"stages")){
            val tier=st.optInt("tier");val e=st.optJSONObject("earned");val b=card(body,FrontierPresentation.title(tier),R.drawable.btt_art_legion,t("المرحلة","Stage")+" "+tier)
            line(b,t("القلعة","Castle")+" "+st.optInt("castle")+" • "+t("المملكة","Realm")+" "+st.optInt("realm"))
            line(b,t("الوحدات المطلوبة","Required units")+" "+st.optInt("units")+" • "+t("النقاط","Score")+" "+st.optLong("score"))
            if(e!=null){
                line(b,FrontierPresentation.status(e.optString("status"))+" • "+e.optLong("score")+" • "+t("إلى العلاج","In care")+" "+e.optInt("wounded"))
                if(!e.optBoolean("claimed"))button(b,t("استلام الاستحقاق","Claim entitlement")){quote(forceAction("CLAIM_FRONTIER","region" to index,"tier" to tier),FrontierPresentation.title(tier))}
                else line(b,t("المكافأة مستلمة","Reward claimed"))
                continue
            }
            line(b,t("المؤونة","Supplies")+" "+amounts(st.optJSONObject("cost")))
            line(b,t("مكافأة الموارد","Resource award")+" "+amounts(st.optJSONObject("reward")?.optJSONObject("resources")))
            st.optJSONObject("route")?.let{q->line(b,t("المدة الكلية","Total time")+" "+duration(q.optLong("durationMs")))}
            if(tier!=r.optInt("completed")+1)continue
            for(f in objects(st,"formations")){
                val slot=f.optInt("slot");line(b,t("التشكيل","Formation")+" "+slot+" • "+f.optInt("count")+" • "+f.optLong("score")+"/"+st.optLong("score"))
                meter(b,f.optLong("score"),st.optLong("score"))
                val blockers=f.optJSONArray("blockers")
                if(blockers!=null)for(k in 0 until blockers.length())line(b,FrontierPresentation.blocker(blockers.getString(k)))
                button(b,(if(f.optString("expected")=="SUCCESS")t("معاينة الانطلاق","Preview departure") else t("معاينة محاولة غير كافية النقاط","Preview below-target attempt"))+" • "+slot,f.optBoolean("eligible")){quote(forceAction("START_FRONTIER","region" to index,"tier" to tier,"slot" to slot),FrontierPresentation.title(tier))}
            }
        }
        button(body,t("إعداد التشكيلات","Manage formations")){workSection=3;armySection=3;render()}
        val history=objects(data,"history").filter{it.optInt("region")==index}.reversed()
        if(history.isNotEmpty()){
            val reports=card(body,t("تقارير المهام","Commission reports"),R.drawable.btt_art_mail)
            for(e in history)line(reports,FrontierPresentation.title(e.optInt("tier"))+" • "+FrontierPresentation.status(e.optString("status"))+" • "+e.optLong("score"))
        }
    }

    private val caravanPlanDraft = CaravanPlanDraft()
    private fun showCaravanPlan() {
        if (busy || pending || !live || profile == null) return
        tab=4;workSection=6;caravanPlannerOpen=true;render()
    }
    private fun caravanPlanBoard(snap: StrategySnapshot) {
        val data=CaravanPlanData(snap)
        if(!data.joined){button(body,t("انضم إلى العالم أولًا","Join world first")){tab=6;refresh()};return}
        caravanPlanDraft.bind(slot+":"+data.realm,snap.revision,data.free,data.options,data.balance)
        val head=card(body,CaravanPlanPresentation.title(),R.drawable.btt_art_caravan,
            t("القوافل الجارية","Active caravans")+" ${data.active}/${data.capacity} • "+t("الخانات الحرة","Free slots")+" ${data.free}")
        meter(head,data.active.toLong(),data.capacity.toLong())
        line(head,t("المؤونة مشتركة لجميع الرحلات، ولا تُعتمد الحمولة إلا عند العودة.","All trips share the supply budget; cargo is credited only at each return."))
        button(head,t("العودة إلى شبكة الإمداد","Back to logistics")){caravanPlannerOpen=false;render()}
        button(head,t("اقتراح متوازن للخانات الحرة","Suggest balanced free slots"),caravanPlanDraft.canFill()){
            caravanPlanDraft.suggest();render()
        }
        button(head,t("تحديث الخيارات","Refresh options")){refresh()}
        for(kind in resourcesList){
            val options=data.options.filter{it.resource==kind && caravanPlanDraft.canSelect(it)}
            val art=when(kind){"wheat"->R.drawable.img_node_wheat;"iron"->R.drawable.img_node_iron;else->R.drawable.img_node_gold}
            val c=card(body,resource(kind),art)
            button(c,t("اختيار موقع وقافلة","Choose site and caravan"),options.isNotEmpty()){
                chooseArmy(resource(kind),options.map{CaravanPlanPresentation.choice(it)+" • "+duration(it.durationMs)+"\n"+CaravanPlanPresentation.supplies(it.cost)}){i->
                    if(profile?.revision==snap.revision&&caravanPlanDraft.select(options[i]))render() else refresh()
                }
            }
            button(c,t("تعبئة الخانات بهذا المورد","Fill remaining slots with this resource"),caravanPlanDraft.canFill(kind)){
                caravanPlanDraft.suggest(kind);render()
            }
        }
        val selected=caravanPlanDraft.orders()
        for(q in selected){
            val c=card(body,CaravanPlanPresentation.choice(q),R.drawable.btt_art_caravan,duration(q.durationMs))
            line(c,CaravanPlanPresentation.supplies(q.cost))
            button(c,t("إزالة من الخطة","Remove from plan")){caravanPlanDraft.remove(q.nodeId);render()}
        }
        val summary=card(body,t("مراجعة الخطة","Plan summary"),R.drawable.btt_art_treasury,"${selected.size}/${data.free}")
        line(summary,t("إجمالي المؤونة: ","Total supplies: ")+CaravanPlanPresentation.supplies(caravanPlanDraft.cost()))
        line(summary,t("الحمولة الاسمية: ","Nominal cargo: ")+CaravanPlanPresentation.supplies(caravanPlanDraft.nominalCargo()))
        button(summary,t("معاينة الخطة كاملة","Preview complete plan"),selected.isNotEmpty()){
            quote(CaravanPlanPresentation.action(caravanPlanDraft),CaravanPlanPresentation.title())
        }
    }

    private fun logisticsBoard(snap: StrategySnapshot){
        if(caravanPlannerOpen){caravanPlanBoard(snap);return}
        val data=snap.derived.optJSONObject("logistics") ?: return
        if(!data.optBoolean("joined")){
            button(body,t("انضم إلى العالم أولًا","Join world first")){tab=6;refresh()}
            return
        }
        val regions=objects(data,"regions")
        val index=(logisticsRegion ?: data.optInt("homeRegion")).coerceIn(0,15)
        val r=regions.getOrNull(index) ?: return
        val head=card(body,t("شبكة الإمداد الإقليمية","Regional logistics"),R.drawable.btt_art_caravan,t("مدى القوافل","Caravan range")+" "+data.optInt("range"))
        line(head,t("كل مستوى لمحطة القلعة يضيف 24 وحدة مدى، وكل طريق مستلم يخفض السير 2%.","Each home station level adds 24 range; each claimed home road reduces travel 2%."))
        line(head,t("خفض زمن الطرق","Road travel reduction")+" "+(data.optInt("roadLevels")*2)+"%")
        button(head,CaravanPlanPresentation.title()){showCaravanPlan()}
        button(head,t("اختيار الإقليم","Choose province")){chooseArmy(t("محطات الأقاليم","Regional stations"),regions.map{ProvincePresentation.region(it.optInt("region"))+" • "+it.optInt("level")+"/4"+(if(it.optBoolean("reachable")) "" else " • "+t("بعيد","Distant"))}){i->logisticsRegion=i;render()}}
        button(head,t("إقليم القلعة","Home province")){logisticsRegion=data.optInt("homeRegion");render()}
        val j=r.optJSONObject("job")
        val c=card(body,ProvincePresentation.region(index),R.drawable.btt_art_caravan,t("المستوى","Level")+" "+r.optInt("level")+"/4",j?.optLong("endsAtMs"))
        meter(c,r.optLong("level"),4L)
        if(!r.optBoolean("reachable"))line(c,t("خارج المدى الجغرافي الحالي","Outside current geographic range"))
        line(c,t("خفض زمن السير","Travel reduction")+" "+r.optInt("travelReduction")+"% • "+t("زيادة الحمولة","Cargo bonus")+" "+r.optInt("cargoBonus")+"%")
        for(k in resourcesList)line(c,resource(k)+" • "+t("رحلات","Trips")+" "+r.getJSONObject("trips").optLong(k)+" • "+t("حمولة مستلمة","Delivered")+" "+r.getJSONObject("delivered").optLong(k))
        val q=r.optJSONObject("next")
        if(q!=null){
            val b=card(body,t("ترقية المحطة","Station upgrade")+" "+q.optInt("level"),R.drawable.btt_art_project)
            val checks=listOf(Triple(t("القلعة","Castle"),snap.state.getJSONObject("buildings").optLong("CASTLE"),q.optLong("castle")),
                Triple(t("خان القوافل","Caravanserai"),snap.state.optJSONObject("heritage")?.optLong("CARAVANSERAI") ?: 0L,q.optLong("inn")),
                Triple(t("رحلات مكتملة بحمولة","Completed loaded trips"),r.optLong("totalTrips"),q.optLong("trips")),
                Triple(t("أنواع الموارد","Resource types"),r.optLong("types"),q.optLong("types")),
                Triple(t("إجمالي الحمولة المستلمة","Total delivered"),r.optLong("totalDelivered"),q.optLong("delivered")))
            for((label,value,required) in checks){line(b,label+" "+value+"/"+required);if(required>0L)meter(b,value,required)}
            line(b,amounts(q.optJSONObject("cost")));line(b,t("مدة الإنشاء","Construction time")+" "+duration(q.optLong("durationMs")))
            if(q.optBoolean("busy"))line(b,t("توجد محطة قيد الإنشاء","A station is under construction"))
            if(!q.optBoolean("affordable"))line(b,t("الموارد غير كافية","Insufficient resources"))
            button(b,t("معاينة الترقية","Preview upgrade"),q.optBoolean("eligible")){quote(forceAction("UPGRADE_LOGISTICS_STATION","region" to index),ProvincePresentation.region(index))}
        }
        if(j!=null)button(c,t("إدارة البناء","Manage construction")){workSection=5;render()}
    }

    private fun openFieldMission(m:WorldFieldMission){
        if(m.kind==FieldMissionKind.FRONTIER){
            frontierRegion=(m.target.y.toInt()/250)*4+m.target.x.toInt()/250;tab=4;workSection=7;refresh()
        }else openWorldTile(m.target.x.toInt(),m.target.y.toInt())
    }
    private fun trackingButton(parent:LinearLayout,map:WorldSceneView,current:SharedSectorSnapshot,compact:Boolean=false){
        val action:()->Unit={
            val marks=map.availableMarches()
            val options=marks.map{m->
                val kind=when{
                    m.rally->t("حشد","Rally")
                    m.support->t("تعزيز","Support")
                    m.fieldKind=="WILDLIFE"->t("صيد","Hunt")
                    m.fieldKind=="FRONTIER"->t("مهمة إقليمية","Provincial mission")
                    m.fieldKind=="CONTEST"->t("منافسة","Contest")
                    m.fieldKind=="PALACE"->t("القصر","Palace")
                    else->t("مسير","March")
                }
                val phase=when{
                    m.isReturning((world?:current).now()) || m.fieldPhase=="RETURNING"->t("عودة","Returning")
                    m.stationed->t("في الموقع","On site")
                    else->t("ذهاب","Outbound")
                }
                val prefix=if(m.slot==map.trackingSlot())"✓ " else ""
                prefix+t("الفيلق","Corps")+" "+m.slot+" • "+kind+" • "+phase+
                    (m.ranks?.let{"\n"+rankSummary(it)}?:"")
            }
            if(marks.isEmpty()){
                AlertDialog.Builder(this).setMessage(t("لا توجد مسيرة شخصية نشطة في آخر تحديث.","No active personal march in this snapshot."))
                    .setPositiveButton(t("حسنًا","OK"),null).show()
            }else chooseArmy(t("تتبّع فيلق","Track corps"),options+t("إيقاف التتبّع","Stop tracking")){i->
                if(map.isAttachedToWindow && (world===current || (BuildConfig.BTT_LIVE_SERVER && viewportMap===map))){
                    val slot=marks.getOrNull(i)?.slot
                    if(!map.trackMarch(slot)){
                        val mark=map.availableMarches().firstOrNull{it.slot==slot}
                        if(mark!=null){
                            AlertDialog.Builder(this).setMessage(t("الفيلق خارج القطاع. هل تريد فتح قطاعه ثم اختيار التتبّع مجددًا؟","The corps is outside this sector. Open its sector and select tracking there?"))
                                .setPositiveButton(t("فتح القطاع","Open sector")){_,_->
                                    if(live && !busy && (world===current || (BuildConfig.BTT_LIVE_SERVER && viewportMap===map))){
                                        val fresh=map.availableMarches().firstOrNull{it.slot==slot}
                                        if(fresh!=null)locate(worldLerp(fresh.from,fresh.to,fresh.progress((world?:current).now())))
                                    }
                                }.setNegativeButton(t("إلغاء","Cancel"),null).show()
                        }else refresh()
                    }
                }
            }
        }
        if(compact)imageAction(parent,t("تتبّع","Track"),R.drawable.btt_art_legion,action=action)else button(parent,t("تتبّع فيلق","Track corps"),click=action)
    }
    private fun makeWorldMap(current:SharedSectorSnapshot):WorldSceneView {
        lateinit var map:WorldSceneView
        map=current.map(this,mapOf("wheat" to resource("wheat"),"iron" to resource("iron"),"gold" to resource("gold"),"castle" to t("قلعة","Castle"),
            "OBSERVED" to t("فيلق مرصود","Sighted corps"),"MARCH" to t("مسير","March"),"RALLY" to t("حشد","Rally"),"SUPPORT" to t("تعزيز","Support"),"WOLF" to wildName("WOLF"),"BOAR" to wildName("BOAR"),"BEAR" to wildName("BEAR"),"CONTEST" to t("أرض متنازع عليها","Disputed parcel"),
            "LEVEL" to t("مستوى","Lv"),"HAZM" to t("حزمة","Pack"),"AWAITING" to t("بانتظار التحديث","Awaiting update"),
            "RESPAWNING" to t("تجدد","Respawning"),"ENGAGED" to t("مشغول","Engaged"),"STATIONED" to t("متمركز","Stationed"),
            "INFANTRY" to t("مشاة","Infantry"),"CAVALRY" to t("فرسان","Cavalry"),"ARCHER" to t("رماة","Archers"),
            "SIEGE" to t("حصار","Siege"),"MIXED" to t("مختلط","Mixed"),
            "FRONTIER" to t("مهمة إقليمية","Provincial mission"),"WILDLIFE" to t("صيد","Hunt"),
            "PALACE" to t("احتلال القصر","Palace occupation"),"CONTEST_RESERVE" to t("منافسة أرض","Land contest"),"OUTBOUND" to t("ذهاب","Outbound"),
            "WORKING" to t("تنفيذ","Working"),"RETURNING" to t("عودة","Returning"),
            "RESERVED" to t("محجوز","Reserved")),
            {openWorldTile(current.home.x.toInt(),current.home.y.toInt())},{x,y->openWorldTile(x,y)}){id->
            if(busy||pending) Unit else if(id.startsWith("castle:")){
                val p=id.removePrefix("castle:").split("_");if(p.size==2)openWorldTile(p[0].toInt(),p[1].toInt())
            }else if(BuildConfig.BTT_LIVE_SERVER){map.loadedSite(id)?.let{openWorldTile(it.x,it.y)}}
            else current.objects("nodes").firstOrNull{it.optString("id")==id}?.let{nodeOptions(current,it)}
        }
        map.setLandSelection(worldLandSelection)
        val startPose=worldPose ?: if(BuildConfig.BTT_LIVE_SERVER && current.home.x in current.bounds.minX..current.bounds.maxX && current.home.y in current.bounds.minY..current.bounds.maxY)WorldCameraPose(current.home.x,current.home.y,2.2f) else null
        map.restoreCamera(startPose,null){pose,_->
            worldPose=pose
            viewportMovedAt=android.os.SystemClock.elapsedRealtime()
            if(BuildConfig.BTT_LIVE_SERVER){
                // Re-evaluate once after the gesture settles rather than waiting for the
                // next one-second timer; the global read budget still limits requests.
                main.removeCallbacks(viewportCameraUpdate)
                main.postDelayed(viewportCameraUpdate,450L)
            }
        }
        map.setProvinceBorders(!BuildConfig.BTT_LIVE_SERVER&&worldProvinceBorders)
        map.setTerritoryBorders(worldTerritoryBorders)
        map.contentDescription=t("خريطة عالم المملكة","Kingdom world map")
        map.onMarchClick{if(!busy&&!pending){tab=4;workSection=3;armySection=8;if(BuildConfig.BTT_LIVE_SERVER && data==null)refresh() else render()}}
        map.onFieldMarchClick{id->if(!busy&&!pending)(world?:current).fieldMissions.firstOrNull{it.id==id}?.let(::openFieldMission)}

        map.onObservedMarchClick{
            if(!busy&&!pending) AlertDialog.Builder(this).setTitle(t("رصد ميداني","Field sighting"))
                .setMessage(t("فيلق في القطاع من آخر رصد للخادم. لا توجد معلومات عن قواته أو قائده؛ هذا الرصد ليس أمرًا عسكريًا.","A corps sighted in the sector by the server. Its troops and commander are private; a sighting is not a military command."))
                .setPositiveButton(t("حسنًا","OK"),null).show()
        }
        map.onCaravanClick{id->if(!busy&&!pending)(world?:current).let{latest->latest.objects("active").firstOrNull{it.optString("id")==id}?.let{tripOptions(latest,it)}}}
        return map
    }

    private fun sectorContents(current:SharedSectorSnapshot):String =
        t("قلاع الصفحة","Page castles")+" "+current.objects("castles").size+" • "+
        t("الموارد","Resources")+" "+current.objects("nodes").size+" • "+
        t("مواقع البرية","Wild sites")+" "+current.objects("creatures").size

    /** Directory entries are coordinates, not action authorization. Every choice calls the
     * existing world tile API to obtain a fresh, revision-checked server response. */
    private fun worldTargets(current:SharedSectorSnapshot){
        val targets=mutableListOf<Triple<Int,Int,String>>()
        val pages=if(BuildConfig.BTT_LIVE_SERVER && viewportMap?.isAttachedToWindow==true)
            viewportCache.lastConfirmed(viewportKeys) else listOf(current.displayPage())
        val castles=visibleWorldCastles(viewportSites(pages,current.home),current.home).filter{!BuildConfig.BTT_LIVE_SERVER||WorldSectorKey(it.x/32,it.y/32) in viewportKeys}
        val homeX=current.home.x.toInt();val homeY=current.home.y.toInt()
        targets.add(Triple(homeX,homeY,t("قلعتي","My castle")+" • "+coordinateText(homeX,homeY)))
        val wild=current.wildlifeDirectory
        for(w in wild){
            targets.add(Triple(w.x,w.y,wildName(w.type)+" • "+t("مستوى","Lv")+" "+w.level+" • "+t("المسافة","Range")+" "+w.distance+" • "+coordinateText(w.x,w.y)))
        }
        val known=wild.map{it.x to it.y}.toSet()
        for(w in current.objects("creatures")){
            val x=w.getInt("x");val y=w.getInt("y")
            if((x to y) in known)continue
            targets.add(Triple(x,y,wildName(w.getString("type"))+" • "+coordinateText(x,y)))
        }
        for(c in castles){
            val a=c.appearance
            targets.add(Triple(c.x,c.y,t("قلعة","Castle")+(a?.let{" • "+t("مستوى","Lv")+" "+it.level} ?: "")+" • "+coordinateText(c.x,c.y)))
        }
        for(n in current.objects("nodes")){
            val x=n.getInt("x");val y=n.getInt("y")
            targets.add(Triple(x,y,resource(n.getString("resource"))+" • "+coordinateText(x,y)))
        }
        AlertDialog.Builder(this).setTitle(t("أهداف المملكة","World targets"))
            .setItems(targets.map{it.third}.toTypedArray()){_,i->
                val (x,y,name)=targets[i]
                AlertDialog.Builder(this).setTitle(name)
                    .setMessage(t("افحص حالة الموقع الحالية قبل إرسال أي فيلق. مواقع البرية قد تكون مشغولة أو بانتظار التجدد.","Inspect the current tile before sending a corps. Wild sites may be engaged or awaiting respawn."))
                    .setPositiveButton(t("فحص الهدف","Inspect target")){_,_->openWorldTile(x,y)}
                    .setNeutralButton(t("عرض الموقع","Locate")){_,_->locate(WorldPoint(x.toFloat(),y.toFloat()))}
                    .setNegativeButton(t("إغلاق","Close"),null).show()
            }.setNegativeButton(t("إغلاق","Close"),null).show()
    }

    private fun imageAction(parent:LinearLayout, title:String, art:Int, enabled:Boolean=true, selected:Boolean=false, allowDuringRead:Boolean=false, action:()->Unit) {
        val tile=LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL; gravity=Gravity.CENTER; background=bg(selected)
            setPadding(dp(3),dp(4),dp(3),dp(3)); isEnabled=enabled&&(!busy||allowDuringRead&&worldReadOnlySync)&&!pending
            alpha=if(isEnabled)1f else .55f
            contentDescription=title; isFocusable=isEnabled;isClickable=isEnabled
            setOnClickListener{if(isEnabled&&(!busy||allowDuringRead&&worldReadOnlySync)&&!pending&&live)try{action()}catch(e:Exception){uiError(e)}}
        }
        tile.addView(ImageView(this).apply{setImageResource(art);scaleType=ImageView.ScaleType.FIT_CENTER;importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO},LinearLayout.LayoutParams(dp(32),dp(32)))
        tile.addView(label(title,11f,true).apply{maxLines=2},LinearLayout.LayoutParams(-1,-2))
        parent.addView(tile,LinearLayout.LayoutParams(0,-2,1f).apply{setMargins(dp(2),0,dp(2),0)})
    }
    private fun renderLiveWorld(){
        val current=world
        val snap=profile
        if(BuildConfig.BTT_LIVE_SERVER && (current==null || snap==null) && !pending) {
            val confirmed=snap ?: LiveGameMemory.read(liveUid)?.snapshot
            val h=confirmed?.state?.optJSONObject("home")
            if(confirmed!=null && h!=null && identityCurrent()){
                val frame=FrameLayout(this);liveMapFrame=frame
                screen.addView(frame,LinearLayout.LayoutParams(-1,0,1f))
                val home=WorldPoint(h.getInt("x").toFloat(),h.getInt("y").toFloat())
                val look=runCatching { WorldCastleAppearance(confirmed.state.getJSONObject("buildings").getInt("CASTLE"),confirmed.state.getString("activeSkin"),confirmed.state.optJSONObject("hazm")?.optInt("CASTLE")?:0) }.getOrNull()
                val map=WorldSceneView(this,home,emptyList(),emptyList(),{confirmed.serverMs+(android.os.SystemClock.elapsedRealtime()-confirmed.receivedElapsedMs).coerceAtLeast(0L)},emptyMap(),{}, {},fullRealm=true,homeAppearance=look,continuous=true)
                frame.addView(map,FrameLayout.LayoutParams(-1,-1))
                map.setAmbientEnabled(false)
                map.restoreCamera(worldPose?:WorldCameraPose(home.x,home.y,2.2f),null){pose,_->worldPose=pose}
                val top=LinearLayout(this).apply { orientation=LinearLayout.HORIZONTAL;background=bg();setPadding(dp(5),dp(3),dp(5),dp(3)) }
                frame.addView(top,FrameLayout.LayoutParams(-1,-2,Gravity.TOP))
                imageAction(top,t("المدينة","City"),R.drawable.btt_art_castle,allowDuringRead=true){
                    if((!busy||worldReadOnlySync) && !pending){startActivity(PreviewCityRoute(slot,externalEmulator).city(this).putExtra("btt.nav.started",android.os.SystemClock.elapsedRealtime()).addFlags(android.content.Intent.FLAG_ACTIVITY_REORDER_TO_FRONT));if(this !is BattlefieldActivity)finish()}
                }
                top.addView(label(t("آخر بيانات معتمدة • تحميل المواقع","Last confirmed data • loading sites"),12f,true),LinearLayout.LayoutParams(0,-2,1f))
                if(!busy)button(top,t("تحديث","Refresh")){refresh()}
                return
            }
        }
        if(current==null||snap==null||pending){
            val head=row(screen)
            button(head,t("المدينة","City"),!busy&&!pending){if(profile!=null)openCityScene()else finish()}
            head.addView(label(t("خريطة المملكة","Kingdom map"),18f,true),LinearLayout.LayoutParams(0,-2,2f))
            if(status.isNotEmpty())line(screen,status,true)
            if(busy){screen.addView(ProgressBar(this),LinearLayout.LayoutParams(dp(28),dp(28)).apply{gravity=Gravity.CENTER});return}
            if(pending){pendingControls(screen);return}
            button(screen,t("إعادة الاتصال","Reconnect")){refresh()}
            return
        }
        val frame=FrameLayout(this)
        liveMapFrame=frame
        screen.addView(frame,LinearLayout.LayoutParams(-1,0,1f))
        val map=makeWorldMap(current)
        frame.addView(map,FrameLayout.LayoutParams(-1,-1))
        val hud=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;background=bg();setPadding(dp(5),dp(3),dp(5),dp(3))}
        frame.addView(hud,FrameLayout.LayoutParams(-1,-2,Gravity.TOP).apply{setMargins(dp(5),dp(5),dp(5),0)})
        val top=row(hud)
        imageAction(top,t("المدينة","City"),R.drawable.btt_art_castle,allowDuringRead=true){openCityScene()}
        top.addView(label(t("المملكة","Kingdom")+" • "+current.json.getString("realm").substringAfterLast('-'),16f,true),LinearLayout.LayoutParams(0,-2,2f))
        val resources=row(hud)
        val balance=current.json.getJSONObject("balance")
        viewportBalanceLabels.clear()
        for((key,art) in listOf("wheat" to R.drawable.ic_resource_wheat,"iron" to R.drawable.ic_resource_iron,"gold" to R.drawable.ic_resource_gold)){
            val item=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER}
            item.addView(ImageView(this).apply{setImageResource(art);scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(dp(19),dp(19)))
            val amount=label(balance.getLong(key).toString(),11f,true).apply{maxLines=1};viewportBalanceLabels[key]=amount;item.addView(amount,LinearLayout.LayoutParams(0,-2,1f));SceneViewportController.fitText(amount)
            resources.addView(item,LinearLayout.LayoutParams(0,-2,1f))
        }
        val tools=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;background=bg();setPadding(dp(4),dp(3),dp(4),dp(3))}
        frame.addView(tools,FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM).apply{setMargins(dp(5),0,dp(5),dp(5))})
        val caption=label(coordinateText(map.cameraPose().x.toInt(),map.cameraPose().y.toInt()),12f,true)
        tools.addView(caption)
        bindViewport(map,current,caption)
        val rail=row(tools)
        imageAction(rail,t("قلعتي","Home"),R.drawable.btt_art_castle){locate(current.home)}
        imageAction(rail,t("الأهداف","Targets"),R.drawable.btt_art_monster){worldTargets(world?:current)}
        imageAction(rail,t("القلاع","Castles"),R.drawable.btt_art_world){showKingdomCastles(world?:current)}
        imageAction(rail,t("الفيالق","Corps"),R.drawable.btt_art_legion){tab=4;workSection=3;armySection=6;if(BuildConfig.BTT_LIVE_SERVER && data==null)refresh() else render()}
        trackingButton(rail,map,current,compact=true)
        imageAction(rail,t("أدوات","Tools"),R.drawable.btt_art_bag){
            val options=mutableListOf<Pair<String,()->Unit>>()
            options.add(t("حدود التحالفات","Alliance borders") to {worldTerritoryBorders=!worldTerritoryBorders;map.setTerritoryBorders(worldTerritoryBorders)})
            options.add(t("انتقال بالإحداثيات","Locate by coordinates") to {coordinates()})
            options.add(t("تحديد الأرض","Select tile") to {worldLandSelection=!worldLandSelection;map.setLandSelection(worldLandSelection)})
            options.add(t("تكبير","Zoom in") to {map.changeZoom(1.25f)})
            options.add(t("تصغير","Zoom out") to {map.changeZoom(.8f)})
            options.add(t("فحص إحداثيات","Inspect coordinates") to {coordinates(inspect=true)})
            options.add(t("القلاع المرئية","Visible castles") to {
                val castles=kingdomCastles(world?:current).filter{WorldSectorKey(it.x/32,it.y/32) in viewportKeys}
                val names=castles.map{site->t("قلعة","Castle")+(site.appearance?.let{" • "+t("مستوى","Lv")+" "+it.level}?:"")+" • "+coordinateText(site.x,site.y)}
                val dialog=AlertDialog.Builder(this).setTitle(t("القلاع المرئية في نطاق الخريطة","Castles in the visible map"))
                if(names.isEmpty())dialog.setMessage(t("لا تظهر قلاع أخرى في نطاق الكاميرا. افتح دليل قلاع المملكة.","No other castles in camera range. Open the kingdom castle directory."))
                else dialog.setItems(names.toTypedArray()){_,i->val site=castles[i];locate(WorldPoint(site.x.toFloat(),site.y.toFloat()))}
                dialog.setNegativeButton(t("إغلاق","Close"),null).show()
            })
            options.add(t("خريطة المملكة العامة","Realm overview") to {
                val sites=mergeKingdomMapSites(viewportCache.lastConfirmed(viewportKeys).flatMap{it.visualSites()},castleSites,current.home)
                lateinit var dialog:AlertDialog
                val pose=map.cameraPose()
                val preview=WorldAtlasOverviewView(this,WorldSiteIndex(sites),current.home,WorldPoint(pose.x,pose.y)){x,y->
                    dialog.dismiss();locate(WorldPoint(x.toFloat(),y.toFloat()))
                }.apply{contentDescription=t("خريطة المملكة؛ اختر موقعاً","Realm map; select a location")}
                val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;addView(preview,LinearLayout.LayoutParams(-1,dp(310)))}
                dialog=AlertDialog.Builder(this).setTitle(t("خريطة المملكة","Realm map")).setView(panel).setNegativeButton(t("إغلاق","Close"),null).create()
                dialog.show()
            })
            AlertDialog.Builder(this).setTitle(t("خيارات الخريطة","Map tools")).setItems(options.map{it.first}.toTypedArray()){_,i->if(!busy&&!pending)options[i].second()}.setNegativeButton(t("إغلاق","Close"),null).show()
        }
        if(busy)frame.post{if(busy&&liveMapFrame===frame)showLiveMapLoading()}
    }

    /** Dedicated viewport, uses the same verified map and command handlers as the council. */
    private fun renderExpandedWorld(){
        if(BuildConfig.BTT_LIVE_SERVER){renderLiveWorld();return}
        val head=row(screen)
        button(head,t("رجوع","Back"),!busy){if(BuildConfig.BTT_LIVE_SERVER)finish() else {worldExpanded=false;render()}}
        head.addView(label(t("خريطة المملكة","Kingdom map"),17f,true),LinearLayout.LayoutParams(0,-2,2f))
        button(head,t("تحديث","Refresh"),!pending){refresh(detail?.optJSONObject("alliance")?.optString("tag"))}
        if(status.isNotEmpty())line(screen,status,true)
        if(busy){screen.addView(ProgressBar(this),LinearLayout.LayoutParams(dp(28),dp(28)).apply{gravity=Gravity.CENTER});return}
        if(pending){pendingControls(screen);return}
        val current=world
        if(data==null||profile==null||current==null){
            line(screen,t("لم يتم تحميل القطاع بعد.","Sector has not loaded yet."))
            button(screen,t("تحميل القطاع","Load sector")){refresh()}
            return
        }
        val cx=current.request.cx;val cy=current.request.cy
        line(screen,t("القطاع","Sector")+" $cx, $cy • "+sectorContents(current),true)
        val toolbar=row(screen)
        button(toolbar,t("موقعي","Home")){locate(current.home)}
        button(toolbar,t("الأهداف","Targets")){worldTargets(current)}
        button(toolbar,t("إحداثيات","Coordinates")){coordinates()}
        val map=makeWorldMap(current)
        screen.addView(map,LinearLayout.LayoutParams(-1,0,1f).apply{setMargins(0,dp(3),0,dp(3))})
        val nav=row(screen)
        button(nav,t("شمال","North"),cy>0){goSector(cx,cy-1)}
        button(nav,t("جنوب","South"),cy<31){goSector(cx,cy+1)}
        button(nav,t("غرب","West"),cx>0){goSector(cx-1,cy)}
        button(nav,t("شرق","East"),cx<31){goSector(cx+1,cy)}
        val controls=row(screen)
        button(controls,t("تحديد الأرض","Select tile"),selected=worldLandSelection){worldLandSelection=!worldLandSelection;map.setLandSelection(worldLandSelection);render()}
        trackingButton(controls,map,current)
        button(controls,t("المسيرات","Marches")){tab=4;workSection=3;armySection=6;if(BuildConfig.BTT_LIVE_SERVER && data==null)refresh() else render()}
        val next=current.json.optString("nextCursor").takeIf{!current.json.isNull("nextCursor")&&it.isNotEmpty()}
        if(sectorPages.isNotEmpty()||next!=null){
            val pages=row(screen)
            button(pages,t("الصفحة السابقة","Previous page"),sectorPages.isNotEmpty()){
                sectorChoice=SectorRequest(cx,cy,sectorPages.removeAt(sectorPages.lastIndex));refresh()
            }
            button(pages,t("الصفحة التالية","Next page"),next!=null){
                sectorPages.add(sectorChoice?.after);sectorChoice=SectorRequest(cx,cy,next);refresh()
            }
        }
    }

    private fun worldBoard() {
        val snap=profile ?: return
        val home=snap.state.optJSONObject("home")
        if(home==null){
            val c=card(body,t("موقع المملكة المشترك","Shared kingdom location"),R.drawable.btt_art_world,t("موقع ثابت يخصصه السيرفر","A permanent server-assigned location"))
            button(c,t("دخول العالم","Join world")){
                confirm(t("دخول العالم","Join world"),t("يخصص السيرفر موقعًا لهذا الحساب التجريبي فقط.","The server assigns a location to this demo profile only.")){
                    sectorChoice=null;worldPose=null;sectorPages.clear()
                    mutation(t("تم تخصيص الموقع.","Location assigned.")){it.joinWorld()}
                }
            }
            return
        }
        val current=world ?: run{button(body,t("تحميل القطاع","Load sector")){refresh()};return}
        val json=current.json;val cx=current.request.cx;val cy=current.request.cy
        val fleet=json.getJSONObject("fleet")
        val summary=card(body,t("العالم المشترك","Shared world"),R.drawable.btt_art_world,
            t("موقعك", "Your castle")+" • "+coordinateText(home.getInt("x"),home.getInt("y")))
        line(summary,t("القطاع","Sector")+" $cx, $cy • "+coordinateText(current.bounds.minX.toInt(),current.bounds.minY.toInt())+" – "+coordinateText(current.bounds.maxX.toInt(),current.bounds.maxY.toInt()))
        button(summary,t("المهام الميدانية","Regional commissions")){tab=4;workSection=7;refresh()}
        button(summary,t("ديوان قيادة الجيش","Army command hall")){tab=4;workSection=3;armySection=8;if(BuildConfig.BTT_LIVE_SERVER && data==null)refresh() else render()}
        button(summary,t("شبكة الإمداد","Logistics network")){tab=4;workSection=6;render()}
        line(summary,t("خانات القوافل","Caravan slots")+": "+fleet.getInt("active")+"/"+fleet.getInt("capacity"))
        line(summary,amounts(json.getJSONObject("balance")))
        line(summary,t("الرصيد المتوقع بعد التسوية؛ حدّث الحالة لاعتماده.","Projected balance; refresh to settle."))
        val nav=row(body)
        button(nav,t("شمال","North"),cy>0){goSector(cx,cy-1)}
        button(nav,t("جنوب","South"),cy<31){goSector(cx,cy+1)}
        button(nav,t("غرب","West"),cx>0){goSector(cx-1,cy)}
        button(nav,t("شرق","East"),cx<31){goSector(cx+1,cy)}
        val exploration=row(body)
        button(exploration,t("خريطة موسعة","Expand map")){worldExpanded=true;render()}
        button(exploration,t("أهداف المملكة","World targets")){worldTargets(current)}
        line(body,sectorContents(current))
        val map=makeWorldMap(current)
        body.addView(map,LinearLayout.LayoutParams(-1,dp(280)).apply{setMargins(0,dp(5),0,dp(5))})
        trackingButton(body,map,current)
        val trafficLine=label("",12f)
        fun trafficText(v:ObservedTrafficSnapshot?):String {
            if(v==null)return t("الرصد الميداني غير متاح بعد.","Field sightings are not yet available.")
            return t("آخر رصد للقطاع: ","Last sector sighting: ")+v.size+
                (if(v.limited)t(" • عرض محدود"," • Limited view")else "")+
                (if(v.degraded)t(" • بعض البيانات غير متاحة"," • Some data unavailable")else "")+
                t(" • صالح لمدة قصيرة"," • Short-lived snapshot")
        }
        trafficLine.text=trafficText(current.traffic);body.addView(trafficLine)
        var trafficLoading=false
        var trafficAuto=false
        var lastTrafficStart=Long.MIN_VALUE
        var trafficPoll:Runnable?=null
        val trafficToggle=label(t("متابعة الحركة تلقائيًا: متوقفة","Automatic movement tracking: off"),13f,true).apply{
            minHeight=dp(48);background=bg();isEnabled=current.traffic!=null;alpha=if(isEnabled)1f else .55f
            isFocusable=isEnabled;isClickable=isEnabled
        }
        fun stopAutoTraffic(){
            trafficAuto=false;trafficPoll?.let{main.removeCallbacks(it)}
            trafficToggle.text=t("متابعة الحركة تلقائيًا: متوقفة","Automatic movement tracking: off")
            trafficToggle.background=bg()
        }
        fun mapVisible()=live && chamberResumed && hasWindowFocus() && map.isAttachedToWindow &&
            map.isShown && map.getGlobalVisibleRect(android.graphics.Rect()) && world===current
        fun requestTraffic(automatic:Boolean=false){
            val started=android.os.SystemClock.elapsedRealtime()
            if(trafficLoading || busy || pending || !live || !chamberResumed || !map.isAttachedToWindow || world!==current ||
                (automatic && !mapVisible()) || (lastTrafficStart!=Long.MIN_VALUE && started-lastTrafficStart<2500L))return
            lastTrafficStart=started;trafficLoading=true;trafficLine.text=t("جارٍ رصد القطاع…","Reading sector movements…")
            worker.execute {
                val result=runCatching{current.updatedTraffic(connection().sectorTraffic(cx,cy))}
                main.post {
                    trafficLoading=false
                    if(live && chamberResumed && map.isAttachedToWindow && world===current && !busy && !pending){
                        result.onSuccess{v->
                            val age=(android.os.SystemClock.elapsedRealtime()-started).coerceAtLeast(0L)
                            map.setObservedMarches(v.marks(current.now()-age))
                            trafficLine.text=trafficText(v)
                        }.onFailure{
                            stopAutoTraffic();map.setObservedMarches(emptyList())
                            trafficLine.text=t("تعذر تحديث الرصد. حدّث القطاع إذا تغيرت حالة الحساب.","Could not refresh sightings. Refresh the sector if the account changed.")
                        }
                    }
                }
            }
        }
        trafficPoll=object:Runnable{
            override fun run(){
                if(!trafficAuto)return
                if(!mapVisible()){stopAutoTraffic();return}
                val now=android.os.SystemClock.elapsedRealtime()
                if(lastTrafficStart==Long.MIN_VALUE || now-lastTrafficStart>=12000L)requestTraffic(true)
                if(trafficAuto)main.postDelayed(this,1000L)
            }
        }
        stopTrafficTracking={stopAutoTraffic()}
        button(body,t("تحديث تحركات القطاع","Refresh sector movements"),current.traffic!=null){requestTraffic()}
        trafficToggle.setOnClickListener{
            if(trafficAuto)stopAutoTraffic()
            else if(!busy && !pending && mapVisible()){
                trafficAuto=true;trafficToggle.text=t("متابعة الحركة تلقائيًا: مفعّلة","Automatic movement tracking: on")
                trafficToggle.background=bg(true);trafficPoll?.let{main.post(it)}
            }else if(!mapVisible())trafficLine.text=t("أظهر الخريطة لتفعيل المتابعة.","Bring the map into view to start tracking.")
        }
        body.addView(trafficToggle,LinearLayout.LayoutParams(-1,-2).apply{setMargins(dp(2),dp(3),dp(2),dp(3))})
        button(body,if(worldLandSelection)t("وضع تحديد الأرض: مفعّل","Land selection: on")else t("تحديد أي قطعة أرض","Select any land tile"),selected=worldLandSelection){worldLandSelection=!worldLandSelection;map.setLandSelection(worldLandSelection);render()}
        button(body,if(worldProvinceBorders) t("إخفاء حدود الأقاليم","Hide province borders") else t("إظهار حدود الأقاليم","Show province borders")){worldProvinceBorders=!worldProvinceBorders;map.setProvinceBorders(worldProvinceBorders);render()}
        val regionRows=objects(json,"regions")
        for(r in regionRows){
            val region=r.getInt("region");val navRow=row(body)
            button(navRow,ProvincePresentation.region(region)){provinceSeatMode=false;openProvince(region)}
            button(navRow,t("مجلس الإقليم","Regional seat")){provinceSeatMode=true;openProvince(region)}
        }
        val mapTools=row(body)
        button(mapTools,"−"){map.changeZoom(.8f)}
        button(mapTools,"+"){map.changeZoom(1.25f)}
        button(mapTools,t("موقعي","Home")){locate(current.home)}
        button(mapTools,t("إحداثيات","Coordinates")){coordinates()}
        line(body,t("المس الأرض للاستعلام عن موقعها. وضع تحديد الأرض يتجاوز الأصول المرئية لتحديد الإحداثي الدقيق.","Tap the ground for tile options. Land selection bypasses sprites and selects exact coordinates."))
        if(current.fieldMissions.isNotEmpty()){
            line(body,t("مهامي الميدانية","My field missions"),true)
            for(m in current.fieldMissions){
                val missionName=when(m.kind){
                    FieldMissionKind.FRONTIER->t("مهمة إقليمية","Provincial mission")
                    FieldMissionKind.WILDLIFE->t("صيد","Hunt")
                    FieldMissionKind.CONTEST->t("تشكيل محجوز للمنافسة","Formation reserved for contest")
                    FieldMissionKind.PALACE->t("فيلق احتلال القصر","Palace occupation corps")
                }
                val image=when(m.troopKind){
                    "INFANTRY"->R.drawable.btt_world_infantry_s_0
                    "CAVALRY"->R.drawable.btt_world_cavalry_s_0
                    "ARCHER"->R.drawable.btt_world_archer_s_0
                    else->R.drawable.btt_world_corps_s
                }
                val c=card(body,missionName,image,coordinateText(m.target.x.toInt(),m.target.y.toInt()))
                line(c,t("الفيلق","Corps")+" "+m.slot+" • "+t("الجنود","Troops")+" "+m.unitCount)
                if(m.ranks!=null){
                    val preview=ArmyPreviewPanel(this,::soldierName)
                    c.addView(preview,LinearLayout.LayoutParams(-1,-2))
                    preview.showMission(m,current::now)
                }
                val status=label("",13f,true)
                c.addView(status)
                // Phase transitions follow the same clock as the sprites; no command is sent by a timer.
                val updateStatus=object:Runnable{
                    override fun run(){
                    if(!status.isAttachedToWindow || world!==current || !live)return
                    val now=current.now()
                    val phase=when(m.phase(now)){
                        FieldMissionPhase.OUTBOUND->t("ذهاب","Outbound")
                        FieldMissionPhase.WORKING->t("تنفيذ المهمة","Working")
                        FieldMissionPhase.RETURNING->t("عودة","Returning")
                        FieldMissionPhase.RESERVED->t("محجوز حتى النتيجة","Reserved until result")
                        FieldMissionPhase.AWAITING->t("بانتظار الإنهاء","Awaiting completion")
                        FieldMissionPhase.EXPIRED->t("بانتظار تحديث الخادم","Awaiting server update")
                    }
                    status.text=phase+(if(now<m.deadline(now))" • "+duration(m.deadline(now)-now) else "")
                    if(m.phase(now)!=FieldMissionPhase.EXPIRED)status.postDelayed(this,1000L)
                    }
                }
                status.addOnAttachStateChangeListener(object:View.OnAttachStateChangeListener{
                    override fun onViewAttachedToWindow(v:View){status.removeCallbacks(updateStatus);updateStatus.run()}
                    override fun onViewDetachedFromWindow(v:View){status.removeCallbacks(updateStatus)}
                })
                if(status.isAttachedToWindow)updateStatus.run()
                val controls=row(c)
                button(controls,t("تحديد الموقع","Locate")){locate(m.position(current.now()))}
                button(controls,t("إدارة المهمة","Manage mission")){openFieldMission(m)}
            }
        }
        val plots=current.objects("territory")
        if(plots.isNotEmpty()){
            val counts=plots.groupingBy{it.getString("tag")}.eachCount()
            line(body,t("أراضي التحالفات في القطاع","Alliance territory in sector"),true)
            for((tag,count) in counts)line(body,tag+" • "+t("قطع الأرض","Parcels")+" "+count)
            for(flag in plots.filter{it.getInt("flagLevel")>0})button(body,t("راية","Banner")+" "+flag.getString("tag")+" • "+flag.getInt("flagLevel")){openWorldTile(flag.getInt("x"),flag.getInt("y"))}
        }
        json.optJSONObject("ownContest")?.let{lock->
            val cx=lock.getInt("x");val cy=lock.getInt("y")
            val c=card(body,t("منافسة تحالفك على الأرض","Your alliance land contest"),R.drawable.btt_art_governance,coordinateText(cx,cy))
            line(c,t("تُقفل تغييرات أراضي التحالف حتى اعتماد نتيجة المنافسة.","Alliance land changes are locked until the result is settled."))
            button(c,t("فتح المنافسة","Open contest")){openWorldTile(cx,cy)}
        }
        for(dispute in current.objects("contests")){
            val x=dispute.getInt("x");val y=dispute.getInt("y")
            val ready=current.now()>=dispute.getLong("endsAtMs")
            val c=card(body,t("أرض متنازع عليها","Disputed parcel"),R.drawable.btt_art_governance,coordinateText(x,y),deadline=dispute.getLong("endsAtMs"))
            line(c,dispute.getString("challenger")+" / "+dispute.getString("holder"))
            line(c,if(ready)t("بانتظار اعتماد النتيجة","Ready for settlement") else t("المنافسة مفتوحة","Contest open"))
            button(c,t("معاينة المنافسة","Inspect contest")){openWorldTile(x,y)}
        }
        json.optJSONObject("landDuty")?.let{d->
            val c=card(body,t("تشكيل محجوز للمنافسة","Formation reserved for contest"),R.drawable.btt_art_governance,coordinateText(d.getInt("x"),d.getInt("y")),deadline=d.getLong("endsAtMs"))
            line(c,t("التشكيل","Formation")+" "+d.getInt("slot")+" • "+t("القوة المعتمدة","Locked score")+" "+d.getLong("score"))
            button(c,t("فتح الموقع","Open location")){openWorldTile(d.getInt("x"),d.getInt("y"))}
        }
        for(creature in current.objects("creatures")){
            val c=card(body,wildName(creature.getString("type"))+" • "+t("مستوى","Level")+" "+creature.getInt("level"),R.drawable.btt_art_world,coordinateText(creature.getInt("x"),creature.getInt("y")))
            line(c,wildPhaseLabel(creature.getString("phase")))
            if(!creature.isNull("nextAtMs"))line(c,t("موعد التحديث","Next availability")+" • "+utc(creature.getLong("nextAtMs")))
            button(c,t("معاينة المواجهة","Inspect encounter")){openWorldTile(creature.getInt("x"),creature.getInt("y"))}
        }
        json.optJSONObject("wildlife")?.optJSONObject("active")?.let{trip->
            val c=card(body,t("مهمة البرية الجارية","Active wilderness encounter"),R.drawable.btt_art_world,coordinateText(trip.getInt("x"),trip.getInt("y")),deadline=trip.getLong("readyAtMs"))
            if (trip.optInt("autoVersion")==2) line(c,t("عودة الفيلق والتسوية تلقائيًا عند وصوله","Corps returns and settles on arrival"))
            else if (trip.optInt("autoVersion")==1) line(c,t("إتمام المكافأة وعودة القوات تلقائيًا","Automatic reward and troop return"))
            else line(c,t("نهاية مهلة العودة","Return window closes")+" • "+utc(trip.getLong("expiresAtMs")))
            button(c,t("إدارة المهمة","Manage encounter")){openWorldTile(trip.getInt("x"),trip.getInt("y"))}
        }
        json.optJSONObject("wildlife")?.let { wildlife ->
            val history=objects(wildlife,"history").takeLast(3).reversed()
            if (history.isNotEmpty()) {
                val c=card(body,t("سجل مواجهات البرية","Wilderness reports"),R.drawable.btt_art_world,t("المواجهات المكتملة","Completed encounters")+" • "+wildlife.optLong("completed"))
                for (report in history) {
                    val status=when (report.optString("status")) {
                        "COMPLETE"->t("مكتملة","Completed")
                        "CANCELLED"->t("ملغاة","Cancelled")
                        else->t("انتهت المهلة","Expired")
                    }
                    line(c,status+" • "+coordinateText(report.getInt("x"),report.getInt("y"))+" • "+utc(report.getLong("atMs")))
                    report.optJSONObject("reward")?.let { reward -> line(c,t("الموارد المستلمة","Credited resources")+" • "+amounts(reward)) }
                    report.optJSONObject("overflow")?.let { overflow ->
                        if (listOf("wheat","iron","gold").any { overflow.optLong(it)>0L }) line(c,t("فائض يتجاوز حد الرصيد","Overflow above balance limit")+" • "+amounts(overflow))
                    }
                }
            }
        }
        val list=current.objects("castles")
        button(body,t("دليل قلاع الصفحة","Castles on this page")+" • "+list.size,list.isNotEmpty()){
            val names=list.map{tile->
                val x=tile.getInt("x");val y=tile.getInt("y")
                val appearance=current.castleAppearance(x,y)
                val level=appearance?.let{" • "+t("مستوى","Lv")+" "+it.level+(if(it.hazm>0)" / "+t("حزمة","Pack")+" "+it.hazm else "")} ?: ""
                coordinateText(x,y)+level+(if(x.toFloat()==current.home.x&&y.toFloat()==current.home.y)" • "+t("موقعي","Home")else "")
            }
            AlertDialog.Builder(this).setTitle(t("قلاع القطاع","Sector castles")).setItems(names.toTypedArray()){_,i->
                val tile=list[i];worldPose=WorldCameraPose(tile.getInt("x").toFloat(),tile.getInt("y").toFloat(),2f);openWorldTile(tile.getInt("x"),tile.getInt("y"))
            }.setNegativeButton(t("إغلاق","Close"),null).show()
        }
        val pagination=row(body)
        button(pagination,t("الصفحة السابقة","Previous page"),sectorPages.isNotEmpty()){
            sectorChoice=SectorRequest(cx,cy,sectorPages.removeAt(sectorPages.lastIndex));refresh()
        }
        val next=json.optString("nextCursor").takeIf{!json.isNull("nextCursor")&&it.isNotEmpty()}
        button(pagination,t("الصفحة التالية","Next page"),next!=null){
            sectorPages.add(sectorChoice?.after);sectorChoice=SectorRequest(cx,cy,next);refresh()
        }
        line(body,t("مواقع الموارد","Resource sites"),true)
        if(current.objects("nodes").isEmpty())line(body,t("لا توجد مواقع في هذا القطاع.","No resource sites in this sector."))
        for(node in current.objects("nodes")){
            val k=node.getString("resource")
            val c=card(body,resource(k),when(k){"wheat"->R.drawable.btt_art_wheat_farm;"iron"->R.drawable.btt_art_iron_mine;else->R.drawable.btt_art_gold_mine},
                coordinateText(node.getInt("x"),node.getInt("y")))
            line(c,if(node.isNull("roundTripMs"))t("خارج نطاق القوافل","Outside caravan range")else t("زمن القافلة الصغيرة","Small caravan time")+" "+duration(node.getLong("roundTripMs")))
            button(c,t("خيارات القافلة","Caravan options"),!node.isNull("roundTripMs")){nodeOptions(current,node)}
        }
        line(body,t("قوافلي الحالية","My active caravans"),true)
        button(body,CaravanPlanPresentation.title()){showCaravanPlan()}
        val active=current.objects("active")
        if(active.isEmpty())line(body,t("لا توجد قوافل جارية.","No active caravans."))
        for(e in active){
            val journey=current.journeys().first{it.id==e.getString("id")}
            val c=card(body,caravanName(e.optString("mode","SMALL")),R.drawable.btt_art_caravan,
                coordinateText(e.getInt("x"),e.getInt("y")),deadline=e.getLong("endsAtMs"))
            val phaseLabel=label(phaseName(journey.timeline.at(current.now()).phase),14f,true);c.addView(phaseLabel);phaseLabels.add(phaseLabel to journey.timeline)
            line(c,t("حمولة العودة","Return cargo")+": "+resource(e.getString("resource"))+" "+e.getLong("amount"))
            val actions=row(c)
            button(actions,t("تحديد المسار","Locate route")){locate(worldCaravanFocus(current.home,journey.target,journey.timeline,current.now(),BuildConfig.BTT_LIVE_SERVER))}
            button(actions,t("إلغاء القافلة","Cancel caravan"),current.now()<journey.timeline.endsAt){tripOptions(current,e)}
        }
        button(body,if(showTripHistory)t("إخفاء سجل الرحلات","Hide journey log")else t("سجل الرحلات","Journey log")){showTripHistory=!showTripHistory;render()}
        if(showTripHistory){
            for(e in current.objects("history").asReversed()){
                val complete=e.optString("status")=="COMPLETE"
                val c=card(body,caravanName(e.optString("mode","SMALL")),R.drawable.btt_art_mail,if(complete)t("مكتملة","Completed")else t("ملغاة","Cancelled"))
                line(c,coordinateText(e.getInt("x"),e.getInt("y"))+" • "+resource(e.getString("resource"))+" "+e.getLong("amount"))
            }
        }
    }
    private fun wildName(type:String)=when(type){"WOLF"->t("ذئاب البرية","Wild wolves");"BOAR"->t("خنزير بري","Wild boar");else->t("دب بري","Wild bear")}
    private fun wildPhaseLabel(phase:String)=when(phase){"AVAILABLE"->t("متاح","Available");"ENGAGED"->t("مهمة جارية","Reserved encounter");else->t("يتجدد الموقع","Respawning")}
    private fun fieldTitle(type:String)=when(type){
        "CLAIM_LAND"->t("ضم قطعة الأرض للتحالف","Claim parcel for alliance")
        "PLANT_FLAG"->t("زرع راية التحالف","Plant alliance banner")
        "UPGRADE_FLAG"->t("ترقية الراية","Upgrade banner")
        "RELEASE_LAND"->t("التخلي عن قطعة الأرض","Release parcel")
        "DEVELOP_LAND"->t("تطوير قطعة الأرض","Develop parcel")
        "OPEN_LAND_CONTEST"->t("فتح منافسة على الأرض","Open land contest")
        "JOIN_LAND_CONTEST"->t("المشاركة في المنافسة","Join land contest")
        "RESOLVE_LAND_CONTEST"->t("اعتماد نتيجة المنافسة","Settle land contest")
        "START_WILD", "START_WILD_AUTO", "START_WILD_ROUND_TRIP"->t("بدء مواجهة البرية","Start wilderness encounter")
        "BOOST_WILD_MARCH"->t("تسريع مسيرة البرية","Accelerate wilderness march")
        "FINISH_WILD"->t("إتمام المواجهة واستلام المكافأة","Complete encounter and receive reward")
        else->t("إلغاء المواجهة","Cancel encounter")
    }
    private fun fieldReason(code:String)=when(code){
        "WILD_BOOST_PHASE"->t("تغيرت مرحلة المسيرة؛ حدّث الموقع","March phase changed; refresh the site")
        "CONTEST_PACT_ACTIVE"->t("تمنع المعاهدة السارية المنافسة على أرض الشريك","An active pact protects partner territory")
        "LAND_INVALID_PLAN"->t("خطة الأراضي غير صالحة","Invalid territory plan")
        "LAND_REVISION_CONFLICT"->t("تغيرت الأراضي؛ حدّث اللوحة وأعد المعاينة","Territory changed; refresh and preview again")
        "LAND_CONTEST_LOCKED"->t("الأراضي مقفلة حتى اعتماد نتيجة المنافسة","Territory is locked until the contest settles")
        "LAND_DEVELOP_PARCEL_REQUIRED"->t("يتطلب قطعة غير الراية ضمن تحالف ذي راية","Requires a non-banner parcel in a banner alliance")
        "LAND_DEVELOP_MAX"->t("بلغت القطعة أعلى درجة تطوير","Parcel development is at maximum")
        "LAND_DEVELOP_FLAG_LEVEL"->t("رقِّ راية التحالف أولًا","Upgrade the alliance banner first")
        "CONTEST_RIVAL_REQUIRED"->t("يتطلب قطعة مملوكة لتحالف منافس","Requires a rival alliance parcel")
        "CONTEST_FLAG_REQUIRED"->t("يتطلب راية قائمة لدى التحالفين","Both alliances need a banner")
        "CONTEST_FLAG_PROTECTED"->t("الراية المركزية محمية","Central banner is protected")
        "CONTEST_LAND_CAPACITY"->t("لا توجد سعة أرض متاحة","No available territory capacity")
        "CONTEST_CONNECTION_REQUIRED"->t("لا تتصل القطعة بأرض تحالفك","Parcel does not connect to your alliance territory")
        "CONTEST_HOLDER_CONNECTION"->t("نقل القطعة يفصل أراضي المالك","Transfer would disconnect the holder territory")
        "CONTEST_STAFF_REQUIRED"->t("يتطلب فتح المنافسة قائدًا أو ضابطًا","A leader or officer must open the contest")
        "CONTEST_GUILD_LOCKED"->t("أحد التحالفين مرتبط بمنافسة قائمة","One alliance is already locked to a contest")
        "CONTEST_COOLDOWN"->t("القطعة في فترة الحماية بعد المنافسة","Parcel is protected after a contest")
        "CONTEST_NEW_LAND_PROTECTED"->t("الأرض الجديدة محمية لمدة يوم","New territory has one-day protection")
        "CONTEST_CASTLE_REQUIRED"->t("يتطلب قلعة مستوى 8","Castle level 8 required")
        "CONTEST_DUTY_ACTIVE"->t("لديك تشكيل محجوز في منافسة قائمة","A formation is already reserved for a contest")
        "CONTEST_NOT_OPEN"->t("المنافسة غير مفتوحة","Contest is not open")
        "CONTEST_SIDE_REQUIRED"->t("يتطلب عضوية أحد التحالفين","Requires membership in either alliance")
        "CONTEST_ALREADY_JOINED"->t("سجلت مشاركتك بالفعل","Your entry is already recorded")
        "CONTEST_MEMBER_RESERVED"->t("المشارك مرتبط بتحالفه حتى نهاية المنافسة","Participant remains assigned to their alliance until the scoring period closes")
        "CONTEST_SIDE_FULL"->t("بلغ فريق التحالف حد المشاركين","Alliance participation limit reached")
        "CONTEST_NOT_READY"->t("لم يغلق وقت المنافسة بعد","Contest has not closed")
        "LAND_STAFF_REQUIRED"->t("يتطلب قائد التحالف أو ضابطه","Requires alliance leader or officer")
        "LAND_TILE_RESERVED"->t("الموقع محجوز أو ليس أرضًا خالية","Location is reserved or not open ground")
        "LAND_OTHER_ALLIANCE"->t("الأرض تتبع تحالفًا آخر","Land belongs to another alliance")
        "LAND_CONNECTION_REQUIRED"->t("يلزم اتصال الأرض براية التحالف أو قرب أول قطعة من القلعة","Requires connected territory or first parcel near castle")
        "LAND_CASTLE_REQUIRED"->t("مستوى القلعة غير كافٍ","Castle level is too low")
        "LAND_CAPACITY"->t("بلغ التحالف سعة الأراضي؛ رقِّ الراية","Territory capacity reached; upgrade banner")
        "LAND_ALREADY_OWNED"->t("الأرض مملوكة للتحالف","Alliance already owns the parcel")
        "LAND_FLAG_EXISTS"->t("للتحالف راية مركزية بالفعل","Alliance already has a central banner")
        "LAND_FLAG_REQUIRED"->t("اختر الراية المركزية","Select the central banner")
        "LAND_LEVEL_LIMIT"->t("الراية في أعلى مستوى","Banner at maximum level")
        "LAND_NOT_OWNED"->t("الأرض ليست ملكًا لتحالفك","Not your alliance's parcel")
        "LAND_RELEASE_BEFORE_CLOSE"->t("حرر أراضي التحالف قبل إغلاقه","Release alliance territory before closing it")
        "WORLD_RESOURCE_RETIRED"->t("موقع مورد قديم غير متاح لرحلة جديدة","Retired resource site; unavailable for new journeys")
        "WILD_NOT_AVAILABLE"->t("الموقع في انتظار التجدد أو محجوز","Site reserved or respawning")
        "WILD_ACTIVE"->t("لديك مهمة برية جارية","A wilderness encounter is active")
        "WILD_RANGE"->t("الموقع خارج المدى","Site outside range")
        "WILD_DAILY_LIMIT"->t("بلغت حد المهمات اليومية","Daily encounter limit reached")
        "WILD_AUTO_READY", "WILD_SYNC_REQUIRED"->t("انتهت مدة المواجهة؛ حدّث حالة المملكة لاعتماد النتيجة","Encounter deadline reached; refresh kingdom state")
        "WILD_ROUND_TRIP_REQUIRED"->t("حدّث التطبيق لإرسال رحلة ذهاب وعودة","Update the app to dispatch a round trip")
        "WILD_RECALL_UNAVAILABLE"->t("بدأت العودة أو حُسمت المواجهة؛ انتظر عودة الفيلق","Returning or encounter resolved; await the corps")
        "WILD_RECALL_REQUIRED"->t("يتطلب الأمر استدعاءً عبر السيرفر","Server recall required")
        "WILD_NOT_READY"->t("لم تنته مدة المهمة","Encounter is not ready")
        "WILD_NO_ACTIVE"->t("لا توجد مهمة قابلة للإتمام","No active encounter to complete")
        "FORMATION_NOT_READY"->t("التشكيل غير جاهز أو قوته غير كافية","Formation not ready or insufficient power")
        "DUPLICATE_COMMANDER"->t("اختر قائدًا مختلفًا لكل فيلق","Choose distinct commanders")
        "RESERVE_TOO_LOW"->t("التشكيل يتجاوز الاحتياطي المحدد","Plan exceeds the selected reserve")
        "FORMATION_OR_HERO_AWAY"->t("التشكيل أو البطل في مهمة أخرى","Formation or hero is away")
        "INSUFFICIENT_RESOURCES"->t("الموارد غير كافية","Insufficient resources")
        "CASTLE_LEVEL_REQUIRED"->t("مستوى القلعة غير كافٍ","Castle level required")
        "KINGDOM_CELL_OCCUPIED"->t("الموقع محجوز","Location is occupied")
        else->moveLabel(code)
    }
    private fun openWorldTile(x:Int,y:Int){
        if(busy||pending)return
        val rev=profile?.revision ?:return
        val realm=profile?.state?.optJSONObject("home")?.optString("realm") ?:return
        run(t("جارٍ فحص الأرض…","Inspecting world tile…"),{g->g.worldTile(x,y).also{
            if(it.getLong("playerRevision")!=rev || it.getString("realm")!=realm || it.getInt("x")!=x || it.getInt("y")!=y)throw StrategyApiError("ABORTED","REVISION_CONFLICT")
        }}){tile->if(!BuildConfig.BTT_LIVE_SERVER||liveMapFrame?.isAttachedToWindow!=true)render();showWorldTile(tile)}
    }
    private fun showWildEncounter(tile:JSONObject){
        val c=tile.getJSONObject("creature")
        val x=tile.getInt("x");val y=tile.getInt("y")
        val time=tile.getLong("serverTimeMs");val observedElapsed=android.os.SystemClock.elapsedRealtime()
        var nextDeadline:Long?=if(c.isNull("nextAtMs"))null else c.getLong("nextAtMs")
        val stack=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(12),dp(6),dp(12),dp(12))}
        val head=card(stack,wildName(c.getString("type")),R.drawable.btt_art_monster,
            t("المستوى","Level")+" "+c.getInt("level")+" • "+coordinateText(x,y))
        line(head,wildPhaseLabel(c.getString("phase")),true)
        val countdown=label("",14f,true);head.addView(countdown)
        if(!c.isNull("nextAtMs"))line(head,t("التحديث التالي","Next update")+" • "+utc(c.getLong("nextAtMs")))
        lateinit var dialog:AlertDialog
        button(head,t("تحديث الموقع","Refresh site")){dialog.dismiss();refresh(after={openWorldTile(x,y)})}
        button(head,t("عرض الموقع على الخريطة","Locate site")){dialog.dismiss();locate(WorldPoint(x.toFloat(),y.toFloat()))}
        val active=tile.optJSONObject("active")?.takeIf{it.getInt("x")==x && it.getInt("y")==y}
        if(active!=null){
            val timeline=tile.optJSONObject("activeTimeline")
            val round=active.optInt("autoVersion")==2
            val m=card(stack,t("الفيلق","Corps")+" "+active.getInt("slot"),R.drawable.btt_art_legion,heroTitle(active.getInt("hero")))
            val units=active.getJSONObject("units")
            line(m,t("القوات المحجوزة","Reserved troops")+" • "+units.keys().asSequence().sumOf{units.getLong(it)})
            line(m,t("القوة المعتمدة","Committed power")+" • "+active.getLong("score"))
            if(round && timeline!=null){
                val arrival=timeline.getLong("arrival");val workEnd=timeline.getLong("workEnd");val finish=timeline.getLong("finishAt")
                val recalled=active.has("recallAtMs")
                val phase=when{time>=finish->t("بانتظار تحديث السيرفر","Awaiting server update");time>=workEnd->t("في طريق العودة","Returning");time>=arrival->t("تنفيذ المواجهة","Encounter");else->t("في طريق الذهاب","Outbound")}
                line(m,phase,true)
                nextDeadline=when{time>=finish->finish;time>=workEnd->finish;time>=arrival->workEnd;else->minOf(arrival,workEnd)}
                meter(m,(time-active.getLong("startedAtMs")).coerceAtLeast(0L),(finish-active.getLong("startedAtMs")).coerceAtLeast(1L))
                if(!recalled){line(m,t("الوصول إلى الهدف","Target arrival")+" • "+utc(arrival));line(m,t("نهاية المواجهة","Encounter ends")+" • "+utc(workEnd))}
                line(m,t("الوصول إلى القلعة","Return to castle")+" • "+utc(finish))
                line(m,if(recalled)t("استدعاء مؤكد • لا مكافأة ولا استرداد للمؤونة","Recall confirmed • no reward or supply refund")else t("تُضاف المكافأة بعد العودة المعتمدة فقط","Rewards credited only after confirmed return"))
                tile.optJSONObject("activeSpeedups")?.let{speedups->
                    val leg=speedups.getString("phase")
                    val current=when{time>=finish->"";time>=workEnd->"RETURN";time<arrival->"OUTBOUND";else->""}
                    if(leg==current && current.isNotEmpty())for(q in objects(speedups,"options")){
                        val item=q.getString("item")
                        val title=t("تسريع المسيرة","Accelerate march")+" • "+itemName(item)
                        line(m,itemName(item)+" × "+q.getInt("count")+" • "+t("الوقت الموفر","Time saved")+" "+duration(q.getLong("savedMs")))
                        button(m,title){dialog.dismiss();quote(forceAction("BOOST_WILD_MARCH","x" to x,"y" to y,"jobId" to active.getString("id"),"phase" to leg,"item" to item),title)}
                    }
                }
                button(m,t("استدعاء الفيلق","Recall corps"),!recalled && time<timeline.getLong("naturalWorkEnd")){
                    dialog.dismiss();quote(forceAction("CANCEL_WILD","x" to x,"y" to y,"jobId" to active.getString("id")),t("استدعاء الفيلق","Recall corps"))
                }
            }else{
                val ready=time>=active.getLong("readyAtMs")
                line(m,t("الموعد المعتمد","Authoritative deadline")+" • "+utc(active.getLong("readyAtMs")))
                button(m,t("إلغاء المهمة","Cancel encounter"),active.optInt("autoVersion")!=1 || !ready){
                    dialog.dismiss();quote(forceAction("CANCEL_WILD","x" to x,"y" to y,"jobId" to active.getString("id")),fieldTitle("CANCEL_WILD"))
                }
                if(active.optInt("autoVersion")!=1)button(m,t("إتمام المهمة","Finish encounter"),ready){
                    dialog.dismiss();quote(forceAction("FINISH_WILD","x" to x,"y" to y,"jobId" to active.getString("id")),fieldTitle("FINISH_WILD"))
                }
            }
        }else{
            for(q in objects(c,"formations")){
                val slot=q.getInt("slot")
                val m=card(stack,t("الفيلق","Corps")+" "+slot,R.drawable.btt_art_legion,
                    if(q.optBoolean("eligible"))t("جاهز للإرسال","Ready to dispatch")else t("غير جاهز","Not ready"))
                val hero=q.getInt("hero")
                if(hero>0)line(m,heroTitle(hero))
                line(m,t("القوات","Troops")+" "+q.getLong("count")+"/"+q.getLong("requiredUnits"))
                meter(m,q.getLong("count"),q.getLong("requiredUnits"))
                line(m,t("القوة","Power")+" "+q.getLong("score")+"/"+q.getLong("requiredScore"))
                meter(m,q.getLong("score"),q.getLong("requiredScore"))
                line(m,t("المؤونة","Supplies")+" • "+amounts(q.getJSONObject("cost")))
                line(m,t("المكافأة قبل حد التخزين","Reward before storage cap")+" • "+amounts(q.getJSONObject("reward")))
                line(m,t("الذهاب","Outbound")+" • "+duration(q.getLong("travelMs"))+" | "+t("المواجهة","Encounter")+" • "+duration(q.getLong("workMs")))
                line(m,t("العودة","Return")+" • "+duration(q.getLong("travelMs"))+" | "+t("الإجمالي","Total")+" • "+duration(q.getLong("roundTripMs")))
                val reasons=blockers(q,"blockers");if(reasons.isNotEmpty())line(m,reasons.joinToString(" • "){fieldReason(it)})
                button(m,t("معاينة الإرسال","Preview dispatch"),q.optBoolean("eligible")){
                    dialog.dismiss();quote(forceAction("START_WILD_ROUND_TRIP","x" to x,"y" to y,"slot" to slot,"spawnRevision" to c.getLong("revision")),fieldTitle("START_WILD_ROUND_TRIP"))
                }
            }
            button(stack,t("إدارة تشكيلات الجيش","Manage formations")){dialog.dismiss();tab=4;workSection=3;armySection=3;render()}
        }
        button(stack,t("أرشيف تقارير البرية","Field report archive")){dialog.dismiss();tab=4;workSection=3;armySection=9;commandReportFilter=2;commandReportPage=0;render()}
        dialog=AlertDialog.Builder(this).setTitle(t("ديوان مواجهات البرية","Wilderness encounter"))
            .setView(ScrollView(this).apply{addView(stack)}).setNegativeButton(t("إغلاق","Close"),null).create()
        dialog.show()
        val tick=object:Runnable{
            override fun run(){
                if(!dialog.isShowing || isFinishing || isDestroyed)return
                val end=nextDeadline
                if(end==null){countdown.visibility=View.GONE;return}
                val estimated=time+(android.os.SystemClock.elapsedRealtime()-observedElapsed).coerceAtLeast(0L)
                val left=(end-estimated).coerceAtLeast(0L)
                countdown.text=if(left==0L)t("بانتظار تحديث السيرفر","Awaiting server update")else t("المرحلة التالية بعد","Next transition in")+" • "+duration(left)
                if(left>0L)main.postDelayed(this,1000L)
            }
        }
        dialog.setOnDismissListener{main.removeCallbacks(tick)}
        tick.run()
    }
    /** getWorldTile already returns exact server-calculated dispatch options. For these
     * four tile actions there is no need to call previewGameAction a second time.
     * The action still checks its target token, revision, realm, cost and eligibility
     * in the server transaction; the displayed quote is not authority to mutate. */
    private fun confirmTileDispatch(tile:JSONObject,option:JSONObject,command:JSONObject,title:String){
        val type=command.optString("type")
        if(!BuildConfig.BTT_LIVE_SERVER || !WorldTileDispatchPolicy.supports(type)){
            quote(command,title);return
        }
        if(busy||pending||!live||!identityCurrent())return
        val revision=tile.optLong("playerRevision",-1L)
        val realm=tile.optString("realm")
        val x=tile.getInt("x");val y=tile.getInt("y")
        val timestamp=tile.optLong("serverTimeMs",0L)
        val target=tile.optJSONObject("cityTarget")
        fun fresh():Boolean=WorldTileDispatchPolicy.fresh(revision,profile?.revision,realm,reportRealm(),
            timestamp,serverNow(),worldNeedsReconnect||pending||!identityCurrent())
        if(!fresh()){openWorldTile(x,y);return}
        require(option.optBoolean("eligible")&&option.getInt("slot")==command.getInt("slot"))
        require(target!=null&&target.getString("token")==command.getString("targetToken")&&
            command.getInt("x")==x&&command.getInt("y")==y)
        val cost=option.getJSONObject("cost")
        val eta=option.getLong("durationMs")
        require(eta>0L&&option.getLong("count")>0L)
        val note=when(type){
            "OPEN_RALLY"->t("يُحجز الفيلق للتجميع، وتُحدّد حركة الحشد عند الإطلاق وفق المشاركين.","Corps reserved for assembly; group movement depends on the participants at launch.")
            "STATION_REINFORCEMENT"->t("تمركز الحليف لمدة 24 ساعة؛ يبقى الفيلق محجوزًا حتى رجوعه.","Allied station for 24 hours; corps remains reserved until return.")
            "SEND_REINFORCEMENT"->t("تصل القوات قبل نهاية المواجهة فقط؛ يتحقق السيرفر من مهلة الدفاع.","Troops must arrive before the battle closes; the server checks the defensive deadline.")
            else->t("تُحجز القوات حتى العودة، ولا تُسترد المؤونة عند الاستدعاء.","Troops remain reserved until return; supplies are not refunded on recall.")
        }
        val deadline=option.optJSONObject("battle")?.optLong("endsAtMs")?.takeIf{it>0L}
        val details=coordinateText(x,y)+"\n"+t("الفيلق","Corps")+" "+option.getInt("slot")+" • "+
            t("القوات","Troops")+" "+option.getLong("count")+" • "+heroTitle(option.getInt("hero"))+
            "\n"+t("المؤونة","Supplies")+" • "+amounts(cost)+
            "\n"+t("مدة المسير المقدّرة","Estimated travel time")+" • "+duration(eta)+
            "\n"+t("التقييم","Score")+" • "+option.getLong("score")+
            (deadline?.let{"\n"+t("نهاية المواجهة","Battle closes")+" • "+utc(it)}?:"")+
            "\n"+note+"\n"+t("يُعاد التحقق من الشروط الفعلية عند التأكيد.","Actual conditions are rechecked at confirmation.")
        val actionJson=command.toString()
        confirm(title,details){
            if(!fresh()){openWorldTile(x,y);return@confirm}
            mutation(t("تم اعتماد العمل.","Work accepted.")){g->
                val confirmed=g.snapshot()
                if(confirmed?.revision!=revision || confirmed?.state?.optJSONObject("home")?.optString("realm")!=realm)
                    throw StrategyApiError("ABORTED","REVISION_CONFLICT")
                g.executeAtRevision(JSONObject(actionJson),revision)
            }
        }
    }
    private fun showWorldTile(tile:JSONObject){
        val x=tile.getInt("x");val y=tile.getInt("y");val kind=tile.getString("kind")
        if(kind=="WILDLIFE" && tile.optJSONObject("creature")!=null){showWildEncounter(tile);return}
        // A resource tap already carries an authoritative, revision-checked tile response.
        // Open its actual dispatch cards immediately, without a second informational menu.
        if(BuildConfig.BTT_LIVE_SERVER&&kind=="RESOURCE"){
            val node=tile.optJSONObject("resource")
            val current=world
            if(node!=null&&current!=null&&objects(node,"caravans").isNotEmpty()){nodeOptions(current,node);return}
        }
        val rows=mutableListOf<Pair<String,()->Unit>>()
        fun info(message:String){AlertDialog.Builder(this).setTitle(coordinateText(x,y)).setMessage(message).setPositiveButton(t("إغلاق","Close"),null).show()}
        fun option(title:String,ready:Boolean,reasons:List<String>,run:()->Unit){
            rows.add((if(ready)title else title+" • "+t("غير متاح","Unavailable")) to {if(ready)run()else info(reasons.joinToString("\n"){if (it.startsWith("SUPPORT_")) supportReason(it) else if (it.startsWith("RALLY_")) rallyReason(it) else if (it.startsWith("MARCH_")) marchReason(it) else if (it.startsWith("FORMATION_") || it=="INSUFFICIENT_RESOURCES") forceBlock(it) else fieldReason(it)})})
        }
        val owner=tile.optJSONObject("territory");val own=tile.optJSONObject("allianceLand")
        val label=when(kind){"CASTLE"->if(tile.optBoolean("isHome"))t("قلعتك","Your castle")else t("قلعة","Castle");"TERRITORY"->t("أرض التحالف","Alliance land")+" "+owner?.optString("tag");"RESOURCE"->t("مورد","Resource");"WILDLIFE"->t("موقع البرية","Wilderness site");"PROTECTED"->t("موقع تاريخي محجوز","Reserved legacy site");else->t("أرض خالية","Open land")}
        rows.add(t("عرض الموقع على الخريطة","Locate on map") to {locate(WorldPoint(x.toFloat(),y.toFloat()))})
        if(!BuildConfig.BTT_LIVE_SERVER)rows.add(t("مجلس الإقليم","Regional seat") to {provinceSeatMode=true;openProvince(y/250*4+x/250)})
        if(kind=="CASTLE"){
            val appearance=tile.optJSONObject("castleAppearance")
            if(appearance!=null){
                val skin=CastleSkin.values().firstOrNull{it.name==appearance.optString("skin")}
                val level=appearance.getInt("level");val hazm=appearance.getInt("hazm")
                val text=t("مستوى القلعة","Castle level")+" "+level+
                    (if(hazm>0)" • "+t("حزمة","Pack")+" "+hazm else "")+
                    (skin?.let{"\n"+t("الزينة","Appearance")+" • "+it.title()} ?: "")
                rows.add((t("مظهر القلعة","Castle appearance")+" • "+level) to {info(text)})
            }
        }
        if(kind=="CASTLE"&&tile.optBoolean("isHome"))rows.add(t("دخول القلعة","Open city") to {openCityScene()})
        if (kind=="CASTLE"&&tile.optBoolean("isHome"))rows.add(t("قيادة المسيرات والحامية","March command & garrison") to {tab=4;workSection=3;armySection=6;if(BuildConfig.BTT_LIVE_SERVER && data==null)refresh() else render()})
        if (kind=="CASTLE"&&!tile.optBoolean("isHome")){
            val target=tile.optJSONObject("cityTarget")
            if (target!=null) rows.add((t("معلومات القلعة","City information")+" • "+target.getInt("castle")) to {info(t("مستوى القلعة","Castle level")+" "+target.getInt("castle")+(if (target.isNull("alliance")) "" else "\n"+t("التحالف","Alliance")+" "+target.getString("alliance")))})
            if(target!=null){
                fun compare(key:String,type:String,title:String){
                    if(objects(tile,key).isEmpty())return
                    rows.add(title to {
                        compareDispatch(title,tile,key){slot->
                            forceAction(type,"x" to x,"y" to y,"slot" to slot,"targetToken" to target.getString("token"))
                        }
                    })
                }
                compare("reinforcementOptions","SEND_REINFORCEMENT",t("مقارنة فيالق التعزيز","Compare reinforcements"))
                compare("stationOptions","STATION_REINFORCEMENT",t("مقارنة فيالق التمركز","Compare stationed reserves"))
                compare("rallyOptions","OPEN_RALLY",t("مقارنة فيالق الحشد","Compare rally corps"))
                compare("attackOptions","START_CITY_MARCH",t("مقارنة فيالق الهجوم","Compare attack corps"))
            }
            if (target!=null) for (q in objects(tile,"reinforcementOptions")) {
                val slot=q.getInt("slot")
                option(t("تعزيز الحليف بالفيلق","Reinforce ally with corps")+" "+slot+" • "+duration(q.getLong("durationMs"))+" • "+amounts(q.optJSONObject("cost")),q.optBoolean("eligible"),blockers(q,"blockers")){
                    confirmTileDispatch(tile,q,forceAction("SEND_REINFORCEMENT","x" to x,"y" to y,"slot" to slot,"targetToken" to target.getString("token")),t("إرسال التعزيز","Send reinforcement"))
                }
            }
            if (target!=null) for (q in objects(tile,"stationOptions")) {
                val slot=q.getInt("slot")
                option(t("تمركز حليف 24 ساعة بالفيلق","Station allied corps for 24h")+" "+slot+" • "+duration(q.getLong("durationMs"))+" • "+amounts(q.optJSONObject("cost")),q.optBoolean("eligible"),blockers(q,"blockers")){
                    confirmTileDispatch(tile,q,forceAction("STATION_REINFORCEMENT","x" to x,"y" to y,"slot" to slot,"targetToken" to target.getString("token")),t("تمركز حامية الحليف","Station allied reserve"))
                }
            }
            if (target!=null) for (q in objects(tile,"rallyOptions")) {
                val slot=q.getInt("slot")
                option(t("فتح حشد بالفيلق","Open rally with corps")+" "+slot+" • "+amounts(q.optJSONObject("cost")),q.optBoolean("eligible"),blockers(q,"blockers")){
                    confirmTileDispatch(tile,q,forceAction("OPEN_RALLY","x" to x,"y" to y,"slot" to slot,"targetToken" to target.getString("token")),t("فتح الحشد","Open alliance rally"))
                }
            }
            for (q in objects(tile,"attackOptions")){
                val slot=q.getInt("slot")
                option(t("إرسال التشكيل","Send formation")+" "+slot+" • "+duration(q.getLong("durationMs"))+" • "+amounts(q.optJSONObject("cost")),target!=null&&q.optBoolean("eligible"),blockers(q,"blockers")){
                    if (target!=null) confirmTileDispatch(tile,q,forceAction("START_CITY_MARCH","x" to x,"y" to y,"slot" to slot,"targetToken" to target.getString("token")),t("إرسال المسير إلى القلعة","Launch city march"))
                }
            }
        }

        if(kind in setOf("EMPTY","TERRITORY","PROTECTED")){
            tile.optJSONObject("relocation")?.let{r->option(t("نقل القلعة إلى هنا","Relocate castle here"),r.optBoolean("eligible"),blockers(r,"blockers")){
                kingdomMoveQuote(JSONObject().put("type","RELOCATE_CITY").put("x",x).put("y",y),t("نقل القلعة","Relocate castle"))
            }}
            for(q in objects(tile,"landOptions")){
                val type=q.getString("type")
                if(kind=="EMPTY"&&type !in setOf("CLAIM_LAND","PLANT_FLAG"))continue
                if(kind=="TERRITORY"&&owner?.optString("tag")!=own?.optString("tag"))continue
                if(kind=="TERRITORY"&&type=="CLAIM_LAND")continue
                if(kind=="TERRITORY"&&type=="DEVELOP_LAND"&&(owner?.optInt("flagLevel") ?: 0)>0)continue
                option(fieldTitle(type)+" • "+amounts(q.optJSONObject("cost")),q.optBoolean("eligible"),blockers(q,"blockers")){
                    quote(JSONObject().put("type",type).put("x",x).put("y",y).put("landRevision",tile.getLong("landRevision")),fieldTitle(type))
                }
            }
            if(own!=null)rows.add(t("سجل أراضي تحالفك","Your alliance land register")+" "+own.getJSONArray("plots").length() to {
                val a=own.getJSONArray("plots");val list=(0 until a.length()).map{a.getString(it)}
                if(list.isEmpty())info(t("لا توجد أرض مملوكة.","No owned parcels."))else AlertDialog.Builder(this).setTitle(t("أراضي التحالف","Alliance parcels")).setItems(list.toTypedArray()){_,i->
                    val xy=list[i].split("_");if(xy.size==2)locate(WorldPoint(xy[0].toFloat(),xy[1].toFloat()))
                }.setNegativeButton(t("إغلاق","Close"),null).show()
            })
        }
        val ownAllianceTag=own?.optString("tag")?.takeIf{it.isNotBlank()} ?: data?.optJSONObject("alliance")?.optString("tag")?.takeIf{it.isNotBlank()}
        if (owner!=null && ownAllianceTag!=null && owner.optString("tag")!=ownAllianceTag) {
            val partner=owner.getString("tag")
            val relation=tile.optJSONObject("diplomacy")
            rows.add((t("العلاقة الدبلوماسية","Diplomatic relation")+" • "+partner+(relation?.let{" • "+pactPhase(it.getString("phase"))} ?: "")) to {
                diplomacyPartner=partner;tab=8;charterSection=5;detail=null;refresh()
            })
        }
        if(owner!=null && owner.optInt("development",0)>0){
            rows.add((t("تطوير القطعة","Parcel development")+" • "+owner.getInt("development")+"/3") to {
                info(t("تضيف درجة التطوير حماية محسوبة إلى نتيجة التحالف المالك وتنتقل مع ملكية القطعة.","Development adds a fixed holder score and stays with the parcel after transfer."))
            })
        }
        tile.optJSONObject("ownContest")?.let{lock->
            if(lock.getInt("x")!=x || lock.getInt("y")!=y)rows.add(t("منافسة تحالفك الحالية","Your alliance contest") to {
                openWorldTile(lock.getInt("x"),lock.getInt("y"))
            })
        }
        val contest=tile.optJSONObject("contest")
        if(contest!=null){
            val phase=contest.getString("phase")
            rows.add((t("نتيجة المنافسة","Contest score")+" • "+contest.getInt("challengerScore")+"/"+contest.getInt("holderScore")) to {
                val message=contest.getString("challenger")+" • "+contest.getInt("challengerScore")+" ("+contest.getInt("challengers")+"/5)\n"+
                    contest.getString("holder")+" • "+contest.getInt("holderScore")+" ("+contest.getInt("holders")+"/5)\n"+
                    t("انتهاء المنافسة","Contest closes")+" • "+utc(contest.getLong("endsAtMs"))+
                    (if(phase=="RESOLVED")"\n"+t("الفائز","Winner")+" • "+contest.getString("winner")+"\n"+t("الحماية حتى","Protected until")+" • "+utc(contest.getLong("cooldownUntilMs")) else "")
                info(message)
            })
            if(phase=="OPEN"){
                for(q in objects(tile,"joinOptions")){
                    val slot=q.getInt("slot");val title=fieldTitle("JOIN_LAND_CONTEST")+" "+slot+" • "+q.getInt("score")
                    option(title,q.getBoolean("eligible"),blockers(q,"blockers")){
                        quote(forceAction("JOIN_LAND_CONTEST","x" to x,"y" to y,"slot" to slot,"landRevision" to tile.getLong("landRevision"),"contestRevision" to tile.getLong("contestRevision")),fieldTitle("JOIN_LAND_CONTEST"))
                    }
                }
            }else if(phase=="READY"){
                option(fieldTitle("RESOLVE_LAND_CONTEST"),contest.getBoolean("resolveEligible"),listOf("CONTEST_NOT_READY")){
                    quote(forceAction("RESOLVE_LAND_CONTEST","x" to x,"y" to y,"landRevision" to tile.getLong("landRevision"),"contestRevision" to tile.getLong("contestRevision")),fieldTitle("RESOLVE_LAND_CONTEST"))
                }
            }
        }
        if(kind=="TERRITORY" && owner?.optString("tag")!=own?.optString("tag") && (contest==null||contest.getString("phase")=="RESOLVED")){
            for(q in objects(tile,"challengeOptions")){
                val slot=q.getInt("slot");val title=fieldTitle("OPEN_LAND_CONTEST")+" "+slot+" • "+q.getInt("score")
                option(title,q.getBoolean("eligible"),blockers(q,"blockers")){
                    quote(forceAction("OPEN_LAND_CONTEST","x" to x,"y" to y,"slot" to slot,"landRevision" to tile.getLong("landRevision"),"contestRevision" to tile.getLong("contestRevision")),fieldTitle("OPEN_LAND_CONTEST"))
                }
            }
        }
        val results=objects(tile,"contestHistory")
        if(results.isNotEmpty())rows.add((t("سجل منافسات القطعة","Parcel contest history")+" • "+results.size) to {
            info(results.asReversed().joinToString("\n\n"){r->
                utc(r.getLong("atMs"))+" • "+r.getString("challenger")+" / "+r.getString("holder")+"\n"+
                    t("الفائز","Winner")+" • "+r.getString("winner")+" • "+r.getInt("challengerScore")+"/"+r.getInt("holderScore")
            })
        })
        if(kind=="RESOURCE"){
            val n=tile.getJSONObject("resource")
            rows.add(t("معلومات المورد","Resource information")+" • "+resource(n.getString("resource")) to {
                world?.let{nodeOptions(it,n)} ?: info(amounts(n.optJSONObject("cost")))
            })
        }
        tile.optJSONObject("creature")?.let{c->
            val active=tile.optJSONObject("active")
            if(active!=null&&active.getInt("x")==x&&active.getInt("y")==y){
                val ready=tile.getLong("serverTimeMs")>=active.getLong("readyAtMs")
                val automatic=active.optInt("autoVersion") in 1..2
                for (type in listOf("FINISH_WILD","CANCEL_WILD")) option(fieldTitle(type),if (type=="CANCEL_WILD") !automatic||!ready else ready,listOf(if (type=="CANCEL_WILD") "WILD_AUTO_READY" else "WILD_NOT_READY")){
                    quote(JSONObject().put("type",type).put("x",x).put("y",y).put("jobId",active.getString("id")),fieldTitle(type))
                }
            }else for(q in objects(c,"formations")){
                val slot=q.getInt("slot")
                val title=fieldTitle("START_WILD_ROUND_TRIP")+" "+slot+" • "+q.getLong("score")+"/"+q.getLong("requiredScore")+" • "+duration(q.getLong("roundTripMs"))
                option(title,q.optBoolean("eligible"),blockers(q,"blockers")){
                    quote(JSONObject().put("type","START_WILD_ROUND_TRIP").put("x",x).put("y",y).put("slot",slot).put("spawnRevision",c.getLong("revision")),fieldTitle("START_WILD_ROUND_TRIP"))
                }
            }
        }
        val title=label+" • "+coordinateText(x,y)
        if(!BuildConfig.BTT_LIVE_SERVER){
            AlertDialog.Builder(this).setTitle(title).setItems(rows.map{it.first}.toTypedArray()){_,i->rows[i].second()}.setNegativeButton(t("إغلاق","Close"),null).show()
            return
        }
        val sheet=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(12),dp(8),dp(12),dp(10));background=bg()}
        val art=when(kind){"CASTLE"->R.drawable.btt_art_castle;"RESOURCE"->R.drawable.btt_art_caravan;"TERRITORY"->R.drawable.btt_art_alliance;else->R.drawable.btt_art_world}
        card(sheet,label,art,coordinateText(x,y))
        val actions=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val scroller=ScrollView(this).apply{isFillViewport=false;addView(actions,ViewGroup.LayoutParams(-1,-2))}
        sheet.addView(scroller,LinearLayout.LayoutParams(-1,dp(260)))
        val menu=AlertDialog.Builder(this).setView(sheet).setNegativeButton(t("إغلاق","Close"),null).create()
        rows.forEach{ (caption, act)->button(actions,caption){menu.dismiss();if(!busy&&!pending&&profile?.revision==tile.getLong("playerRevision"))act()else refresh()}}
        menu.show()
        menu.window?.setGravity(Gravity.BOTTOM)
        menu.window?.setLayout(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.WRAP_CONTENT)
    }
    private fun tripOptions(current: SharedSectorSnapshot, trip: JSONObject) {
        if(current.now()>=trip.getLong("endsAtMs")){refresh();return}
        quote(JSONObject().put("type","CANCEL_EXPEDITION").put("jobId",trip.getString("id")),t("إلغاء القافلة","Cancel caravan"))
    }
    private fun nodeOptions(current: SharedSectorSnapshot,node: JSONObject) {
        val quotes=objects(node,"caravans")
        if(quotes.isEmpty())return
        val balance=current.json.getJSONObject("balance");val fleet=current.json.getJSONObject("fleet")
        val occupied=current.objects("active").any{it.getString("nodeId")==node.getString("id")}
        fun ready(q:JSONObject)=q.optBoolean("unlocked")&&!occupied&&fleet.getInt("active")<fleet.getInt("capacity")&&resourcesList.all{balance.getLong(it)>=q.getJSONObject("cost").getLong(it)}
        if(BuildConfig.BTT_LIVE_SERVER){
            val resourceKey=node.getString("resource")
            val art=when(resourceKey){"wheat"->R.drawable.btt_art_wheat_farm;"iron"->R.drawable.btt_art_iron_mine;else->R.drawable.btt_art_gold_mine}
            val x=node.getInt("x");val y=node.getInt("y")
            val sheet=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(9),dp(6),dp(9),dp(8));background=bg()}
            card(sheet,resource(resourceKey),art,coordinateText(x,y)+" • "+t("القوافل","Caravans")+" "+fleet.getInt("active")+"/"+fleet.getInt("capacity"))
            val cards=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
            sheet.addView(ScrollView(this).apply{addView(cards,ViewGroup.LayoutParams(-1,-2))},LinearLayout.LayoutParams(-1,dp(300)))
            val menu=AlertDialog.Builder(this).setView(sheet).setNegativeButton(t("إغلاق","Close"),null).create()
            for(q in quotes){
                val title=caravanName(q.getString("mode"))
                val unlocked=q.optBoolean("unlocked")
                val c=card(cards,title,R.drawable.btt_art_caravan,if(unlocked)resource(resourceKey)+" "+q.getLong("amount") else t("مغلق","Locked"))
                if(unlocked){
                    line(c,t("المؤونة","Supplies")+" • "+amounts(q.getJSONObject("cost")))
                    line(c,t("الذهاب والعودة","Round trip")+" • "+duration(q.getLong("roundTripMs")))
                    if(!ready(q))line(c,t("تحقق من المؤونة وخانات القوافل.","Check supplies and caravan slots."))
                }else line(c,t("يتطلب قلعة","Requires castle")+" "+q.getInt("castle")+" / "+t("خان","Inn")+" "+q.getInt("inn"))
                button(c,t("معاينة الإرسال","Preview dispatch"),ready(q)){
                    menu.dismiss()
                    if(!busy&&!pending&&profile?.revision==current.revision)
                        quote(JSONObject().put("type","EXPLORE_CARAVAN").put("nodeId",node.getString("id")).put("mode",q.getString("mode")),title)
                    else refresh()
                }
            }
            val actions=row(sheet)
            button(actions,t("الموقع","Locate")){menu.dismiss();locate(WorldPoint(x.toFloat(),y.toFloat()))}
            button(actions,t("مهام الإقليم","Regional commissions")){menu.dismiss();frontierRegion=y/250*4+x/250;tab=4;workSection=7;refresh()}
            menu.show();menu.window?.setGravity(Gravity.BOTTOM);menu.window?.setLayout(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.WRAP_CONTENT)
            return
        }
        val display=quotes.map{q->
            val description=if(!q.optBoolean("unlocked"))t("يتطلب قلعة ","Requires castle ")+q.getInt("castle")+" / "+t("خان ","Inn ")+q.getInt("inn")
                else resource(node.getString("resource"))+" "+q.getLong("amount")+"\n"+amounts(q.getJSONObject("cost"))+" • "+duration(q.getLong("roundTripMs"))+
                    (if(ready(q))"" else "\n"+t("غير متاحة حاليًا","Currently unavailable"))
            caravanName(q.getString("mode"))+" • "+description
        }
        AlertDialog.Builder(this).setTitle(resource(node.getString("resource"))+" • "+coordinateText(node.getInt("x"),node.getInt("y")))
            .setItems(display.toTypedArray()){_,index->
                val q=quotes[index]
                if(ready(q))quote(JSONObject().put("type","EXPLORE_CARAVAN").put("nodeId",node.getString("id")).put("mode",q.getString("mode")),caravanName(q.getString("mode")))
                else {status=t("تحقق من شروط القافلة والخانات والرصيد.","Check caravan requirements, slots and balance.");render()}
            }.setNeutralButton(t("مهام الإقليم","Regional commissions")){_,_->
                frontierRegion=node.optInt("y")/250*4+node.optInt("x")/250;tab=4;workSection=7;refresh()
            }.setNegativeButton(t("إغلاق","Close"),null).show()
    }
    private fun utc(ms: Long): String {
        val format=java.text.SimpleDateFormat("yyyy-MM-dd HH:mm",Locale.US)
        format.timeZone=java.util.TimeZone.getTimeZone("UTC")
        return format.format(java.util.Date(ms))+" UTC"
    }
    private fun kingdomBoard() {
        val realm=profile?.derived?.optJSONObject("sharedRealm") ?: return
        val c=card(body,t("المملكة المشتركة","Shared realm"),R.drawable.btt_art_palace,t("المستوى","Level")+" "+realm.getInt("level")+"/100")
        line(c,t("نقاط المملكة","Realm points")+" "+realm.getLong("points")+" • "+t("مساهمتي","My contribution")+" "+realm.getLong("personalPoints"))
        if(!realm.isNull("nextThreshold")){
            val base=realm.getLong("threshold");val next=realm.getLong("nextThreshold")
            meter(c,(realm.getLong("points")-base).coerceAtLeast(0L),next-base)
        }
        val options=row(body)
        button(options,t("ديوان القصر","Palace"),selected=kingdomSection==0){kingdomSection=0;refresh()}
        button(options,t("المواسم","Seasons"),selected=kingdomSection==1){kingdomSection=1;render()}
        button(options,t("التقدم","Progress"),selected=kingdomSection==2){kingdomSection=2;render()}
        val civicOptions=row(body)
        button(civicOptions,if(BuildConfig.BTT_LIVE_SERVER)t("سجل الأقاليم السابق","Legacy province records")else t("الأقاليم","Provinces"),selected=kingdomSection==3){kingdomSection=3;refresh()}
        button(civicOptions,t("المناسبات الملكية","Royal occasions"),selected=kingdomSection==4){kingdomSection=4;refresh()}
        val royalOptions=row(body)
        button(royalOptions,t("الممالك والنقل","Kingdoms & relocation"),selected=kingdomSection==5){kingdomSection=5;refresh()}
        button(royalOptions,t("العرش الملكي","Royal throne"),selected=kingdomSection==6){kingdomSection=6;refresh()}
        when(kingdomSection){0->palaceBoard();1->seasonBoard();2->profile?.let{progressBoard(it)};3->provinceBoard();4->occasionBoard();5->kingdomMobilityBoard();6->royalCourtBoard()}
    }
    private fun moveLabel(reason:String)=when(reason){
        "JOIN_WORLD_REQUIRED" -> t("ادخل خريطة العالم أولاً","Join the world first")
        "KINGDOM_ACTIVE_WORK" -> t("انتظر اكتمال الأعمال والرحلات","Wait for active work and journeys")
        "KINGDOM_FREE_TRANSFER_UNAVAILABLE" -> t("النقل المجاني مرة واحدة من المستوى 1 إلى 5","One free transfer through castle level 5")
        "KINGDOM_ALLIANCE_MEMBER" -> t("غادر التحالف أولاً","Leave your alliance first")
        "KINGDOM_PALACE_ENROLLED" -> t("انتظر إغلاق جولة القصر الحالية","Wait for the palace round to close")
        "KINGDOM_UNCLAIMED_REWARDS" -> t("طالب بالمكافآت والأعمال المستحقة قبل النقل","Claim outstanding regional work and rewards before transfer")
        "KINGDOM_ESCROW_OPEN" -> t("أغلق عروض المقايضة أولاً","Close exchange offers first")
        "KINGDOM_RELOCATE_COOLDOWN" -> t("لم تنته مهلة النقل الداخلي","Relocation cooldown is active")
        else -> reason
    }
    private fun blockers(p:JSONObject,key:String):List<String>{
        val a=p.optJSONArray(key)?:return emptyList()
        return (0 until a.length()).map{a.getString(it)}
    }
    private fun mobilityWorkName(kind:String)=when(kind){
        "CITY_MARCH"->t("فيالق القلاع","City corps")
        "GARRISON"->t("الحامية الدائمة","Standing garrison")
        "SUPPORT_OUT"->t("تعزيزات مرسلة","Outgoing support")
        "SUPPORT_IN"->t("تعزيزات مستقبلة","Incoming support")
        "RALLY"->t("الحشود","Rallies")
        "LAND"->t("مهام الأراضي","Territory duties")
        "PALACE"->t("حملة القصر","Palace campaign")
        "WILDLIFE"->t("رحلات البرية","Wilderness trips")
        "FRONTIER","JOB_FRONTIER"->t("مهام الأقاليم","Frontier duties")
        "TRIAL","JOB_BANNER_TRIAL"->t("تحديات الراية","Banner trials")
        "CARAVAN","JOB_EXPLORE"->t("قوافل الموارد","Resource caravans")
        "JOB_BUILD","JOB_HAZM"->t("تطوير المباني","Building upgrades")
        "JOB_FORTIFICATION","JOB_FORTIFICATION_REPAIR"->t("التحصينات","Fortifications")
        "JOB_TRAIN"->t("تدريب الجنود","Training")
        "JOB_PROMOTE"->t("ترقية الجنود","Promotion")
        "JOB_HEAL","JOB_HEAL_GROUP"->t("العلاج","Treatment")
        "JOB_HERO","JOB_WEAPON"->t("الأبطال والمعدات","Heroes & equipment")
        "JOB_RESEARCH","JOB_ACADEMY"->t("الأبحاث","Research")
        "JOB_HERITAGE"->t("التراث","Heritage")
        "JOB_LOGISTICS"->t("محطات الإمداد","Supply stations")
        "JOB_ROYAL_JOURNEY"->t("الرحلات الملكية","Royal journeys")
        "JOB_CIVIC_DELIVERY"->t("التسليم المدني","Civic delivery")
        else->t("عمل جارٍ","Active work")
    }
    private fun mobilityArchiveName(kind:String)=when(kind){
        "frontier"->t("مهام الأقاليم","Frontier records")
        "logistics"->t("محطات الإمداد","Supply routes")
        "province"->t("التقدم الإقليمي","Province progress")
        "allianceCharter"->t("مواثيق التحالف","Alliance charters")
        "occasions"->t("المناسبات","Occasions")
        "palacePrizes"->t("سجل جوائز القصر","Palace prize history")
        "expeditionHistory","lastExpedition"->t("سجل القوافل","Caravan history")
        else->t("سجل إقليمي","Regional record")
    }
    private fun mobilityReceipt(c:LinearLayout,r:JSONObject){
        val from=r.getJSONObject("from");val to=r.getJSONObject("to")
        line(c,if(r.getString("kind")=="TRANSFER")t("آخر انتقال بين الممالك","Last kingdom transfer")else t("آخر نقل داخلي","Last relocation"),true)
        line(c,t("من","From")+" "+from.getString("realm").substringAfterLast("-")+" • "+coordinateText(from.getInt("x"),from.getInt("y")))
        line(c,t("إلى","To")+" "+to.getString("realm").substringAfterLast("-")+" • "+coordinateText(to.getInt("x"),to.getInt("y")))
        line(c,utc(r.getLong("atMs"))+" • "+t("مراجعة","Revision")+" "+r.getLong("revision"))
    }
    private fun mobilityClearance(k:JSONObject){
        val d=k.optJSONObject("clearance")?:return
        val c=card(body,t("ديوان جاهزية النقل","Mobility clearance"),R.drawable.btt_art_operations)
        val rows=objects(d,"work")
        for(w in rows){
            line(c,mobilityWorkName(w.getString("kind"))+" × "+w.getInt("count")+
                if(w.isNull("untilMs"))" • "+t("يلزم إنهاء الالتزام","Resolve commitment")
                else " • "+utc(w.getLong("untilMs")))
        }
        if(rows.isNotEmpty()){
            line(c,t("المواعيد قد تتغير؛ يلزم اعتماد التسوية قبل النقل.","Deadlines may change; settlement must be confirmed before moving."))
            val nav=row(c)
            button(nav,t("طوابير الأعمال","Work queues")){tab=4;workSection=5;operationSection=0;render()}
            button(nav,t("قيادة الفيالق","Corps command")){tab=4;workSection=3;armySection=8;if(BuildConfig.BTT_LIVE_SERVER && data==null)refresh() else render()}
        }
        val pending=d.optJSONObject("pending")
        if(pending!=null){
            for((key,name) in listOf("frontier" to t("مهام إقليمية","Frontier"),"province" to t("حقوق الأقاليم","Provinces"),"occasions" to t("المناسبات","Occasions"),"exchange" to t("عروض المقايضة","Exchange"))){
                val n=pending.optLong(key)
                if(n>0L)line(c,name+" • "+n)
            }
        }
        d.optJSONObject("effects")?.let{e->
            line(c,t("القوات والموارد التي تنتقل","Portable troops and resources"),true)
            line(c,t("متاح","Available")+" "+e.optLong("availableTroops")+" • "+t("مصاب","Wounded")+" "+e.optLong("woundedTroops"))
            line(c,amounts(e.optJSONObject("resources")))
            line(c,t("تحتفظ بالأبنية والأبطال والعتاد والأبحاث والمخزون والزينة.","Buildings, heroes, equipment, research, inventory and skins are retained."))
            val a=blockers(e,"archived").map{mobilityArchiveName(it)}.distinct()
            if(a.isNotEmpty())line(c,t("سجلات تبقى في المملكة السابقة","Records archived in the former kingdom")+": "+a.joinToString(" • "))
        }
        val receipts=listOfNotNull(d.optJSONObject("transferReceipt"),d.optJSONObject("relocateReceipt"))
        if(receipts.isNotEmpty()){
            val history=card(body,t("إيصالات النقل","Mobility receipts"),R.drawable.btt_art_governance)
            receipts.forEach{mobilityReceipt(history,it)}
        }
    }
    private fun kingdomMobilityBoard(){
        val k=kingdoms?:run{button(body,t("تحميل الممالك","Load kingdoms")){refresh()};return}
        val current=k.getString("realm")
        val head=card(body,t("سجل الممالك","Kingdom register"),R.drawable.btt_art_governance)
        line(head,t("مملكتك","Your kingdom")+" • "+current.substringAfterLast("-")+" • "+t("القلعة","Castle")+" "+k.getInt("castle"),true)
        line(head,when(k.getString("freeStatus")){
            "AVAILABLE"->t("حق النقل المجاني متاح الآن","Free transfer is available now")
            "USED"->t("استُخدم حق النقل المجاني","Free transfer used")
            "EXPIRED"->t("انتهى حق النقل المجاني عند تجاوز مستوى 5","Free transfer expired after level 5")
            else->t("يتاح النقل المجاني حتى مستوى القلعة 5","Free transfer is available through level 5")
        })
        val blocked=blockers(k,"transferBlockers");blocked.forEach{line(head,moveLabel(it))}
        if(k.optString("freeStatus")=="AVAILABLE"&&k.optInt("castle")==5)line(head,t("عند اكتمال ترقية القلعة إلى المستوى 6 ينتهي هذا الحق.","This right expires when castle level 6 completes."),true)
        mobilityClearance(k)
        for(r in objects(k,"kingdoms")){
            val active=r.getString("id")==current
            val c=card(body,t("المملكة","Kingdom")+" "+r.getInt("number"),R.drawable.btt_art_governance,if(active)t("المملكة الحالية","Current kingdom")else "")
            line(c,t("تقدم المملكة","Kingdom level")+" "+r.getInt("level")+" • "+t("القبول التراكمي","Lifetime admissions")+" "+r.getInt("registered")+"/"+r.getInt("capacity"))
            val vacant=(r.getInt("capacity")-r.getInt("registered")).coerceAtLeast(0)
            line(c,if(vacant==0)t("اكتملت سعة القبول","Admission capacity reached")else t("أماكن استقبال متبقية","Remaining admissions")+" "+vacant)
            if(r.optString("origin")=="FOUNDING" && !r.isNull("openedAtMs")){
                val age=r.optLong("ageMs").coerceAtLeast(0L)
                val days=age/86_400_000L
                val hours=(age/3_600_000L)%24L
                line(c,t("عمر المملكة: $days يوم و $hours ساعة","Kingdom age: $days d $hours h"))
                line(c,t("تأسست في","Founded")+": "+OccasionPresentation.date(r.getLong("openedAtMs")))
            }
            if(!active)button(c,t("النقل المجاني","Free transfer"),blocked.isEmpty()&&r.optBoolean("available")){
                val a=JSONObject().put("type","TRANSFER_KINGDOM").put("destination",r.getString("id"))
                kingdomMoveQuote(a,t("نقل القلعة إلى مملكة أخرى","Transfer castle to another kingdom"))
            }
        }
        val local=card(body,t("النقل داخل المملكة","Relocate within kingdom"),R.drawable.btt_art_governance)
        val localBlocks=blockers(k,"relocateBlockers");localBlocks.forEach{line(local,moveLabel(it))}
        if(!k.isNull("relocateNextAtMs"))line(local,t("النقل التالي","Next relocation")+" • "+utc(k.getLong("relocateNextAtMs")))
        val candidates=objects(k.optJSONObject("clearance"),"suggestions").filter{KingdomMobilityPolicy.validCandidate(it.optInt("x",-1),it.optInt("y",-1),it.optInt("distance",-1))}
        if(candidates.isNotEmpty()){
            line(local,t("مواقع قريبة خالية عند آخر فحص","Nearby sites open at last check"),true)
            for(p in candidates){
                val x=p.getInt("x");val y=p.getInt("y")
                val r=row(local)
                button(r,coordinateText(x,y)){tab=6;locate(WorldPoint(x.toFloat(),y.toFloat()))}
                button(r,t("معاينة النقل","Preview move"),localBlocks.isEmpty()){
                    kingdomMoveQuote(JSONObject().put("type","RELOCATE_CITY").put("x",x).put("y",y),t("نقل القلعة","Relocate castle"))
                }
            }
        }
        button(local,t("اختيار موقع فارغ","Choose empty location"),localBlocks.isEmpty()){
            input(t("إحداثي X (0–999)","X (0–999)"),"500",true,true){x ->
                input(t("إحداثي Y (0–999)","Y (0–999)"),"500",true,true){y ->
                    if((x.toIntOrNull() ?: -1) !in 0..999 || (y.toIntOrNull() ?: -1) !in 0..999){status=t("الإحداثيات غير صالحة","Invalid coordinates");render()}
                    else kingdomMoveQuote(JSONObject().put("type","RELOCATE_CITY").put("x",x.toInt()).put("y",y.toInt()),t("نقل القلعة داخل المملكة","Relocate castle"))
                }
            }
        }
        line(body,t("النقل المدفوع غير متاح في هذه النسخة.","Paid transfer is not available in this build."))
    }
    private fun kingdomMoveQuote(a:JSONObject,title:String){
        val quotedAction=a.toString()
        val revision=profile?.revision?:return
        val quoteSlot=slot
        val quoteRealm=reportRealm()?:return
        run(t("جارٍ التحقق من الموقع…","Checking location…"),{g->
            val current=g.snapshot()
            if(!KingdomMobilityPolicy.sameQuote(revision,quoteRealm,quoteSlot,current?.revision,current?.state?.optJSONObject("home")?.optString("realm"),slot))throw StrategyApiError("ABORTED","REVISION_CONFLICT")
            g.preview(JSONObject(quotedAction))
        }){q->
            if(!KingdomMobilityPolicy.sameQuote(revision,quoteRealm,quoteSlot,q.getLong("revision"),reportRealm(),slot)){status=t("تغيرت الحالة. حدّث المجلس.","State changed. Refresh the chamber.");refresh();return@run}
            showAfterPreview()
            val move=q.getJSONObject("kingdomMove");val h=move.getJSONObject("home")
            var note=if(move.optBoolean("regionalArchive"))t("تنتقل المدينة وممتلكاتها؛ تحفظ أعمال المملكة السابقة في الأرشيف ولا تُنقل حقوقها إلى المملكة الجديدة. موضع القلعة تقديري حتى تأكيد السيرفر. هذا الحق يستخدم مرة واحدة.","City and possessions transfer; old regional records are archived, not carried into the new kingdom. Location is provisional until confirmed. This right can be used once.")else t("نقل مجاني داخل المملكة؛ المهلة التالية 24 ساعة.","Free relocation within this kingdom; next relocation after 24 hours.")
            move.optJSONObject("effects")?.let{e->
                val archived=blockers(e,"archived").map{mobilityArchiveName(it)}.distinct()
                if(archived.isNotEmpty())note+="\n"+t("الأرشيف","Archive")+": "+archived.joinToString(" • ")
            }
            confirm(title,note+"\n"+h.getInt("x")+","+h.getInt("y")){
                mutation(t("تم النقل.","Relocation confirmed.")){g->
                    val current=g.snapshot()
                    if(!KingdomMobilityPolicy.sameQuote(revision,quoteRealm,quoteSlot,current?.revision,current?.state?.optJSONObject("home")?.optString("realm"),slot))throw StrategyApiError("ABORTED","REVISION_CONFLICT")
                    g.executeAtRevision(JSONObject(quotedAction),revision)
                }
            }
        }
    }
    private fun courtAction(type:String,target:String?=null,value:String?=null){
        val term=royalCourt?.optJSONObject("term")?:return
        val a=JSONObject().put("type",type).put("weekId",term.getLong("weekId")).put("revision",term.getLong("revision")).put("target",target?:JSONObject.NULL).put("value",value?:JSONObject.NULL)
        mutation(t("تم تسجيل القرار الملكي.","Royal decision recorded.")){it.royalCourtAction(a)}
    }
    private fun maybeRoyalGreeting(){
        val c=royalCourt?:return
        val term=c.optJSONObject("term")?:return
        val id=c.optString("realm")+":"+term.optLong("weekId")+":"+slot
        if(!c.optBoolean("canAnnounce")||greetedTerm==id||busy||pending||!live)return
        greetedTerm=id
        confirm(t("دخول الملك","Royal arrival"),t("هل تريد إعلان دخولك إلى سكان مملكتك؟","Announce your arrival to your kingdom?")){courtAction("ARRIVAL")}
    }
    private fun royalCourtBoard(){
        val c=royalCourt?:return
        val term=c.optJSONObject("term")
        val panel=card(body,t("عرش المملكة","Royal throne"),R.drawable.btt_art_governance)
        if(term==null){line(panel,t("العرش شاغر حتى تتأهل راية تحالف من نتيجة القصر النهائية.","The throne is vacant until a qualifying alliance wins a final palace round."));pastRoyalTerms(c);return}
        line(panel,t("التحالف المتوج","Winning alliance")+" • "+term.getString("tag"),true)
        line(panel,t("نهاية العهد","Term ends")+" • "+utc(term.getLong("untilMs")))
        if(c.isNull("kingId"))line(panel,t("بانتظار اختيار قائد التحالف الفائز.","Awaiting nomination by the winning alliance leader."))
        else line(panel,t("ملك المملكة","King of the kingdom")+" • "+memberName(c.getString("kingId")),true)
        val candidates=objects(c,"candidates")
        if(c.optBoolean("canCrown"))for(m in candidates){
            val id=m.getString("id")
            button(panel,t("تتويج","Crown")+" • "+memberName(id)){confirm(t("مرسوم التتويج","Coronation"),memberName(id)){courtAction("CROWN",id)}}
        }
        if(c.optBoolean("isKing")){
            button(panel,t("إعلان دخول الملك","Announce royal arrival"),c.optBoolean("canAnnounce")){confirm(t("نداء الديوان","Royal announcement"),t("يظهر الإعلان في مجلس المملكة عند التحديث.","The notice appears in kingdom chambers on refresh.")){courtAction("ARRIVAL")}}
            val agenda=card(body,t("مراسيم المملكة","Royal decrees"),R.drawable.btt_art_governance)
            for((key,name) in listOf("HARVEST" to t("رعاية الحصاد","Harvest"),"ROADS" to t("تعمير الطرق","Road works"),"SCHOLARSHIP" to t("رعاية العلم","Scholarship"),"COOPERATION" to t("التعاون","Cooperation"))){
                button(agenda,name,c.optBoolean("canDecree")){confirm(name,t("مرسوم توجيهي علني؛ لا يخصم أملاك اللاعبين.","Public advisory decree; does not seize players' assets.")){courtAction("DECREE",value=key)}}
            }
        }
        val patronage=c.optJSONObject("patronage")
        if (patronage!=null) {
            val event=patronage.getJSONObject("window")
            val p=card(body,t("رعاية الملك للمناسبة العامة","Royal festival patronage"),R.drawable.btt_art_governance,OccasionPresentation.title(event.getString("template")),deadline=event.getLong("endAtMs"))
            line(p,t("موعد الافتتاح","Opens")+" • "+utc(event.getLong("startAtMs")))
            line(p,t("الراية الراعية","Sponsoring alliance")+" • "+patronage.getString("tag"))
            button(p,t("جدول المناسبات","Occasion calendar")){kingdomSection=4;occasionSection=0;refresh()}
        } else if (c.optBoolean("isKing")) {
            val options=objects(c,"patronageOptions")
            val p=card(body,t("رعاية مناسبة للمملكة","Sponsor a kingdom festival"),R.drawable.btt_art_governance)
            if (options.isEmpty()) line(p,t("لا توجد نافذة مستقبلية متاحة في هذا العهد.","No eligible future window in this reign."))
            for (option in options) {
                val event=option.getJSONObject("window")
                val title=OccasionPresentation.title(event.getString("template"))
                button(p,title+" • "+utc(event.getLong("startAtMs"))){
                    confirm(title,t("استبدال المناسبة المستقبلية فقط، بنفس وقتها ومكافآتها المحددة. رعاية واحدة لكل عهد ولا يمكن إلغاؤها بعد الاعتماد.","Replace the future festival only, at its existing time with fixed rewards. One irrevocable sponsorship per reign.")){courtAction("SPONSOR",value=option.getString("policy"))}
                }
            }
        }
        if(!c.isNull("agenda"))line(body,t("الأولوية الملكية","Royal agenda")+" • "+decreeTitle(c.getString("agenda")),true)
        val offices=c.optJSONObject("offices")?:JSONObject()
        for((office,name) in listOf("CHANCELLOR" to t("المستشار","Chancellor"),"TREASURER" to t("أمين الخزينة","Treasurer"),"STEWARD" to t("ناظر الديوان","Steward"))){
            val card=card(body,name,R.drawable.btt_art_governance)
            line(card,if(offices.has(office))memberName(offices.getString(office))else t("شاغر","Vacant"))
            if(c.optBoolean("isKing")){
                if(offices.has(office))button(card,t("إعفاء","Release")){confirm(name,t("إخلاء المنصب","Vacate office")){courtAction("CLEAR_OFFICE",value=office)}}
                for(m in candidates.filter{it.getString("id")!=c.getString("kingId")}){
                    val id=m.getString("id")
                    if(offices.keys().asSequence().none{offices.optString(it)==id})button(card,t("تعيين","Appoint")+" • "+memberName(id)){confirm(name,memberName(id)){courtAction("APPOINT",id,office)}}
                }
            }
        }
        val journal=card(body,t("سجل الديوان","Court journal"),R.drawable.btt_art_governance)
        for(n in objects(c,"history").asReversed())line(journal,when(n.getString("type")){"CROWN"->t("تتويج","Coronation");"ARRIVAL"->t("إعلان الدخول","Arrival");"DECREE"->t("مرسوم","Decree");"SPONSOR"->t("رعاية مناسبة","Festival patronage");"APPOINT"->t("تعيين","Appointment");else->t("إخلاء منصب","Office vacated")}+" • "+utc(n.getLong("atMs")))
        pastRoyalTerms(c)
    }
    private fun pastRoyalTerms(c:JSONObject){
        val terms=objects(c,"pastTerms").takeLast(3).reversed()
        if (terms.isEmpty()) return
        val journal=card(body,t("سجل العهود السابقة","Past reigns"),R.drawable.btt_art_governance)
        for (term in terms) {
            line(journal,term.getString("tag")+" • "+utc(term.getLong("untilMs")),true)
            if (!term.isNull("lastAppointedKingId")) line(journal,t("آخر ملك تم تعيينه","Last appointed king")+" • "+memberName(term.getString("lastAppointedKingId")))
            line(journal,t("قرارات العهد","Recorded decisions")+" • "+term.optLong("decisions"))
            term.optJSONObject("patronage")?.optJSONObject("window")?.let { event -> line(journal,OccasionPresentation.title(event.getString("template"))) }
        }
    }
    private fun decreeTitle(key:String)=when(key){"HARVEST"->t("رعاية الحصاد","Harvest");"ROADS"->t("تعمير الطرق","Road works");"SCHOLARSHIP"->t("رعاية العلم","Scholarship");else->t("التعاون","Cooperation")}
    private fun occasionBoard(){
        val data=royalEvents?:run{button(body,t("تحميل الجدول","Load calendar")){refresh()};return}
        val active=data.optJSONObject("active")
        val head=card(body,t("المناسبات الملكية","Royal occasions"),R.drawable.btt_art_governance,t("استحقاقاتك","Your entitlements")+" "+data.optLong("available"))
        line(head,t("تقدم حقيقي من السيرفر؛ الاستحقاقات لا تنتهي.","Server-verified progress; earned rewards never expire."))
        val honors=data.optJSONObject("honors")?:JSONObject()
        line(head,t("مراحل مكتسبة","Earned stages")+" "+honors.optLong("stages")+" • "+t("أنواع مكتملة","Completed types")+" "+honors.optInt("breadth")+"/6")
        val nav=row(body)
        for((i,name) in listOf(t("الجدول","Calendar"),t("تقدمي","Progress"),t("المكافآت","Rewards"),t("السجل","History")).withIndex())button(nav,name,selected=occasionSection==i){occasionSection=i;render()}
        when(occasionSection){
            0->{
                val rev=data.optInt("calendarRevision",0)
                val coverage=data.optLong("calendarCoverageUntilMs",0)
                if(data.optString("calendarOrigin")=="FOUNDING")line(head,t("دورة المناسبات تبدأ من تأسيس مملكتك.","Festival cycle begins at your kingdom’s founding."))
                if(rev>0 && coverage>0L)line(head,t("جدول المملكة المعتمد حتى","Kingdom schedule published through")+" "+OccasionPresentation.date(coverage))
                if(objects(data,"windows").none{it.optString("status")=="OPEN"})line(head,t("لا توجد مناسبة مفتوحة الآن.","No occasion is open now."))
                for(w in objects(data,"windows")){
                    val id=w.getString("id");val template=w.getString("template");val open=w.getString("status")=="OPEN"
                    val c=card(body,OccasionPresentation.title(template),OccasionPresentation.art(template),OccasionPresentation.date(w.getLong("startAtMs"))+" — "+OccasionPresentation.date(w.getLong("endAtMs")),if(open)w.getLong("endAtMs")else w.getLong("startAtMs"))
                    line(c,t("القلعة","Castle")+" "+w.optInt("castle")+" • "+t("المملكة","Realm")+" "+w.optInt("realm"))
                    val sponsored=data.optJSONObject("patronage")?.optJSONObject("window")
                    if (sponsored!=null && sponsored.optString("template")==template && sponsored.optLong("startAtMs")==w.optLong("startAtMs")) line(c,t("برعاية عرش المملكة","Sponsored by the royal throne"),true)
                    for((i,st) in objects(w,"stages").withIndex()){
                        line(c,t("المرحلة","Stage")+" "+(i+1),true)
                        val req=st.getJSONObject("requires");for(k in req.keys())line(c,counterName(k)+" "+req.optLong(k))
                        gift(c,st.getJSONObject("reward"))
                    }
                    val selected=active?.optString("id")==id
                    button(c,if(selected)t("عرض تقدمي","My progress")else t("معاينة التسجيل المجاني","Preview free enrollment"),selected||w.optBoolean("canEnroll")){
                        if(selected){occasionSection=1;render()}else quote(forceAction("ENROLL_OCCASION","eventId" to id),OccasionPresentation.title(template))
                    }
                }
            }
            1->{
                if(active==null)line(head,t("لم تسجل بعد.","Not enrolled yet."))
                else{
                    val template=active.getString("template")
                    val c=card(body,OccasionPresentation.title(template),OccasionPresentation.art(template),if(active.getString("status")=="OPEN")t("جارية","Active")else t("منتهية","Closed"))
                    meter(c,active.optLong("achieved"),3)
                    val progress=active.getJSONObject("progress")
                    for(st in objects(active,"stages")){
                        val b=card(body,t("المرحلة","Stage")+" "+st.optInt("tier"),OccasionPresentation.art(template),if(st.optBoolean("achieved"))t("مكتسبة","Earned")else t("الشروط","Requirements"))
                        val req=st.getJSONObject("requires")
                        for(k in req.keys()){line(b,counterName(k)+" "+progress.optLong(k)+"/"+req.optLong(k));meter(b,progress.optLong(k),req.optLong(k))}
                        gift(b,st.getJSONObject("reward"))
                    }
                    line(c,t("تم ترحيل","Reported")+" "+data.optInt("recorded",0)+"/"+active.optInt("achieved"))
                    button(c,t("ترحيل تقدمي إلى سجل المملكة","Report my progress to realm"),data.optInt("recorded",-1)<active.optInt("achieved")){quote(forceAction("REPORT_OCCASION","eventId" to active.getString("id")),t("ترحيل التقدم","Report progress"))}
                }
            }
            2->{
                if(objects(data,"rewards").none{it.optLong("earned")>0})line(head,t("لا توجد استحقاقات بعد.","No entitlements yet."))
                for(r in objects(data,"rewards").filter{it.optLong("earned")>0}){
                val template=r.getString("template");val tier=r.getInt("tier")
                val c=card(body,OccasionPresentation.title(template)+" • "+tier,OccasionPresentation.art(template),t("متاحة","Available")+" "+r.optLong("available"))
                gift(c,r.getJSONObject("reward"))
                button(c,t("استلام واحدة","Claim one"),r.optLong("available")>0){quote(forceAction("CLAIM_OCCASION","template" to template,"tier" to tier,"claimNumber" to r.getLong("claimNumber")),OccasionPresentation.title(template))}
            }
            }
            else->{
                if(objects(data,"history").isEmpty())line(head,t("لا يوجد سجل سابق.","No previous enrollment."))
                for(h in objects(data,"history").reversed()){
                val template=h.getString("template");val c=card(body,OccasionPresentation.title(template),OccasionPresentation.art(template),OccasionPresentation.date(h.getLong("startAtMs")))
                meter(c,h.optLong("achieved"),3)
            }
        }
        }
        for (f in objects(data,"forecasts")) {
            val id=f.optString("id")
            val template=id.substringBefore("-")
            val status=when (f.optString("status")) {
                "FINALIZED"->t("النتيجة المثبتة","Finalized result")
                "AWAITING_FINALIZATION"->t("بانتظار اعتماد السيرفر","Awaiting finalization")
                else->t("التوقع حتى الإغلاق من الأعمال المقبولة","Cutoff forecast from accepted work")
            }
            val c=card(body,OccasionPresentation.title(template),R.drawable.btt_art_governance,status)
            line(c,t("المدن المسجلة في سجل المواعيد","Cities tracked at cutoff")+" • "+f.optLong("participants"))
            for (m in objects(f,"milestones")) {
                line(c,t("المرحلة","Stage")+" "+m.optInt("tier")+" • "+m.optLong("count")+"/"+m.optLong("target"))
                meter(c,m.optLong("count"),m.optLong("target"))
            }
        }
        if (occasionSection==3) for (f in objects(data,"finalHistory").takeLast(5).reversed()) {
            val w=f.getJSONObject("window")
            val c=card(body,OccasionPresentation.title(w.getString("template")),R.drawable.btt_art_governance,utc(f.getLong("closedAtMs")))
            val tiers=f.getJSONArray("tiers")
            line(c,t("المدن المسجلة","Tracked cities")+" • "+f.optLong("participants"))
            for (i in 0..2) line(c,t("المرحلة","Stage")+" "+(i+1)+" • "+tiers.optLong(i))
        }
        for(a in objects(data,"aggregate")){
            val template=a.getJSONObject("window").getString("template")
            val c=card(body,OccasionPresentation.title(template),R.drawable.btt_art_governance,t("المدن المشاركة","Participating cities")+" "+a.optLong("participants"))
            for(m in objects(a,"milestones")){line(c,t("المساهمة الجماعية • المرحلة","Community milestone • stage")+" "+m.optInt("tier")+"  "+m.optLong("count")+"/"+m.optLong("target"));meter(c,m.optLong("count"),m.optLong("target"))}
            line(c,t("سجل التقارير اليدوية؛ نتيجة المواعيد المعتمدة معروضة بشكل مستقل.","Manual reporting register; the automated cutoff result is shown separately."))
        }
        if(!BuildConfig.BTT_LIVE_SERVER)button(body,t("تحديث الجدول والتقدم","Refresh calendar and progress")){refresh()}
    }
    private fun openProvince(id:Int){
        if(id !in 0..15)return
        provinceRegion=id;tab=7;kingdomSection=3;provinceWorkIndex=0;seatAwardWeek=null;refresh()
    }
    private fun seatReason(code:String)=when(code){
        "SEAT_FUND_SPONSOR_CASTLE_REQUIRED" -> t("يتطلب رعاية الصندوق قلعة مستوى 8","Fund sponsorship requires castle level 8")
        "SEAT_FUND_STEWARD_REQUIRED" -> t("تقتصر الرعاية على قائد التحالف صاحب الرئاسة الحالية","Only the current steward alliance leader may sponsor")
        "SEAT_FUND_EXISTS" -> t("يوجد صندوق لهذا الأسبوع بالفعل","This week's fund already exists")
        "SEAT_FUND_NOT_OPEN" -> t("لم يمول صندوق بعد","No funded program yet")
        "SEAT_FUND_RESIDENT_REQUIRED" -> t("تتطلب المنحة قلعة مستوى 3 في الإقليم","Grant requires a level 3 castle in the province")
        "SEAT_FUND_ALREADY_RECEIVED" -> t("استلمت حصتك بالفعل","You already received your share")
        "SEAT_FUND_EMPTY" -> t("وُزعت جميع الحصص","All shares distributed")
        "SEAT_FUND_SPONSOR_REQUIRED" -> t("الاسترداد لصاحب الإيداع فقط","Only the sponsor can reclaim the reserve")
        "SEAT_FUND_TERM_ACTIVE" -> t("يُسترد المتبقي بعد انتهاء العهد","Unused reserve can be reclaimed after the term")
        "SEAT_FUND_TERM_CHANGED" -> t("انتهت نافذة العمل؛ حدّث المجلس","The term changed; refresh the council")
        "SEAT_FUND_CLOSED" -> t("أغلق الصندوق","Fund closed")
        "SEAT_CASTLE_REQUIRED" -> t("يتطلب قلعة مستوى 8","Castle level 8 required")
        "SEAT_ALLIANCE_REQUIRED" -> t("يتطلب عضوية تحالف","Alliance membership required")
        "SEAT_LAND_REQUIRED" -> t("يتطلب راية تحالف وثلاث قطع مملوكة في الإقليم","Alliance banner and three owned parcels in this province required")
        "SEAT_PARTICIPATION_PINNED" -> t("مشاركتك لهذا الأسبوع مرتبطة بالإقليم والتحالف الأصليين","Your weekly entry is pinned to the original province and alliance")
        "SEAT_WEEKLY_LIMIT" -> t("اكتملت مساهمات الأسبوع","Weekly contribution limit reached")
        "SEAT_DAILY_LIMIT" -> t("اكتملت مساهمات اليوم","Daily contribution limit reached")
        "SEAT_CAPACITY" -> t("بلغ المجلس سعة المشاركين","Participant limit reached")
        "SEAT_WEEK_CHANGED" -> t("تغير الأسبوع؛ حدّث المجلس","Week changed; refresh the council")
        "SEAT_AWARD_WINDOW" -> t("تُستلم المكافأة بعد إغلاق الأسبوع","Award available after the week closes")
        "SEAT_AWARD_NOT_EARNED" -> t("لم تتحقق شروط الاستحقاق لهذا الأسبوع","Award requirements not met for this week")
        "SEAT_AWARD_CLAIMED" -> t("تم استلام الاستحقاق سابقًا","Award already claimed")
        "SEAT_MEMBERSHIP_CHANGED" -> t("تغيرت عضويتك الأصلية في التحالف","Original alliance membership changed")
        "INSUFFICIENT_RESOURCES" -> t("الموارد غير كافية","Insufficient resources")
        "BALANCE_LIMIT" -> t("الرصيد لا يتسع لهذه الموارد","The balance cannot hold these resources")
        else -> t("تعذر اعتماد طلب المجلس؛ حدّث اللوحة","Council request unavailable; refresh the board")
    }
    private fun regionalSeatBoard(p:JSONObject){
        val d=p.optJSONObject("regionalSeat") ?: run{button(body,t("تحميل مجلس الإقليم","Load regional seat")){refresh()};return}
        val region=d.getInt("region");val week=d.getLong("week")
        val steward=d.optJSONObject("steward")
        val head=card(body,t("رئاسة الإقليم","Regional stewardship"),R.drawable.btt_art_governance,ProvincePresentation.region(region),deadline=d.getLong("endsAtMs"))
        line(head,if(steward==null)t("المقعد شاغر","Seat vacant") else t("التحالف صاحب الرئاسة","Steward alliance")+" • "+steward.getString("tag"),true)
        line(head,t("الجولة الأسبوعية","Weekly round")+" • "+week)
        line(head,t("المساهمات المعتمدة فقط؛ يلزم عضوان وست مساهمات لتأهل التحالف.","Only accepted contributions count; two members and six contributions qualify an alliance."))
        if(!d.isNull("pinnedRegion") && d.getInt("pinnedRegion")!=region){
            val target=d.getInt("pinnedRegion")
            button(head,t("إقليمي المشارك","My registered province")+" • "+ProvincePresentation.region(target)){openProvince(target)}
        }
        val q=d.getJSONObject("support")
        val work=card(body,t("دعم مجلس الإقليم","Support regional seat"),R.drawable.btt_art_treasury,
            t("مساهماتك هذا الأسبوع","Your weekly contributions")+" "+q.getInt("units")+"/12")
        meter(work,q.getLong("units"),12)
        line(work,t("اليوم","Today")+" "+q.getInt("today")+"/3")
        line(work,amounts(q.getJSONObject("cost")))
        blockers(q,"blockers").forEach{line(work,seatReason(it))}
        button(work,t("معاينة المساهمة","Preview contribution"),q.getBoolean("eligible")){
            quote(forceAction("SUPPORT_REGIONAL_SEAT","region" to region,"week" to week,"seatRevision" to d.getLong("revision")),t("دعم الإقليم","Support province"))
        }
        val ranking=card(body,t("ترتيب التحالفات","Alliance standings"),R.drawable.btt_art_governance,t("التحالفات المشاركة","Participating alliances")+" "+d.getInt("teamCount"))
        val ranked=objects(d,"ranking")
        if(ranked.isEmpty())line(ranking,t("لم تسجل مساهمات بعد","No contributions yet"))
        for((i,r) in ranked.withIndex()){
            line(ranking,(i+1).toString()+". "+r.getString("tag")+" • "+r.getInt("units")+" • "+t("الأعضاء","Members")+" "+r.getInt("members")+
                (if(r.getBoolean("qualified")) " • "+t("مؤهل","Qualified") else " • "+t("غير مؤهل","Not qualified")))
        }
        d.optJSONObject("mine")?.let{r->line(ranking,t("تحالفك","Your alliance")+" • "+r.getString("tag")+" • "+r.getInt("units"),true)}
        d.optJSONObject("fund")?.let{fund->
            val c=card(body,t("صندوق إعمار الإقليم","Regional civic fund"),R.drawable.btt_art_treasury,
                t("الحصص الموزعة","Distributed grants")+" "+fund.getInt("distributed")+"/"+fund.getInt("slots"),deadline=fund.getLong("endsAtMs"))
            line(c,t("تمويل اختياري من موارد قائد التحالف الحاكم؛ يستفيد منه السكان دون اشتراط عضوية تحالف.","Voluntary funding from the steward leader's resources; available to residents regardless of alliance."))
            val open=fund.getJSONObject("open")
            val claim=fund.getJSONObject("claim")
            if(fund.isNull("tag")){
                line(c,amounts(open.getJSONObject("cost")))
                blockers(open,"blockers").forEach{line(c,seatReason(it))}
                button(c,t("معاينة تمويل الصندوق","Preview fund sponsorship"),open.getBoolean("eligible")){
                    quote(forceAction("OPEN_SEAT_FUND","region" to region,"week" to fund.getLong("week"),"seatRevision" to fund.getLong("revision")),t("تمويل الصندوق","Sponsor fund"))
                }
            }else{
                line(c,t("التحالف الممول","Sponsoring alliance")+" • "+fund.getString("tag"))
                meter(c,fund.getLong("distributed"),fund.getLong("slots"))
                line(c,amounts(claim.getJSONObject("reward")))
                blockers(claim,"blockers").forEach{line(c,seatReason(it))}
                button(c,t("معاينة استلام الحصة","Preview resident grant"),claim.getBoolean("eligible")){
                    quote(forceAction("CLAIM_SEAT_FUND","region" to region,"week" to fund.getLong("week"),"seatRevision" to fund.getLong("revision")),t("استلام حصة الإعمار","Claim civic grant"))
                }
            }
        }
        val award=d.getJSONObject("award")
        val archive=card(body,t("استحقاق المجلس","Council award"),R.drawable.btt_art_treasury,t("الأسبوع","Week")+" "+award.getLong("week"))
        award.optJSONObject("winner")?.let{line(archive,t("التحالف الفائز","Winning alliance")+" • "+it.getString("tag"))}
        line(archive,amounts(award.getJSONObject("reward")))
        line(archive,t("أوسمة الرئاسة الدائمة","Permanent seat honors")+" "+d.getInt("honors")+"/24")
        blockers(award,"blockers").forEach{line(archive,seatReason(it))}
        button(archive,t("معاينة الاستلام","Preview award"),award.getBoolean("eligible")){
            quote(forceAction("CLAIM_REGIONAL_SEAT","region" to region,"week" to award.getLong("week"),"seatRevision" to award.getLong("revision")),t("استلام الاستحقاق","Claim award"))
        }
        if(!d.isNull("awardRegion") && d.getInt("awardRegion")!=region){
            val target=d.getInt("awardRegion")
            button(archive,t("إقليم استحقاقي","My award province")+" • "+ProvincePresentation.region(target)){
                provinceRegion=target;seatAwardWeek=award.getLong("week");refresh()
            }
        }
        val nav=row(archive)
        button(nav,t("السابق","Previous"),award.getLong("week")>1L){seatAwardWeek=award.getLong("week")-1L;refresh()}
        button(nav,t("التالي","Next"),award.getLong("week")<week-1L){seatAwardWeek=award.getLong("week")+1L;refresh()}
        d.optJSONObject("archiveFund")?.let{fund->
            if(!fund.isNull("tag")){
                val close=fund.getJSONObject("close")
                line(archive,t("الصندوق المؤرشف","Archived fund")+" • "+fund.getString("tag")+" • "+fund.getInt("distributed")+"/"+fund.getInt("slots"))
                if(close.getBoolean("eligible")){
                    line(archive,t("المتبقي القابل للاسترداد","Refundable reserve")+" • "+amounts(close.getJSONObject("refund")))
                    button(archive,t("معاينة إغلاق الصندوق","Preview closing fund")){
                        quote(forceAction("CLOSE_SEAT_FUND","region" to region,"week" to fund.getLong("week"),"seatRevision" to fund.getLong("revision")),t("إغلاق واسترداد المتبقي","Close and reclaim reserve"))
                    }
                }
            }
        }
        button(archive,t("آخر أسبوع مغلق","Latest closed week")){seatAwardWeek=null;refresh()}
        button(archive,t("عرض أسبوع محدد","Open a specific week")){
            input(t("رقم الأسبوع","Week number"),award.getLong("week").toString(),number=true){v->
                val n=v.toLongOrNull()
                if(n!=null && n in 1L until week){seatAwardWeek=n;refresh()} else {status=t("اختر أسبوعًا مغلقًا صالحًا.","Choose a valid closed week.");render()}
            }
        }
        if(!BuildConfig.BTT_LIVE_SERVER)button(body,t("تحديث المجلس","Refresh regional seat")){refresh()}
    }
    private fun provinceBoard(){
        val p=province ?: run{button(body,t("تحميل الأقاليم","Load provinces")){refresh()};return}
        val region=p.getInt("region");val bounds=p.getJSONObject("bounds")
        val head=card(body,ProvincePresentation.region(region),R.drawable.btt_art_world,
            coordinateText(bounds.getInt("minX"),bounds.getInt("minY"))+" – "+coordinateText(bounds.getInt("maxX"),bounds.getInt("maxY")))
        if(!provinceSeatMode)line(head,t("مشاريع مشتركة؛ لكل لاعب مساهمة واحدة في المرحلة على مستوى العالم.","Shared works; one contribution per player per stage across the world."))
        val tools=row(head)
        button(tools,t("الأقاليم","Provinces")){
            chooseArmy(t("اختر إقليمًا","Choose province"),(0..15).map{ProvincePresentation.region(it)}){openProvince(it)}
        }
        button(tools,t("إقليم قلعتي","Home province"),!p.isNull("home")){openProvince(p.getInt("home"))}
        button(tools,t("عرض الخريطة","View map"),!p.isNull("home")){
            val x=(bounds.getInt("minX")+bounds.getInt("maxX"))/2
            val y=(bounds.getInt("minY")+bounds.getInt("maxY"))/2
            tab=6;goSector(x/32,y/32,WorldCameraPose(x.toFloat(),y.toFloat(),1f))
        }
        if(p.isNull("home"))button(head,t("انضم إلى العالم أولًا","Join world first")){tab=6;refresh()}
        val modes=row(body)
        button(modes,t("مشاريع الإقليم","Regional works"),selected=!provinceSeatMode){provinceSeatMode=false;seatAwardWeek=null;render()}
        button(modes,t("مجلس الإقليم","Regional seat"),selected=provinceSeatMode){provinceSeatMode=true;refresh()}
        if(provinceSeatMode){regionalSeatBoard(p);return}
        val works=objects(p,"works")
        if(works.isEmpty())return
        val index=provinceWorkIndex.coerceIn(works.indices)
        for(group in works.chunked(2)){
            val nav=row(body)
            for(w in group){val i=works.indexOf(w);button(nav,ProvincePresentation.work(w.getString("id")),selected=index==i){provinceWorkIndex=i;provinceShowPersonal=false;render()}}
        }
        val personal=objects(p,"participations")
        button(body,t("مساهماتي في جميع الأقاليم","My contributions across provinces")+" • "+personal.size,selected=provinceShowPersonal){provinceShowPersonal=!provinceShowPersonal;render()}
        if(provinceShowPersonal){
            if(personal.isEmpty())line(body,t("لم تسجل مساهمات بعد.","No contributions yet."))
            for(e in personal){
                val id=e.getString("work");val c=card(body,ProvincePresentation.work(id)+" • "+e.getInt("tier"),ProvincePresentation.art(id),ProvincePresentation.region(e.getInt("region")))
                line(c,if(e.isNull("claimedAtMs"))t("بانتظار الاستحقاق أو الاستلام","Pending completion or claim") else t("مستلمة","Claimed"))
                button(c,t("فتح الإقليم والمرحلة","Open province and stage")){
                    provinceRegion=e.getInt("region");provinceWorkIndex=works.indexOfFirst{it.getString("id")==id}.coerceAtLeast(0);provinceShowPersonal=false;refresh()
                }
            };return
        }
        val w=works[index];val work=w.getString("id")
        val intro=card(body,ProvincePresentation.work(work),ProvincePresentation.art(work),ProvincePresentation.property(w.getString("property")))
        line(intro,t("كل استحقاق مستلم يضيف 1% دائمًا، بحد أقصى 4% لهذا المسار.","Each claimed stage adds 1% permanently, up to 4% for this track."))
        for(st in objects(w,"stages")){
            val phase=st.getString("phase");val tier=st.getInt("tier");val end=st.getLong("readyAtMs")
            val c=card(body,t("المرحلة","Stage")+" $tier",ProvincePresentation.art(work),ProvincePresentation.phase(phase),if(phase=="BUILDING")end else null)
            val count=st.getLong("fundedOrders");val target=st.getLong("target")
            line(c,t("المساهمات","Contributions")+" $count/$target");meter(c,count,target)
            line(c,buildingName("CASTLE")+" "+st.getInt("castle")+" • "+t("المملكة","Realm")+" "+st.getInt("realm"))
            val progress=st.getLong("activityProgress");val required=st.getLong("activity")
            line(c,ProvincePresentation.activity(w.getString("counter"))+" "+minOf(progress,required)+"/"+required);meter(c,progress,required)
            line(c,t("مؤونة المساهمة","Contribution supplies")+" "+amounts(st.getJSONObject("cost")))
            line(c,t("مدة الإنشاء بعد اكتمال المساهمات","Construction after contributions fill")+" "+duration(st.getLong("durationMs")))
            gift(c,st.getJSONObject("reward"))
            val own=st.optJSONObject("own")
            if(own!=null){
                if(own.getInt("region")!=region){line(c,t("مساهمتك في إقليم آخر","Your contribution is in another province")+" • "+ProvincePresentation.region(own.getInt("region")));button(c,t("فتح إقليمي","Open my province")){provinceRegion=own.getInt("region");refresh()}}
                else if(!own.isNull("claimedAtMs"))line(c,t("المكافأة مستلمة والخاصية مفعلة.","Reward claimed; property active."))
                else button(c,t("استلام الاستحقاق","Claim entitlement"),st.getBoolean("canClaim")){quoteProvince(p,work,tier,"CLAIM")}
            } else {
                val b=st.getJSONArray("blockers")
                for(i in 0 until b.length())line(c,ProvincePresentation.blocker(b.getString(i)))
                button(c,t("معاينة المساهمة","Preview contribution"),st.getBoolean("canPledge")){quoteProvince(p,work,tier,"PLEDGE")}
            }
            if(phase=="BUILDING")if(!BuildConfig.BTT_LIVE_SERVER)button(c,t("تحديث حالة الإنشاء","Refresh construction")){refresh()}
        }
    }
    private fun quoteProvince(p:JSONObject,work:String,tier:Int,type:String){
        val command=JSONObject().put("type",type).put("region",p.getInt("region")).put("work",work).put("tier",tier)
        val revision=p.getLong("playerRevision");val provinceRevision=p.getLong("revision")
        run(t("جارٍ حساب العملية…","Calculating work…"),{it.previewProvince(command,revision,provinceRevision)}){q->
            showAfterPreview()
            val body=amounts(q.getJSONObject("balanceDelta"))
            val items=q.optJSONObject("itemDelta")
            val details=if(items!=null)items.keys().asSequence().joinToString("\n"){itemName(it)+" "+items.getLong(it)} else ""
            val note=if(type=="PLEDGE")t("مساهمة نهائية من موارد اللعبة. يبدأ الإنشاء بعد اكتمال العدد المشترك ولا موعد لانتهاء الاستحقاق.","Final virtual contribution. Construction starts when the shared target is filled; earned entitlement does not expire.") else t("تُمنح المكافأة والخاصية مرة واحدة فقط.","Receive the reward and permanent property once.")
            confirm(ProvincePresentation.work(work)+" • "+tier,body+"\n"+details+"\n"+note){
                mutation(t("تم اعتماد العمل الإقليمي.","Regional work accepted.")){it.provinceAction(command,revision,provinceRevision)}
            }
        }
    }
    private fun palaceRecoveryText(plan:JSONObject):String {
        val phase=when(plan.optString("phase")){
            "FORECAST"->t("توقع عند انتهاء الجولة","Forecast at round cutoff")
            "CONFIRMED"->t("معتمد عند العودة","Confirmed for return")
            else->t("كشف العودة","Return statement")
        }
        return phase+" • "+t("جاهزون","Ready")+" "+plan.optLong("ready")+" / "+t("للعلاج","For treatment")+" "+plan.optLong("wounded")+
            "\n"+t("مدة البقاء المحتسبة","Counted time at site")+" • "+duration(plan.optLong("presenceMs"))+
            "\n"+t("موعد تسوية القوات","Troop settlement time")+" • "+utc(plan.optLong("returnAtMs"))
    }
    private fun palaceRecoveryCard(parent:LinearLayout,plan:JSONObject,details:Boolean) {
        line(parent,palaceRecoveryText(plan),true)
        if(plan.optLong("total")>0)meter(parent,plan.optLong("wounded"),plan.optLong("total"))
        if(details&&plan.optLong("wounded")>0){
            val tiers=treatmentLines(plan.optJSONObject("woundedUnits"))
            if(tiers.isNotBlank())line(parent,tiers)
            val ready=treatmentLines(plan.optJSONObject("readyUnits"))
            if(ready.isNotBlank())line(parent,t("الوحدات الجاهزة","Ready units")+"\n"+ready)
        }
        if(details&&plan.optString("phase")!="FORECAST"&&plan.optLong("wounded")>0)
            button(parent,t("فتح دار الشفاء","Open hospital")){tab=4;workSection=3;armySection=0;refresh()}
    }
    private fun palaceSiegeReportCard(report:JSONObject,archive:Boolean=false) {
        val status=report.getString("status")
        val week=report.getLong("weekId")
        val subtitle=when(status){
            "WITHDRAWING"->t("استدعاء مؤكد • في طريق العودة","Recall confirmed • returning")
            "WITHDRAWN"->t("انسحب الفيلق • لا مكافأة","Corps withdrawn • no reward")
            "PENDING"->t("بانتظار حسم المنافسة","Awaiting final result")
            "RETURNING"->t("تستحقها بعد عودة الفيلق","Available after corps returns")
            "AVAILABLE"->t("مكافأة مستحقة","Reward available")
            "CLAIMED"->t("تم استلام المكافأة","Reward claimed")
            "NO_CONTEST"->t("لم يتأهل تحالفان","Fewer than two qualified alliances")
            "UNQUALIFIED"->t("لم يتأهل تحالفك المسجل","Your registered alliance did not qualify")
            else->t("لا توجد مشاركة مسجلة","No recorded participation")
        }
        val c=card(body,(if(archive)t("أرشيف مشاركتي","My occupation archive")else t("تقرير فيلقي","My corps report"))+" • "+week,R.drawable.btt_art_legion,subtitle)
        report.optJSONObject("entry")?.let { e ->
            line(c,t("التحالف المسجل","Registered alliance")+" "+e.getString("tag")+" • "+t("الفيلق","Corps")+" "+e.getInt("slot"))
            line(c,heroTitle(e.getInt("hero"))+" • "+t("الجنود","Troops")+" "+e.getLong("count"),true)
            e.optJSONObject("manifest")?.let{manifest->
                val units=manifest.keys().asSequence().associateWith{manifest.getLong(it)}
                val ranks=ArmyRanks.fromUnits(units)
                armyPreview(c)(ranks)
                for((key,n) in units.toSortedMap())line(c,soldierName(key.substringBefore(':'))+" T"+key.substringAfter(':')+" × "+n)
            } ?: line(c,t("تقرير قديم لا يحتوي على تفاصيل الدرجات.","Legacy report has no tier detail."))
            line(c,t("الهجوم المثبت","Locked attack")+" "+e.getLong("attack")+" • "+t("الدفاع","Defense")+" "+e.getLong("defense"))
            line(c,(if(e.has("recallAtMs")&&e.getLong("recallAtMs")<=e.getLong("arrivesAtMs"))t("الوصول الملغى","Cancelled arrival")else t("الوصول","Arrival"))+" "+utc(e.getLong("arrivesAtMs"))+" • "+t("العودة","Return")+" "+utc(e.getLong("returnAtMs")))
            if(e.has("recallAtMs"))line(c,t("وقت الاستدعاء","Recalled at")+" • "+utc(e.getLong("recallAtMs")))
            val outbound=objects(e,"outboundBoosts")
            val returning=objects(e,"returnBoosts")
            if(outbound.isNotEmpty()||returning.isNotEmpty()){
                line(c,t("تسريعات الذهاب / العودة","Outbound / return boosts")+" • "+outbound.size+" / "+returning.size)
                for((leg,steps) in listOf(t("الذهاب","Outbound") to outbound,t("العودة","Return") to returning)){
                    for(step in steps)line(c,leg+" • "+itemName(step.getString("item"))+" • "+utc(step.getLong("atMs")))
                }
            }
        }
        report.optJSONObject("participation")?.let{p->
            line(c,t("مدة وجود فيلقي بالموقع","My corps time at site")+" • "+duration(p.getLong("presenceMs")))
            if(!p.isNull("arrivedAtMs"))line(c,t("الوصول الفعلي","Actual arrival")+" • "+utc(p.getLong("arrivedAtMs")))
            if(!p.isNull("leftAtMs"))line(c,t("انتهاء المشاركة","Participation ended")+" • "+utc(p.getLong("leftAtMs")))
        }
        report.optJSONObject("recovery")?.let{plan->palaceRecoveryCard(c,plan,true)}
        report.optJSONObject("standing")?.let { r ->
            line(c,t("مدة سيطرة التحالف","Alliance control time")+" "+duration(r.getLong("controlMs"))+" • "+t("الفيالق الباقية بالموقع","Corps present at cutoff")+" "+r.getInt("arrived"))
        }
        report.optJSONObject("reward")?.let { reward ->
            line(c,if(report.optString("kind")=="WINNER")t("مكافأة التحالف المنتصر","Winning alliance reward")else t("مكافأة المشاركة المؤهلة","Qualified participation reward"),true)
            gift(c,reward)
            if(status=="CLAIMED")line(c,t("تاريخ الاستلام","Claimed at")+" "+utc(report.getLong("claimedAtMs")))
            button(c,if(status=="CLAIMED")t("مستلمة","Claimed")else t("استلام المكافأة","Claim reward"),status=="AVAILABLE"){
                quote(forceAction("CLAIM_PALACE_SIEGE_PRIZE","weekId" to week),t("مكافأة احتلال القصر","Palace occupation reward"))
            }
        }
    }
    private fun palaceSiegeBoard(s:JSONObject) {
        val phase=s.getString("phase")
        val title=when(phase){"OPEN"->t("المنافسة مفتوحة","Occupation open");"LOCKED"->t("المملكة 10 مطلوبة","Requires realm 10");"SCHEDULED"->t("بانتظار الموعد","Scheduled");else->t("انتهت المنافسة","Occupation closed")}
        val c=card(body,t("احتلال القصر الملكي","Royal palace occupation"),R.drawable.btt_art_palace,title)
        line(c,utc(s.getLong("startAtMs"))+" – "+utc(s.getLong("endAtMs")))
        val target=s.getJSONObject("target");val x=target.getInt("x");val y=target.getInt("y")
        button(c,t("موقع المنافسة","Occupation location")+" • "+coordinateText(x,y),profile?.state?.optJSONObject("home")!=null){
            tab=6;goSector(x/32,y/32,WorldCameraPose(x.toFloat(),y.toFloat(),1.65f))
        }
        val rules=s.getJSONObject("rules")
        line(c,t("يتولى الحكم صاحب أطول مدة سيطرة بين التحالفات المؤهلة عند إغلاق الجولة، بشرط تأهل تحالفين على الأقل.","The longest control among qualified alliances at cutoff earns the throne if at least two qualify."))
        line(c,t("القلعة","Castle")+" "+rules.getInt("castle")+" • "+t("أقل جنود","Minimum troops")+" "+rules.getInt("minUnits")+" • "+t("الفيالق المطلوبة لكل تحالف","Corps per alliance")+" "+rules.getInt("minMembers")+"–"+rules.getInt("teamLimit"))
        rules.optJSONObject("recovery")?.let{
            line(c,t("المشاركات الجديدة: علاج 1% لكل 15 دقيقة في الموقع، حتى 12%. لا تُفقد أي وحدة نهائيًا؛ يُحفظ نظام الجولات الأقدم.","New rounds: 1% treatment per 15 minutes at the site, up to 12%. No permanent unit loss; older rounds keep their rules."))
        }
        val board=s.getJSONObject("board")
        line(c,t("المسيطر الحالي","Current holder")+" • "+if(board.isNull("holder"))t("لا أحد","None")else board.getString("holder"),true)
        if(phase=="CLOSED")line(c,if(board.isNull("winner"))t("لا نتيجة عسكرية مؤهلة؛ يبقى معيار الإنجازات.","No qualified military result; achievement rules apply.")else t("التحالف الفائز","Winning alliance")+" • "+board.getString("winner"),true)
        val attendance=objects(s,"attendance").associateBy{it.getString("tag")}
        for((i,r) in objects(board,"ranking").withIndex()){
            val total=(s.getLong("endAtMs")-s.getLong("startAtMs")).coerceAtLeast(1L)
            line(c,"#"+(i+1)+" • "+r.getString("tag")+" • "+t("السيطرة","Control")+" "+duration(r.getLong("controlMs")),true)
            meter(c,r.getLong("controlMs"),total)
            line(c,t("في الموقع / المسجلون","Present / registered")+" "+r.getInt("arrived")+"/"+r.getInt("joined")+" • "+t("الهجوم","Attack")+" "+r.getLong("attack")+" • "+t("الدفاع","Defense")+" "+r.getLong("defense"))
            attendance[r.getString("tag")]?.let{a->
                line(c,t("في الطريق","En route")+" "+a.getInt("enRoute")+" • "+t("انسحب","Withdrawn")+" "+a.getInt("withdrawn")+" • "+if(a.getBoolean("qualified"))t("مؤهل","Qualified")else t("غير مؤهل","Not qualified"))
                if(phase=="OPEN"&&r.optString("tag")==s.optString("tag"))line(c,t("خانات تسجيل متبقية","Registration slots left")+" "+a.getInt("slotsLeft"))
            }
        }
        val changes=objects(board,"changes")
        if(changes.isNotEmpty()){
            val history=card(body,t("سجل انتقال السيطرة","Occupation history"),R.drawable.btt_art_governance)
            for(e in changes.takeLast(10).asReversed()){
                line(history,utc(e.getLong("atMs"))+" • "+(if(e.isNull("from"))t("شاغر","Vacant")else e.getString("from"))+" → "+(if(e.isNull("to"))t("شاغر","Vacant")else e.getString("to")),true)
                line(history,t("قوة الهجوم","Attack")+" "+e.getLong("attack")+" • "+t("دفاع المسيطر السابق","Previous defense")+" "+e.getLong("opposingDefense"))
            }
        }
        s.optJSONObject("previous")?.let{previous->line(c,t("الأسبوع السابق","Previous week")+" • "+previous.getLong("weekId")+" • "+if(previous.isNull("winner"))t("لا فائز عسكري","No military winner")else previous.getString("winner"))}
        s.optJSONObject("duty")?.let { duty ->
            val now=serverNow()
            val arrival=duty.getLong("arrivesAtMs");val cutoff=duty.getLong("endsAtMs");val back=duty.getLong("returnAtMs")
            val recalled=duty.has("recallAtMs");val workEnd=if(recalled)duty.getLong("recallAtMs")else cutoff
            val phaseNow=when{now<minOf(arrival,workEnd)->"OUTBOUND";now<workEnd->"OCCUPATION";now<back->"RETURN";else->"COMPLETE"}
            val timeline=card(body,t("مسيرة فيلق القصر","Palace corps march"),R.drawable.btt_art_legion)
            line(timeline,when(phaseNow){"OUTBOUND"->t("في طريق الذهاب","Outbound");"OCCUPATION"->t("في موقع المنافسة","At occupation site");"RETURN"->t("في طريق العودة","Returning");else->t("بانتظار تحديث السيرفر","Awaiting server refresh")},true)
            line(timeline,(if(recalled&&workEnd<=arrival)t("الوصول الملغى","Cancelled arrival")else t("الوصول","Arrival"))+" • "+utc(arrival))
            if(recalled)line(timeline,t("وقت الاستدعاء","Recalled at")+" • "+utc(workEnd))
            else if(now<cutoff)button(timeline,t("استدعاء الفيلق","Recall corps")){
                quote(forceAction("RECALL_PALACE_CORPS","jobId" to duty.getString("id")),t("استدعاء فيلق القصر","Recall palace corps"))
            }
            line(timeline,t("العودة","Return")+" • "+utc(back))
            s.optJSONObject("speedups")?.takeIf{it.optString("id")==duty.optString("id")&&it.optString("phase")==phaseNow}?.let{speed->
                for(q in objects(speed,"options")){
                    val item=q.getString("item")
                    val title=t("تسريع فيلق القصر","Accelerate palace corps")+" • "+itemName(item)
                    line(timeline,itemName(item)+" × "+q.getInt("count")+" • "+t("الوقت الموفر","Time saved")+" "+duration(q.getLong("savedMs")))
                    button(timeline,title){quote(forceAction("BOOST_PALACE_MARCH","jobId" to duty.getString("id"),"phase" to phaseNow,"item" to item),title)}
                }
            }
        }
        s.optJSONObject("personal")?.takeIf{it.optString("status")!="NOT_JOINED"}?.let{palaceSiegeReportCard(it)}
        s.optJSONObject("previousPersonal")?.takeIf{it.optString("status")!="NOT_JOINED"}?.let{palaceSiegeReportCard(it,true)}
        s.optJSONObject("archive")?.takeIf{it.optLong("weekId")!=s.optJSONObject("personal")?.takeIf{r->r.optString("status")!="NOT_JOINED"}?.optLong("weekId") && it.optLong("weekId")!=s.optJSONObject("previousPersonal")?.takeIf{r->r.optString("status")!="NOT_JOINED"}?.optLong("weekId")}?.let{palaceSiegeReportCard(it,true)}
        button(c,t("أرشيف مكافآت الاحتلال","Occupation reward archive")){
            input(t("رقم أسبوع المنافسة","Occupation week number"),(s.getLong("weekId")-1L).coerceAtLeast(0L).toString(),true){value->
                val week=value.toLongOrNull()
                if(week!=null&&week in 0L..s.getLong("weekId")){siegeArchiveWeek=week;refresh()}
                else {status=t("اختر رقم أسبوع صحيحًا.","Choose a valid week.");render()}
            }
        }
        if(!s.has("personal"))s.optJSONObject("duty")?.let{d->
            val own=card(body,t("فيلقي المشارك","My occupation corps"),R.drawable.btt_art_legion,d.getString("tag")+" • "+d.getInt("slot"))
            val units=d.getJSONObject("units");val ranks=ArmyRanks.fromUnits(units.keys().asSequence().associateWith{units.getLong(it)})
            armyPreview(own)(ranks)
            line(own,t("الوصول","Arrival")+" "+utc(d.getLong("arrivesAtMs"))+" • "+t("العودة","Return")+" "+utc(d.getLong("returnAtMs")))
        }
        if(phase=="OPEN"&&!s.optBoolean("registered")&&s.isNull("duty")){
            for(o in objects(s,"options")){
                val slot=o.getInt("slot");val army=card(body,t("الفيلق","Corps")+" "+slot,R.drawable.btt_art_legion,heroTitle(o.getInt("hero")))
                val ranks=ArmyRanks.fromUnits(objects(o,"units").associate{it.getString("key") to it.getLong("count")})
                if(ranks.total>0){armyPreview(army)(ranks)}
                line(army,t("الهجوم","Attack")+" "+o.getLong("attack")+" • "+t("الدفاع","Defense")+" "+o.getLong("defense"))
                line(army,amounts(o.getJSONObject("cost")))
                if(o.getLong("travelMs")>0)line(army,t("زمن المسير","Travel time")+" "+duration(o.getLong("travelMs")))
                if(o.optBoolean("eligible"))o.optJSONObject("recovery")?.let{palaceRecoveryCard(army,it,false)}
                if(!o.getBoolean("eligible"))line(army,(o.getJSONArray("blockers").let{a->(0 until a.length()).map{a.getString(it)}}).joinToString(" • "){reason->when(reason){
                    "PALACE_SIEGE_MEMBERSHIP_REQUIRED"->t("يلزم الانضمام للتحالف والعالم","Alliance and world required")
                    "PALACE_SIEGE_CASTLE_REQUIRED"->t("يلزم تطوير القلعة","Upgrade castle")
                    "PALACE_SIEGE_CAPACITY"->t("اكتملت السعة","Capacity reached")
                    "PALACE_SIEGE_TOO_LATE"->t("لن يصل الفيلق في الموعد","Corps cannot arrive in time")
                    "FORMATION_NOT_READY"->t("الفيلق غير جاهز","Formation not ready")
                    "FORMATION_OR_HERO_AWAY"->t("الفيلق أو القائد محجوز","Formation or hero reserved")
                    "INSUFFICIENT_RESOURCES"->t("الموارد غير كافية","Insufficient resources")
                    else->t("المشاركة غير متاحة","Enrollment unavailable")
                }})
                button(army,t("معاينة إرسال الفيلق","Preview dispatch"),o.getBoolean("eligible")&&!s.isNull("tag")){
                    quote(forceAction("JOIN_PALACE_SIEGE","weekId" to s.getLong("weekId"),"slot" to slot,"siegeRevision" to s.getLong("revision"),"tag" to s.getString("tag")),t("إرسال فيلق القصر","Dispatch palace corps"))
                }
            }
        }
        if(!BuildConfig.BTT_LIVE_SERVER)button(c,t("تحديث المنافسة","Refresh occupation")){refresh()}
    }
    private fun palaceBoard() {
        if(BuildConfig.BTT_LIVE_SERVER && this is PalaceActivity && palace!=null){
            val scene=FrameLayout(this).apply{background=androidx.core.content.ContextCompat.getDrawable(this@KingdomSceneActivity,R.drawable.bg_palace_ground)}
            val art=ImageView(this).apply{setImageResource(R.drawable.img_grand_palace);scaleType=ImageView.ScaleType.FIT_CENTER;contentDescription=t("القصر الملكي","Royal palace")}
            scene.addView(art,FrameLayout.LayoutParams(-1,-1))
            body.addView(scene,LinearLayout.LayoutParams(-1,dp(180)))
        }
        val p=palace ?: run{button(body,t("تحميل حالة القصر","Load palace")){refresh()};return}
        p.optJSONObject("siege")?.let{palaceSiegeBoard(it)}
        val phase=p.getString("phase")
        val text=when(phase){"OPEN"->t("الجولة مفتوحة","Round open");"LOCKED"->t("يفتح عند المملكة 10","Unlocks at realm 10");"SCHEDULED"->t("بانتظار موعد الجولة","Round scheduled");else->t("الجولة مغلقة","Round closed")}
        val c=card(body,t("مجلس إدارة المملكة","Stewardship contest"),R.drawable.btt_art_palace,text)
        line(c,t("مسابقة الإنجازات المستقلة؛ تحكم المملكة عند عدم تأهل نتيجة عسكرية.","Separate achievement contest; determines the throne only without a qualified military result."))
        line(c,utc(p.getLong("startAtMs"))+" – "+utc(p.getLong("endAtMs")))
        line(c,t("المشاركون","Participants")+" "+p.getInt("participants")+" • "+t("نقاطك","Your score")+" "+p.getLong("personalPoints"))
        if(!p.isNull("personalRank"))line(c,t("ترتيبك","Your rank")+" #"+p.getInt("personalRank"))
        if(!p.isNull("projectedPersonalPoints")&&phase=="OPEN")line(c,t("النقاط المتوقعة من الأعمال المقبولة","Projected points from accepted works")+" "+p.getLong("projectedPersonalPoints"))
        val joined=p.getBoolean("joined");val week=p.getLong("weekId")
        if(phase=="OPEN")button(c,if(joined)t("تحديث نقاط الجولة","Record progress")else t("التسجيل في الجولة","Join round")){
            val action = if (joined) "RECORD" else "JOIN"
            confirm(t("جولة القصر","Palace round"),if(joined)t("احتساب الإنجازات الفعلية من السيرفر.","Record actual server achievements.")else t("التسجيل مجاني. يحتسب فقط التقدم بعد التسجيل، ويثبت التحالف المسجل حتى نهاية الجولة.","Registration is free. Only progress after joining counts; your enrolled alliance is locked for the round.")){
                mutation(t("تم تسجيل الحالة.","Palace state recorded.")){it.palaceAction(action,week)}
            }
        }
        val crown=p.optJSONObject("crown")
        if(crown!=null)line(c,t("صدارة الإنجاز الفردي حتى","Individual achievement leader until")+" "+utc(crown.getLong("untilMs"))+if(p.optBoolean("isRuler"))" • "+t("أنت متصدر الإنجاز","You lead individual achievements")else "")
        line(body,if(p.optBoolean("rankingProvisional"))t("الترتيب المؤقت","Provisional ranking")else t("الترتيب المثبت","Recorded ranking"),true)
        for((i,r) in objects(p,"ranking").withIndex())line(body,"#${i+1} • "+r.getString("id").take(8).uppercase(Locale.ROOT)+" • "+r.getLong("points"))
        val campaign = p.optString("basis") == "CAMPAIGN_V2"
        val rules = card(body,t("ديوان إنجازات القصر","Palace campaign"),R.drawable.btt_art_governance,if (campaign) t("نظام الجولة الحالية","Current round rules") else t("قواعد الجولة الجديدة","New round rules"))
        line(rules,t("النقاط من التقدم المكتمل بعد التسجيل، لا من شراء الموارد أو المطالبة بالمكافآت.","Points come from completed progress after enrollment, not purchasing resources or collecting rewards."))
        p.optJSONObject("scoreParts")?.let { parts ->
            line(rules,t("رصيد الإنجاز التراكمي (ليس نتيجة الجولة)","Lifetime achievement basis (not round score)"),true)
            line(rules,t("التنمية","Development")+" "+parts.getLong("development"))
            line(rules,t("الأقاليم","Frontier")+" "+parts.getLong("frontier")+" • "+t("المحطات","Stations")+" "+parts.getLong("logistics"))
            line(rules,t("التحديات","Trials")+" "+parts.getLong("trials"))
        }
        p.optJSONObject("campaignProgress")?.let{progress->
            val plan=card(body,t("خطة نقاطي حتى الإغلاق","My campaign progress"),R.drawable.btt_art_project,
                t("المثبتة","Recorded")+" "+progress.getLong("recorded")+" • "+t("المتوقعة","Projected")+" "+progress.getLong("projected"))
            for(source in objects(progress,"sources")){
                val key=source.getString("key")
                val name=when(key){"development"->t("التنمية","Development");"frontier"->t("مهام الأقاليم","Frontier");"logistics"->t("المحطات اللوجستية","Logistics");else->t("التحديات","Trials")}
                line(plan,name+" • "+t("مكتسبة بعد التسجيل","Earned since enrollment")+" "+source.getLong("earned")+" • "+t("أعمال مقبولة قبل الإغلاق","Accepted work before cutoff")+" +"+source.getLong("pending"))
                if(source.getLong("projected")>0)meter(plan,source.getLong("earned"),source.getLong("projected"))
            }
            line(plan,t("المجموع المكتسب","Earned total")+" "+progress.getLong("earned")+" • "+t("قيد الإنجاز","Pending")+" "+progress.getLong("pending"),true)
            line(plan,t("التوقع غير نهائي؛ إلغاء العمل أو تغير موعده يغير التوقع.","Projections are provisional; cancellation or deadline changes affect them."))
        }
        p.optJSONObject("teamRace")?.let{race->
            val team=card(body,t("موقف تحالفي في المنافسة","My alliance race")+" • "+race.getString("tag"),R.drawable.btt_art_alliance,
                t("النقاط المتوقعة","Projected points")+" "+race.getLong("projectedPoints"))
            line(team,t("المسجلون","Registered")+" "+race.getInt("registered")+" • "+t("المساهمون المتوقعون","Projected contributors")+" "+race.getInt("contributors"))
            line(team,t("المساهمون المحتسبون","Counted contributors")+" "+race.getInt("counted")+"/"+race.getInt("cap"))
            if(!race.optBoolean("qualified"))line(team,t("مساهمون إضافيون مطلوبون للتأهل","Additional contributors needed to qualify")+" "+(race.getInt("requiredContributors")-race.getInt("contributors")).coerceAtLeast(0),true)
            else line(team,if(race.isNull("projectedRank"))t("التحالف مؤهل خارج أفضل 20","Qualified outside top 20") else t("المركز المتوقع","Projected rank")+" "+race.getInt("projectedRank"),true)
            line(team,if(race.optBoolean("ownCounted"))t("مساهمتك المتوقعة ضمن أفضل خمسة","Your projected score is among the counted five") else t("مساهمتك ليست ضمن الخمسة المحتسبين حاليًا","Your score is not currently among the counted five"))
            race.optJSONObject("leader")?.let{leader->
                line(team,t("المتصدر المتوقع","Projected leader")+" • "+leader.getString("tag")+" "+leader.getLong("points"))
                if(leader.getString("tag")!=race.getString("tag"))line(team,t("نقاط إضافية لتجاوز المتصدر (لا تضمن الفوز)","Additional points to surpass leader (not a guarantee)")+" "+race.getLong("gapToLead"),true)
            }
            if(data?.optString("membership")==race.getString("tag"))button(team,t("إدارة أراضي التحالف","Alliance territory")){tab=0;coordinationMode=false;territoryMode=true;territoryPage=0;refresh()}
        }
        val alliance = card(body,t("راية التحالف","Alliance standings"),R.drawable.btt_art_governance,t("أفضل خمسة مساهمين؛ يلزم عضوان بنقاط موجبة","Top five contributors; two positive scores required"))
        if (!p.isNull("teamTag")) line(alliance,t("تحالف التسجيل","Enrolled alliance")+" • "+p.getString("teamTag"),true)
        else line(alliance,t("لم يثبت تحالف لهذه الجولة.","No alliance locked for this round."))
        p.optJSONObject("teamCrown")?.let { winner ->
            line(alliance,t("حامل الراية","Banner holder")+" • "+winner.getString("tag")+" • "+utc(winner.getLong("untilMs")),true)
        }
        palaceTeams(alliance,p.optJSONObject("teams"),if (phase == "OPEN") t("الترتيب المسجل","Recorded standings") else t("النتيجة النهائية","Final standings"))
        if (phase == "OPEN") palaceTeams(alliance,p.optJSONObject("projectedTeams"),t("التوقع حتى الإغلاق (غير نهائي)","Projected at cutoff (not final)"))
        line(body,t("خزينة مكافآت القصر","Palace prize treasury"),true)
        val awards = objects(p,"awards").filter { award -> objects(award,"prizes").any { it.optBoolean("eligible") } }
        if (awards.isEmpty()) line(body,t("لا توجد مكافآت مستحقة في الجولات المعروضة.","No eligible prizes in displayed rounds."))
        for (award in awards) palaceAward(award)
        p.optJSONObject("archiveAward")?.let { a -> if (awards.none { it.getLong("weekId") == a.getLong("weekId") }) palaceAward(a) }
        button(body,t("البحث عن مكافآت أسبوع سابق","Look up past week prizes")) {
            input(t("رقم أسبوع القصر","Palace week number"),(week-1L).coerceAtLeast(1L).toString(),true) { value ->
                val selected = value.toLong()
                run(t("جارٍ قراءة أرشيف القصر…","Reading palace archive…"), { it.palacePrizes(selected).getJSONObject("award") }) { award ->
                    palaceArchiveWeek=selected
                    p.put("archiveAward",award)
                    render()
                }
            }
        }
        line(body,t("سجل الجولات","Round history"),true)
        for(r in objects(p,"history")){
            val h=card(body,t("جولة منتهية","Closed round"),R.drawable.btt_art_governance,utc(r.getLong("closedAtMs")))
            line(h,t("المشاركون","Participants")+" "+r.getInt("participants")+" • "+t("الأسبوع","Week")+" "+r.getLong("weekId"))
            r.optJSONObject("teamResult")?.optJSONObject("leader")?.let { line(h,t("التحالف المتصدر","Leading alliance")+" • "+it.getString("tag")+" • "+it.getLong("points")) }
            r.optJSONObject("leader")?.let{line(h,t("نقاط المتصدر","Leader's points")+" "+it.getLong("points"))}
        }
        p.optJSONObject("lastPersonalResult")?.let{line(body,t("آخر نتيجة شخصية","Last personal result")+" "+it.getLong("points"))}
    }
    private fun palaceTeams(parent: LinearLayout, board: JSONObject?, heading: String) {
        if (board == null) return
        line(parent,heading,true)
        line(parent,t("التحالفات","Alliances")+" "+board.getInt("teams")+" • "+t("المؤهلة","Qualified")+" "+board.getInt("eligible"))
        if (objects(board,"ranking").isEmpty()) line(parent,t("لا توجد فرق مؤهلة بعد.","No qualifying teams yet."))
        for ((i,row) in objects(board,"ranking").withIndex()) {
            line(parent,"#${i+1} • "+row.getString("tag")+" • "+row.getLong("points")+" • "+t("مساهمون","Contributors")+" "+row.getInt("contributors")+" ("+row.getInt("counted")+")")
        }
    }
    private fun palaceAward(award: JSONObject) {
        val weekId = award.getLong("weekId")
        val c = card(body,t("مكافآت الأسبوع","Weekly prizes")+" "+weekId,R.drawable.btt_art_palace,t("نقاط مثبتة","Final points")+" "+award.getLong("points"))
        for (prize in objects(award,"prizes")) {
            val tier=prize.getInt("tier")
            line(c,(if (prize.optBoolean("team")) t("وسام التحالف الفائز","Winning alliance honor") else t("مرتبة","Tier")+" "+tier)+" • "+t("الحد المطلوب","Minimum")+" "+prize.getLong("minimum"),true)
            gift(c,prize.getJSONObject("reward"))
            button(c,if (prize.optBoolean("claimed")) t("مستلمة","Claimed") else if (prize.optBoolean("eligible")) t("استلام المكافأة","Claim prize") else t("غير مؤهل","Not eligible"),prize.optBoolean("eligible")&&!prize.optBoolean("claimed")) {
                quote(JSONObject().put("type","CLAIM_PALACE_PRIZE").put("weekId",weekId).put("tier",tier),t("استلام مكافأة القصر","Claim palace prize"))
            }
        }
    }
    private fun seasonName(id:String)=when(id){"ROYAL_WORKS_V1"->t("نهضة العمران","Royal works");"HARVEST_ROADS_V1"->t("طرق الحصاد","Harvest roads");"HOUSE_OF_KNOWLEDGE_V1"->t("دار المعرفة","House of knowledge");else->t("ديوان الجند","Royal muster")}
    private fun seasonArt(id:String)=when(id){"ROYAL_WORKS_V1"->R.drawable.btt_art_project;"HARVEST_ROADS_V1"->R.drawable.btt_art_caravan;"HOUSE_OF_KNOWLEDGE_V1"->R.drawable.btt_art_academy;else->R.drawable.btt_art_legion}
    private fun counterName(key:String)=when(key){"build"->t("أعمال بناء مكتملة","Completed upgrades");"collect"->t("موارد مجموعَة","Resources collected");"explore"->t("رحلات مكتملة","Completed journeys");"research"->t("أبحاث مكتملة","Completed research");"hero"->t("تطوير الأبطال","Hero upgrades");"train"->t("وحدات مدربة","Units trained");"promote"->t("وحدات مرقاة","Units promoted");"trial"->t("تحديات ناجحة","Successful challenges");"heritage"->t("المعالم","Heritage");"academy"->t("الأبحاث المتقدمة","Academy");"deliveries"->t("التسليمات","Deliveries");"skins"->t("زينات مملوكة","Owned decorations");else->t("إنجازات","Achievements")}
    private fun itemName(id:String)=when(id){
        "FORGE_MATERIAL"->t("مواد الحدادة","Forge material");"REFINE_MATERIAL"->t("مواد الصقل","Refine material");"HERO_XP_BOOK"->t("كتاب خبرة بطل","Hero XP book");"DEVELOPMENT_MEDAL"->t("وسام التطوير","Development medal")
        "XP_BOOK"->t("كتاب خبرة القائد","Commander XP book")
        "SPEED_5M"->t("تسريع 5 دقائق","Speedup 5m");"SPEED_15M"->t("تسريع 15 دقيقة","Speedup 15m")
        "SPEED_1H"->t("تسريع ساعة","Speedup 1h");"SPEED_2H"->t("تسريع ساعتين","Speedup 2h");"SPEED_8H"->t("تسريع 8 ساعات","Speedup 8h")
        "SPEED_HEAL_15M"->t("تسريع علاج 15 دقيقة","Treatment speedup 15m")
        "SHIELD_8H"->t("حماية 8 ساعات","Shield 8h");"SHIELD_24H"->t("حماية يوم","Shield 24h");"SHIELD_3D"->t("حماية 3 أيام","Shield 3d");"SHIELD_7D"->t("حماية 7 أيام","Shield 7d")
        "SPEED_BUILD_15M"->t("تسريع بناء 15 دقيقة","Build speedup 15m");"SPEED_30M"->t("تسريع 30 دقيقة","Speedup 30m");"SPEED_RESEARCH_15M"->t("تسريع بحث 15 دقيقة","Research speedup 15m");"SPEED_TRAIN_15M"->t("تسريع تدريب 15 دقيقة","Training speedup 15m");"SPEED_PROMOTE_15M"->t("تسريع ترقية 15 دقيقة","Promotion speedup 15m")
        else->id
    }
    private fun gift(parent:LinearLayout,q:JSONObject){
        line(parent,amounts(q.optJSONObject("resources")))
        q.optJSONObject("items")?.let{items->for(key in items.keys())line(parent,itemName(key)+" × "+items.getLong(key))}
        if(q.optInt("shards")>0)line(parent,t("شظايا","Shards")+" • "+heroTitle(q.optInt("hero"))+" × "+q.optInt("shards"))
    }
    private fun seasonBoard() {
        val s=profile?.derived?.optJSONObject("season") ?: return
        val active=s.optJSONObject("active")
        val head=card(body,t("المهام الموسمية المشتركة","Shared seasonal commissions"),R.drawable.btt_art_festival,t("مملكة السيرفر","Server realm")+" "+s.getInt("realmLevel")+"/"+s.getInt("requiredRealm"))
        line(head,t("نهاية الدورة","Cycle end")+" "+utc(s.getLong("endAtMs")))
        if(active!=null)line(head,t("المسار الحالي","Current route")+" • "+seasonName(active.getString("route")),true)
        for(r in objects(s,"routes")){
            val id=r.getString("id")
            val c=card(body,seasonName(id),seasonArt(id),t("القلعة","Castle")+" "+r.getInt("castle"))
            for(stage in objects(r,"stages")){
                line(c, t("المرحلة", "Stage") + " " + stage.getInt("tier") + (if (stage.optBoolean("achieved")) " ✓" else ""), true)
                for(req in objects(stage,"requirements")){
                    val progress=req.getLong("progress");val goal=req.getLong("target")
                    line(c,counterName(req.getString("counter"))+" $progress / $goal");meter(c,progress,goal)
                }
                gift(c,stage.getJSONObject("reward"))
            }
            button(c,if(r.optBoolean("selected"))t("مسارك المختار","Your selected route")else t("اختيار المسار","Choose route"),r.optBoolean("eligible")){
                confirm(seasonName(id),t("مسار واحد لكل دورة. يبدأ احتساب الإنجازات بعد الاختيار.","One route per cycle; activity starts counting after enrollment.")){
                    mutation(t("تم اختيار المسار.","Route enrolled.")){it.execute(JSONObject().put("type","ENROLL_SEASON").put("season",id).put("week",s.getLong("week")))}
                }
            }
        }
        line(body,t("خزينة الموسم","Season treasury"),true)
        val rewards=objects(s,"rewards").filter{it.optLong("earned")>0}
        if(rewards.isEmpty())line(body,t("لا توجد مكافآت مكتسبة.","No earned rewards."))
        for(r in rewards){
            val id=r.getString("route");val c=card(body,seasonName(id),seasonArt(id),t("مرحلة","Stage")+" "+r.getInt("tier")+" • "+t("متاح","Available")+" "+r.getLong("available"))
            gift(c,r.getJSONObject("reward"))
            button(c,t("استلام مكافأة واحدة","Claim one reward"),r.getLong("available")>0){
                quote(JSONObject().put("type","CLAIM_SEASON").put("season",id).put("tier",r.getInt("tier")).put("claimNumber",r.getLong("claimNumber")),t("استلام الاستحقاق","Claim entitlement"))
            }
        }
        for(h in objects(s,"history"))line(body,seasonName(h.getString("route"))+" • "+t("مراحل مكتملة","Completed stages")+" "+h.getInt("achieved")+"/3")
    }
}
