package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

class KingdomMobilityPolicyTest {
    @Test fun expiryWarningOnlyForUnusedRightAndCastleFive() {
        assertTrue(KingdomMobilityPolicy.expiresOnCastleUpgrade(5,false,true))
        assertFalse(KingdomMobilityPolicy.expiresOnCastleUpgrade(5,true,true))
        assertFalse(KingdomMobilityPolicy.expiresOnCastleUpgrade(5,null,true))
        assertFalse(KingdomMobilityPolicy.expiresOnCastleUpgrade(4,false,true))
        assertFalse(KingdomMobilityPolicy.expiresOnCastleUpgrade(5,false,false))
    }
    @Test fun suggestionMustStayWithinWorldAndProbeDistances() {
        assertTrue(KingdomMobilityPolicy.validCandidate(0,999,8))
        assertTrue(KingdomMobilityPolicy.validCandidate(999,0,16))
        assertFalse(KingdomMobilityPolicy.validCandidate(-1,5,8))
        assertFalse(KingdomMobilityPolicy.validCandidate(6,1000,16))
        assertFalse(KingdomMobilityPolicy.validCandidate(6,9,17))
    }
    @Test fun quoteCannotCrossRevisionKingdomOrAccount() {
        val realm="demo-realm-1"
        assertTrue(KingdomMobilityPolicy.sameQuote(2,realm,"A",2,realm,"A"))
        assertFalse(KingdomMobilityPolicy.sameQuote(2,realm,"A",3,realm,"A"))
        assertFalse(KingdomMobilityPolicy.sameQuote(2,realm,"A",2,"demo-realm-2","A"))
        assertFalse(KingdomMobilityPolicy.sameQuote(2,realm,"A",2,realm,"B"))
        assertFalse(KingdomMobilityPolicy.sameQuote(2,realm,"A",null,realm,"A"))
    }
}
