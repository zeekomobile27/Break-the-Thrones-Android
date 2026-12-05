package com.zeekoltd.breakthethrones.ads

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RewardCallbackGateTest {
    @Test fun noRewardBeforeDisplayed() {
        assertFalse(RewardCallbackGate().tryAcceptReward())
    }
    @Test fun onlyOneRewardCallbackIsAccepted() {
        val gate = RewardCallbackGate(); gate.onDisplayed()
        assertTrue(gate.tryAcceptReward())
        assertFalse(gate.tryAcceptReward())
    }
    @Test fun failedOrTimedOutRequestCannotReward() {
        val gate = RewardCallbackGate(); gate.terminate(); gate.onDisplayed()
        assertFalse(gate.tryAcceptReward())
    }
    @Test fun closeWithoutRewardDoesNotCreateReward() {
        val gate = RewardCallbackGate(); gate.onDisplayed(); gate.terminate()
        assertFalse(gate.hasReward)
    }
}
