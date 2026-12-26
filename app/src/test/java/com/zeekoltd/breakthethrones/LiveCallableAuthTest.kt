package com.zeekoltd.breakthethrones

import java.io.IOException
import org.junit.Assert.*
import org.junit.Test

class LiveCallableAuthTest {
    @Test fun onlyAuthenticationFailureRefreshesOnce() {
        val refreshes = mutableListOf<Boolean>()
        val result = retryLiveAuthentication { refresh ->
            refreshes.add(refresh)
            if (!refresh) throw StrategyApiError("UNAUTHENTICATED", "AUTH_REQUIRED")
            "confirmed"
        }
        assertEquals("confirmed", result)
        assertEquals(listOf(false, true), refreshes)
    }

    @Test fun secondAuthenticationFailureIsNotRetried() {
        val refreshes = mutableListOf<Boolean>()
        val error = StrategyApiError("UNAUTHENTICATED", "AUTH_REQUIRED")
        try {
            retryLiveAuthentication<Unit> { refresh -> refreshes.add(refresh); throw error }
            fail("Expected authentication error")
        } catch (e: StrategyApiError) {
            assertSame(error, e)
        }
        assertEquals(listOf(false, true), refreshes)
    }

    @Test fun permissionConflictAndTransientErrorsAreNotRetriedAsAuthentication() {
        for (status in listOf("PERMISSION_DENIED", "ABORTED", "UNAVAILABLE", "RESOURCE_EXHAUSTED", "INVALID_ARGUMENT")) {
            val refreshes = mutableListOf<Boolean>()
            val error = StrategyApiError(status, "SERVER_REJECTED")
            try {
                retryLiveAuthentication<Unit> { refresh -> refreshes.add(refresh); throw error }
                fail("Expected server rejection: $status")
            } catch (e: StrategyApiError) {
                assertSame(error, e)
                assertEquals(status, e.status)
            }
            assertEquals(listOf(false), refreshes)
        }
    }

    @Test fun networkFailureDoesNotReplayAnAmbiguousMutation() {
        val refreshes = mutableListOf<Boolean>()
        val error = IOException("connection interrupted")
        try {
            retryLiveAuthentication<Unit> { refresh -> refreshes.add(refresh); throw error }
            fail("Expected network error")
        } catch (e: IOException) {
            assertSame(error, e)
        }
        assertEquals(listOf(false), refreshes)
    }

    @Test fun successfulFirstRequestDoesNotRefresh() {
        val refreshes = mutableListOf<Boolean>()
        val result = retryLiveAuthentication { refresh -> refreshes.add(refresh); 42 }
        assertEquals(42, result)
        assertEquals(listOf(false), refreshes)
    }
}
