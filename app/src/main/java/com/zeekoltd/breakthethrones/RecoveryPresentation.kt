package com.zeekoltd.breakthethrones

/** Both scenes display the same authoritative scheduling vocabulary. */
internal object RecoveryPresentation {
    fun kind(id: String) = CityRecoveryPresentation.kind(id)
    fun phase(id: String) = CityRecoveryPresentation.phase(id)
    fun status(id: String) = CityRecoveryPresentation.status(id)
}
