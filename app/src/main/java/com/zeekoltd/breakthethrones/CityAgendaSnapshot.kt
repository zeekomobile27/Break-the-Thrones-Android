package com.zeekoltd.breakthethrones

import org.json.JSONObject

internal enum class AgendaGroup { WORK, ARMY, CARAVAN, PROTECTION }
internal enum class AgendaPhase { RUNNING, ACTIVE, AWAITING, OUTBOUND, RETURNING, ASSEMBLY, STATIONED, DEFENDING, WORKING, RESERVED, GATHERING }
internal data class AgendaRow(val key:String,val group:AgendaGroup,val kind:String,val id:String?,val jobId:String?,val subject:String?,
    val phase:AgendaPhase,val nextAtMs:Long?,val finishAtMs:Long?,val target:KingdomFocus?,val slot:Int?,val unitCount:Long?,val defender:Boolean,val region:Int?)
internal data class AgendaCounts(val jobs:Int,val army:Int,val caravans:Int,val protection:Int,val incoming:Int,val away:Long,val stationed:Long)
internal class CityAgendaSnapshot(snap:StrategySnapshot) {
    private val raw=snap.derived.getJSONObject("cityOperations")
    private fun number(o:JSONObject,k:String,max:Long=9_007_199_254_740_991L):Long{
        val v=o.get(k);require(v is Number)
        val n=v.toDouble();require(n in 0.0..max.toDouble() && n==v.toLong().toDouble());return v.toLong()
    }
    private fun optionalNumber(o:JSONObject,k:String,max:Long=9_007_199_254_740_991L):Long?{
        require(o.has(k));return if(o.isNull(k))null else number(o,k,max)
    }
    private fun str(o:JSONObject,k:String,max:Int=256):String{
        val v=o.get(k);require(v is String && v.length in 1..max && v.none{it.code<32 || it.code==127});return v
    }
    private fun nullable(o:JSONObject,k:String):String?{
        require(o.has(k));return if(o.isNull(k))null else str(o,k)
    }
    private fun focus(o:JSONObject,k:String,realm:String?):KingdomFocus?{
        require(o.has(k));if(o.isNull(k))return null
        val p=o.getJSONObject(k);require(p.length()==2 && realm!=null)
        return KingdomFocus(realm,number(p,"x",999).toInt(),number(p,"y",999).toInt())
    }
    private fun list(o:JSONObject,k:String,max:Int):List<JSONObject>{
        val a=o.getJSONArray(k);require(a.length()<=max);return (0 until a.length()).map{a.getJSONObject(it)}
    }
    val observedAt=number(raw,"observedAtMs")
    val realm=nullable(raw,"realm")
    val home=focus(raw,"home",realm)
    val nextAtMs=optionalNumber(raw,"nextAtMs")
    private val totals=raw.getJSONObject("counts")
    val counts=AgendaCounts(number(totals,"jobs",128).toInt(),number(totals,"army",8).toInt(),number(totals,"caravans",3).toInt(),
        number(totals,"protection",2).toInt(),number(totals,"incoming",8).toInt(),number(totals,"away"),number(totals,"stationed"))
    val rows=list(raw,"rows",128).map{o->
        require(o.length()==14)
        val group=AgendaGroup.valueOf(str(o,"group"))
        val kind=str(o,"kind");require(Regex("[A-Z_]+").matches(kind))
        val role=o.get("defender");require(role is Boolean)
        val row=AgendaRow(str(o,"key",640),group,kind,nullable(o,"id"),nullable(o,"jobId"),nullable(o,"subject"),
            AgendaPhase.valueOf(str(o,"phase")),optionalNumber(o,"nextAtMs"),optionalNumber(o,"finishAtMs"),
            focus(o,"target",realm),optionalNumber(o,"slot",3)?.toInt(),optionalNumber(o,"unitCount"),role,optionalNumber(o,"region",15)?.toInt())
        require(row.finishAtMs==null || row.nextAtMs==null || row.finishAtMs>=row.nextAtMs)
        require((row.slot!=null)==(group==AgendaGroup.ARMY) && (row.unitCount!=null)==(group==AgendaGroup.ARMY))
        require(!row.defender || group==AgendaGroup.ARMY)
        require(group==AgendaGroup.ARMY || (row.nextAtMs!=null && row.finishAtMs!=null))
        require(group!=AgendaGroup.WORK || (row.id==row.jobId && row.subject!=null && row.target==null && row.phase in setOf(AgendaPhase.RUNNING,AgendaPhase.AWAITING)))
        require(group!=AgendaGroup.CARAVAN || (row.id==row.jobId && row.target!=null && row.subject in setOf("wheat","iron","gold") && row.phase in setOf(AgendaPhase.OUTBOUND,AgendaPhase.GATHERING,AgendaPhase.RETURNING,AgendaPhase.AWAITING)))
        require(group!=AgendaGroup.PROTECTION || (row.id==null && row.jobId==null && row.kind in setOf("VIP","SHIELD") && row.phase==AgendaPhase.ACTIVE))
        row
    }
    init{
        require(number(raw,"schema")==1L && observedAt==snap.serverMs && number(raw,"playerRevision")==snap.revision)
        val h=snap.state.optJSONObject("home")
        require((home==null)==(h==null) && realm==h?.optString("realm"))
        if(h!=null)require(home==KingdomFocus(h.getString("realm"),h.getInt("x"),h.getInt("y")))
        val jobs=list(snap.state,"jobs",128).associateBy{it.getString("id")}
        val linked=rows.mapNotNull{it.jobId}
        require(linked.size==jobs.size && linked.toSet()==jobs.keys && counts.jobs==jobs.size)
        require(rows.map{it.key}.distinct().size==rows.size)
        for(r in rows)if(r.jobId!=null){
            val j=jobs.getValue(r.jobId);require(r.finishAtMs==j.getLong("endsAtMs"))
            val kind=when(r.group){
                AgendaGroup.WORK->r.kind
                AgendaGroup.CARAVAN->"EXPLORE"
                AgendaGroup.ARMY->when(r.kind){"FRONTIER"->"FRONTIER";"TRIAL"->"BANNER_TRIAL";"JOURNEY"->"ROYAL_JOURNEY";else->error("Invalid job link")}
                AgendaGroup.PROTECTION->error("Invalid job link")
            }
            require(j.getString("kind")==kind)
            if(r.group!=AgendaGroup.CARAVAN)require(r.subject==j.getString("target"))
        }
        val command=snap.derived.getJSONObject("military").getJSONObject("command")
        val duties=list(command,"duties",8)
        val army=rows.filter{it.group==AgendaGroup.ARMY}
        require(army.size==duties.size && army.size==counts.army)
        for(d in duties){
            val id=if(d.isNull("id"))null else d.getString("id")
            val row=army.single{it.kind==d.getString("kind") && it.id==id && it.slot==d.getInt("slot") && it.defender==(d.getString("role")=="DEFENDER")}
            require(row.phase.name==d.getString("phase") && row.nextAtMs==optionalNumber(d,"deadlineMs") && row.unitCount==number(d,"unitCount") && row.target==focus(d,"target",realm) && row.region==optionalNumber(d,"region",15)?.toInt())
        }
        require(counts.away==number(command,"away") && counts.stationed==number(command,"stationed") && counts.incoming==army.count{it.defender})
        val expeditions=listOfNotNull(snap.state.optJSONObject("expedition"))+
            (snap.state.optJSONArray("extraExpeditions")?.let{a->(0 until a.length()).map{a.getJSONObject(it)}} ?: emptyList())
        val caravans=rows.filter{it.group==AgendaGroup.CARAVAN}
        require(expeditions.size==caravans.size && expeditions.size<=3)
        for(e in expeditions){
            val r=caravans.single{it.id==e.getString("id")}
            val arrival=number(e,"arrivesAtMs");val finish=number(e,"endsAtMs")
            val gather=if(e.has("gatherEndsAtMs"))number(e,"gatherEndsAtMs")else arrival+60_000L
            require(arrival<=gather && gather<=finish)
            val phase=when{observedAt>=finish->AgendaPhase.AWAITING;observedAt>=gather->AgendaPhase.RETURNING;observedAt>=arrival->AgendaPhase.GATHERING;else->AgendaPhase.OUTBOUND}
            val next=when(phase){AgendaPhase.OUTBOUND->arrival;AgendaPhase.GATHERING->gather;else->finish}
            require(r.phase==phase && r.nextAtMs==next && r.finishAtMs==finish)
            require(r.kind==e.optString("mode","SMALL") && r.subject==e.getString("resource") && realm!=null)
            require(r.target==KingdomFocus(realm,number(e,"x",999).toInt(),number(e,"y",999).toInt()))
        }
        val protection=mapOf("VIP" to number(snap.state.getJSONObject("vip"),"activeUntilMs"),"SHIELD" to number(snap.state,"shieldUntilMs")).filterValues{it>observedAt}
        require(rows.filter{it.group==AgendaGroup.PROTECTION}.associate{it.kind to it.nextAtMs}==protection)
        require(counts.caravans==rows.count{it.group==AgendaGroup.CARAVAN} && counts.protection==rows.count{it.group==AgendaGroup.PROTECTION})
        require(nextAtMs==rows.mapNotNull{it.nextAtMs}.minOrNull())
        require(rows.zipWithNext().all{(a,b)->(a.nextAtMs?:Long.MAX_VALUE)<=(b.nextAtMs?:Long.MAX_VALUE)})
    }
}
