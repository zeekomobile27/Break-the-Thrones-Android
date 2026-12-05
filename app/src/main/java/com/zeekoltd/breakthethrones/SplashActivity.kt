package com.zeekoltd.breakthethrones

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.View
import androidx.appcompat.app.AppCompatActivity

class SplashActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (BuildConfig.FIREBASE_ENABLED) {
            startActivity(Intent(this, AccountActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
            finish()
            return
        }
        val settingsPrefs = getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE)
        val target = if (settingsPrefs.contains("APP_LANGUAGE")) {
            LanguageManager.init(this)
            MainActivity::class.java
        } else LanguageActivity::class.java
        val intent = Intent(this, target)
        startActivity(intent)
        finish()
    }


}
