package com.zeekoltd.breakthethrones.ads

/** Local duplicate-event guard for the SDK reward callback; not proof for competitive rewards. */
class RewardCallbackGate {
    private var displayed = false
    private var rewarded = false
    private var terminated = false

    fun onDisplayed() { if (!terminated) displayed = true }
    fun tryAcceptReward(): Boolean {
        if (terminated || !displayed || rewarded) return false
        rewarded = true
        return true
    }
    fun terminate() { terminated = true }
    val hasReward: Boolean get() = rewarded
}
