package com.zeekoltd.breakthethrones

import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.Button
import androidx.appcompat.app.AppCompatActivity

class LanguageActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_language)
        EdgeToEdge.install(this)
        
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

    private fun setLanguageAndContinue(lang: String) {
        LanguageManager.setLanguage(this, lang)
        val intent = Intent(this, MainActivity::class.java)
        intent.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
        startActivity(intent)
        overridePendingTransition(android.R.anim.fade_in, android.R.anim.fade_out)
        finish()
    }


}
