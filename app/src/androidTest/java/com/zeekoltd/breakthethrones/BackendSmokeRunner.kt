package com.zeekoltd.breakthethrones

import android.app.Activity
import android.app.Instrumentation
import android.os.Bundle
import org.json.JSONObject

/** Separate opt-in emulator smoke test, never part of release APK. */
class BackendSmokeRunner : Instrumentation() {
    override fun onCreate(arguments: Bundle?) { super.onCreate(arguments); start() }
    override fun onStart() {
        val result = Bundle()
        try {
            val a = BackendDemoClient(); val b = BackendDemoClient()
            check(a.signInNewDemo() != b.signInNewDemo())
            val initial = a.sync(); check(initial.state.getJSONObject("resources").getLong("wheat") == 10000L)
            check(a.catalog().getJSONObject("world").getInt("size") == 1000)
            val action = JSONObject().put("type", "UPGRADE_BUILDING").put("building", "CASTLE")
            val quote = a.preview(action); check(quote.getJSONObject("balanceDelta").getLong("wheat") == -2500L)
            check(a.snapshot()!!.revision == initial.revision)
            val done = a.execute(action); check(!done.getBoolean("replayed")); check(!a.hasPending())
            val state = a.snapshot()!!; check(state.state.getJSONObject("resources").getLong("wheat") == 7500L)
            val deadline = state.state.getJSONArray("jobs").getJSONObject(0).getLong("endsAtMs")
            check(state.remainingMs(deadline) > 0)
            check(b.sync().state.getJSONObject("resources").getLong("wheat") == 10000L)
            val ah = a.join().state.getJSONObject("home"); val bh = b.join().state.getJSONObject("home")
            check(ah.getInt("x") != bh.getInt("x") || ah.getInt("y") != bh.getInt("y"))
            val sector = a.sector(ah.getInt("x") / 32, ah.getInt("y") / 32)
            val castles = sector.getJSONArray("castles")
            check((0 until castles.length()).any { val p = castles.getJSONObject(it); p.getInt("x") == ah.getInt("x") && p.getInt("y") == ah.getInt("y") })
            val node = sector.getJSONArray("nodes").getJSONObject(0).getString("id")
            a.execute(JSONObject().put("type", "EXPLORE").put("nodeId", node))
            check(a.sync().state.getJSONObject("expedition").getString("nodeId") == node)
            result.putString("stream", "\nBTT_ANDROID_BRIDGE_PASS\n")
            finish(Activity.RESULT_OK, result)
        } catch (e: Throwable) {
            result.putString("stream", "\nBTT_ANDROID_BRIDGE_FAIL: ${e.javaClass.simpleName}: ${e.message}\n")
            finish(Activity.RESULT_CANCELED, result)
        }
    }
}
