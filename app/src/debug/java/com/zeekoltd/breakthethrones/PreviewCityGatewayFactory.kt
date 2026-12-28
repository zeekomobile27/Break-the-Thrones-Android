package com.zeekoltd.breakthethrones

import android.content.Context
import org.json.JSONObject
import java.io.IOException

/** The scene and chamber use precisely the same persisted profile and callable journal.
 * The gateway is acquired on the city's worker thread, never on the UI thread.
 */
typealias ChamberStrategyGateway = EmulatorStrategyGateway

object PreviewCityGatewayFactory {
    fun endLiveSession() = Unit
    val practiceSlots get() = LocalCouncilTransport.slots
    fun create(context: Context, route: PreviewCityRoute?): StrategyGateway =
        if (route == null) { check(BuildConfig.BTT_OFFLINE_PREVIEW && !BuildConfig.BTT_STAGE_PREVIEW); OfflineStrategyClient(context) } else SharedCityGateway(context.applicationContext, route)

    fun shared(context: Context, route: PreviewCityRoute): EmulatorStrategyGateway {
        check(BuildConfig.BTT_OFFLINE_PREVIEW || BuildConfig.BTT_STAGE_PREVIEW || BuildConfig.BTT_LIVE_SERVER)
        if (BuildConfig.BTT_LIVE_SERVER) {
            check(route.slot == "P" && !route.external)
            val transport = LiveCallableTransport(context)
            return EmulatorStrategyGateway(DemoSessionJournal(context, transport.journalSlot()), null, transport)
        }
        if (BuildConfig.BTT_STAGE_PREVIEW) {
            check(route.slot == "S" && !route.external)
            val transport = StageCallableTransport(StageSession.auth(context))
            return EmulatorStrategyGateway(DemoSessionJournal(context, transport.journalSlot()), null, transport)
        }
        val name = (if (route.external) "shared_alliance_" else "local_council_") + route.slot
        val journal = DemoSessionJournal(context, name)
        val transport = if (route.external) null else LocalCouncilTransport(context, route.slot)
        return EmulatorStrategyGateway(journal, transport)
    }
}
private class SharedCityGateway(private val app: Context, private val route: PreviewCityRoute) : StrategyGateway {
    private var gateway: EmulatorStrategyGateway? = null
    private var closed = false
    private fun existing(): EmulatorStrategyGateway = gateway ?: throw IOException("CITY_SESSION_NOT_OPEN")
    override fun openProfile(): String {
        if (closed) throw IOException("ENGINE_CLOSED")
        val current = gateway ?: PreviewCityGatewayFactory.shared(app, route).also { gateway = it }
        return try { current.openProfile() } catch (e: Exception) {
            current.close()
            gateway = null
            throw e
        }
    }
    override fun snapshot(): StrategySnapshot? = existing().snapshot()
    override fun sync(): StrategySnapshot {
        val g = existing()
        val snapshot = g.sync()
        return if (snapshot.state.optJSONObject("home") == null) g.joinWorld() else snapshot
    }
    override fun catalog(): JSONObject = existing().catalog()
    override fun preview(action: JSONObject): JSONObject = existing().preview(action)
    override fun execute(action: JSONObject): JSONObject = existing().execute(action)
    override fun hasPending(): Boolean = existing().hasPending()
    override fun accountProfile(): JSONObject = existing().accountProfile()
    override fun royalMailSummary(): JSONObject = existing().royalMailSummary()
    override fun recoveryStatus(): JSONObject = existing().recoveryStatus()
    override fun recoverDeadlines(): JSONObject = existing().recoverDeadlines()
    override fun pendingStatus(): JSONObject = existing().pendingStatus()
    override fun closePending(): JSONObject = existing().closePending()
    override fun retryPending(): JSONObject = existing().retryPending()
    override fun close() { closed = true; gateway?.close(); gateway = null }
}
