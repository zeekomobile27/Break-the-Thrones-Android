package com.zeekoltd.breakthethrones

import android.os.SystemClock
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

/** Debug source set only. No production Firebase SDK, credentials, GameState or cloud save access. */
class BackendDemoClient {
    class ApiError(val status: String, message: String) : IOException(message)
    data class Snapshot(val state: JSONObject, val serverMs: Long, val receivedElapsedMs: Long, val derived: JSONObject) {
        val revision: Long get() = state.getLong("revision")
        fun remainingMs(deadline: Long): Long = (deadline - serverMs - (SystemClock.elapsedRealtime() - receivedElapsedMs)).coerceAtLeast(0)
    }
    data class Pending(val operationId: String, val revision: Long, val actionJson: String) {
        fun request() = JSONObject().put("operationId", operationId).put("expectedRevision", revision).put("action", JSONObject(actionJson))
    }
    private var token: String? = null
    private var uid: String? = null
    private var current: Snapshot? = null
    private var pending: Pending? = null
    private data class PendingDonation(val operationId: String, val donationJson: String) {
        fun request() = JSONObject().put("operationId", operationId).put("donation", JSONObject(donationJson))
    }
    private var pendingDonation: PendingDonation? = null

    // All calls are serialized and intended for a worker thread. Tokens stay in memory only.
    @Synchronized fun signInNewDemo(): String {
        check(!hasPending()) { "Resolve pending operation before switching account" }
        val result = post("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key", JSONObject().put("returnSecureToken", true), null)
        token = result.getString("idToken")
        uid = result.getString("localId")
        current = null
        return uid!!
    }
    @Synchronized fun snapshot(): Snapshot? = current?.let { it.copy(state = JSONObject(it.state.toString()), derived = JSONObject(it.derived.toString())) }
    @Synchronized fun sync(): Snapshot {
        check(!hasPending()) { "Resolve pending operation first" }
        accept(call("syncState", JSONObject())); return snapshot()!!
    }
    @Synchronized fun catalog(): JSONObject = call("getCatalog", JSONObject())
    @Synchronized fun join(): Snapshot {
        check(!hasPending()); accept(call("joinWorld", JSONObject())); return snapshot()!!
    }
    @Synchronized fun sector(cx: Int, cy: Int, after: String? = null): JSONObject = call("getSector", JSONObject().put("cx", cx).put("cy", cy).put("after", after ?: JSONObject.NULL))
    /** Palace actions are idempotent for a given week and cannot accept a client score. */
    @Synchronized fun palace(): JSONObject = call("getPalace", JSONObject())
    @Synchronized fun palaceAction(type: String, weekId: Long): JSONObject {
        check(!hasPending()) { "Resolve pending game operation first" }
        require(type == "JOIN" || type == "RECORD")
        require(weekId >= 0L)
        val result = call("palaceAction", JSONObject().put("type", type).put("weekId", weekId))
        accept(result)
        return result
    }
    /** Read-only alliance view; null loads the current membership, never player-save data. */
    @Synchronized fun alliance(tag: String? = null): JSONObject =
        call("getAlliance", JSONObject().put("tag", tag ?: JSONObject.NULL))
    /** The caller must keep the same operation ID and exact command for a transport retry. */
    @Synchronized fun allianceAction(operationId: String, command: JSONObject): JSONObject {
        check(!hasPending()) { "Resolve pending game operation first" }
        return call("allianceAction", JSONObject().put("operationId", operationId)
            .put("command", JSONObject(command.toString())))
    }
    /** Virtual resource contributions only. Confirm exact amount and stage before calling.
     * On transport failure, retryPending reuses the exact request held in memory.
     */
    @Synchronized fun allianceProjects(): JSONObject = call("getAllianceProjects", JSONObject())
    @Synchronized fun donateAllianceProject(operationId: String, donation: JSONObject): JSONObject {
        check(!hasPending()) { "Resolve pending game operation first" }
        pendingDonation = PendingDonation(operationId, donation.toString())
        return retryPending()
    }
    @Synchronized fun preview(action: JSONObject): JSONObject {
        check(!hasPending())
        return call("previewGameAction", JSONObject().put("action", JSONObject(action.toString())).put("expectedRevision", requireNotNull(current).revision))
    }
    @Synchronized fun execute(action: JSONObject): JSONObject {
        check(!hasPending()) { "Retry existing operation first" }
        pending = Pending(UUID.randomUUID().toString(), requireNotNull(current).revision, action.toString())
        return retryPending()
    }
    @Synchronized fun hasPending(): Boolean = pending != null || pendingDonation != null
    @Synchronized fun retryPending(): JSONObject {
        val donation = pendingDonation
        val request = donation?.request() ?: requireNotNull(pending).request()
        val name = if (donation != null) "donateAllianceProject" else "gameAction"
        try {
            val response = call(name, request)
            accept(response)
            pending = null
            pendingDonation = null
            return response
        } catch (e: ApiError) {
            // Only definite server rejections permit a new operation ID. Transport/unknown errors keep it.
            if (e.status in setOf("INVALID_ARGUMENT", "FAILED_PRECONDITION", "ABORTED", "ALREADY_EXISTS")) {
                pending = null
                pendingDonation = null
            }
            throw e
        }
    }
    @Synchronized fun close() { token = null; uid = null; current = null; pending = null; pendingDonation = null }
    private fun accept(result: JSONObject) {
        val state = result.getJSONObject("state")
        check(state.getInt("schemaVersion") == 2)
        val rev = state.getLong("revision")
        check(rev >= (current?.revision ?: 0L)) { "Stale state" }
        current = Snapshot(JSONObject(state.toString()), result.getLong("serverTimeMs"), SystemClock.elapsedRealtime(), JSONObject(result.getJSONObject("derived").toString()))
    }
    private fun call(name: String, data: JSONObject): JSONObject {
        check(name in setOf("syncState", "getCatalog", "joinWorld", "getSector", "previewGameAction", "gameAction", "getPalace", "palaceAction", "getAlliance", "allianceAction", "getAllianceProjects", "donateAllianceProject"))
        return post("http://127.0.0.1:5001/demo-break-the-thrones/us-central1/$name", JSONObject().put("data", data), requireNotNull(token)).getJSONObject("result")
    }
    private fun post(address: String, body: JSONObject, bearer: String?): JSONObject {
        val conn = URL(address).openConnection() as HttpURLConnection
        try {
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 10000; conn.readTimeout = 30000
            conn.requestMethod = "POST"; conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json")
            bearer?.let { conn.setRequestProperty("Authorization", "Bearer $it") }
            conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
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
