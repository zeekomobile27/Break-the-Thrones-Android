package com.zeekoltd.breakthethrones

import android.content.Context
import android.os.SystemClock
import com.google.android.gms.tasks.Tasks
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import javax.net.ssl.HttpsURLConnection
import org.json.JSONObject

/** The original app authenticates only against its registered default Firebase project. */
object LiveSession {
    // No credentials or gameplay state are cached; only the successful protocol check.
    private var checkedUser: FirebaseUser? = null
    private var checkedAt = -1L
    @Synchronized internal fun contractValid(user: FirebaseUser): Boolean =
        checkedUser === user && LiveReadPolicy.fresh(checkedAt, SystemClock.elapsedRealtime(), 120_000L)
    @Synchronized internal fun confirmContract(user: FirebaseUser) {
        checkedUser = user; checkedAt = SystemClock.elapsedRealtime()
    }
    @Synchronized fun invalidate() { checkedUser = null; checkedAt = -1L }

    fun auth(context: Context): FirebaseAuth {
        check(BuildConfig.BTT_LIVE_SERVER && !BuildConfig.BTT_STAGE_PREVIEW && !BuildConfig.BTT_OFFLINE_PREVIEW)
        check(context.packageName == "com.zeekoltd.breakthethrones")
        val app = FirebaseApp.getInstance()
        check(app.options.projectId == "break-the-thrones" && app.options.applicationId == "1:695103021887:android:b0395c33bde3d222f9e98a")
        return FirebaseAuth.getInstance(app)
    }
}

/** Retry only an explicit authentication rejection, once, without changing the request. */
internal fun <T> retryLiveAuthentication(post: (Boolean) -> T): T =
    try { post(false) } catch (e: StrategyApiError) {
        if (e.status != "UNAUTHENTICATED") throw e
        post(true)
    }

/** One pinned account for this gateway instance; no bearer or game state written to the journal. */
class LiveCallableTransport(context: Context) : ConnectedCallableTransport {
    override val environment = "LIVE"
    private val auth = LiveSession.auth(context)
    override val project: String = "break-the-thrones"
    private val user: FirebaseUser = auth.currentUser ?: throw IOException("LIVE_AUTH_REQUIRED")
    override val uid: String = user.uid
    private var opened = false
    init { check(BuildConfig.BTT_LIVE_SERVER); verifyIdentity() }
    private fun verifyIdentity() {
        val current = auth.currentUser
        if (current == null || current.uid != uid || current.isAnonymous || !current.isEmailVerified || current.providerData.none { it.providerId == "google.com" })
            throw IOException("LIVE_AUTH_REQUIRED")
    }
    override fun journalSlot(): String {
        val bytes = MessageDigest.getInstance("SHA-256").digest(("$project:$uid").toByteArray(Charsets.UTF_8))
        return "live_" + bytes.take(16).joinToString("") { "%02x".format(it.toInt() and 255) }
    }
    override fun open() {
        verifyIdentity()
        if (LiveSession.contractValid(user)) { opened = true; return }
        val c = request("getSessionContract", JSONObject())
        if (c.optString("environment") != "LIVE" || c.optString("project") != project || c.optString("region") != "europe-west1" ||
            c.optString("uid") != uid || c.optInt("protocolVersion") != 1 || c.optInt("operationJournalVersion") != 1 ||
            c.optString("ruleset") != "gdd-0.2-strategy-demo")
            throw IOException("LIVE_CONTRACT_MISMATCH")
        verifyIdentity()
        LiveSession.confirmContract(user)
        opened = true
    }
    override fun call(name: String, data: JSONObject): JSONObject {
        check(opened)
        return request(name, data)
    }
    private fun request(name: String, data: JSONObject): JSONObject {
        require(name.matches(Regex("[A-Za-z][A-Za-z0-9]{1,60}")))
        return retryLiveAuthentication { refresh ->
            if (refresh) LiveSession.invalidate()
            post(name, data, refresh)
        }
    }
    private fun post(name: String, data: JSONObject, refresh: Boolean): JSONObject {
        verifyIdentity()
        val tokenStarted = SystemClock.elapsedRealtime()
        val token = try {
            (Tasks.await(user.getIdToken(refresh), 15, TimeUnit.SECONDS).token
                ?: throw IOException("LIVE_AUTH_REQUIRED")).also {
                LivePerformanceTrace.record("auth_token",SystemClock.elapsedRealtime()-tokenStarted)
            }
        } catch (e: Exception) {
            LivePerformanceTrace.record("auth_token",SystemClock.elapsedRealtime()-tokenStarted,ok=false)
            throw e
        }
        verifyIdentity()
        val body = JSONObject().put("data", data).toString().toByteArray(Charsets.UTF_8)
        if (body.size > 32_768) throw IOException("LIVE_REQUEST_TOO_LARGE")
        val c = URL("https://europe-west1-break-the-thrones.cloudfunctions.net/$name").openConnection() as HttpsURLConnection
        var consumed = false
        var responseBytes = 0
        var succeeded = false
        val started = SystemClock.elapsedRealtime()
        try {
            c.instanceFollowRedirects = false
            c.connectTimeout = 10000
            c.readTimeout = 30000
            c.requestMethod = "POST"
            c.doOutput = true
            c.setRequestProperty("Content-Type", "application/json")
            c.setRequestProperty("Authorization", "Bearer $token")
            c.outputStream.use { it.write(body) }
            val code = c.responseCode
            if(name=="gameAction")LivePerformanceTrace.record("gameAction_headers",SystemClock.elapsedRealtime()-started,ok=code in 200..299)
            val input = (if (code in 200..299) c.inputStream else c.errorStream)
                ?: if (code == 401) throw StrategyApiError("UNAUTHENTICATED", "LIVE_HTTP_401") else throw IOException("LIVE_HTTP_$code")
            val bytes = input.use { stream ->
                val out = ByteArrayOutputStream()
                val buffer = ByteArray(8192)
                while (true) {
                    val n = stream.read(buffer)
                    if (n < 0) break
                    if (out.size() + n > 2_097_152) throw IOException("LIVE_RESPONSE_LIMIT")
                    out.write(buffer, 0, n)
                }
                out.toByteArray()
            }
            consumed = true
            responseBytes = bytes.size
            verifyIdentity()
            val received=SystemClock.elapsedRealtime()
            if(name=="gameAction")LivePerformanceTrace.record("gameAction_body",received-started,responseBytes,code in 200..299)
            val response = try { JSONObject(String(bytes, Charsets.UTF_8)) }
            catch (e: org.json.JSONException) {
                if (code == 401) throw StrategyApiError("UNAUTHENTICATED", "LIVE_HTTP_401")
                if (code == 404) throw IOException("LIVE_HTTP_404")
                throw e
            }
            if(name=="gameAction")LivePerformanceTrace.record("gameAction_decode",SystemClock.elapsedRealtime()-received)
            response.optJSONObject("error")?.let {
                throw StrategyApiError(it.optString("status", if (code == 401) "UNAUTHENTICATED" else "UNKNOWN"), it.optString("message", "LIVE_REJECTED"))
            }
            if (code == 401) throw StrategyApiError("UNAUTHENTICATED", "LIVE_HTTP_401")
            if (code !in 200..299) throw IOException("LIVE_HTTP_$code")
            return response.getJSONObject("result").also { succeeded = true }
        } finally {
            LivePerformanceTrace.record(name,SystemClock.elapsedRealtime()-started,responseBytes,succeeded)
            // A fully consumed response returns its socket to the HTTPS pool.
            // Broken/partial responses are never reused.
            if (!consumed) c.disconnect()
        }
    }
}
