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

/** Authenticated original release entrance. No local play or anonymous fallback. */
class LiveEntryActivity : AppCompatActivity() {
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
        setContentView(frame)
        fun enable(value:Boolean){busy=!value;enter.isEnabled=value;resume.isEnabled=value;change.isEnabled=value}
        fun connect(){
            if(busy)return
            val user=runCatching{LiveSession.auth(this).currentUser}.getOrNull()
            if(user==null||user.isAnonymous||!user.isEmailVerified||user.providerData.none{it.providerId=="google.com"}){
                status.text=tr("اختر حساب Google موثّقًا لدخول المملكة.","Choose a verified Google account.")
                return
            }
            // No preliminary network gate: city openProfile verifies the pinned contract before any state,
            // then reads the server snapshot behind its single full-width loading card.
            enable(false)
            startActivity(PreviewCityRoute("P",false).city(this))
            @Suppress("DEPRECATION")
            overridePendingTransition(0,0)
            finish()
        }
        enter.setOnClickListener {
            if(busy)return@setOnClickListener
            enable(false)
            LiveOwnerView.end()
            PreviewCityGatewayFactory.endLiveSession()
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
                LiveOwnerView.end()
            PreviewCityGatewayFactory.endLiveSession()
            LiveSession.invalidate()
                runCatching { LiveSession.auth(this).signOut() }
                status.text=tr("تم إنهاء الجلسة. اختر حسابًا آخر.","Session signed out. Choose another account.")
            }
        }
        if(runCatching { LiveSession.auth(this).currentUser!=null }.getOrDefault(false))connect()
    }
    override fun onWindowFocusChanged(hasFocus:Boolean){super.onWindowFocusChanged(hasFocus);if(hasFocus)EdgeToEdgeImmersive.apply(this)}
    companion object {
        fun signOutAndExit(activity:AppCompatActivity){
            OperationReminderManager.invalidate(activity)
            LiveOwnerView.end()
            PreviewCityGatewayFactory.endLiveSession()
            LiveSession.invalidate()
            runCatching { LiveSession.auth(activity).signOut() }
            activity.startActivity(Intent(activity,LiveEntryActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
            activity.finish()
        }
    }
}
