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
class OfflineStrategyClient(context: Context) : StrategyGateway {
    companion object { private val storageLock = Any() }
    private val prefs = context.getSharedPreferences("btt_offline_strategy_v1", Context.MODE_PRIVATE)
    private val main = Handler(Looper.getMainLooper())
    private val ready = CountDownLatch(1)
    private val web = WebView(context)
    @Volatile private var closed = false
    @Volatile private var initializationError: String? = null
    private var current: StrategySnapshot? = null
    private var pending: JSONObject? = synchronized(storageLock) { prefs.getString("pending", null)?.let { JSONObject(it) } }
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
    @Synchronized override fun openProfile(): String = "offline-preview"
    @Synchronized override fun snapshot(): StrategySnapshot? = current?.let { it.copy(state = JSONObject(it.state.toString()), derived = JSONObject(it.derived.toString())) }
    private fun clock(): Long = maxOf(System.currentTimeMillis(), current?.let { it.serverMs + (SystemClock.elapsedRealtime() - it.receivedElapsedMs) } ?: 0L, prefs.getLong("clock", 0L))
    private fun request(method: String): JSONObject = JSONObject().put("method", method).put("now", clock()).put("state", current?.state ?: prefs.getString("state", null)?.let { JSONObject(it) } ?: JSONObject.NULL)
    @Synchronized override fun sync(): StrategySnapshot { check(pending == null); accept(call(request("sync"))); return requireNotNull(snapshot()) }
    @Synchronized override fun catalog(): JSONObject = call(request("catalog"))
    @Synchronized override fun preview(action: JSONObject): JSONObject { check(pending == null); return call(request("preview").put("action", action)) }
    @Synchronized override fun execute(action: JSONObject): JSONObject {
        check(pending == null)
        val q = request("execute").put("id", UUID.randomUUID().toString()).put("revision", requireNotNull(current).revision).put("action", JSONObject(action.toString()))
        synchronized(storageLock) {
            if (closed) throw IOException("ENGINE_CLOSED")
            if (prefs.contains("pending")) throw IOException("LOCAL_OPERATION_PENDING")
            if (!prefs.edit().putString("pending", q.toString()).commit()) throw IOException("LOCAL_SAVE_FAILED")
        }
        pending = q
        return retryPending()
    }
    @Synchronized override fun hasPending(): Boolean = pending != null
    @Synchronized override fun retryPending(): JSONObject {
        val q = requireNotNull(pending)
        try { val result = call(q); accept(result, clearPending = true); pending = null; return result }
        catch(e: StrategyApiError) {
            synchronized(storageLock) {
                if (closed) throw IOException("ENGINE_CLOSED", e)
                if (!prefs.edit().remove("pending").commit()) throw IOException("LOCAL_SAVE_FAILED", e)
            }
            pending = null; throw e
        }
    }
    private fun accept(result: JSONObject, clearPending: Boolean = false) = synchronized(storageLock) {
        if (closed) throw IOException("ENGINE_CLOSED")
        val state = result.getJSONObject("state"); val time = result.getLong("serverTimeMs")
        check(state.getInt("schemaVersion") == 2)
        check(state.getLong("revision") >= (current?.revision ?: 0L))
        val encoded = state.toString()
        if (clearPending || prefs.getString("state", null) != encoded || time > prefs.getLong("clock", 0L)) {
            val edit = prefs.edit().putString("state", encoded).putLong("clock", time)
            if (clearPending) edit.remove("pending")
            if (!edit.commit()) throw IOException("LOCAL_SAVE_FAILED")
        }
        current = StrategySnapshot(state, time, SystemClock.elapsedRealtime(), result.getJSONObject("derived"))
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
        if (!envelope.getBoolean("ok")) throw StrategyApiError("FAILED_PRECONDITION", envelope.getString("error"))
        return envelope.getJSONObject("result")
    }
    override fun close() { synchronized(storageLock) { closed = true }; ready.countDown(); web.stopLoading(); web.destroy() }
}
