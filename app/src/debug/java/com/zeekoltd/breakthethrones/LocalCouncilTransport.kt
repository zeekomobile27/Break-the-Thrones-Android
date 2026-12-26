package com.zeekoltd.breakthethrones

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.AtomicFile
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * Self-contained debug rehearsal of the same callable rules, NOT online multiplayer.
 * Five fixed local practice profiles share an atomic, private document store. No production
 * account, local city state, network or exposed JS/native bridge participates.
 */
class LocalCouncilTransport(context: Context, private val slot: String) {
    companion object {
        private val storageLock = Any()
        private const val MAX_BYTES = 2_000_000
        private const val CHUNK = 32_000
        private const val FUNCTIONS = "http://127.0.0.1:5001/demo-break-the-thrones/europe-west1/"
        private const val SIGNUP = "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key"
        private const val REFRESH = "http://127.0.0.1:9099/securetoken.googleapis.com/v1/token?key=demo-key"
        val slots = listOf("A", "B", "C", "D", "E")
    }
    private val app = context.applicationContext
    private val uid = "practice-council-$slot"
    private val token = "local-only-$slot"
    private val refreshToken = "local-refresh-$slot"
    private val store = AtomicFile(File(app.filesDir, "btt_private_council_v1.json"))
    private val fence = app.getSharedPreferences("btt_council_fence_v1", Context.MODE_PRIVATE)
    private val main = Handler(Looper.getMainLooper())
    private val ready = CountDownLatch(1)
    private var web: WebView? = null // main thread only
    @Volatile private var closed = false
    @Volatile private var initError: String? = null
    init {
        check(BuildConfig.BTT_OFFLINE_PREVIEW && !BuildConfig.BTT_STAGE_PREVIEW)
        require(slot in slots)
        // Construct the WebView only on the UI thread; requests run on the chamber worker.
        // No addJavascriptInterface, no file access, and explicitly block all network loads.
        val asset = app.assets.open("btt/council.js").bufferedReader().use { it.readText() }
        main.post {
            if (closed) { ready.countDown(); return@post }
            try {
                val view = WebView(app)
                web = view
                view.settings.apply {
                    javaScriptEnabled = true
                    blockNetworkLoads = true
                    allowFileAccess = false
                    allowContentAccess = false
                    domStorageEnabled = false
                    javaScriptCanOpenWindowsAutomatically = false
                }
                view.webViewClient = object : WebViewClient() {
                    private var initialized = false
                    override fun onPageFinished(view: WebView, url: String) {
                        if (initialized || closed) return
                        initialized = true
                        // Feed the trusted bundled source in small chunks, avoiding renderer IPC size limits.
                        val parts = asset.chunked(CHUNK)
                        fun install(index: Int) {
                            if (closed) { ready.countDown(); return }
                            if (index == parts.size) {
                                view.evaluateJavascript("(function(){try{(0,eval)(globalThis.__bttSource);return typeof bttCouncilPrepare==='function';}finally{delete globalThis.__bttSource;}})()") {
                                    if (it != "true") initError = "LOCAL_COUNCIL_INIT_FAILED"
                                    ready.countDown()
                                }
                            } else view.evaluateJavascript("globalThis.__bttSource=(globalThis.__bttSource||'')+${JSONObject.quote(parts[index])};true") {
                                if (it == "true") install(index + 1) else { initError = "LOCAL_COUNCIL_INIT_FAILED"; ready.countDown() }
                            }
                        }
                        install(0)
                    }
                }
                view.loadDataWithBaseURL(null, "<!doctype html><html><head><meta charset='UTF-8'></head></html>", "text/html", "UTF-8", null)
            } catch (e: Exception) { initError = "LOCAL_COUNCIL_INIT_FAILED"; ready.countDown() }
        }
    }
    private fun eval(script: String, deadline: Long): String {
        check(Looper.myLooper() != Looper.getMainLooper())
        if (closed) throw IOException("LOCAL_COUNCIL_CLOSED")
        val timeout = (deadline - SystemClock.elapsedRealtime()).coerceAtLeast(0L)
        if (!ready.await(timeout, TimeUnit.MILLISECONDS) || closed) throw IOException("LOCAL_COUNCIL_TIMEOUT")
        initError?.let { throw IOException(it) }
        val complete = CountDownLatch(1)
        var result: String? = null
        main.post {
            val view = web
            if (closed || view == null) complete.countDown()
            else try { view.evaluateJavascript(script) { value -> result = value; complete.countDown() } }
            catch (_: Exception) { complete.countDown() }
        }
        if (!complete.await((deadline - SystemClock.elapsedRealtime()).coerceAtLeast(0L), TimeUnit.MILLISECONDS) || closed) throw IOException("LOCAL_COUNCIL_TIMEOUT")
        return result ?: throw IOException("LOCAL_COUNCIL_INVALID_RESPONSE")
    }
    private fun call(request: JSONObject): JSONObject {
        val encoded = request.toString()
        if (encoded.length > MAX_BYTES + 10000) throw IOException("LOCAL_COUNCIL_STORAGE_LIMIT")
        val key = JSONObject.quote(UUID.randomUUID().toString())
        val deadline = SystemClock.elapsedRealtime() + 30_000L
        fun expect(code: String) {
            if (eval(code, deadline) != "true") throw IOException("LOCAL_COUNCIL_TRANSPORT_FAILED")
        }
        expect("bttCouncilPrepare($key)")
        try {
            // Avoid giant WebView IPC payloads. JSON quoting also escapes source text safely.
            for (part in encoded.chunked(CHUNK)) expect("bttCouncilAppend($key,${JSONObject.quote(part)})")
            expect("bttCouncilStart($key)")
            var length: Int
            do {
                length = eval("bttCouncilLength($key)", deadline).toIntOrNull() ?: throw IOException("LOCAL_COUNCIL_INVALID_RESPONSE")
                if (length < 0) SystemClock.sleep(20L)
            } while (length < 0 && SystemClock.elapsedRealtime() < deadline)
            if (length !in 1..(MAX_BYTES + 2_000_000)) throw IOException(if (length < 0) "LOCAL_COUNCIL_TIMEOUT" else "LOCAL_COUNCIL_STORAGE_LIMIT")
            val out = StringBuilder(length)
            for (offset in 0 until length step CHUNK) {
                val part = JSONTokener(eval("bttCouncilChunk($key,$offset,$CHUNK)", deadline)).nextValue() as? String
                    ?: throw IOException("LOCAL_COUNCIL_INVALID_RESPONSE")
                if (part.length != minOf(CHUNK, length - offset)) throw IOException("LOCAL_COUNCIL_INVALID_RESPONSE")
                out.append(part)
            }
            return JSONObject(out.toString())
        } finally {
            // In-memory results are expendable; only accepted AtomicFile writes survive.
            runCatching { eval("bttCouncilClear($key)", SystemClock.elapsedRealtime() + 1000L) }
        }
    }
    private fun read(): JSONObject {
        val data = try {
            // AtomicFile restores a previous completed version if a prior write was interrupted.
            store.openRead().use { input ->
                val out = java.io.ByteArrayOutputStream()
                val chunk = ByteArray(8192)
                while (true) {
                    val n = input.read(chunk)
                    if (n < 0) break
                    if (out.size() + n > MAX_BYTES + 10000) throw IOException("LOCAL_COUNCIL_STORAGE_LIMIT")
                    out.write(chunk, 0, n)
                }
                JSONObject(out.toString("UTF-8"))
            }
        } catch (e: FileNotFoundException) {
            if (fence.getBoolean("created", false) || store.baseFile.exists() || File(store.baseFile.path + ".bak").exists()) throw IOException("LOCAL_COUNCIL_SAVE_FAILED", e)
            return JSONObject().put("version", 1).put("initialized", false).put("clock", 0L).put("records", JSONArray())
        }
        if (data.getInt("version") != 1 || data.getLong("clock") < 0L || !data.getBoolean("initialized") || data.getJSONArray("records").length() == 0) {
            throw IOException("LOCAL_COUNCIL_CORRUPT")
        }
        return data
    }
    private fun write(data: JSONObject) {
        val bytes = data.toString().toByteArray(Charsets.UTF_8)
        if (bytes.size > MAX_BYTES + 10000) throw IOException("LOCAL_COUNCIL_STORAGE_LIMIT")
        val stream = store.startWrite()
        try { stream.write(bytes); store.finishWrite(stream) }
        catch (e: Exception) { store.failWrite(stream); throw IOException("LOCAL_COUNCIL_SAVE_FAILED", e) }
        // AtomicFile.finishWrite may only log a platform rename/sync failure. Verify bytes
        // before ACK; a lost ACK is safe because the callable receipt is in the same file.
        if (!store.openRead().use { it.readBytes() }.contentEquals(bytes)) throw IOException("LOCAL_COUNCIL_SAVE_FAILED")
        if (!fence.getBoolean("created", false) && !fence.edit().putBoolean("created", true).commit()) throw IOException("LOCAL_COUNCIL_SAVE_FAILED")
    }
    private fun clock(saved: JSONObject): Long = maxOf(System.currentTimeMillis(), saved.getLong("clock"))
    fun advanceHours(hours: Int) = synchronized(storageLock) {
        check(!closed)
        require(hours in setOf(1, 24, 168))
        val saved = read()
        if (!saved.getBoolean("initialized")) throw IOException("LOCAL_COUNCIL_NOT_READY")
        saved.put("clock", Math.addExact(clock(saved), hours * 3_600_000L))
        write(saved)
    }
    fun post(address: String, body: String, bearer: String?): JSONObject {
        if (closed) throw IOException("LOCAL_COUNCIL_CLOSED")
        // These deliberately synthetic tokens are never valid outside this local adapter.
        if (address == SIGNUP) return JSONObject().put("idToken", token).put("localId", uid).put("refreshToken", refreshToken)
        if (address == REFRESH) {
            if (body != "grant_type=refresh_token&refresh_token=$refreshToken") throw BackendDemoClient.ApiError("UNAUTHENTICATED", "LOCAL_PROFILE_MISMATCH")
            return JSONObject().put("id_token", token).put("user_id", uid).put("refresh_token", refreshToken)
        }
        if (bearer != token || !address.startsWith(FUNCTIONS)) throw BackendDemoClient.ApiError("UNAUTHENTICATED", "LOCAL_PROFILE_MISMATCH")
        val name = address.removePrefix(FUNCTIONS)
        if (!name.matches(Regex("[A-Za-z]+"))) throw IOException("LOCAL_INVALID_CALL")
        return synchronized(storageLock) {
            val saved = read()
            val now = clock(saved)
            val request = JSONObject().put("slot", slot).put("now", now).put("initialized", saved.getBoolean("initialized"))
                .put("records", saved.getJSONArray("records")).put("method", name).put("data", JSONObject(body).getJSONObject("data"))
            val envelope = call(request)
            if (!envelope.getBoolean("ok")) throw BackendDemoClient.ApiError(envelope.getString("status"), envelope.getString("reason"))
            val result = envelope.getJSONObject("result")
            val old = saved.getJSONArray("records")
            val docs = linkedMapOf<String, JSONObject>()
            for (i in 0 until old.length()) {
                val pair = old.getJSONArray(i)
                val p = pair.getString(0)
                if (docs.put(p, pair.getJSONObject(1)) != null) throw IOException("LOCAL_COUNCIL_CORRUPT")
            }
            val changes = envelope.getJSONArray("changes")
            for (i in 0 until changes.length()) {
                val pair = changes.getJSONArray(i)
                val p = pair.getString(0)
                if (pair.isNull(1)) docs.remove(p) else docs[p] = pair.getJSONObject(1)
            }
            if (docs.size > 6500 || docs.isEmpty()) throw IOException("LOCAL_COUNCIL_STORAGE_LIMIT")
            if (changes.length() > 0 || now > saved.getLong("clock")) {
                val next = JSONArray()
                for ((p, v) in docs) next.put(JSONArray().put(p).put(v))
                // Persist the complete transaction and clock BEFORE acknowledging it to the journal.
                write(JSONObject().put("version", 1).put("clock", now).put("initialized", true).put("records", next))
            }
            JSONObject().put("result", result)
        }
    }
    fun close() {
        closed = true
        ready.countDown()
        main.post { web?.stopLoading(); web?.destroy(); web = null }
    }
}
