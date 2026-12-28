package com.zeekoltd.breakthethrones

import android.os.SystemClock
import org.json.JSONObject
import java.io.IOException

class StrategyApiError(val status: String, message: String) : IOException(message)
data class StrategySnapshot(val state: JSONObject, val serverMs: Long, val receivedElapsedMs: Long, val derived: JSONObject) {
    val revision: Long get() = state.getLong("revision")
    fun remainingMs(deadline: Long): Long = (deadline - serverMs - (SystemClock.elapsedRealtime() - receivedElapsedMs)).coerceAtLeast(0)
}
/** Worker-thread calls except close; no UI should know the transport or storage. */
interface StrategyGateway {
    fun openProfile(): String
    fun snapshot(): StrategySnapshot?
    fun sync(): StrategySnapshot
    fun syncAfterAcceptedMutation(): StrategySnapshot = sync()
    fun catalog(): JSONObject
    fun preview(action: JSONObject): JSONObject
    fun execute(action: JSONObject): JSONObject
    fun executeAtRevision(action: JSONObject, expectedRevision: Long): JSONObject {
        if(snapshot()?.revision != expectedRevision)throw StrategyApiError("ABORTED","REVISION_CONFLICT")
        return execute(action)
    }
    fun hasPending(): Boolean
    fun accountProfile(): JSONObject = throw IOException("PROFILE_UNAVAILABLE")
    fun royalMailSummary(): JSONObject = throw IOException("MAIL_SUMMARY_UNAVAILABLE")
    fun recoveryStatus(): JSONObject = throw IOException("RECOVERY_UNAVAILABLE")
    fun recoverDeadlines(): JSONObject = throw IOException("RECOVERY_UNAVAILABLE")
    fun pendingStatus(): JSONObject = throw IOException("RECEIPT_UNAVAILABLE")
    fun closePending(): JSONObject = throw IOException("RECEIPT_UNAVAILABLE")
    fun retryPending(): JSONObject
    fun close()
}
