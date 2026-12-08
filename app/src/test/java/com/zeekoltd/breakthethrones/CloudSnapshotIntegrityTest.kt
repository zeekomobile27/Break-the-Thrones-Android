package com.zeekoltd.breakthethrones

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CloudSnapshotIntegrityTest {
    @Test fun acceptsMatchingSnapshot() {
        val data = "encrypted-local-snapshot"
        assertTrue(CloudSnapshotIntegrity.isValid(data, CloudSnapshotIntegrity.sha256(data)))
    }
    @Test fun rejectsChangedSnapshot() {
        val original = "snapshot-a"
        assertFalse(CloudSnapshotIntegrity.isValid("snapshot-b", CloudSnapshotIntegrity.sha256(original)))
    }
    @Test fun rejectsOversizedSnapshot() {
        val data = "x".repeat(1025)
        assertFalse(CloudSnapshotIntegrity.isValid(data, CloudSnapshotIntegrity.sha256(data), 1024))
    }
}
