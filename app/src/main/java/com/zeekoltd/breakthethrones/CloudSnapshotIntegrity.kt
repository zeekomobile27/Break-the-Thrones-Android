package com.zeekoltd.breakthethrones

import java.security.MessageDigest

/** Deterministic integrity helper shared by cloud sync and local unit tests. */
internal object CloudSnapshotIntegrity {
    fun sha256(value: String): String = MessageDigest.getInstance("SHA-256")
        .digest(value.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
    fun isValid(value: String, expected: String, maxBytes: Int = 700_000): Boolean =
        value.isNotBlank() && value.toByteArray(Charsets.UTF_8).size <= maxBytes && sha256(value) == expected
}
