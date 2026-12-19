package com.zeekoltd.breakthethrones

import org.json.JSONObject

/** Validated private command snapshot; never mutates a troop stack or infers settlement. */
internal enum class CorpsKind { CITY, RALLY, SUPPORT, GARRISON, FRONTIER, WILDLIFE, CONTEST, JOURNEY, TRIAL }
internal enum class CorpsPhase { OUTBOUND, RETURNING, ASSEMBLY, STATIONED, DEFENDING, WORKING, RESERVED, AWAITING }
internal data class CorpsDuty(
    val id:String?,val kind:CorpsKind,val defender:Boolean,val slot:Int,val hero:Int,val units:Map<String,Long>,
    val unitCount:Long,val pendingWounded:Long,val phase:CorpsPhase,val startedAtMs:Long,val deadline:Long?,
    val target:WorldPoint?,val position:WorldPoint?,val region:Int?
){
    fun phaseAt(now:Long):CorpsPhase=if(deadline!=null && now>=deadline)CorpsPhase.AWAITING else phase
}
internal data class CorpsSlot(val slot:Int,val editLocked:Boolean,val kind:CorpsKind?,val heroCommittedSlot:Int?)
internal data class CorpsReport(
    val id:String,val kind:CorpsKind,val atMs:Long,val status:String,val defender:Boolean,
    val unitCount:Long?,val wounded:Long?,val target:WorldPoint?,val region:Int?,val detail:String?,
    val ownScore:Long?=null,val opponentScore:Long?=null,val groupScore:Long?=null
)
internal class CorpsCommandSnapshot(board:JSONObject,serverMs:Long){
    private val raw=board.getJSONObject("command")
    private fun integer(o:JSONObject,key:String,max:Long=9_007_199_254_740_991L):Long {
        val value=o.get(key);require(value is Number)
        val n=value.toDouble();require(n in 0.0..max.toDouble() && n==value.toLong().toDouble())
        return value.toLong()
    }
    private fun nullable(o:JSONObject,key:String,max:Long=9_007_199_254_740_991L):Long? {
        require(o.has(key));return if(o.isNull(key))null else integer(o,key,max)
    }
    private fun string(o:JSONObject,key:String,max:Int=128):String {
        val value=o.get(key);require(value is String && value.length in 1..max);return value
    }
    private fun nullableString(o:JSONObject,key:String):String? {
        require(o.has(key));return if(o.isNull(key))null else string(o,key)
    }
    private fun point(o:JSONObject,key:String,whole:Boolean):WorldPoint?{
        require(o.has(key));if(o.isNull(key))return null
        val v=o.getJSONObject(key);require(v.length()==2 && v.get("x") is Number && v.get("y") is Number)
        val x=v.getDouble("x");val y=v.getDouble("y")
        require(x in 0.0..999.0 && y in 0.0..999.0)
        require(!whole || x==x.toInt().toDouble() && y==y.toInt().toDouble())
        return WorldPoint(x.toFloat(),y.toFloat())
    }
    private fun role(o:JSONObject):Boolean=when(string(o,"role")){
        "OWN"->false;"DEFENDER"->true;else->error("Unknown corps role")
    }
    private fun rows(key:String,max:Int):List<JSONObject>{
        val a=raw.getJSONArray(key);require(a.length()<=max)
        return (0 until a.length()).map{a.getJSONObject(it)}
    }
    val observedAt=integer(raw,"observedAtMs")
    val away=integer(raw,"away")
    val stationed=integer(raw,"stationed")
    val duties:List<CorpsDuty> = rows("duties",8).map { o->
        val kind=CorpsKind.valueOf(string(o,"kind"));val slot=integer(o,"slot",3).toInt();val hero=integer(o,"hero",10).toInt()
        val unitsRaw=o.getJSONObject("units");require(unitsRaw.length()<=40)
        val units=unitsRaw.keys().asSequence().associateWith{key->
            require(Regex("(INFANTRY|CAVALRY|ARCHER|SIEGE):([1-9]|10)").matches(key))
            integer(unitsRaw,key,10000).also{require(it>0L)}
        }
        val count=integer(o,"unitCount");val wounded=integer(o,"pendingWounded")
        val defender=role(o);val id=nullableString(o,"id");val started=integer(o,"startedAtMs")
        val deadline=nullable(o,"deadlineMs");val region=nullable(o,"region",15)?.toInt()
        require(units.values.sum()==count && wounded<=count && started<=observedAt && (deadline==null || deadline>=started))
        require((slot==0 && defender && hero==0 && count==0L) || (slot>0 && hero>0 && count>0L))
        require((id==null)==(kind==CorpsKind.GARRISON))
        require((region!=null)==(kind==CorpsKind.FRONTIER))
        val phase=CorpsPhase.valueOf(string(o,"phase"))
        val target=point(o,"target",true);val position=point(o,"position",false)
        require(!defender || kind in setOf(CorpsKind.CITY,CorpsKind.RALLY))
        when(kind){
            CorpsKind.CITY -> require(deadline!=null && target!=null && position!=null && phase in setOf(CorpsPhase.OUTBOUND,CorpsPhase.RETURNING,CorpsPhase.DEFENDING,CorpsPhase.AWAITING))
            CorpsKind.RALLY -> require(target!=null && position!=null && (deadline==null)==(phase==CorpsPhase.ASSEMBLY) && phase in setOf(CorpsPhase.ASSEMBLY,CorpsPhase.OUTBOUND,CorpsPhase.RETURNING,CorpsPhase.DEFENDING,CorpsPhase.AWAITING))
            CorpsKind.SUPPORT -> require(target!=null && position!=null && phase in setOf(CorpsPhase.OUTBOUND,CorpsPhase.RETURNING,CorpsPhase.STATIONED,CorpsPhase.AWAITING))
            CorpsKind.GARRISON -> require(deadline==null && target!=null && position==target && phase==CorpsPhase.STATIONED)
            CorpsKind.FRONTIER -> require(deadline!=null && target!=null && position!=null && phase in setOf(CorpsPhase.OUTBOUND,CorpsPhase.WORKING,CorpsPhase.RETURNING,CorpsPhase.AWAITING))
            CorpsKind.WILDLIFE -> require(deadline!=null && target!=null && position!=null && phase in setOf(CorpsPhase.OUTBOUND,CorpsPhase.WORKING,CorpsPhase.AWAITING))
            CorpsKind.CONTEST -> require(deadline!=null && target!=null && position==target && phase in setOf(CorpsPhase.RESERVED,CorpsPhase.AWAITING))
            CorpsKind.JOURNEY,CorpsKind.TRIAL -> require(deadline!=null && target==null && position==null && phase in setOf(CorpsPhase.WORKING,CorpsPhase.AWAITING))
        }
        CorpsDuty(id,kind,defender,slot,hero,units,count,wounded,phase,started,deadline,target,position,region)
    }
    val slots:List<CorpsSlot> = rows("slots",3).map{o->
        val slot=integer(o,"slot",3).toInt()
        val locked=o.get("editLocked");require(locked is Boolean && slot in 1..3)
        val kind=nullableString(o,"kind")?.let{CorpsKind.valueOf(it)}
        val heroSlot=nullable(o,"heroCommittedSlot",3)?.toInt()
        require(heroSlot==null || heroSlot in 1..3)
        CorpsSlot(slot,locked,kind,heroSlot)
    }
    val reports:List<CorpsReport> = rows("reports",24).map{o->
        val status=string(o,"status",40);require(Regex("[A-Z_]+").matches(status))
        val at=integer(o,"atMs");require(at<=observedAt)
        val count=nullable(o,"unitCount");val wounded=nullable(o,"wounded")
        require(count==null || wounded==null || wounded<=count)
        CorpsReport(string(o,"id"),CorpsKind.valueOf(string(o,"kind")),at,status,role(o),count,wounded,
            point(o,"target",true),nullable(o,"region",15)?.toInt(),nullableString(o,"detail"),
            if(o.has("ownScore"))nullable(o,"ownScore")else null,
            if(o.has("opponentScore"))nullable(o,"opponentScore")else null,
            if(o.has("groupScore"))nullable(o,"groupScore")else null)
    }
    init{
        require(integer(raw,"schema")==1L && observedAt==serverMs)
        val active=duties.filter{it.slot>0}
        require(active.map{it.slot}.distinct().size==active.size && active.map{it.hero}.distinct().size==active.size)
        require(duties.filter{it.kind!=CorpsKind.GARRISON}.sumOf{it.unitCount}==away)
        require(duties.filter{it.kind==CorpsKind.GARRISON}.sumOf{it.unitCount}==stationed)
        val totals=board.getJSONObject("totals")
        require(integer(totals,"away")==away && integer(totals,"stationed")==stationed)
        require(slots.map{it.slot}.sorted()==listOf(1,2,3))
        val templates=board.getJSONArray("formations")
        for(s in slots){
            val d=active.firstOrNull{it.slot==s.slot}
            val template=(0 until templates.length()).map{templates.getJSONObject(it)}.single{it.getInt("slot")==s.slot}
            val hero=template.getInt("hero")
            require(s.editLocked==(d!=null) && s.kind==d?.kind && s.heroCommittedSlot==active.firstOrNull{it.hero==hero}?.slot)
        }
        require(reports.zipWithNext().all{(a,b)->a.atMs>=b.atMs})
    }
}
