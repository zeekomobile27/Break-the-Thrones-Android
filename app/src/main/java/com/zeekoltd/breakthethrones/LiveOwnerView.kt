package com.zeekoltd.breakthethrones

import android.content.Context

/** Main-thread session subscription. Scene callbacks detach on pause; the underlying
 * authenticated listener remains open until the account changes/signs out. */
internal object LiveOwnerView {
    private data class Observer(val pulse: (LiveViewPulse) -> Unit, val ready: (Boolean) -> Unit)
    private val observers = LinkedHashMap<Any, Observer>()
    private var uid: String? = null
    private var stream: LiveViewStream? = null
    private var lastPulse: LiveViewPulse? = null
    private var ready = false
    fun observe(context: Context, account: String, key: Any, onPulse: (LiveViewPulse) -> Unit, onReady: (Boolean) -> Unit) {
        if (uid != account) {
            end()
            uid = account
            stream = LiveViewStream(context.applicationContext)
        }
        observers[key] = Observer(onPulse, onReady)
        if (!started) {
            started = true
            stream?.start(account, { pulse ->
                val previous=lastPulse
                lastPulse = pulse.copy(
                    revision=listOfNotNull(previous?.revision,pulse.revision).maxOrNull(),
                    mailChanged=pulse.mailChanged || previous?.mailChanged==true,
                    profileChanged=pulse.profileChanged || previous?.profileChanged==true
                )
                observers.values.toList().forEach { it.pulse(pulse) }
            }, { value ->
                ready = value
                observers.values.toList().forEach { it.ready(value) }
            })
        }
        onReady(ready)
        lastPulse?.let(onPulse)
    }
    private var started = false
    fun detach(key: Any) { observers.remove(key) }
    fun end() {
        stream?.stop()
        stream = null
        started = false
        uid = null
        lastPulse = null
        ready = false
        observers.clear()
    }
}
