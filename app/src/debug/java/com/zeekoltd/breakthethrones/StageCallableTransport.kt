package com.zeekoltd.breakthethrones

import android.content.Context
import com.google.android.gms.tasks.Tasks
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import javax.net.ssl.HttpsURLConnection
import org.json.JSONObject

/** Named isolated Firebase Auth; no production default app or local-world fallback. */
object StageSession {
    private const val NAME = "btt-stage"
    @Synchronized fun auth(context: Context): FirebaseAuth {
        check(BuildConfig.BTT_STAGE_PREVIEW)
        val project = BuildConfig.BTT_STAGE_PROJECT
        require(project.matches(Regex("btt-stage-[a-z0-9](?:[a-z0-9-]{0,18}[a-z0-9])?")))
        val app = FirebaseApp.getApps(context).firstOrNull { it.name == NAME }
            ?: FirebaseApp.initializeApp(context, FirebaseOptions.Builder()
                .setProjectId(project).setApplicationId(BuildConfig.BTT_STAGE_APP_ID)
                .setApiKey(BuildConfig.BTT_STAGE_API_KEY).build(), NAME)
        check(app.options.projectId == project && app.options.applicationId == BuildConfig.BTT_STAGE_APP_ID)
        return FirebaseAuth.getInstance(app)
    }
}

/** One pinned account for this gateway instance; no bearer or game state written to the journal. */
class StageCallableTransport(private val auth: FirebaseAuth) : ConnectedCallableTransport {
    override val environment = "STAGE"
    override val project: String = BuildConfig.BTT_STAGE_PROJECT
    private val user: FirebaseUser = auth.currentUser ?: throw IOException("STAGE_AUTH_REQUIRED")
    override val uid: String = user.uid
    private var opened = false
    init { check(BuildConfig.BTT_STAGE_PREVIEW); verifyIdentity() }
    private fun verifyIdentity() {
        val current = auth.currentUser
        if (current == null || current.uid != uid || current.isAnonymous || !current.isEmailVerified)
            throw IOException("STAGE_AUTH_REQUIRED")
    }
    override fun journalSlot(): String {
        val bytes = MessageDigest.getInstance("SHA-256").digest(("$project:$uid").toByteArray(Charsets.UTF_8))
        return "stage_" + bytes.take(16).joinToString("") { "%02x".format(it.toInt() and 255) }
    }
    override fun open() {
        val c = post("getSessionContract", JSONObject(), true)
        if (c.optString("environment") != "STAGE" || c.optString("project") != project ||
            c.optString("uid") != uid || c.optInt("protocolVersion") != 1 || c.optInt("operationJournalVersion") != 1 ||
            c.optString("ruleset") != "gdd-0.2-strategy-demo")
            throw IOException("STAGE_CONTRACT_MISMATCH")
        opened = true
    }
    override fun call(name: String, data: JSONObject): JSONObject {
        check(opened)
        return request(name, data)
    }
    private fun request(name: String, data: JSONObject): JSONObject {
        require(name.matches(Regex("[A-Za-z][A-Za-z0-9]{1,60}")))
        return try { post(name, data, false) } catch (e: BackendDemoClient.ApiError) {
            if (e.status != "UNAUTHENTICATED") throw e
            post(name, data, true)
        }
    }
    private fun post(name: String, data: JSONObject, refresh: Boolean): JSONObject {
        verifyIdentity()
        val token = Tasks.await(user.getIdToken(refresh), 15, TimeUnit.SECONDS).token
            ?: throw IOException("STAGE_AUTH_REQUIRED")
        verifyIdentity()
        val body = JSONObject().put("data", data).toString().toByteArray(Charsets.UTF_8)
        if (body.size > 32_768) throw IOException("STAGE_REQUEST_TOO_LARGE")
        val c = URL("https://europe-west1-$project.cloudfunctions.net/$name").openConnection() as HttpsURLConnection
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
            val input = (if (code in 200..299) c.inputStream else c.errorStream) ?: throw IOException("STAGE_HTTP_$code")
            val bytes = input.use { stream ->
                val out = ByteArrayOutputStream()
                val buffer = ByteArray(8192)
                while (true) {
                    val n = stream.read(buffer)
                    if (n < 0) break
                    if (out.size() + n > 2_097_152) throw IOException("STAGE_RESPONSE_LIMIT")
                    out.write(buffer, 0, n)
                }
                out.toByteArray()
            }
            verifyIdentity()
            val response = JSONObject(String(bytes, Charsets.UTF_8))
            response.optJSONObject("error")?.let {
                throw BackendDemoClient.ApiError(it.optString("status", "UNKNOWN"), it.optString("message", "STAGE_REJECTED"))
            }
            if (code !in 200..299) throw IOException("STAGE_HTTP_$code")
            return response.getJSONObject("result")
        } finally { c.disconnect() }
    }
}
