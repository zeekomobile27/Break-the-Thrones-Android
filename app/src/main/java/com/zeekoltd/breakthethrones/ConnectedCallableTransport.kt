package com.zeekoltd.breakthethrones

import org.json.JSONObject

/** Distinct authenticated environments share the receipt-backed gateway, never credentials. */
interface ConnectedCallableTransport {
    val project: String
    val uid: String
    val environment: String
    fun journalSlot(): String
    fun open()
    fun call(name: String, data: JSONObject): JSONObject
}
