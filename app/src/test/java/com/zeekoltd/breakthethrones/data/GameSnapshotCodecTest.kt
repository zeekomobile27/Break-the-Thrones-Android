package com.zeekoltd.breakthethrones.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class GameSnapshotCodecTest {
    @Test fun compressedEnvelopeRoundTripsTheEntireSnapshotText() {
        val snapshot = buildString {
            append("{\"schemaVersion\":2,\"revision\":41,\"gold\":700000,\"iron\":9000,")
            append("\"marches\":[{\"id\":17,\"startedAt\":1234,\"endsAt\":5678}],")
            append("\"heroes\":[{\"stableId\":\"hero_01\",\"level\":12}],")
            append("\"tutorial\":{\"step\":22},\"selectedSkin\":\"peacock\"}")
        }
        val encoded = GameSnapshotCodec.encode(snapshot)
        assertEquals(GameSnapshotCodec.CODEC, encoded.codec)
        assertEquals(snapshot, GameSnapshotCodec.decode(encoded.codec, encoded.payload))
    }

    @Test fun decoderRejectsUnsupportedCodecAndOversizedInput() {
        assertThrows(IllegalArgumentException::class.java) { GameSnapshotCodec.decode("plain", "abc") }
        assertThrows(IllegalArgumentException::class.java) {
            GameSnapshotCodec.encode("x".repeat(GameSnapshotCodec.MAX_JSON_BYTES + 1))
        }
    }
}
