package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

class LiveCityCommandPolicyTest {
    @Test fun oldQuoteCannotAuthorizeChangedQuantityOrRevision() {
        val policy = LiveCityCommandPolicy(17)
        val old = policy.select("TRAIN:1")!!
        val latest = policy.select("TRAIN:25")!!
        assertFalse(policy.accepts(old,17,17,1000))
        assertFalse(policy.accepts(latest,16,17,1000))
        assertFalse(policy.accepts(latest,17,18,1000))
        assertFalse(policy.ready(17,1000))
        assertTrue(policy.accepts(latest,17,17,1000))
        assertFalse(policy.ready(18,1001))
        assertTrue(policy.ready(17,1001))
        assertEquals(latest,policy.begin(17,1001))
        assertNull(policy.begin(17,1002))
        assertNull(policy.select("TRAIN:26"))
        assertFalse(policy.accepts(latest,17,17,1003))
    }

    @Test fun expiryAndInvalidDraftCannotBeConfirmed() {
        val policy = LiveCityCommandPolicy(0)
        val quote=policy.select("HEAL:1")!!
        assertTrue(policy.accepts(quote,0,0,1000))
        assertFalse(policy.ready(0,999))
        assertTrue(policy.ready(0,30999))
        assertFalse(policy.ready(0,31000))
        assertNull(policy.begin(0,31000))
        assertNull(policy.select(null))
        assertFalse(policy.accepts(quote,0,0,32000))
        assertNull(policy.begin(0,32000))
    }

    @Test fun nearestRankTimingPercentilesAreDeterministic() {
        assertEquals(0L, LivePerformanceTrace.percentile(emptyList(),95))
        assertEquals(2L, LivePerformanceTrace.percentile(listOf(4L,1L,2L,3L),50))
        assertEquals(95L, LivePerformanceTrace.percentile((100L downTo 1L).toList(),95))
    }

    @Test fun timingHistoryIsBoundedAndExcludesArbitraryLabels() {
        repeat(100){LivePerformanceTrace.record("test_city_117",it.toLong(),20,it%2==0)}
        LivePerformanceTrace.record("invalid label with spaces",15)
        val report=LivePerformanceTrace.report()
        assertTrue(report.contains("test_city_117 | n=80 | ok=40 | p50=59ms | p95=95ms | avgBytes=20"))
        assertFalse(report.contains("invalid label"))
    }
}
