package com.zeekoltd.breakthethrones

/** Presentation guard only. The server owns residence, revision and eligibility. */
internal object KingdomMobilityPolicy {
    fun expiresOnCastleUpgrade(castle: Int, freeUsed: Boolean?, upgradesCastle: Boolean): Boolean =
        castle == 5 && freeUsed == false && upgradesCastle

    fun validCandidate(x: Int, y: Int, distance: Int): Boolean =
        x in 0..999 && y in 0..999 && distance in setOf(8, 16)

    fun sameQuote(revision: Long, realm: String?, accountSlot: String,
                  currentRevision: Long?, currentRealm: String?, currentSlot: String): Boolean =
        revision >= 0 && !realm.isNullOrEmpty() && revision == currentRevision &&
            realm == currentRealm && accountSlot == currentSlot
}
