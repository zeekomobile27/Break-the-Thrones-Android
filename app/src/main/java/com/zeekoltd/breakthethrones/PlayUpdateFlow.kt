package com.zeekoltd.breakthethrones

import android.app.Activity
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.IntentSenderRequest
import com.google.android.play.core.appupdate.AppUpdateInfo
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.UpdateAvailability

/** Starts/resumes Play-owned immediate updates only when Play reports the flow as allowed. */
internal object PlayUpdateFlow {
    fun manager(activity: Activity): AppUpdateManager = AppUpdateManagerFactory.create(activity)

    fun check(activity: Activity, launcher: ActivityResultLauncher<IntentSenderRequest>, onContinue: () -> Unit, onLaunching: () -> Unit) {
        manager(activity).appUpdateInfo
            .addOnSuccessListener { info ->
                when {
                    info.updateAvailability() == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS -> launch(activity, launcher, info, onLaunching, onContinue)
                    info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE && info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE) -> launch(activity, launcher, info, onLaunching, onContinue)
                    else -> onContinue()
                }
            }
            .addOnFailureListener { onContinue() }
    }

    /** Call from onResume; it resumes only an update previously accepted and left in progress. */
    fun resume(activity: Activity, launcher: ActivityResultLauncher<IntentSenderRequest>, onLaunching: () -> Unit) {
        manager(activity).appUpdateInfo.addOnSuccessListener { info ->
            if (info.updateAvailability() == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS && info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE)) {
                launch(activity, launcher, info, onLaunching) {}
            }
        }
    }

    private fun launch(
        activity: Activity,
        launcher: ActivityResultLauncher<IntentSenderRequest>,
        info: AppUpdateInfo,
        onLaunching: () -> Unit,
        onFallback: () -> Unit
    ) {
        if (activity.isFinishing || activity.isDestroyed) { onFallback(); return }
        try {
            onLaunching()
            manager(activity).startUpdateFlowForResult(
                info,
                launcher,
                AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build()
            )
        } catch (_: RuntimeException) {
            onFallback()
        }
    }
}
