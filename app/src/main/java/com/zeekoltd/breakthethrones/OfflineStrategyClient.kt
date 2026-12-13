package com.zeekoltd.breakthethrones

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject
import org.json.JSONTokener
import java.io.IOException
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** Local-only adapter for the bundled TypeScript rules. No network, Firebase, or native JS bridge. */
class OfflineStrategyClient(context: Context) {
    class ApiError(val status: String, message: String) : IOException(message)
    data class Snapshot(val state: JSONObject, val serverMs: Long, val receivedElapsedMs: Long, val derived: JSONObject) {
        val revision: Long get() = state.getLong("revision")
        fun remainingMs(deadline: Long): Long = (deadline - serverMs - (SystemClock.elapsedRealtime() - receivedElapsedMs)).coerceAtLeast(0)
    }
    private val prefs = context.getSharedPreferences("btt_offline_strategy_v1", Context.MODE_PRIVATE)
    private val main = Handler(Looper.getMainLooper())
    private val ready = CountDownLatch(1)
    private val web = WebView(context)
    @Volatile private var closed = false
    @Volatile private var initializationError: String? = null
    private var current: Snapshot? = null
    private var pending: JSONObject? = null
    init {
        check(BuildConfig.BTT_OFFLINE_PREVIEW)
        val script = context.assets.open("btt/strategy.js").bufferedReader().use { it.readText() }
        web.settings.apply {
            javaScriptEnabled = true
            blockNetworkLoads = true
            allowFileAccess = false
            allowContentAccess = false
            domStorageEnabled = false
        }
        web.webViewClient = object : WebViewClient() {
            private var initialized = false
            override fun onPageFinished(view: WebView, url: String) {
                if (initialized || closed) return
                initialized = true
                view.evaluateJavascript("$script\n;typeof bttOffline === 'function'") { result ->
                    if (result != "true") initializationError = "ENGINE_INIT_FAILED"
                    ready.countDown()
                }
            }
        }
        web.loadDataWithBaseURL(null, "<!doctype html><html><head><meta charset='UTF-8'></head><body></body></html>", "text/html", "UTF-8", null)
    }
    @Synchronized fun openLocalProfile(): String = "offline-preview"
    @Synchronized fun snapshot(): Snapshot? = current?.let { it.copy(state = JSONObject(it.state.toString()), derived = JSONObject(it.derived.toString())) }
    private fun clock(): Long = maxOf(System.currentTimeMillis(), current?.let { it.serverMs + (SystemClock.elapsedRealtime() - it.receivedElapsedMs) } ?: 0L, prefs.getLong("clock", 0L))
    private fun request(method: String): JSONObject = JSONObject().put("method", method).put("now", clock()).put("state", current?.state ?: prefs.getString("state", null)?.let { JSONObject(it) } ?: JSONObject.NULL)
    @Synchronized fun sync(): Snapshot { accept(call(request("sync"))); return requireNotNull(snapshot()) }
    @Synchronized fun catalog(): JSONObject = call(request("catalog"))
    @Synchronized fun preview(action: JSONObject): JSONObject { check(pending == null); return call(request("preview").put("action", action)) }
    @Synchronized fun execute(action: JSONObject): JSONObject {
        check(pending == null)
        pending = request("execute").put("id", UUID.randomUUID().toString()).put("revision", requireNotNull(current).revision).put("action", JSONObject(action.toString()))
        return retryPending()
    }
    @Synchronized fun hasPending(): Boolean = pending != null
    @Synchronized fun retryPending(): JSONObject {
        val q = requireNotNull(pending)
        try { val result = call(q); accept(result); pending = null; return result }
        catch(e: ApiError) { pending = null; throw e }
    }
    private fun accept(result: JSONObject) {
        val state = result.getJSONObject("state"); val time = result.getLong("serverTimeMs")
        check(state.getInt("schemaVersion") == 2)
        check(state.getLong("revision") >= (current?.revision ?: 0L))
        if (prefs.getString("state", null) != state.toString() && !prefs.edit().putString("state", state.toString()).putLong("clock", time).commit()) throw IOException("LOCAL_SAVE_FAILED")
        current = Snapshot(state, time, SystemClock.elapsedRealtime(), result.getJSONObject("derived"))
    }
    private fun call(q: JSONObject): JSONObject {
        check(Looper.myLooper() != Looper.getMainLooper())
        if (!ready.await(20, TimeUnit.SECONDS) || closed) throw IOException("ENGINE_UNAVAILABLE")
        initializationError?.let { throw IOException(it) }
        val done = CountDownLatch(1); var raw: String? = null
        main.post {
            if (closed) done.countDown()
            else web.evaluateJavascript("JSON.stringify(bttOffline(${JSONObject.quote(q.toString())}))") { value -> raw = value; done.countDown() }
        }
        if (!done.await(15, TimeUnit.SECONDS) || closed) throw IOException("ENGINE_TIMEOUT")
        val decoded = JSONTokener(raw ?: throw IOException("ENGINE_EMPTY")).nextValue() as? String ?: throw IOException("ENGINE_INVALID_RESPONSE")
        val envelope = JSONObject(decoded)
        if (!envelope.getBoolean("ok")) throw ApiError("FAILED_PRECONDITION", envelope.getString("error"))
        return envelope.getJSONObject("result")
    }
    fun close() { closed = true; ready.countDown(); web.stopLoading(); web.destroy() }
}
