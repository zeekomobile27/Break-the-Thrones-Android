package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

class PendingOperationPolicyTest {
    @Test fun deterministicFailureRequiresFence() {
        assertTrue(PendingOperationPolicy.mayFenceRejection("ABORTED", "REVISION_CONFLICT"))
        assertTrue(PendingOperationPolicy.mayFenceRejection("FAILED_PRECONDITION", "INSUFFICIENT_RESOURCES"))
        assertFalse(PendingOperationPolicy.legacyCanDiscard("ABORTED", "REVISION_CONFLICT"))
        assertFalse(PendingOperationPolicy.legacyCanDiscard("ALREADY_EXISTS", "OPERATION_ID_REUSED"))
    }

    @Test fun unknownAndIntegrityFailuresNeverCloseAutomatically() {
        for (status in listOf("UNAVAILABLE", "INTERNAL", "UNAUTHENTICATED", "RESOURCE_EXHAUSTED", "DEADLINE_EXCEEDED"))
            assertFalse(PendingOperationPolicy.mayFenceRejection(status, "NETWORK"))
        for (reason in listOf("DEMO_ONLY", "SYNC_REQUIRED", "JOURNAL_ALREADY_ACCEPTED", "JOURNAL_ID_REUSED", "STATE_INTEGRITY_FAILED", "ALLIANCE_HELP_INTEGRITY", "RECEIPT_INCONSISTENT", "STAGE_FORBIDDEN"))
            assertFalse(PendingOperationPolicy.mayFenceRejection("FAILED_PRECONDITION", reason))
    }

    @Test fun receiptMustMatchExactSavedOperation() {
        for (status in listOf("ACCEPTED", "CLOSED", "NOT_FOUND", "CONFLICT", "UNVERIFIED"))
            assertTrue(PendingOperationPolicy.validReceipt(status, "gameAction", "abc", "gameAction", "abc"))
        assertFalse(PendingOperationPolicy.validReceipt("ACCEPTED", "palaceAction", "abc", "gameAction", "abc"))
        assertFalse(PendingOperationPolicy.validReceipt("ACCEPTED", "gameAction", "other", "gameAction", "abc"))
        assertFalse(PendingOperationPolicy.validReceipt("UNKNOWN", "gameAction", "abc", "gameAction", "abc"))
    }
}
