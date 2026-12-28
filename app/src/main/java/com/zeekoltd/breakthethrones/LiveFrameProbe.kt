package com.zeekoltd.breakthethrones

import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.view.FrameMetrics
import android.view.Window
import android.view.View

/** Android's actual frame durations. Opt-in by entering the LIVE scene; bounded trace. */
internal class LiveFrameProbe(private val name:String) {
    companion object {
        private val thread by lazy { HandlerThread("btt-frame-metrics").apply{start()} }
        private val handler by lazy { Handler(thread.looper) }
        fun navigation(view:View,started:Long,label:String){
            if(started<=0L)return
            view.postOnAnimation { LivePerformanceTrace.record(label,(SystemClock.elapsedRealtime()-started).coerceAtLeast(0L)) }
        }
    }
    private var attached:Window?=null
    private val listener=Window.OnFrameMetricsAvailableListener { _,metrics,_->
        val ns=metrics.getMetric(FrameMetrics.TOTAL_DURATION)
        if(ns>=0L)LivePerformanceTrace.record(name,(ns+999_999L)/1_000_000L,ok=ns<=16_666_667L)
    }
    fun start(window:Window){
        if(attached===window)return
        stop()
        window.addOnFrameMetricsAvailableListener(listener,handler)
        attached=window
    }
    fun stop(){attached?.removeOnFrameMetricsAvailableListener(listener);attached=null}
}
