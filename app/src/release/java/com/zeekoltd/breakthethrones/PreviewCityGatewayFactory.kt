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

    fun shared(context: Context, route: PreviewCityRoute): ChamberStrategyGateway {
        check(BuildConfig.BTT_LIVE_SERVER && route.slot == "P" && !route.external) { "LIVE_ROUTE_REQUIRED" }
        return LiveStrategyGateway(LiveCallableTransport(context), context.applicationContext)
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
