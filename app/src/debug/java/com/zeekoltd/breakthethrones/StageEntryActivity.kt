package com.zeekoltd.breakthethrones

import android.app.Activity
import android.os.Bundle
import android.graphics.Color
import android.text.InputType
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.ScrollView
import com.google.android.gms.tasks.Tasks
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Entry for existing approved staging accounts only. Only reachable from a dedicated Stage build. */
class StageEntryActivity : Activity() {
    private val worker = Executors.newSingleThreadExecutor()
    private var busy = false
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (!BuildConfig.BTT_STAGE_PREVIEW) { finish(); return }
        OperationReminderManager.invalidate(this)
        LanguageManager.init(this)
        EdgeToEdgeImmersive.apply(this)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(32, 64, 32, 32)
            setBackgroundColor(Color.rgb(33, 23, 16))
        }
        fun text(ar: String, en: String) = LanguageManager.tr(ar, en)
        fun label(value: String) = TextView(this).apply { this.text = value; setTextColor(Color.rgb(238, 210, 148)); textSize = 18f }
        val title = label(text("اختبار خادم كسر العروش", "Break the Thrones · server staging"))
        val status = label(text("حساب اختبار معتمد فقط", "Approved test account only"))
        val email = EditText(this).apply { hint = text("البريد الإلكتروني", "Email"); inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS; setTextColor(Color.WHITE); setHintTextColor(Color.LTGRAY); isSaveEnabled = false }
        val password = EditText(this).apply { hint = text("كلمة مرور حساب الاختبار", "Test account password"); inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD; setTextColor(Color.WHITE); setHintTextColor(Color.LTGRAY); isSaveEnabled = false }
        val enter = Button(this).apply { this.text = text("دخول", "Sign in") }
        val resume = Button(this).apply { this.text = text("متابعة الجلسة", "Resume session") }
        val diagnostics = Button(this).apply { this.text = text("فحص تشغيل الخادم", "Check server operations") }
        val logout = Button(this).apply { this.text = text("إنهاء الجلسة", "Sign out") }
        listOf<View>(title,status,email,password,enter,resume,diagnostics,logout).forEach { root.addView(it) }
        setContentView(ScrollView(this).apply { isFillViewport = true; addView(root) })
        fun setBusy(value: Boolean) { busy = value; enter.isEnabled = !value; resume.isEnabled = !value; logout.isEnabled = !value; diagnostics.isEnabled = !value }
        fun start(signIn: Boolean) {
            if (busy) return
            val address = email.text.toString().trim()
            val secret = password.text.toString()
            password.text.clear()
            if (signIn && (address.isBlank() || secret.isBlank())) { status.text = text("أدخل بيانات الحساب المعتمد.", "Enter the approved account credentials."); return }
            setBusy(true)
            worker.execute {
                val result = runCatching {
                    val auth = StageSession.auth(applicationContext)
                    if (signIn) {
                        if (auth.currentUser != null) throw IllegalStateException("SIGN_OUT_FIRST")
                        Tasks.await(auth.signInWithEmailAndPassword(address,secret),20,TimeUnit.SECONDS)
                    }
                    val account = auth.currentUser ?: throw IllegalStateException("STAGE_AUTH_REQUIRED")
                    Tasks.await(account.reload(), 15, TimeUnit.SECONDS)
                    StageCallableTransport(auth).open()
                }
                runOnUiThread {
                    if (!isFinishing && !isDestroyed) {
                        setBusy(false)
                        if (result.isSuccess) { startActivity(PreviewCityRoute("S",false).city(this)); finish() }
                        else status.text = text("تعذر التحقق من حساب الاختبار. تحقق من الجلسة والاتصال والصلاحية.", "Unable to verify staging account. Check session, connection and access.")
                    }
                }
            }
        }
        enter.setOnClickListener { start(true) }
        resume.setOnClickListener { start(false) }
        diagnostics.setOnClickListener {
            if (!busy) {
                setBusy(true)
                status.text = text("جارٍ التحقق من التشغيل المركزي…", "Checking central operations…")
                worker.execute {
                    val result = runCatching {
                        val transport = StageCallableTransport(StageSession.auth(applicationContext))
                        transport.open()
                        StageOperationsPresentation.describe(transport.call("getStageStatus", org.json.JSONObject()))
                    }
                    runOnUiThread {
                        if (!isFinishing && !isDestroyed) {
                            setBusy(false)
                            status.text = result.getOrElse { text("تعذر فحص التشغيل؛ تحقق من حساب الاختبار والاتصال.", "Unable to check operations; verify test account and connection.") }
                        }
                    }
                }
            }
        }

        logout.setOnClickListener {
            if (!busy) {
                OperationReminderManager.invalidate(this)
                runCatching { StageSession.auth(applicationContext).signOut() }
                password.text.clear()
                status.text = text("تم طلب إنهاء الجلسة؛ الطلبات المعلقة تبقى مرتبطة بحسابها.", "Session sign-out requested; pending requests remain tied to their account.")
            }
        }
    }
    override fun onDestroy() { worker.shutdown(); super.onDestroy() }
}
