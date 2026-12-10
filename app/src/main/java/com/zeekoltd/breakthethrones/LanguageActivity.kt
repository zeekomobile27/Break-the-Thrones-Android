package com.zeekoltd.breakthethrones

import android.content.Intent
import android.os.Bundle
import android.widget.Button
import androidx.appcompat.app.AppCompatActivity

class LanguageActivity : AppCompatActivity() {
    override fun attachBaseContext(newBase: android.content.Context) {
        super.attachBaseContext(LanguageManager.localizedContext(newBase))
    }


    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_language)
        SceneViewportController.bind(this)
        EdgeToEdgeImmersive.apply(this)
        
        LanguageManager.init(this)

        val btnAr = findViewById<Button>(R.id.btnLangArabic)
        val btnEn = findViewById<Button>(R.id.btnLangEnglish)

        btnAr.setOnClickListener {
            SoundManager.playClick()
            setLanguageAndContinue("ar")
        }

        btnEn.setOnClickListener {
            SoundManager.playClick()
            setLanguageAndContinue("en")
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && !isFinishing && !isDestroyed) EdgeToEdgeImmersive.apply(this)
    }

    override fun onResume() {
        super.onResume()
        EdgeToEdgeImmersive.apply(this)
    }

    private fun setLanguageAndContinue(lang: String) {
        LanguageManager.setLanguage(this, lang)
        
        val intent = Intent(this, SplashActivity::class.java)
        intent.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
        startActivity(intent)
        overridePendingTransition(android.R.anim.fade_in, android.R.anim.fade_out)
        finish()
    }

}
