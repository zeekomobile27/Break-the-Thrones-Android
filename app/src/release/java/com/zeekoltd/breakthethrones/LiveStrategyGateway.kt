package com.zeekoltd.breakthethrones

import android.content.Context
import android.os.SystemClock
import org.json.JSONObject
import java.io.IOException
import java.util.UUID

/** Original Release only. Server snapshots are held in memory; only the exact pending
 * request (no game snapshot, token or credentials) is persisted per verified account. */
class LiveStrategyGateway internal constructor(private val transport: ConnectedCallableTransport, context: Context, private val displayScope: LiveGameMemory.Scope? = null) : StrategyGateway {
    init { check(BuildConfig.BTT_LIVE_SERVER && transport.environment == "LIVE" && transport.project == "break-the-thrones") }
    private val journal = LiveOperationJournal(context, transport.journalSlot())
    private val journalOwner = Any()
    private var opened = false
    private var closed = false
    private var current: StrategySnapshot? = null
    private var acceptedSnapshotAvailable = false
    private data class Queued(val name: String, val data: String)
    private data class Pending(val operationId: String, val revision: Long, val actionJson: String) {
        fun request() = JSONObject().put("operationId", operationId).put("expectedRevision", revision).put("action", JSONObject(actionJson))
    }
    private var queued: Queued? = null
    private val queuedNames = setOf("joinWorld", "palaceAction", "gameAction", "donateAllianceProject", "allianceAction", "requestAllianceHelp", "giveAllianceHelp", "provinceAction", "allianceCharterAction", "royalCourtAction", "diplomacyAction", "royalDispatchAction", "claimCompensation")

    @Synchronized override fun openProfile(): String {
        check(!closed) { "ENGINE_CLOSED" }
        if (opened) return transport.uid
        journal.acquire(journalOwner)
        try {
            transport.open()
            val saved = journal.read()
            if (saved != null) {
                check(saved.getInt("version") == 2 && saved.getString("uid") == transport.uid && saved.getString("project") == transport.project && !saved.has("refreshToken"))
                queued = saved.optJSONObject("pending")?.let {
                    Queued(it.getString("name"), it.getString("data")).also { q ->
                        check(q.name in queuedNames)
                        check(JSONObject(q.data).getString("requestId").isNotBlank())
                    }
                }
            }
            opened = true
            displayScope?.let { LiveGameMemory.pending(it, queued != null) }
            return transport.uid
        } catch (e: Exception) {
            journal.release(journalOwner)
            throw e
        }
    }
    private fun persist(next: Queued?) {
        journal.assertOwner(journalOwner)
        val record = JSONObject().put("version", 2).put("uid", transport.uid).put("project", transport.project)
        journal.write(record.put("pending", next?.let { JSONObject().put("name", it.name).put("data", it.data) } ?: JSONObject.NULL))
        queued = next
        displayScope?.let { LiveGameMemory.pending(it, next != null) }
    }
    private fun enqueue(name: String, request: JSONObject): JSONObject {
        check(!hasPending()) { "Resolve pending operation first" }
        acceptedSnapshotAvailable = false
        require(name in queuedNames)
        val enveloped = JSONObject(request.toString()).put("requestId", UUID.randomUUID().toString())
        persist(Queued(name, enveloped.toString()))
        return submitPending(checkFirst = false)
    }
    @Synchronized override fun snapshot(): StrategySnapshot? = current?.let { it.copy(state = JSONObject(it.state.toString()), derived = JSONObject(it.derived.toString())) }
    @Synchronized override fun accountProfile(): JSONObject {
        check(BuildConfig.BTT_LIVE_SERVER && transport.environment == "LIVE")
        return call("getLiveProfile",JSONObject())
    }
    @Synchronized override fun sync(): StrategySnapshot {
        check(!hasPending()) { "Resolve pending operation first" }
        acceptedSnapshotAvailable = false
        accept(call("syncState", JSONObject())); return snapshot()!!
    }
    @Synchronized override fun syncAfterAcceptedMutation(): StrategySnapshot {
        check(!hasPending()) { "Resolve pending operation first" }
        val confirmed = current?.takeIf { acceptedSnapshotAvailable && LiveReadPolicy.fresh(it.receivedElapsedMs,SystemClock.elapsedRealtime(),5_000L) }
        acceptedSnapshotAvailable = false
        return if(confirmed!=null) snapshot()!! else sync()
    }
    @Synchronized override fun catalog(): JSONObject = call("getCatalog", JSONObject())
    @Synchronized override fun recoveryStatus(): JSONObject = call("getRecoveryStatus", JSONObject())
    // Idempotent server-side repair of disposable queue records; never an economic mutation.
    @Synchronized override fun recoverDeadlines(): JSONObject {
        check(!hasPending()) { "Resolve pending operation first" }
        return call("recoverDeadlines", JSONObject())
    }
    @Synchronized fun joinWorld(): StrategySnapshot {
        check(!hasPending()); enqueue("joinWorld", JSONObject()); return snapshot()!!
    }
    @Synchronized fun regionalSeat(region:Int,awardWeek:Long?):JSONObject = call("getRegionalSeat",JSONObject().put("region",region).put("awardWeek",awardWeek ?: JSONObject.NULL))
    @Synchronized fun worldTile(x:Int,y:Int):JSONObject = call("getWorldTile",JSONObject().put("x",x).put("y",y))
    @Synchronized fun sector(cx: Int, cy: Int, after: String? = null): JSONObject = call("getSector", JSONObject().put("cx", cx).put("cy", cy).put("after", after ?: JSONObject.NULL))
    @Synchronized fun sectorTraffic(cx:Int,cy:Int):JSONObject = call("getSectorTraffic",JSONObject().put("cx",cx).put("cy",cy))
    /** Palace actions are idempotent for a given week and cannot accept a client score. */
    @Synchronized fun kingdoms(): JSONObject = call("getKingdoms", JSONObject())
    @Synchronized fun compensations(): JSONObject = call("getCompensations", JSONObject())
    @Synchronized fun claimCompensation(id:String,revision:Long): JSONObject = enqueue("claimCompensation", JSONObject().put("campaignId",id).put("expectedRevision",revision))
    @Synchronized fun royalDispatches(): JSONObject = call("getRoyalDispatches", JSONObject())
    @Synchronized override fun royalMailSummary(): JSONObject = call("getRoyalDispatches", JSONObject().put("summary", true))
    @Synchronized fun royalDispatchAction(command: JSONObject): JSONObject = enqueue("royalDispatchAction", JSONObject(command.toString()))
    @Synchronized fun royalCourt(): JSONObject = call("getRoyalCourt", JSONObject())
    @Synchronized fun royalCourtAction(command: JSONObject): JSONObject = enqueue("royalCourtAction", JSONObject().put("operationId", UUID.randomUUID().toString()).put("command", JSONObject(command.toString())))
    @Synchronized fun allianceExchange(marketTag: String? = null): JSONObject = call("getAllianceExchange", JSONObject().apply { if (marketTag != null) put("marketTag",marketTag) })
    @Synchronized fun allianceRally(): JSONObject = call("getAllianceRally", JSONObject())
    @Synchronized fun diplomacy(partner: String? = null): JSONObject = call("getAllianceDiplomacy", JSONObject().put("partner",partner ?: JSONObject.NULL))
    @Synchronized fun diplomacyAction(command: JSONObject): JSONObject = enqueue("diplomacyAction", JSONObject().put("operationId",UUID.randomUUID().toString()).put("command",JSONObject(command.toString())))
    @Synchronized fun palaceSiegeReport(weekId: Long): JSONObject = call("getPalaceSiegeReport", JSONObject().put("weekId", weekId))
    @Synchronized fun palacePrizes(weekId: Long): JSONObject = call("getPalacePrizes", JSONObject().put("weekId", weekId))
    @Synchronized fun palace(): JSONObject = call("getPalace", JSONObject())
    @Synchronized fun palaceAction(type: String, weekId: Long): JSONObject {
        check(!hasPending()) { "Resolve pending game operation first" }
        require(type == "JOIN" || type == "RECORD")
        require(weekId >= 0L)
        return enqueue("palaceAction", JSONObject().put("type", type).put("weekId", weekId))
    }
    /** Read-only alliance view; null loads the current membership, never player-save data. */
    @Synchronized fun alliance(tag: String? = null): JSONObject =
        call("getAlliance", JSONObject().put("tag", tag ?: JSONObject.NULL))
    @Synchronized fun allianceDirectory(prefix: String = "", after: String? = null): JSONObject =
        call("getAllianceDirectory", JSONObject().put("prefix", prefix).put("after", after ?: JSONObject.NULL))
    /** Mutating calls reuse their exact request after transport failure, including a restored server account. */
    @Synchronized fun allianceAction(operationId: String, command: JSONObject): JSONObject =
        enqueue("allianceAction", JSONObject().put("operationId", operationId).put("command", JSONObject(command.toString())))
    @Synchronized fun allianceDashboard(): JSONObject = call("getAllianceDashboard", JSONObject())
    @Synchronized fun allianceTerritory(page:Int): JSONObject = call("getAllianceTerritory", JSONObject().put("page",page))
    @Synchronized fun allianceProjects(): JSONObject = call("getAllianceProjects", JSONObject())
    @Synchronized fun donateAllianceProject(operationId: String, donation: JSONObject): JSONObject =
        enqueue("donateAllianceProject", JSONObject().put("operationId", operationId).put("donation", JSONObject(donation.toString())))
    @Synchronized fun allianceHelp(): JSONObject = call("getAllianceHelp", JSONObject())
    @Synchronized fun requestAllianceHelp(jobId: String): JSONObject = enqueue("requestAllianceHelp", JSONObject().put("jobId", jobId))
    @Synchronized fun giveAllianceHelp(ownerId: String, jobId: String): JSONObject =
        enqueue("giveAllianceHelp", JSONObject().put("ownerId", ownerId).put("jobId", jobId))
    @Synchronized fun allianceCharters(after:String?): JSONObject = call("getAllianceCharters",JSONObject().put("after",after?:JSONObject.NULL))
    @Synchronized fun previewAllianceCharter(command:JSONObject,revision:Long):JSONObject = call("previewAllianceCharter",JSONObject().put("command",JSONObject(command.toString())).put("expectedRevision",revision))
    @Synchronized fun allianceCharterAction(command:JSONObject,revision:Long):JSONObject = enqueue("allianceCharterAction",JSONObject().put("operationId",UUID.randomUUID().toString()).put("command",JSONObject(command.toString())).put("expectedRevision",revision))
    @Synchronized fun royalEvents(): JSONObject = call("getRoyalEvents", JSONObject())
    @Synchronized fun frontierRegion(region: Int): JSONObject = call("getFrontierRegion", JSONObject().put("region", region))
    @Synchronized fun province(region: Int): JSONObject = call("getProvince", JSONObject().put("region", region))
    private fun provinceRequest(command: JSONObject, revision: Long, provinceRevision: Long) = JSONObject()
        .put("command", JSONObject(command.toString())).put("expectedRevision", revision).put("expectedProvinceRevision", provinceRevision)
    @Synchronized fun previewProvince(command: JSONObject, revision: Long, provinceRevision: Long): JSONObject {
        check(!hasPending())
        return call("previewProvinceAction", provinceRequest(command, revision, provinceRevision))
    }
    @Synchronized fun provinceAction(command: JSONObject, revision: Long, provinceRevision: Long): JSONObject =
        enqueue("provinceAction", provinceRequest(command, revision, provinceRevision).put("operationId", UUID.randomUUID().toString()))
    @Synchronized override fun preview(action: JSONObject): JSONObject {
        check(!hasPending())
        return call("previewGameAction", JSONObject().put("action", JSONObject(action.toString())).put("expectedRevision", requireNotNull(current).revision))
    }
    @Synchronized override fun executeAtRevision(action:JSONObject,expectedRevision:Long):JSONObject {
        if(current?.revision!=expectedRevision)throw StrategyApiError("ABORTED","REVISION_CONFLICT")
        return execute(action)
    }
    @Synchronized override fun execute(action: JSONObject): JSONObject = enqueue("gameAction", Pending(UUID.randomUUID().toString(), requireNotNull(current).revision, action.toString()).request())
    @Synchronized override fun hasPending(): Boolean = queued != null
    @Synchronized override fun pendingStatus(): JSONObject {
        val q = requireNotNull(queued)
        check(JSONObject(q.data).has("requestId")) { "LIVE_JOURNAL_INVALID" }
        val receipt = journalStatus(q, close = false)
        if (receipt.getString("status") == "CLOSED") { persist(null); current = null; displayScope?.let { LiveGameMemory.invalidateSnapshot(it) } }
        return receipt
    }
    @Synchronized override fun closePending(): JSONObject {
        val q = requireNotNull(queued)
        check(JSONObject(q.data).has("requestId")) { "LIVE_JOURNAL_INVALID" }
        val receipt = journalStatus(q, close = true)
        if (receipt.getString("status") == "CLOSED") { persist(null); current = null; displayScope?.let { LiveGameMemory.invalidateSnapshot(it) } }
        return receipt
    }
    private fun validateReceipt(q: Queued, receipt: JSONObject): String {
        val status = receipt.getString("status")
        check(PendingOperationPolicy.validReceipt(status, receipt.getString("method"), receipt.getString("requestId"),
            q.name, JSONObject(q.data).getString("requestId"))) { "JOURNAL_RECEIPT_INCONSISTENT" }
        return status
    }
    private fun journalStatus(q: Queued, close: Boolean): JSONObject {
        val result = call(if (close) "closePendingOperation" else "getPendingOperation",
            JSONObject().put("method", q.name).put("request", JSONObject(q.data)))
        validateReceipt(q, result)
        return result
    }
    private fun recoverAccepted(): JSONObject {
        // Do not use the saved revision or an old response. Keep the pending
        // envelope until a fresh authoritative snapshot was actually accepted.
        val response = call("syncState", JSONObject())
        accept(response)
        persist(null)
        acceptedSnapshotAvailable = true
        return response.put("replayed", true).put("acceptedReceipt", true)
    }
    private fun checkPendingReceipt(q: Queued): JSONObject? = when (journalStatus(q, close = false).getString("status")) {
        "ACCEPTED" -> recoverAccepted()
        "NOT_FOUND" -> null // an earlier attempt could still be in flight; retry exactly
        "CLOSED" -> { persist(null); current = null; displayScope?.let { LiveGameMemory.invalidateSnapshot(it) }; throw StrategyApiError("FAILED_PRECONDITION", "JOURNAL_CLOSED") }
        "CONFLICT" -> throw StrategyApiError("FAILED_PRECONDITION", "JOURNAL_ID_REUSED")
        else -> throw StrategyApiError("UNAVAILABLE", "JOURNAL_RECEIPT_INCONSISTENT")
    }
    @Synchronized override fun retryPending(): JSONObject = submitPending(checkFirst = true)
    private fun submitPending(checkFirst: Boolean): JSONObject {
        acceptedSnapshotAvailable = false
        val q = requireNotNull(queued)
        val payload = JSONObject(q.data)
        check(payload.has("requestId")) { "LIVE_JOURNAL_INVALID" }
        if (checkFirst) checkPendingReceipt(q)?.let { return it }
        try {
            val response = call(q.name, payload)
            check(validateReceipt(q, response.getJSONObject("journalReceipt")) == "ACCEPTED")
            val hasState=q.name in setOf("gameAction", "donateAllianceProject", "joinWorld", "palaceAction", "provinceAction", "allianceCharterAction")
            if (hasState) accept(response)
            persist(null)
            acceptedSnapshotAvailable=hasState && !checkFirst && !response.optBoolean("replayed")
            return response
        } catch (e: StrategyApiError) {
            val reason = e.message.orEmpty()
            if (reason == "JOURNAL_ALREADY_ACCEPTED" || reason == "JOURNAL_CLOSED") {
                checkPendingReceipt(q)?.let { return it }
                throw e
            }
            if (PendingOperationPolicy.mayFenceRejection(e.status, reason)) {
                // Only an atomic fence proves the operation cannot still commit.
                when (journalStatus(q, close = true).getString("status")) {
                    "ACCEPTED" -> return recoverAccepted()
                    "CLOSED" -> { persist(null); current = null; displayScope?.let { LiveGameMemory.invalidateSnapshot(it) } }
                    "CONFLICT" -> throw StrategyApiError("FAILED_PRECONDITION", "JOURNAL_ID_REUSED")
                    else -> throw StrategyApiError("UNAVAILABLE", "JOURNAL_RECEIPT_INCONSISTENT")
                }
            }
            throw e
        }
    }
    /** Shared UI exposes this only in practice. Never advances real server time. */
    fun advancePracticeHours(hours: Int): Unit = throw IOException("PRACTICE_UNAVAILABLE")
    @Synchronized override fun close() {
        closed = true; opened = false; current = null; queued = null; acceptedSnapshotAvailable = false
        journal.release(journalOwner)
    }
    private fun accept(result: JSONObject) {
        val state = result.getJSONObject("state")
        check(state.getInt("schemaVersion") == 2)
        val rev = state.getLong("revision")
        check(rev >= (current?.revision ?: 0L)) { "Stale state" }
        current = StrategySnapshot(JSONObject(state.toString()), result.getLong("serverTimeMs"), SystemClock.elapsedRealtime(), JSONObject(result.getJSONObject("derived").toString()))
        displayScope?.let { scope -> LiveGameMemory.publish(scope, requireNotNull(snapshot())) ; LiveGameMemory.pending(scope, queued != null) }
    }
    private fun call(name: String, data: JSONObject): JSONObject {
        check(opened && !closed) { "ENGINE_CLOSED" }
        journal.assertOwner(journalOwner)
        check(name in setOf("getLiveProfile", "syncState", "getCatalog", "getPendingOperation", "closePendingOperation", "getRecoveryStatus", "recoverDeadlines", "getKingdoms", "getRoyalCourt", "royalCourtAction", "getRoyalDispatches", "royalDispatchAction", "getCompensations", "claimCompensation", "joinWorld", "getSector", "getSectorTraffic", "getWorldTile", "getRegionalSeat", "previewGameAction", "gameAction", "getPalace", "getPalacePrizes", "getPalaceSiegeReport", "getFrontierRegion", "getAllianceExchange", "getAllianceDiplomacy", "getAllianceRally", "diplomacyAction", "palaceAction", "getAlliance", "getAllianceDirectory", "allianceAction", "getAllianceDashboard", "getAllianceTerritory", "getAllianceProjects", "donateAllianceProject", "getAllianceHelp", "requestAllianceHelp", "giveAllianceHelp", "getRoyalEvents", "getAllianceCharters", "previewAllianceCharter", "allianceCharterAction", "getProvince", "previewProvinceAction", "provinceAction"))
        return transport.call(name, data)
    }
}
