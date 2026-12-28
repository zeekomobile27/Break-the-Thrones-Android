package com.zeekoltd.breakthethrones

import android.content.Context
import org.json.JSONObject
import java.io.IOException

typealias ChamberStrategyGateway = LiveStrategyGateway

/** Original Release has only the pinned LIVE transport. */
object PreviewCityGatewayFactory {
    val practiceSlots: List<String> = emptyList()

    fun create(context: Context, route: PreviewCityRoute?): StrategyGateway {
        check(BuildConfig.BTT_LIVE_SERVER && route != null && route.slot == "P" && !route.external) { "LIVE_ROUTE_REQUIRED" }
        return SharedCityGateway(context.applicationContext, requireNotNull(route))
    }

    private var session: Pair<String, ChamberStrategyGateway>? = null
    private val retire = java.util.concurrent.Executors.newSingleThreadExecutor()

    @Synchronized fun endLiveSession() {
        val old = session
        session = null
        LiveGameMemory.clear()
        old?.let { retire.execute { it.second.close() } }
    }
    @Synchronized fun shared(context: Context, route: PreviewCityRoute): ChamberStrategyGateway {
        check(BuildConfig.BTT_LIVE_SERVER && route.slot == "P" && !route.external) { "LIVE_ROUTE_REQUIRED" }
        val uid = LiveSession.auth(context).currentUser?.uid ?: throw IOException("LIVE_AUTH_REQUIRED")
        session?.takeIf { it.first == uid }?.let { return it.second }
        endLiveSession()
        val scope = LiveGameMemory.begin(uid)
        return LiveStrategyGateway(LiveCallableTransport(context), context.applicationContext, scope).also {
            session = uid to it
        }
    }
}

private class SharedCityGateway(private val app: Context, private val route: PreviewCityRoute) : StrategyGateway {
    private var gateway: ChamberStrategyGateway? = null
    private var closed = false
    private fun existing(): ChamberStrategyGateway = gateway ?: throw IOException("CITY_SESSION_NOT_OPEN")
    override fun openProfile(): String {
        if (closed) throw IOException("ENGINE_CLOSED")
        val current = gateway ?: PreviewCityGatewayFactory.shared(app, route).also { gateway = it }
        return try { current.openProfile() } catch (e: Exception) {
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
    override fun syncAfterAcceptedMutation(): StrategySnapshot {
        val g = existing()
        val confirmed = g.syncAfterAcceptedMutation()
        return if(confirmed.state.optJSONObject("home")==null)g.joinWorld() else confirmed
    }
    override fun catalog(): JSONObject = existing().catalog()
    override fun preview(action: JSONObject): JSONObject = existing().preview(action)
    override fun execute(action: JSONObject): JSONObject = existing().execute(action)
    override fun executeAtRevision(action:JSONObject,expectedRevision:Long):JSONObject=existing().executeAtRevision(action,expectedRevision)
    override fun hasPending(): Boolean = existing().hasPending()
    override fun accountProfile(): JSONObject = existing().accountProfile()
    override fun royalMailSummary(): JSONObject = existing().royalMailSummary()
    override fun recoveryStatus(): JSONObject = existing().recoveryStatus()
    override fun recoverDeadlines(): JSONObject = existing().recoverDeadlines()
    override fun pendingStatus(): JSONObject = existing().pendingStatus()
    override fun closePending(): JSONObject = existing().closePending()
    override fun retryPending(): JSONObject = existing().retryPending()
    override fun close() { closed = true; gateway = null }
}
