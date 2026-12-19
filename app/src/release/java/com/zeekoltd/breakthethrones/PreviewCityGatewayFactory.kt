package com.zeekoltd.breakthethrones

import android.content.Context

/** A release build has no preview transport or shared-council entry point. */
object PreviewCityGatewayFactory {
    fun create(context: Context, route: PreviewCityRoute?): StrategyGateway {
        check(route == null && BuildConfig.BTT_OFFLINE_PREVIEW) { "PREVIEW_ONLY" }
        return OfflineStrategyClient(context)
    }
}
