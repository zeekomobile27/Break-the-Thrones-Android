package com.zeekoltd.breakthethrones

import android.os.SystemClock
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.UUID

/** Shared receipt-backed client. Original Release requires the separate LIVE transport. */
class BackendDemoClient(private val journal: DemoSessionJournal? = null, private val local: LocalCouncilTransport? = null, private val stage: ConnectedCallableTransport? = null) {
    class ApiError(val status: String, message: String) : IOException(message)
    data class Snapshot(val state: JSONObject, val serverMs: Long, val receivedElapsedMs: Long, val derived: JSONObject) {
        val revision: Long get() = state.getLong("revision")
        fun remainingMs(deadline: Long): Long = (deadline - serverMs - (SystemClock.elapsedRealtime() - receivedElapsedMs)).coerceAtLeast(0)
    }
    data class Pending(val operationId: String, val revision: Long, val actionJson: String) {
        fun request() = JSONObject().put("operationId", operationId).put("expectedRevision", revision).put("action", JSONObject(actionJson))
    }
    private val journalOwner = Any()
    private var token: String? = null
    private var uid: String? = null
    private var refreshToken: String? = null
    private var current: Snapshot? = null
    private data class Queued(val name: String, val data: String)
    private var queued: Queued? = null
    private val queuedNames = setOf("joinWorld", "palaceAction", "gameAction", "donateAllianceProject", "allianceAction", "requestAllianceHelp", "giveAllianceHelp", "provinceAction", "allianceCharterAction", "royalCourtAction", "diplomacyAction", "royalDispatchAction", "claimCompensation")

    // All calls are serialized and intended for a worker thread. Only opt-in demo slots persist.
    @Synchronized fun signInNewDemo(): String {
        journal?.acquire(journalOwner)
        try { return signInNewDemoOwned() }
        catch (e: Exception) { journal?.release(journalOwner); throw e }
    }
    private fun signInNewDemoOwned(): String {
        check(stage == null && !BuildConfig.BTT_LIVE_SERVER && !BuildConfig.BTT_STAGE_PREVIEW)
        check(!hasPending()) { "Resolve pending operation before switching account" }
        check(journal?.read() == null) { "Resume the existing demo slot" }
        val result = post("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key", JSONObject().put("returnSecureToken", true), null)
        token = result.getString("idToken")
        uid = result.getString("localId")
        refreshToken = result.getString("refreshToken")
        current = null
        persist(null)
        return uid!!
    }
    @Synchronized fun openOrResumeDemo(): String {
        journal?.acquire(journalOwner)
        try { return openOwned() }
        catch (e: Exception) { journal?.release(journalOwner); throw e }
    }
    private fun openOwned(): String {
        if (BuildConfig.BTT_STAGE_PREVIEW && (stage == null || local != null))
            throw IOException("STAGE_TRANSPORT_REQUIRED")
        if (BuildConfig.BTT_LIVE_SERVER && (stage?.environment != "LIVE" || local != null))
            throw IOException("LIVE_TRANSPORT_REQUIRED")
        if (BuildConfig.BTT_STAGE_PREVIEW && stage?.environment != "STAGE") throw IOException("STAGE_TRANSPORT_REQUIRED")
        stage?.let { transport ->
            transport.open()
            val saved = journal?.read()
            if (saved != null) {
                check(saved.getInt("version") == 2 && saved.getString("uid") == transport.uid && saved.getString("project") == transport.project)
                queued = saved.optJSONObject("pending")?.let {
                    Queued(it.getString("name"), it.getString("data")).also { q -> check(q.name in queuedNames); JSONObject(q.data) }
                }
            }
            uid = transport.uid
            current = null
            return transport.uid
        }
        val saved = journal?.read() ?: return signInNewDemoOwned()
        check(saved.getInt("version") == 1)
        val savedUid = saved.getString("uid")
        val savedRefresh = saved.getString("refreshToken")
        val entry = saved.optJSONObject("pending")?.let {
            Queued(it.getString("name"), it.getString("data")).also { q ->
                check(q.name in queuedNames)
                JSONObject(q.data)
            }
        }
        // No fallback to a new account if the original emulator account was deleted/reset.
        uid = savedUid; refreshToken = savedRefresh; queued = entry; current = null
        refreshSession()
        return savedUid
    }
    private fun persist(next: Queued?) {
        journal?.assertOwner(journalOwner)
        val record = JSONObject().put("version", if (stage == null) 1 else 2).put("uid", requireNotNull(uid))
        if (stage == null) record.put("refreshToken", requireNotNull(refreshToken)) else record.put("project", stage.project)
        journal?.write(record.put("pending", next?.let { JSONObject().put("name", it.name).put("data", it.data) } ?: JSONObject.NULL))
        queued = next
    }
    private fun refreshSession() {
        val form = "grant_type=refresh_token&refresh_token=" + URLEncoder.encode(requireNotNull(refreshToken), "UTF-8")
        val result = postBody("http://127.0.0.1:9099/securetoken.googleapis.com/v1/token?key=demo-key", form, "application/x-www-form-urlencoded", null)
        check(result.getString("user_id") == uid) { "Demo account mismatch" }
        refreshToken = result.getString("refresh_token")
        token = result.getString("id_token")
        persist(queued)
    }
    private fun enqueue(name: String, request: JSONObject): JSONObject {
        check(!hasPending()) { "Resolve pending operation first" }
        require(name in queuedNames)
        val enveloped = JSONObject(request.toString()).put("requestId", UUID.randomUUID().toString())
        persist(Queued(name, enveloped.toString()))
        return submitPending(checkFirst = false)
    }
    @Synchronized fun snapshot(): Snapshot? = current?.let { it.copy(state = JSONObject(it.state.toString()), derived = JSONObject(it.derived.toString())) }
    @Synchronized fun accountProfile(): JSONObject {
        check(BuildConfig.BTT_LIVE_SERVER && stage?.environment == "LIVE")
        return call("getLiveProfile",JSONObject())
    }
    @Synchronized fun sync(): Snapshot {
        check(!hasPending()) { "Resolve pending operation first" }
        accept(call("syncState", JSONObject())); return snapshot()!!
    }
    @Synchronized fun catalog(): JSONObject = call("getCatalog", JSONObject())
    @Synchronized fun recoveryStatus(): JSONObject = call("getRecoveryStatus", JSONObject())
    // Idempotent server-side repair of disposable queue records; never an economic mutation.
    @Synchronized fun recoverDeadlines(): JSONObject {
        check(!hasPending()) { "Resolve pending operation first" }
        return call("recoverDeadlines", JSONObject())
    }
    @Synchronized fun join(): Snapshot {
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
    @Synchronized fun royalMailSummary(): JSONObject = call("getRoyalDispatches", JSONObject().put("summary", true))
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
    /** Mutating calls reuse their exact request after transport failure, including a restored demo slot. */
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
    @Synchronized fun preview(action: JSONObject): JSONObject {
        check(!hasPending())
        return call("previewGameAction", JSONObject().put("action", JSONObject(action.toString())).put("expectedRevision", requireNotNull(current).revision))
    }
    @Synchronized fun execute(action: JSONObject): JSONObject = enqueue("gameAction", Pending(UUID.randomUUID().toString(), requireNotNull(current).revision, action.toString()).request())
    @Synchronized fun hasPending(): Boolean = queued != null
    @Synchronized fun pendingStatus(): JSONObject {
        val q = requireNotNull(queued)
        if (!JSONObject(q.data).has("requestId")) return JSONObject().put("status", "LEGACY").put("method", q.name)
        val receipt = journalStatus(q, close = false)
        if (receipt.getString("status") == "CLOSED") { persist(null); current = null }
        return receipt
    }
    @Synchronized fun closePending(): JSONObject {
        val q = requireNotNull(queued)
        if (!JSONObject(q.data).has("requestId")) return JSONObject().put("status", "LEGACY").put("method", q.name)
        val receipt = journalStatus(q, close = true)
        if (receipt.getString("status") == "CLOSED") { persist(null); current = null }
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
        return response.put("replayed", true).put("acceptedReceipt", true)
    }
    private fun checkPendingReceipt(q: Queued): JSONObject? = when (journalStatus(q, close = false).getString("status")) {
        "ACCEPTED" -> recoverAccepted()
        "NOT_FOUND" -> null // an earlier attempt could still be in flight; retry exactly
        "CLOSED" -> { persist(null); current = null; throw ApiError("FAILED_PRECONDITION", "JOURNAL_CLOSED") }
        "CONFLICT" -> throw ApiError("FAILED_PRECONDITION", "JOURNAL_ID_REUSED")
        else -> throw ApiError("UNAVAILABLE", "JOURNAL_RECEIPT_INCONSISTENT")
    }
    @Synchronized fun retryPending(): JSONObject = submitPending(checkFirst = true)
    private fun submitPending(checkFirst: Boolean): JSONObject {
        val q = requireNotNull(queued)
        val payload = JSONObject(q.data)
        val enveloped = payload.has("requestId")
        if (enveloped && checkFirst) checkPendingReceipt(q)?.let { return it }
        try {
            val response = call(q.name, payload)
            if (enveloped) {
                check(validateReceipt(q, response.getJSONObject("journalReceipt")) == "ACCEPTED")
            }
            if (q.name in setOf("gameAction", "donateAllianceProject", "joinWorld", "palaceAction", "provinceAction", "allianceCharterAction")) accept(response)
            persist(null)
            return response
        } catch (e: ApiError) {
            val reason = e.message.orEmpty()
            if (!enveloped) {
                // Never attach a new ID to an ambiguous request from an older APK.
                if (PendingOperationPolicy.legacyCanDiscard(e.status, reason)) persist(null)
                throw e
            }
            if (reason == "JOURNAL_ALREADY_ACCEPTED" || reason == "JOURNAL_CLOSED") {
                checkPendingReceipt(q)?.let { return it }
                throw e
            }
            if (PendingOperationPolicy.mayFenceRejection(e.status, reason)) {
                // Only an atomic fence proves the operation cannot still commit.
                when (journalStatus(q, close = true).getString("status")) {
                    "ACCEPTED" -> return recoverAccepted()
                    "CLOSED" -> { persist(null); current = null }
                    "CONFLICT" -> throw ApiError("FAILED_PRECONDITION", "JOURNAL_ID_REUSED")
                    else -> throw ApiError("UNAVAILABLE", "JOURNAL_RECEIPT_INCONSISTENT")
                }
            }
            throw e
        }
    }
    @Synchronized fun advancePracticeHours(hours: Int) { check(!hasPending()); requireNotNull(local).advanceHours(hours) }
    @Synchronized fun close() { 
        try { local?.close() } finally {
            token = null; uid = null; refreshToken = null; current = null; queued = null
            journal?.release(journalOwner)
        }
    }
    private fun accept(result: JSONObject) {
        val state = result.getJSONObject("state")
        check(state.getInt("schemaVersion") == 2)
        val rev = state.getLong("revision")
        check(rev >= (current?.revision ?: 0L)) { "Stale state" }
        current = Snapshot(JSONObject(state.toString()), result.getLong("serverTimeMs"), SystemClock.elapsedRealtime(), JSONObject(result.getJSONObject("derived").toString()))
    }
    private fun call(name: String, data: JSONObject): JSONObject {
        journal?.assertOwner(journalOwner)
        check(name in setOf("getLiveProfile", "syncState", "getCatalog", "getPendingOperation", "closePendingOperation", "getRecoveryStatus", "recoverDeadlines", "getKingdoms", "getRoyalCourt", "royalCourtAction", "getRoyalDispatches", "royalDispatchAction", "getCompensations", "claimCompensation", "joinWorld", "getSector", "getSectorTraffic", "getWorldTile", "getRegionalSeat", "previewGameAction", "gameAction", "getPalace", "getPalacePrizes", "getPalaceSiegeReport", "getFrontierRegion", "getAllianceExchange", "getAllianceDiplomacy", "getAllianceRally", "diplomacyAction", "palaceAction", "getAlliance", "getAllianceDirectory", "allianceAction", "getAllianceDashboard", "getAllianceTerritory", "getAllianceProjects", "donateAllianceProject", "getAllianceHelp", "requestAllianceHelp", "giveAllianceHelp", "getRoyalEvents", "getAllianceCharters", "previewAllianceCharter", "allianceCharterAction", "getProvince", "previewProvinceAction", "provinceAction"))
        if (name == "getLiveProfile") check(BuildConfig.BTT_LIVE_SERVER && stage?.environment == "LIVE")
        stage?.let { return it.call(name, data) }
        check(!BuildConfig.BTT_LIVE_SERVER && !BuildConfig.BTT_STAGE_PREVIEW)
        val url = "http://127.0.0.1:5001/demo-break-the-thrones/europe-west1/$name"
        val body = JSONObject().put("data", data)
        return try { post(url, body, requireNotNull(token)).getJSONObject("result") }
        catch (e: ApiError) {
            if (e.status != "UNAUTHENTICATED" || journal == null) throw e
            refreshSession()
            post(url, body, requireNotNull(token)).getJSONObject("result")
        }
    }
    private fun post(address: String, body: JSONObject, bearer: String?): JSONObject =
        postBody(address, body.toString(), "application/json", bearer)
    private fun postBody(address: String, body: String, contentType: String, bearer: String?): JSONObject {
        local?.let { return it.post(address, body, bearer) }
        val conn = URL(address).openConnection() as HttpURLConnection
        try {
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 10000; conn.readTimeout = 30000
            conn.requestMethod = "POST"; conn.doOutput = true
            conn.setRequestProperty("Content-Type", contentType)
            bearer?.let { conn.setRequestProperty("Authorization", "Bearer $it") }
            conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            val input = (if (code in 200..299) conn.inputStream else conn.errorStream) ?: throw IOException("HTTP $code")
            val result = input.bufferedReader(Charsets.UTF_8).use { JSONObject(it.readText()) }
            val error = result.optJSONObject("error")
            if (error != null) throw ApiError(error.optString("status", "UNKNOWN"), error.optString("message", "API error"))
            if (code !in 200..299) throw IOException("HTTP $code")
            return result
        } finally { conn.disconnect() }
    }
}
