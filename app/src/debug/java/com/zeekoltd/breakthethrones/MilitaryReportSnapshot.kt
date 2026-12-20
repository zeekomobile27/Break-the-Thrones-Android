package com.zeekoltd.breakthethrones

import org.json.JSONArray
import org.json.JSONObject

/** Same strict read model used by the command archive and the private mailbox. */
internal data class WildJourneyDossier(val slot:Int,val hero:Int,val start:Long,val arrival:Long,val workEnd:Long,val returned:Long,val recalled:Long?,val outboundBoostCount:Int=0,val returnBoostCount:Int=0)
internal data class MilitaryDossier(
    val ref:String,val realm:String?,val from:WorldPoint?,val resourceDelta:Map<String,Long>?,
    val overflow:Map<String,Long>?,val cargoCapacity:Long?,val breakdown:JSONObject?,val fortWear:JSONObject?,val match:JSONObject?,val wildJourney:WildJourneyDossier?=null,val troopReceipt:JSONObject?=null
)
private val reportResourceKeys=listOf("wheat","iron","gold")
private fun reportNumber(o:JSONObject,k:String,min:Long=0L,max:Long=9_007_199_254_740_991L):Long{
    val v=o.get(k);require(v is Number)
    val n=v.toDouble();require(n.isFinite()&&n in min.toDouble()..max.toDouble()&&n==v.toLong().toDouble())
    return v.toLong()
}
private fun reportNullable(o:JSONObject,k:String,max:Long=9_007_199_254_740_991L):Long?{
    require(o.has(k));return if(o.isNull(k))null else reportNumber(o,k,0L,max)
}
private fun reportString(o:JSONObject,k:String,max:Int=160):String{
    val v=o.get(k);require(v is String && v.length in 1..max && v.none{it.code<32 || it.code==127});return v
}
private fun reportPoint(o:JSONObject,k:String):WorldPoint?{
    require(o.has(k));if(o.isNull(k))return null
    val p=o.getJSONObject(k);require(p.length()==2)
    return WorldPoint(reportNumber(p,"x",0,999).toFloat(),reportNumber(p,"y",0,999).toFloat())
}
private fun reportObject(o:JSONObject,k:String):JSONObject?{
    require(o.has(k));return if(o.isNull(k))null else o.getJSONObject(k)
}
private fun reportResources(o:JSONObject,k:String,signed:Boolean):Map<String,Long>?{
    val v=reportObject(o,k) ?: return null
    require(v.length()==3)
    return reportResourceKeys.associateWith{reportNumber(v,it,if(signed)-1_000_000_000_000L else 0L,1_000_000_000_000L)}
}
private fun reportBreakdown(o:JSONObject):JSONObject?=reportObject(o,"breakdown")?.also{b->
    require(b.length()==(if(b.has("fortificationCondition"))10 else 9))
    require(reportString(b,"mode") in setOf("ATTACK","CITY_DEFENSE","RALLY_DEFENSE","SUPPORT"))
    require(reportString(b,"doctrine") in setOf("BALANCED","INFANTRY_GUARD","CAVALRY_WING","ARCHER_RANK","COMBINED_ARMS","ADAPTIVE"))
    for(k in listOf("base","doctrineBonus","walls","fortificationBonus","score"))reportNumber(b,k)
    reportNumber(b,"fortificationLevel",0,10)
    val expected=when(b.getString("mode")){"SUPPORT"->80L;"RALLY_DEFENSE"->160L;else->100L}
    require(reportNumber(b,"scalePercent",0,160)==expected)
    if(b.has("fortificationCondition"))reportNumber(b,"fortificationCondition",0,10000)
}
private fun reportWear(o:JSONObject):JSONObject?=reportObject(o,"fortWear")?.also{w->
    require(w.length()==4)
    val before=reportNumber(w,"before",0,10000);val after=reportNumber(w,"after",0,10000)
    val damage=reportNumber(w,"damage",0,10000);val frozen=reportNumber(w,"snapshotCondition",0,10000)
    require(before>=frozen && before-after==damage && damage<=frozen)
}
private fun reportMatch(o:JSONObject):JSONObject?=reportObject(o,"match")?.also{m->
    require(m.length()==7)
    val a=reportNumber(m,"attackRaw");val d=reportNumber(m,"defenseRaw")
    val ae=reportNumber(m,"attackEffective");val de=reportNumber(m,"defenseEffective")
    val ad=reportNumber(m,"attackDelta",-9_007_199_254_740_991L);val dd=reportNumber(m,"defenseDelta",-9_007_199_254_740_991L)
    val won=m.get("attackerWon");require(won is Boolean && a+ad==ae && d+dd==de && won==(ae>de))
}
/** Exact own troop counts after settlement, with no inferred rows for old reports. */
internal fun parseTroopReceipt(o:JSONObject,count:Long,wounded:Long,status:String):JSONObject{
    require(o.length()<=30)
    val rows=o.keys().asSequence().map{k->
        val row=o.getJSONObject(k);require(row.length()==2)
        val n=reportNumber(row,"sent",1,10000);val w=reportNumber(row,"wounded",0,n)
        TroopReceiptRow(k,n,w)
    }.toList()
    require(validTroopReceipt(rows,count,wounded,status))
    return JSONObject(o.toString())
}
internal fun parseMilitaryReport(o:JSONObject,observedAt:Long):CorpsReport{
    val kind=CorpsKind.valueOf(reportString(o,"kind"));val id=reportString(o,"id")
    val status=reportString(o,"status",40);require(Regex("[A-Z_]+").matches(status))
    val at=reportNumber(o,"atMs");require(at<=observedAt)
    val role=reportString(o,"role");require(role=="OWN"||role=="DEFENDER")
    val defender=role=="DEFENDER"
    val count=reportNullable(o,"unitCount");val wounded=reportNullable(o,"wounded")
    require(count==null || wounded==null || wounded<=count)
    val target=reportPoint(o,"target");val region=reportNullable(o,"region",15)?.toInt()
    require(o.has("detail"))
    val detail=if(o.isNull("detail"))null else reportString(o,"detail")
    fun legacyScore(k:String)=if(o.has(k))reportNullable(o,k)else null
    val dossier=if(!o.has("ref"))null else {
        val ref=reportString(o,"ref",512);val key=JSONArray(ref)
        require(key.length()==5 && key.getString(0)=="military-report-v1" && key.getString(1)==kind.name && key.getString(2)==id && key.getLong(3)==at && key.getString(4)==role)
        require(o.has("realm"))
        val realm=if(o.isNull("realm"))null else reportString(o,"realm",32).also{
            require(Regex("demo-realm-[1-9][0-9]?").matches(it) && it.substringAfterLast("-").toInt() in 1..32)
        }
        val from=reportPoint(o,"from")
        require((realm!=null)==(kind in setOf(CorpsKind.CITY,CorpsKind.RALLY,CorpsKind.SUPPORT,CorpsKind.WILDLIFE)))
        require((from!=null)==(kind==CorpsKind.CITY || (kind==CorpsKind.WILDLIFE && o.has("wildJourney"))))
        require(realm==null || target!=null)
        require(!defender || kind in setOf(CorpsKind.CITY,CorpsKind.RALLY))
        val delta=reportResources(o,"resourceDelta",true)
        require(delta==null || delta.values.all{if(defender)it<=0 else it>=0})
        val overflow=reportResources(o,"overflow",false)
        val cargo=reportNullable(o,"cargoCapacity",5_000_000)
        require(cargo==null || (delta!=null && delta.values.sumOf{kotlin.math.abs(it)}<=cargo))
        require(overflow==null || kind==CorpsKind.WILDLIFE)
        val wild=if(o.has("wildJourney")){
            require(kind==CorpsKind.WILDLIFE && from!=null && target!=null && count!=null && count>0L && wounded==0L)
            val j=o.getJSONObject("wildJourney")
            require(j.length()==10+(if(j.has("outboundBoosts"))1 else 0)+(if(j.has("returnBoosts"))1 else 0) && reportPoint(j,"from")==from && reportNumber(j,"unitCount")==count && reportNumber(j,"score")==legacyScore("ownScore"))
            val slot=reportNumber(j,"slot",1,3).toInt();val hero=reportNumber(j,"hero",1,10).toInt()
            val start=reportNumber(j,"startedAtMs");val arrival=reportNumber(j,"arrivesAtMs");val work=reportNumber(j,"workEndsAtMs");val returned=reportNumber(j,"returnsAtMs")
            val recall=reportNullable(j,"recalledAtMs")
            require(start<arrival && work>=start && returned>work && returned==at)
            if(recall==null)require(status=="COMPLETE" && work>arrival && delta!=null && overflow!=null)
            else require(status=="CANCELLED" && recall==work && delta==null && overflow==null)
            fun trail(key:String,legStart:Long,legEnd:Long,latest:Long):Int {
                if(!j.has(key))return 0
                val a=j.getJSONArray(key);require(a.length() in 1..5)
                var last=legStart
                var previousEnd=Long.MAX_VALUE
                for(i in 0 until a.length()){
                    val step=a.getJSONObject(i);require(step.length()==3 && step.getString("item") in setOf("SPEED_5M","SPEED_15M"))
                    val atMs=reportNumber(step,"atMs");val end=reportNumber(step,"endsAtMs")
                    require(atMs>=last && atMs<=latest && atMs<end && end<previousEnd)
                    last=atMs;previousEnd=end
                }
                require(previousEnd==legEnd)
                return a.length()
            }
            WildJourneyDossier(slot,hero,start,arrival,work,returned,recall,
                trail("outboundBoosts",start,arrival,minOf(arrival,work)),trail("returnBoosts",work,returned,returned))
        }else null
        val receipt=if(o.has("troopReceipt")){
            require(kind in setOf(CorpsKind.CITY,CorpsKind.RALLY,CorpsKind.SUPPORT) && count!=null && wounded!=null)
            parseTroopReceipt(o.getJSONObject("troopReceipt"),count,wounded,status)
        }else null
        MilitaryDossier(ref,realm,from,delta,overflow,cargo,reportBreakdown(o),reportWear(o),reportMatch(o),wild,receipt)
    }
    return CorpsReport(id,kind,at,status,defender,count,wounded,target,region,detail,legacyScore("ownScore"),legacyScore("opponentScore"),legacyScore("groupScore"),dossier)
}

/** Mail and archive use one dossier; the mailbox mark is not the military outcome. */
internal fun parseMilitaryMail(entry:JSONObject,observedAt:Long):CorpsReport?{
    if(!entry.has("military"))return null
    require(Regex("[a-f0-9]{64}").matches(entry.getString("id")))
    val r=parseMilitaryReport(entry.getJSONObject("military"),observedAt)
    require(r.dossier!=null && r.atMs==reportNumber(entry,"atMs"))
    val category=reportString(entry,"category");val kind=reportString(entry,"kind")
    val subject=reportString(entry,"target")
    when(category){
        "BATTLE"->require(r.kind==CorpsKind.CITY && kind==r.status && subject==(if(r.defender)"DEFENDER" else "ATTACKER"))
        "RALLY"->require(r.kind==CorpsKind.RALLY && kind==r.status && subject==(if(r.defender)"DEFENDER" else "MEMBER"))
        "SUPPORT"->require(r.kind==CorpsKind.SUPPORT && kind==r.status && subject==r.detail)
        "WILDLIFE"->require(r.kind==CorpsKind.WILDLIFE && kind==r.status && subject==r.detail)
        "WORK"->require((r.kind==CorpsKind.FRONTIER && kind=="FRONTIER" && subject=="${r.region}:${r.detail}") ||
            (r.kind==CorpsKind.TRIAL && kind=="BANNER_TRIAL" && subject==r.detail) ||
            (r.kind==CorpsKind.JOURNEY && kind=="ROYAL_JOURNEY" && subject==r.detail))
        "FIELD"->require(r.kind in setOf(CorpsKind.FRONTIER,CorpsKind.TRIAL) && kind=="CANCELLED" && r.status==kind && subject==r.kind.name)
        else->error("Unknown military correspondence type")
    }
    if(category in setOf("BATTLE","RALLY","SUPPORT","WILDLIFE")){
        require(r.target==WorldPoint(reportNumber(entry,"x",0,999).toFloat(),reportNumber(entry,"y",0,999).toFloat()))
        require(reportNullable(entry,"units")==r.unitCount && reportNullable(entry,"wounded")==r.wounded)
        require(reportResources(entry,"resourceChange",true)==r.dossier.resourceDelta)
    }
    return r
}
