package com.zeekoltd.breakthethrones

import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialException
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.zeekoltd.breakthethrones.data.AuthRepository
import com.zeekoltd.breakthethrones.data.GameSnapshotStore
import com.zeekoltd.breakthethrones.data.PlayerDirectoryRepository
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Source
import org.json.JSONObject
import kotlinx.coroutines.launch

/** Production account entry point. A failed server read never opens a blank save. */
class AccountActivity : AppCompatActivity() {
    private lateinit var auth: FirebaseAuth
    private lateinit var manager: CredentialManager
    private lateinit var statusText: TextView
    private lateinit var progress: ProgressBar
    private lateinit var googleButton: Button
    private lateinit var guestButton: Button
    private lateinit var signOutButton: Button
    private lateinit var deleteButton: Button
    private val snapshotStore by lazy { GameSnapshotStore() }
    private var busy = false
    private val linkOnly get() = intent.getBooleanExtra(EXTRA_LINK_ONLY, false)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        EdgeToEdge.install(this)
        if (!BuildConfig.FIREBASE_ENABLED || FirebaseApp.getApps(this).isEmpty()) {
            showState(LanguageManager.tr("إعداد Firebase الإنتاجي غير متاح. لم يتم فتح اللعبة بحفظ فارغ.", "Production Firebase is not configured. The game was not opened with a blank save."))
            return
        }
        auth = FirebaseAuth.getInstance()
        manager = CredentialManager.create(this)
        setContentView(createLayout())
        if (linkOnly) {
            if (auth.currentUser?.isAnonymous == false) {
                setContentView(createLayout())
                setBusy(false, LanguageManager.tr("هذا الحساب مرتبط بالفعل.", "This account is already linked."))
                googleButton.visibility = View.GONE; guestButton.visibility = View.GONE
                signOutButton.visibility = View.VISIBLE; deleteButton.visibility = View.VISIBLE
            } else {
                setContentView(createLayout())
                setBusy(false, LanguageManager.tr("اربط تقدم الضيف بحساب Google.", "Link this guest progress to Google."))
                signOutButton.visibility = View.VISIBLE; deleteButton.visibility = View.VISIBLE
            }
        } else if (auth.currentUser != null) {
            setContentView(createLayout())
            loadCloudSnapshot()
        } else setContentView(createLayout())
    }

    private fun createLayout(): View {
        val background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(0xFF101012.toInt(), 0xFF241913.toInt(), 0xFF080809.toInt()))
        val outer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(28), dp(30), dp(28), dp(30))
            setBackground(background)
        }
        val title = TextView(this).apply {
            text = LanguageManager.tr("كسر العروش", "Break the Thrones")
            setTextColor(0xFFF4D03F.toInt()); textSize = 30f; typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER
        }
        val subtitle = TextView(this).apply {
            text = LanguageManager.tr("سجّل الدخول لحفظ تقدمك واستعادته على أجهزتك.", "Sign in to save and restore your progress across devices.")
            setTextColor(Color.LTGRAY); textSize = 16f; gravity = Gravity.CENTER; setPadding(0, dp(18), 0, dp(22))
        }
        statusText = TextView(this).apply { setTextColor(Color.WHITE); textSize = 14f; gravity = Gravity.CENTER; setPadding(0, dp(8), 0, dp(12)) }
        progress = ProgressBar(this).apply { visibility = View.GONE }
        googleButton = styledButton(LanguageManager.tr("المتابعة باستخدام Google", "Continue with Google"))
        guestButton = styledButton(LanguageManager.tr("المتابعة كضيف", "Continue as guest"))
        signOutButton = styledButton(LanguageManager.tr("تسجيل الخروج", "Sign out")).apply { visibility = View.GONE }
        deleteButton = styledButton(LanguageManager.tr("حذف الحساب والبيانات", "Delete account and data")).apply { visibility = View.GONE }
        outer.addView(title, matchWrap())
        outer.addView(subtitle, matchWrap())
        outer.addView(statusText, matchWrap())
        outer.addView(progress, LinearLayout.LayoutParams(dp(46), dp(46)).apply { gravity = Gravity.CENTER })
        outer.addView(googleButton, matchWrap(dp(52)).apply { topMargin = dp(14) })
        outer.addView(guestButton, matchWrap(dp(52)).apply { topMargin = dp(12) })
        outer.addView(signOutButton, matchWrap(dp(52)).apply { topMargin = dp(12) })
        outer.addView(deleteButton, matchWrap(dp(52)).apply { topMargin = dp(12) })
        googleButton.setOnClickListener { startGoogleSignIn() }
        guestButton.setOnClickListener { continueAsGuest() }
        signOutButton.setOnClickListener { signOutAndReturnToAccountGate() }
        deleteButton.setOnClickListener { confirmDeleteAccount() }
        return outer
    }

    private fun startGoogleSignIn() {
        if (busy) return
        val serverClientId = googleServerClientId()
        if (serverClientId.isNullOrBlank()) {
            android.util.Log.e("BreakThronesAuth", "Generated Google web client ID is blank for the production application")
            setBusy(false, LanguageManager.tr("تعذر بدء تسجيل الدخول بحساب Google. حاول مرة أخرى أو تابع كضيف.", "Google sign-in could not start. Try again or continue as a guest."))
            return
        }
        setBusy(true, LanguageManager.tr("جارٍ فتح اختيار حساب Google…", "Opening Google account selection…"))
        lifecycleScope.launch {
            try {
                val option = GetGoogleIdOption.Builder()
                    .setFilterByAuthorizedAccounts(false)
                    .setServerClientId(serverClientId)
                    .build()
                val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
                val result = manager.getCredential(this@AccountActivity, request)
                val credential = result.credential as? CustomCredential ?: error("Google credential type was not returned")
                if (credential.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) error("Unexpected credential type")
                val token = GoogleIdTokenCredential.createFrom(credential.data).idToken
                AuthRepository(auth).authenticateWithGoogle(token) { authResult ->
                    authResult.onSuccess { loadCloudSnapshot() }.onFailure { error -> setBusy(false, authError(error)) }
                }
            } catch (error: GetCredentialException) {
                val cancelled = error::class.simpleName?.contains("Cancellation") == true
                setBusy(false, if (cancelled) LanguageManager.tr("أُلغيت عملية تسجيل الدخول.", "Sign-in was cancelled.") else authError(error))
            } catch (error: Throwable) {
                setBusy(false, authError(error))
            }
        }
    }

    private fun continueAsGuest() {
        if (busy) return
        if (auth.currentUser != null) { loadCloudSnapshot(); return }
        setBusy(true, LanguageManager.tr("جارٍ إنشاء حساب ضيف…", "Creating a guest account…"))
        AuthRepository(auth).signInGuest { result ->
            result.onSuccess { loadCloudSnapshot() }.onFailure { error -> setBusy(false, authError(error)) }
        }
    }

    private fun loadCloudSnapshot() {
        if (isFinishing || isDestroyed) return
        setBusy(true, LanguageManager.tr("جارٍ تحميل التقدم المحفوظ…", "Loading saved progress…"))
        snapshotStore.load { result ->
            result.onSuccess { loaded ->
                val userId = auth.currentUser?.uid
                if (userId.isNullOrBlank()) { setBusy(false, authError(IllegalStateException("Signed-out during load"))); return@onSuccess }
                if (loaded.json != null) {
                    GameState.acceptCloudSnapshot(userId, loaded.json, loaded.revision)
                    completeAfterProfile()
                } else {
                    migrateOrCreateSnapshot(userId)
                }
            }.onFailure { error -> setBusy(false, authError(error)) }
        }
    }

    private fun completeAfterProfile() {
        PlayerDirectoryRepository().ensureGeneratedProfile(GameState.selectedAvatarId) { result ->
            result.onFailure { android.util.Log.w("BreakThronesProfile", "Generated public profile was not published", it) }
            GameAnalytics.log(this, "login_success")
            if (!isFinishing && !isDestroyed) completeEntry()
        }
    }

    private fun migrateOrCreateSnapshot(userId: String) {
        setBusy(true, LanguageManager.tr("جارٍ التحقق من الحفظ السابق…", "Checking for an existing save…"))
        FirebaseFirestore.getInstance().collection("playerSaves").document(userId).get(Source.SERVER)
            .addOnSuccessListener { legacyCloud ->
                if (legacyCloud.exists()) {
                    val legacyJson = JSONObject().apply {
                        put("schemaVersion", 2)
                        put("TOTAL_GOLD", legacyCloud.getLong("gold") ?: 0L)
                        put("TOTAL_IRON", legacyCloud.getLong("iron") ?: 0L)
                        put("TOTAL_WHEAT", legacyCloud.getLong("wheat") ?: 0L)
                        put("PLAYER_LEVEL", legacyCloud.getLong("level") ?: 1L)
                        put("TUTORIAL_STEP", legacyCloud.getLong("tutorialStep") ?: 0L)
                        put("SELECTED_SKIN_ID", "base")
                    }.toString()
                    persistMigration(userId, legacyJson, isLegacy = false)
                    return@addOnSuccessListener
                }
                val localJson = GameState.readLegacySaveForMigration(this)
                if (localJson == null && GameState.hasLegacySaveData(this)) {
                    setBusy(false, LanguageManager.tr("تعذر قراءة الحفظ القديم. لم يتم استبداله بحساب فارغ.", "The legacy save could not be read. It was not replaced with an empty account."))
                    return@addOnSuccessListener
                }
                if (localJson == null) {
                    GameState.acceptCloudSnapshot(userId, null, 0L)
                    completeAfterProfile()
                } else persistMigration(userId, localJson, isLegacy = true)
            }
            .addOnFailureListener { setBusy(false, authError(it)) }
    }

    private fun persistMigration(userId: String, json: String, isLegacy: Boolean) {
        setBusy(true, LanguageManager.tr("جارٍ نقل التقدم إلى الحفظ السحابي…", "Moving progress to cloud storage…"))
        snapshotStore.save(json, 0L, userId) { migration ->
            migration.onSuccess { revision ->
                GameState.acceptCloudSnapshot(userId, json, revision, isLegacyMigration = isLegacy)
                completeAfterProfile()
            }.onFailure { error -> setBusy(false, authError(error)) }
        }
    }

    private fun completeEntry() {
        if (linkOnly) {
            setBusy(false, LanguageManager.tr("تم ربط الحساب. سيبقى تقدمك مرتبطًا بهذا الحساب.", "Account linked. Your progress remains attached to this account."))
            setResult(RESULT_OK)
            window.decorView.postDelayed({ if (!isFinishing) finish() }, 700)
            return
        }
        val settings = getSharedPreferences("MobsOfGlorySettings", MODE_PRIVATE)
        val target = if (settings.contains("APP_LANGUAGE")) {
            LanguageManager.init(this)
            MainActivity::class.java
        } else LanguageActivity::class.java
        startActivity(android.content.Intent(this, target).apply {
            flags = android.content.Intent.FLAG_ACTIVITY_NEW_TASK or android.content.Intent.FLAG_ACTIVITY_CLEAR_TASK
        })
        finish()
    }

    private fun setBusy(value: Boolean, message: String) {
        if (isFinishing || isDestroyed) return
        busy = value
        statusText.text = message
        progress.visibility = if (value) View.VISIBLE else View.GONE
        googleButton.isEnabled = !value
        guestButton.isEnabled = !value
        signOutButton.isEnabled = !value
        deleteButton.isEnabled = !value
    }

    private fun showState(message: String) {
        val column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setPadding(dp(28), dp(30), dp(28), dp(30))
            setBackgroundColor(0xFF101012.toInt())
        }
        column.addView(TextView(this).apply { text = "Break the Thrones"; textSize = 28f; setTextColor(0xFFF4D03F.toInt()); gravity = Gravity.CENTER })
        column.addView(TextView(this).apply { text = message; textSize = 15f; setTextColor(Color.WHITE); gravity = Gravity.CENTER; setPadding(0, dp(20), 0, 0) })
        setContentView(column)
    }

    private fun styledButton(label: String) = Button(this).apply {
        text = label; textSize = 16f; setTextColor(Color.WHITE); isAllCaps = false
        background = GradientDrawable().apply { cornerRadius = dp(12).toFloat(); setColor(0xFF573D1F.toInt()); setStroke(dp(1), 0xFFF4D03F.toInt()) }
    }

    private fun authError(error: Throwable): String {
        android.util.Log.e("BreakThronesAuth", "Account flow failed", error)
        GameAnalytics.recordException(this, error)
        return when (error) {
            is com.google.firebase.auth.FirebaseAuthUserCollisionException -> LanguageManager.tr("هذا الحساب مرتبط بحساب آخر. لم يتم نقل تقدم الضيف أو استبداله.", "This Google account already belongs to another account. Guest progress was not overwritten.")
            is com.zeekoltd.breakthethrones.data.SnapshotConflictException -> LanguageManager.tr("تغير الحفظ على جهاز آخر. أعد تحميل الحساب قبل المتابعة.", "This save changed on another device. Reload the account before continuing.")
            else -> LanguageManager.tr("تعذر الاتصال أو المصادقة. تحقق من الإنترنت ثم أعد المحاولة. لم يُفتح حفظ جديد.", "Could not connect or authenticate. Check the network and retry. No new save was opened.")
        }
    }

    private fun signOutAndReturnToAccountGate() {
        auth.signOut()
        startActivity(android.content.Intent(this, AccountActivity::class.java).apply {
            flags = android.content.Intent.FLAG_ACTIVITY_NEW_TASK or android.content.Intent.FLAG_ACTIVITY_CLEAR_TASK
        })
        finish()
    }

    private fun confirmDeleteAccount() {
        AlertDialog.Builder(this)
            .setTitle(LanguageManager.tr("حذف الحساب", "Delete account"))
            .setMessage(LanguageManager.tr("سيُحذف تقدم اللعبة والملف العام والصورة المخزنة. لا يمكن التراجع عن ذلك.", "This removes game progress, the public profile, and stored avatar. This cannot be undone."))
            .setNegativeButton(LanguageManager.tr("إلغاء", "Cancel"), null)
            .setPositiveButton(LanguageManager.tr("حذف", "Delete")) { _, _ -> reauthenticateAndDelete() }
            .show()
    }

    private fun reauthenticateAndDelete() {
        val user = auth.currentUser ?: run { setBusy(false, authError(IllegalStateException("Signed out"))); return }
        if (user.isAnonymous) { deleteDataThenAuth(user); return }
        val serverClientId = googleServerClientId()
        if (serverClientId.isNullOrBlank()) {
            android.util.Log.e("BreakThronesAuth", "Generated Google web client ID is blank during reauthentication")
            setBusy(false, LanguageManager.tr("تعذر إعادة التحقق بحساب Google. لم يتم حذف البيانات.", "Google reauthentication could not start. No data was deleted."))
            return
        }
        setBusy(true, LanguageManager.tr("جارٍ التحقق من الحساب…", "Reauthenticating account…"))
        lifecycleScope.launch {
            try {
                val option = GetGoogleIdOption.Builder().setFilterByAuthorizedAccounts(true)
                    .setServerClientId(serverClientId).build()
                val result = manager.getCredential(this@AccountActivity, GetCredentialRequest.Builder().addCredentialOption(option).build())
                val credential = result.credential as? CustomCredential ?: error("Google credential unavailable")
                val token = GoogleIdTokenCredential.createFrom(credential.data).idToken
                user.reauthenticate(GoogleAuthProvider.getCredential(token, null)).addOnSuccessListener { deleteDataThenAuth(user) }
                    .addOnFailureListener { setBusy(false, LanguageManager.tr("تعذرت إعادة التحقق. لم تُحذف البيانات.", "Reauthentication failed. No data was deleted.")) }
            } catch (error: Throwable) { setBusy(false, authError(error)) }
        }
    }

    /** The Google Services Gradle plugin generates this from the web OAuth client entry. */
    private fun googleServerClientId(): String? =
        getString(R.string.default_web_client_id).trim().takeIf { it.isNotEmpty() }

    private fun deleteDataThenAuth(user: com.google.firebase.auth.FirebaseUser) {
        setBusy(true, LanguageManager.tr("جارٍ حذف بيانات الحساب…", "Deleting account data…"))
        com.zeekoltd.breakthethrones.data.GameSnapshotSync.suspendForAccountDeletion(user.uid) { idle ->
            if (idle.isFailure) {
                setBusy(false, LanguageManager.tr("تعذر إيقاف الحفظ الجاري؛ لم يُحذف الحساب.", "A cloud save is still active; the account was not deleted."))
                return@suspendForAccountDeletion
            }
            val db = FirebaseFirestore.getInstance()
            val batch = db.batch()
            listOf("gameSnapshots", "publicProfiles", "playerAvatars", "playerSaves").forEach { collection ->
                batch.delete(db.collection(collection).document(user.uid))
            }
            batch.commit().addOnSuccessListener {
                user.delete().addOnSuccessListener {
                    com.zeekoltd.breakthethrones.data.GameSnapshotSync.forgetDeletedAccount(user.uid)
                    auth.signOut()
                    startActivity(android.content.Intent(this, AccountActivity::class.java).apply {
                        flags = android.content.Intent.FLAG_ACTIVITY_NEW_TASK or android.content.Intent.FLAG_ACTIVITY_CLEAR_TASK
                    })
                    finish()
                }.addOnFailureListener {
                    com.zeekoltd.breakthethrones.data.GameSnapshotSync.forgetDeletedAccount(user.uid)
                    auth.signOut()
                    setBusy(false, LanguageManager.tr("حُذفت بيانات اللعبة لكن لم تكتمل إزالة هوية Firebase. سجّل الدخول مجددًا لإعادة المحاولة.", "Game data was deleted, but Firebase identity removal failed. Sign in again to retry."))
                    googleButton.visibility = View.VISIBLE; guestButton.visibility = View.VISIBLE
                    signOutButton.visibility = View.GONE; deleteButton.visibility = View.GONE
                }
            }.addOnFailureListener {
                com.zeekoltd.breakthethrones.data.GameSnapshotSync.resumeAfterDeletionFailure(user.uid)
                setBusy(false, LanguageManager.tr("تعذر حذف البيانات. لم يتم حذف الحساب.", "Could not delete the data. The account was not deleted."))
            }
        }
    }

    private fun matchWrap(height: Int = LinearLayout.LayoutParams.WRAP_CONTENT) = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, height)
    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    companion object { const val EXTRA_LINK_ONLY = "link_only" }
}
