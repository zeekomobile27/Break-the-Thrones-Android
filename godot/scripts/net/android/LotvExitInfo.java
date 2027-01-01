package com.zeekoltd.lotv;

import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.os.Build;
import java.util.List;
import org.json.JSONObject;

/** Optional local diagnosis only. No logs, identifiers, traces, network or permissions. */
public final class LotvExitInfo {
    private static volatile String result = "";
    private static boolean started;
    private LotvExitInfo() {}

    public static synchronized boolean begin(Context context) {
        if (started || context == null) return false;
        started = true;
        final Context app = context.getApplicationContext();
        Thread worker = new Thread(() -> {
            try {
                JSONObject response = new JSONObject();
                response.put("android_api", Build.VERSION.SDK_INT);
                if (Build.VERSION.SDK_INT < 30) {
                    response.put("status", "unsupported");
                } else {
                    populate(app, response);
                }
                result = response.toString();
            } catch (Exception | LinkageError ignored) {
                result = "{\"status\":\"unavailable\"}";
            }
        }, "lotv-exit-info");
        worker.setDaemon(true);
        worker.start();
        return true;
    }

    public static String takeResult() {
        String value = result;
        result = "";
        return value;
    }

    private static void populate(Context app, JSONObject out) throws Exception {
        ActivityManager manager = (ActivityManager) app.getSystemService(Context.ACTIVITY_SERVICE);
        if (manager == null) {
            out.put("status", "unavailable");
            return;
        }
        out.put("low_memory_reporting", ActivityManager.isLowMemoryKillReportSupported());
        List<ApplicationExitInfo> records = manager.getHistoricalProcessExitReasons(app.getPackageName(), 0, 8);
        for (ApplicationExitInfo info : records) {
            // Skip app service processes. Never return or store the process name/PID/UID.
            if (!app.getPackageName().equals(info.getProcessName())) continue;
            out.put("status", "record");
            out.put("reason_code", info.getReason());
            out.put("reason", reasonName(info.getReason()));
            out.put("exit_unix_ms", info.getTimestamp());
            out.put("exit_status", info.getStatus());
            out.put("pss_kib", info.getPss());
            out.put("rss_kib", info.getRss());
            return; // Only newest own-main-process record; don't surface arbitrary older crashes.
        }
        out.put("status", "no_record");
    }

    private static String reasonName(int reason) {
        switch (reason) {
            case ApplicationExitInfo.REASON_LOW_MEMORY: return "low_memory";
            case ApplicationExitInfo.REASON_CRASH: return "java_crash";
            case ApplicationExitInfo.REASON_CRASH_NATIVE: return "native_crash";
            case ApplicationExitInfo.REASON_ANR: return "anr";
            case ApplicationExitInfo.REASON_SIGNALED: return "signaled";
            case ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE: return "excessive_resource_usage";
            case ApplicationExitInfo.REASON_USER_REQUESTED: return "user_requested";
            case ApplicationExitInfo.REASON_EXIT_SELF: return "exit_self";
            case ApplicationExitInfo.REASON_DEPENDENCY_DIED: return "dependency_died";
            case ApplicationExitInfo.REASON_INITIALIZATION_FAILURE: return "initialization_failure";
            default: return "other_or_unknown";
        }
    }
}
