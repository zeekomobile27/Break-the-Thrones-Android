package com.zeekoltd.breakthethrones

/** Server receipt status is separate from transport error status. */
object PendingOperationPolicy {
    fun mayFenceRejection(status: String, reason: String): Boolean =
        status in setOf("INVALID_ARGUMENT", "FAILED_PRECONDITION", "ABORTED", "ALREADY_EXISTS") &&
            reason != "DEMO_ONLY" && reason != "SYNC_REQUIRED" &&
            !reason.startsWith("JOURNAL_") && !reason.startsWith("STAGE_") &&
            !reason.contains("INTEGRITY") && !reason.contains("INCONSISTENT") &&
            !reason.contains("CORRUPT") && !reason.contains("UNVERIFIED")

    fun legacyCanDiscard(status: String, reason: String): Boolean =
        mayFenceRejection(status, reason) && status == "INVALID_ARGUMENT"

    fun validReceipt(status: String, method: String, requestId: String, expectedMethod: String, expectedId: String): Boolean =
        status in setOf("ACCEPTED", "CLOSED", "NOT_FOUND", "CONFLICT", "UNVERIFIED") &&
            method == expectedMethod && requestId == expectedId
}
