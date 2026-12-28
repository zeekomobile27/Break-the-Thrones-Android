package com.zeekoltd.breakthethrones

import android.content.Context
import java.util.WeakHashMap

/** Main-thread session subscription. Scene callbacks detach on pause; the underlying
 * authenticated listener remains open until the account changes/signs out. Each scene
 * catches up only on notifications it missed, rather than re-fetching old mail/profile
 * changes whenever its window regains focus. Weak keys do not retain destroyed scenes. */
internal object LiveOwnerView {
    private data class Observer(val pulse: (LiveViewPulse) -> Unit, val ready: (Boolean) -> Unit)
    private val observers = LinkedHashMap<Any, Observer>()
    private val delivered = WeakHashMap<Any,Long>()
    private var uid: String? = null
    private var stream: LiveViewStream? = null
    private var lastPulse: LiveViewPulse? = null
    private var ready = false
    private var clock=LiveNoticeClock()
    private fun deliver(key:Any,observer:Observer){
        val pulse=lastPulse?:return
        val delta=clock.after(delivered[key]?:0L)?:return
        val notice=pulse.copy(revision=delta.revision,mailChanged=delta.mail,profileChanged=delta.profile)
        // Record delivery before the scene callback to fence any re-entrant observe.
        delivered[key]=delta.sequence
        observer.pulse(notice)
    }
    fun observe(context: Context, account: String, key: Any, onPulse: (LiveViewPulse) -> Unit, onReady: (Boolean) -> Unit) {
        if (uid != account) {
            end()
            uid = account
            stream = LiveViewStream(context.applicationContext)
        }
        val observer=Observer(onPulse,onReady)
        observers[key]=observer
        if (!started) {
            started = true
            stream?.start(account, { pulse ->
                lastPulse=pulse
                clock.record(pulse.revision,pulse.mailChanged,pulse.profileChanged)
                observers.toList().forEach { (k,o)->if(observers[k]===o)deliver(k,o) }
            }, { value ->
                ready = value
                observers.values.toList().forEach { it.ready(value) }
            })
        }
        onReady(ready)
        deliver(key,observer)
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
        clock=LiveNoticeClock()
        observers.clear()
        delivered.clear()
    }
}
