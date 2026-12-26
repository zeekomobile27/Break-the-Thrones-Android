package com.zeekoltd.breakthethrones

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import java.util.concurrent.Executors

/** Authenticated original release entrance. No local play or anonymous fallback. */
class LiveEntryActivity : AppCompatActivity() {
    private val worker = Executors.newSingleThreadExecutor()
    private var busy = false
    private fun tr(ar:String,en:String)=LanguageManager.tr(ar,en)
    private fun dp(n:Int)=(n*resources.displayMetrics.density+.5f).toInt()
    override fun attachBaseContext(newBase: Context)=super.attachBaseContext(LanguageManager.localizedContext(newBase))
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (!BuildConfig.BTT_LIVE_SERVER) { finish(); return }
        OperationReminderManager.invalidate(this)
        LanguageManager.init(this)
        EdgeToEdgeImmersive.apply(this)
        val frame=FrameLayout(this)
        frame.addView(ImageView(this).apply {
            setImageResource(R.drawable.img_splash_bg);scaleType=ImageView.ScaleType.CENTER_CROP
        },FrameLayout.LayoutParams(-1,-1))
        frame.addView(ImageView(this).apply {
            setImageResource(R.drawable.img_hero_splash);scaleType=ImageView.ScaleType.FIT_CENTER
        },FrameLayout.LayoutParams(-1,-1))
        val panel=LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL
            gravity=Gravity.CENTER_HORIZONTAL
            setPadding(dp(24),dp(18),dp(24),dp(24))
            background=GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,intArrayOf(0xf03d2c1d.toInt(),0xff18120d.toInt())).apply{
                cornerRadius=dp(14).toFloat();setStroke(dp(1),0xffb68c4b.toInt())
            }
        }
        frame.addView(panel,FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM).apply { setMargins(dp(20),0,dp(20),dp(30)) })
        val title=TextView(this).apply { text=tr("كسر العروش","Break the Thrones");textSize=24f;setTextColor(0xfff5d79a.toInt());setTypeface(null,Typeface.BOLD);gravity=Gravity.CENTER }
        val status=TextView(this).apply { text=tr("اتصل بحساب Google الموثّق لدخول المملكة.","Connect your verified Google account to enter the kingdom.");textSize=14f;setTextColor(Color.WHITE);gravity=Gravity.CENTER;setPadding(0,dp(8),0,dp(8)) }
        val enter=Button(this).apply {text=tr("دخول باستخدام Google","Sign in with Google")}
        val resume=Button(this).apply {text=tr("متابعة إلى المملكة","Continue to kingdom")}
        val change=Button(this).apply {text=tr("تسجيل الخروج","Sign out")}
        listOf(title,status,enter,resume,change).forEach { panel.addView(it,LinearLayout.LayoutParams(-1,ViewGroup.LayoutParams.WRAP_CONTENT)) }
        val loading = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK); isClickable=true; isFocusable=true
            visibility=android.view.View.GONE
        }
        val loadingCard=LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL;gravity=Gravity.CENTER
            setPadding(dp(24),dp(22),dp(24),dp(22));setBackgroundResource(R.drawable.bg_store_card)
            addView(android.widget.ProgressBar(this@LiveEntryActivity),LinearLayout.LayoutParams(dp(44),dp(44)))
            addView(TextView(this@LiveEntryActivity).apply{
                text=tr("يرجى الانتظار","Please wait");setTextColor(0xffffd780.toInt());textSize=18f;gravity=Gravity.CENTER
            })
            addView(TextView(this@LiveEntryActivity).apply{
                text=tr("جارٍ التحقق من الاتصال بالخادم","Verifying server connection");setTextColor(Color.WHITE);gravity=Gravity.CENTER
            })
        }
        loading.addView(loadingCard,FrameLayout.LayoutParams(-2,-2,Gravity.CENTER))
        frame.addView(loading,FrameLayout.LayoutParams(-1,-1))
        setContentView(frame)
        fun enable(value:Boolean){busy=!value;enter.isEnabled=value;resume.isEnabled=value;change.isEnabled=value}
        fun connect(){
            if(busy)return
            enable(false)
            status.text=tr("جارٍ التحقق من الخادم…","Verifying server access…")
            loading.visibility=android.view.View.VISIBLE
            panel.importantForAccessibility=android.view.View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            worker.execute {
                val started = android.os.SystemClock.elapsedRealtime()
                val result=runCatching { LiveCallableTransport(applicationContext).open() }
                LivePerformanceTrace.record("entry_contract",android.os.SystemClock.elapsedRealtime()-started,ok=result.isSuccess)
                runOnUiThread {
                    if(isFinishing||isDestroyed)return@runOnUiThread
                    enable(true)
                    if(result.isSuccess){
                        startActivity(PreviewCityRoute("P",false).city(this));finish()
                    }else{
                        loading.visibility=android.view.View.GONE
                        panel.importantForAccessibility=android.view.View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
                        val error=result.exceptionOrNull()
                        status.text=when((error as? StrategyApiError)?.status){
                            "PERMISSION_DENIED" -> tr("الحساب غير موثّق أو غير متاح لدخول المملكة.","This account is not verified or is unavailable.")
                            "UNAUTHENTICATED" -> tr("تعذر تجديد جلسة Google. سجّل الدخول مجددًا.","Could not renew the Google session. Sign in again.")
                            else -> tr("تعذر الاتصال أو التحقق من الحساب. تحقق من الإنترنت ثم أعد المحاولة.","Connection or account verification failed. Check your internet and retry.")
                        }
                    }
                }
            }
        }
        enter.setOnClickListener {
            if(busy)return@setOnClickListener
            enable(false)
            LiveSession.invalidate()
            GoogleSignInFlow.signIn(this){ error ->
                runOnUiThread {
                    if(isFinishing||isDestroyed)return@runOnUiThread
                    enable(true)
                    if(error==null)connect() else status.text=tr("لم يكتمل تسجيل الدخول بحساب Google.","Google sign-in did not complete.")
                }
            }
        }
        resume.setOnClickListener { connect() }
        change.setOnClickListener {
            if(!busy){
                LiveSession.invalidate()
                runCatching { LiveSession.auth(this).signOut() }
                status.text=tr("تم إنهاء الجلسة. اختر حسابًا آخر.","Session signed out. Choose another account.")
            }
        }
        if(runCatching { LiveSession.auth(this).currentUser!=null }.getOrDefault(false))connect()
    }
    override fun onWindowFocusChanged(hasFocus:Boolean){super.onWindowFocusChanged(hasFocus);if(hasFocus)EdgeToEdgeImmersive.apply(this)}
    override fun onDestroy(){worker.shutdown();super.onDestroy()}
    companion object {
        fun signOutAndExit(activity:AppCompatActivity){
            OperationReminderManager.invalidate(activity)
            LiveSession.invalidate()
            runCatching { LiveSession.auth(activity).signOut() }
            activity.startActivity(Intent(activity,LiveEntryActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
            activity.finish()
        }
    }
}
