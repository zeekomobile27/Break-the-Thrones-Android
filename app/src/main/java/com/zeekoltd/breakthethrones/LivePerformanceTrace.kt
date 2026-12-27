package com.zeekoltd.breakthethrones

/** Bounded, process-local timings. No identifiers, credentials, payloads, or balances. */
internal object LivePerformanceTrace {
    private data class Sample(val ms: Long, val bytes: Int, val ok: Boolean)
    private const val LIMIT = 80
    private const val MAX_SERIES = 80
    private val samples = linkedMapOf<String, ArrayDeque<Sample>>()
    @Synchronized fun record(label: String, ms: Long, bytes: Int = 0, ok: Boolean = true) {
        if (!label.matches(Regex("[A-Za-z][A-Za-z0-9_]{0,70}")) || ms < 0 || bytes < 0) return
        if (label !in samples && samples.size >= MAX_SERIES) samples.remove(samples.keys.first())
        val row = samples.getOrPut(label) { ArrayDeque() }
        val capacity = if (label.startsWith("city_") || label.startsWith("queue_") ||
            label.startsWith("gameAction") || label.startsWith("world_") || label=="getViewportSectors" || label=="getSectorTraffic" || label=="auth_token") 256 else LIMIT
        if (row.size >= capacity) row.removeFirst()
        row.addLast(Sample(ms,bytes,ok))
    }
    internal fun percentile(values: List<Long>, percent: Int): Long {
        require(percent in 1..100)
        if (values.isEmpty()) return 0L
        val sorted = values.sorted()
        return sorted[((sorted.size * percent + 99) / 100 - 1).coerceIn(0,sorted.lastIndex)]
    }
    @Synchronized fun report(): String = samples.entries.joinToString("\n") { (label, row) ->
        val times = row.map { it.ms }
        val ok = row.count { it.ok }
        "$label | n="+row.size+" | ok="+ok+" | p50="+percentile(times,50)+"ms | p95="+percentile(times,95)+"ms | avgBytes="+row.map{it.bytes.toLong()}.average().toLong()
    }
}
