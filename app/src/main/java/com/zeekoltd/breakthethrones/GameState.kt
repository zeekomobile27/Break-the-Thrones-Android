package com.zeekoltd.breakthethrones

import android.content.Context
import android.util.Base64
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.nio.charset.StandardCharsets
import java.util.Locale
import java.util.concurrent.CopyOnWriteArrayList
import javax.crypto.Cipher
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.KeyStore
import kotlin.math.pow
import kotlin.random.Random

data class PendingMessage(val title: String, val body: String, val iconResId: Int)

enum class MarchStatus { WAITING, MARCHING, GATHERING, RETURNING, COMPLETED }
enum class MarchType { ATTACK, GATHER, REVENGE, SURPRISE }

data class ActiveMarch(
    val id: Long,
    val targetNodeId: Int,
    val type: MarchType,
    var marchTroops: MutableList<TroopData>, 
    val heroIds: List<Int>, 
    val weaponIds: List<Int>, 
    var status: MarchStatus,
    var endTime: Long,
    val totalTime: Long,
    var gatherEndTime: Long = 0L,
    var payloadGold: Long = 0L,
    var payloadIron: Long = 0L,
    var payloadWheat: Long = 0L,
    var reportDamage: Long = 0L,
    var reportDead: Long = 0L,
    var reportWounded: Long = 0L,
    var reportIsVictory: Boolean = false,
    var hasReport: Boolean = false,
    var reportRounds: Int = 0,
    var reportEnemyPowerStr: String = "",
    var reportEnemyName: String = "",
    var reportMyTotalPowerStr: String = "",
    var reportAtkAtk: Double = 0.0,
    var reportAtkDef: Double = 0.0,
    var reportAtkHp: Double = 0.0,
    var reportDefAtk: Double = 0.0,
    var reportDefDef: Double = 0.0,
    var reportDefHp: Double = 0.0,
    var reportAtkTroopsJson: String = "",
    var reportDefTroopsJson: String = "",
    var reportMyAtkBuff: Double = 0.0,
    var reportMyDefBuff: Double = 0.0,
    var reportMyHpBuff: Double = 0.0,
    var reportEnemyAtkBuff: Double = 0.0,
    var reportEnemyDefBuff: Double = 0.0,
    var reportEnemyHpBuff: Double = 0.0,
    var reportMyPowerLost: Long = 0L,
    var reportEnemyPowerLost: Long = 0L
)

data class BattleReport(
    val marchId: Long,
    val title: String,
    val message: String,
    val enemyName: String,
    val enemyPowerBefore: Long,
    val enemyPowerAfter: Long,
    val myTotalSent: Long,
    val myDead: Long,
    val myWounded: Long,
    val mySurviving: Long,
    val myDamage: Long, 
    val lootGold: Long,
    val lootIron: Long,
    val lootWheat: Long,
    val isVictory: Boolean,
    val hasRevenge: Boolean = false,
    val revengeNodeId: Int = -1,
    val battleRounds: Int = 0,
    val myPowerStr: String = "",
    val myTotalPowerStr: String = "",
    val atkTotalAtk: Double = 0.0,
    val atkTotalDef: Double = 0.0,
    val atkTotalHp: Double = 0.0,
    val defTotalAtk: Double = 0.0,
    val defTotalDef: Double = 0.0,
    val defTotalHp: Double = 0.0,
    val atkTroopsJson: String = "",
    val defTroopsJson: String = "",
    val isGatherReport: Boolean = false,
    val myAtkBuff: Double = 0.0,
    val myDefBuff: Double = 0.0,
    val myHpBuff: Double = 0.0,
    val enemyAtkBuff: Double = 0.0,
    val enemyDefBuff: Double = 0.0,
    val enemyHpBuff: Double = 0.0,
    val myPowerLost: Long = 0L,
    val enemyPowerLost: Long = 0L
)

object GameState {
    @Volatile var savesSuppressedForDeletion: Boolean = false
    @Volatile private var savesPausedForIdentitySwitch: Boolean = false
    @Volatile private var saveIdentityGeneration: Long = 0L

    /** Call only after the current save has been committed and before changing Firebase identity. */
    @Synchronized fun beginIdentityTransition() {
        savesPausedForIdentitySwitch = true
        saveIdentityGeneration++
    }

    @Synchronized fun cancelIdentityTransition() {
        savesPausedForIdentitySwitch = false
        saveIdentityGeneration++
    }


    private val ioScope = CoroutineScope(Dispatchers.IO + SupervisorJob())

    // Legacy CBC constants are read-only migration support for saves made by earlier builds.
    private const val LEGACY_CRYPTO_KEY = "Z3E5K0_M0bS_0f_Gl0rY_2026_K3Y!@#"
    private const val LEGACY_CRYPTO_IV = "Z3E5K0_IV_123456"
    private const val KEYSTORE_ALIAS = "break_the_thrones_local_save_v2"

    private fun localSaveKey(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(KEYSTORE_ALIAS, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(KeyGenParameterSpec.Builder(KEYSTORE_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setRandomizedEncryptionRequired(true).build())
        return generator.generateKey()
    }

    private fun encryptData(context: Context, data: String): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, localSaveKey())
        val encrypted = cipher.doFinal(data.toByteArray(StandardCharsets.UTF_8))
        val packed = cipher.iv + encrypted
        return "K2:" + Base64.encodeToString(packed, Base64.NO_WRAP)
    }

    private fun decryptData(context: Context, data: String): String {
        return try {
            if (data.startsWith("K2:")) {
                val packed = Base64.decode(data.removePrefix("K2:"), Base64.NO_WRAP)
                require(packed.size > 12) { "Invalid local save envelope" }
                val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                cipher.init(Cipher.DECRYPT_MODE, localSaveKey(), GCMParameterSpec(128, packed.copyOfRange(0, 12)))
                String(cipher.doFinal(packed.copyOfRange(12, packed.size)), StandardCharsets.UTF_8)
            } else {
                val cipher = Cipher.getInstance("AES/CBC/PKCS5Padding")
                val keySpec = SecretKeySpec(LEGACY_CRYPTO_KEY.toByteArray(StandardCharsets.UTF_8).copyOf(32), "AES")
                val ivSpec = IvParameterSpec(LEGACY_CRYPTO_IV.toByteArray(StandardCharsets.UTF_8).copyOf(16))
                cipher.init(Cipher.DECRYPT_MODE, keySpec, ivSpec)
                String(cipher.doFinal(Base64.decode(data, Base64.DEFAULT)), StandardCharsets.UTF_8)
            }
        } catch (_: Exception) { "" }
    }

    val FAKE_PLAYER_NAMES = listOf(
        LanguageManager.tr("جلاد السلاطين", "Sultan Slayer"), LanguageManager.tr("فارس الظلام", "Dark Knight"), LanguageManager.tr("الرعب الأحمر", "Red Terror"), LanguageManager.tr("شبح الصحراء", "Desert Ghost"), LanguageManager.tr("قاهر الجيوش", "Army Conqueror"), 
        LanguageManager.tr("ملك الشمال", "King of the North"), LanguageManager.tr("سيد العواصف", "Storm Master"), LanguageManager.tr("أبو سالم", "Abu Salem"), LanguageManager.tr("ذئب الليل", "Night Wolf"), LanguageManager.tr("الكابوس", "The Nightmare"), 
        LanguageManager.tr("مخلب النمر", "Tiger Claw"), LanguageManager.tr("سفاح الممالك", "Kingdoms Butcher"), LanguageManager.tr("عين الصقر", "Hawk Eye"), LanguageManager.tr("أمير الانتقام", "Prince of Revenge"), LanguageManager.tr("طاحن العظام", "Bone Crusher"), 
        LanguageManager.tr("غضب السماء", "Sky Wrath"), LanguageManager.tr("من أنتم؟", "Who Are You?"), LanguageManager.tr("كابوس الأعداء", "Enemy Nightmare"), LanguageManager.tr("راحيل", "Raheel"), LanguageManager.tr("زلزال", "Earthquake"),
        LanguageManager.tr("الجارح", "The Predator"), LanguageManager.tr("أبو عتب", "Abu Etab"), LanguageManager.tr("الملكة", "The Queen"), LanguageManager.tr("قاهرهم", "Their Conqueror"), LanguageManager.tr("القندوس", "Al Qandus"), 
        LanguageManager.tr("حنونة", "Affectionate"), LanguageManager.tr("برقوق", "Plum"), LanguageManager.tr("أبو حرب", "Abu Harb"), LanguageManager.tr("اميرة بطبعي", "Princess By Nature"), LanguageManager.tr("ابو عتب", "Abu Etab"),
        LanguageManager.tr("بحر", "Sea"), LanguageManager.tr("الصقر الجارح", "Predatory Falcon"), LanguageManager.tr("المدمر", "The Destroyer"), LanguageManager.tr("عاصفة الصحراء", "Desert Storm"), LanguageManager.tr("ابن النيل", "Son of the Nile"),
        LanguageManager.tr("قاهر الروم", "Roman Conqueror"), LanguageManager.tr("سفاح", "Assassin"), LanguageManager.tr("كابوس", "Nightmare"), LanguageManager.tr("أبو غضب", "Abu Ghadab"), LanguageManager.tr("صاعقة", "Thunderbolt"),
        LanguageManager.tr("داغور", "Daghor"), LanguageManager.tr("المحويتي", "Al-Mahwaiti"), LanguageManager.tr("جلد", "Whip"), LanguageManager.tr("طحن", "Grind"), LanguageManager.tr("عسل", "Honey"),
        LanguageManager.tr("جلاد السيرفر", "Server Slayer"), LanguageManager.tr("العنيدة", "The Stubborn"), LanguageManager.tr("الأسطورة", "The Legend"), LanguageManager.tr("الشيخة", "Al-Sheikha"), LanguageManager.tr("فالكون", "Falcon"),
        LanguageManager.tr("إلينا", "Elena"), LanguageManager.tr("الشامي", "Al-Shami"), LanguageManager.tr("احبه😕", "Love Him😕"), LanguageManager.tr("يازينك", "So Beautiful"), LanguageManager.tr("تطوانية", "Titwania"),
        LanguageManager.tr("سيد السيرفر", "Server Master"), LanguageManager.tr("ملـــگ ", "King"), LanguageManager.tr("شبح الأندلس", "Ghost of Andalusia"), LanguageManager.tr("صياد الرؤوس", "Headhunter"), LanguageManager.tr("متمرد", "Rebel"),
        LanguageManager.tr("الدوسري", "Al-Dosari"), LanguageManager.tr("أهلاوي", "Ahlawy"), LanguageManager.tr("عماد الليبي", "Emad Al-Liby"), LanguageManager.tr("البتول", "Al-Batoul"), LanguageManager.tr("طرابلسي", "Trabulsi"),
        LanguageManager.tr("مشاري", "Mashari"), LanguageManager.tr("الظل النبيل", "Noble Shadow"), LanguageManager.tr("أمير العرب", "Prince of Arabs"), LanguageManager.tr("عنيد", "Stubborn"), LanguageManager.tr("الزعيم", "The Boss"),
        LanguageManager.tr("حمودي", "Hamoudi"), LanguageManager.tr("صنعانية", "San'ania"), LanguageManager.tr("حلبية", "Halabia"), LanguageManager.tr("ابن الصعيد", "Son of Sa'eed"), LanguageManager.tr("بنت سوريا", "Daughter of Syria"),
        LanguageManager.tr("سيف العدالة", "Sword of Justice"), LanguageManager.tr("جلادك", "Your Slayer"), LanguageManager.tr("هكتور", "Hector"), LanguageManager.tr("العقرب", "The Scorpion"), LanguageManager.tr("ملك الموت", "Angel of Death"),
        LanguageManager.tr("طنجاوي", "Tanjawi"), LanguageManager.tr("ابن الجزائر", "Son of Algeria"), LanguageManager.tr("بنت الشرق", "Daughter of the East"), LanguageManager.tr("جداوي", "Jeddawi"), LanguageManager.tr("وهراني", "Wahrani"),
        LanguageManager.tr("رعـد", "Thunder"), LanguageManager.tr("بـ⚡ـرق", "Lightning ⚡"), LanguageManager.tr("إعصار", "Hurricane"), LanguageManager.tr("طـوفان", "Flood"), LanguageManager.tr("بركان", "Volcano"),
        LanguageManager.tr("بغدادي", "Baghdadi"), LanguageManager.tr("كازواي", "Kazawi"), LanguageManager.tr("تلمساني", "Tlemceni"), LanguageManager.tr("الحلبي", "Al-Halabi"), LanguageManager.tr("مدريدي", "Madridi"),
        LanguageManager.tr("ابن اليمن ", "Son of Yemen"), LanguageManager.tr("صقر قريش", "Hawk of Quraish"), LanguageManager.tr("المعتصم", "Al-Mu'tasim"), LanguageManager.tr("طارق", "Tariq"), LanguageManager.tr("خـالد", "Khaled"),
        LanguageManager.tr("إبن المملكة 🇸🇦", "Son of the Kingdom 🇸🇦"), LanguageManager.tr("إبن تعز", "Son of Taiz"), LanguageManager.tr("إبن الكويت", "Son of Kuwait"), LanguageManager.tr("مشاعل", "Mashael"), LanguageManager.tr("أبو وتين", "Abu Wateen"),
        LanguageManager.tr("دحوم_505", "Dahoom_505"), LanguageManager.tr("عزوز_x", "Azoz_x"), LanguageManager.tr("حمودي_ببجي", "Hamoudi_PUBG"), LanguageManager.tr("راكان_KSA", "Rakan_KSA"), LanguageManager.tr("سلوم_07", "Saloom_07"),
        LanguageManager.tr("Mjeed", "Mjeed"), LanguageManager.tr("aboody", "Aboody"), LanguageManager.tr("عبود_99", "Abood_99"), LanguageManager.tr("صلوح88", "Slooh88"), LanguageManager.tr("زياد_11", "Zeyad_11"),
        LanguageManager.tr("بدرون", "Badroon"), LanguageManager.tr("iFahad", "iFahad"), LanguageManager.tr("Saud_x", "Saud_x"), LanguageManager.tr("تركي_2000", "Turki_2000"), LanguageManager.tr("Bander_99", "Bander_99"),
        LanguageManager.tr("وليدوه", "Waleedoh"), LanguageManager.tr("مشاري_x", "Mashari_x"), LanguageManager.tr("Nawaf99", "Nawaf99"), LanguageManager.tr("علوش", "Alloush"), LanguageManager.tr("جسوم_x", "Jasoom_x"),
        LanguageManager.tr("حسّون", "Hassoun"), LanguageManager.tr("Mido_Eg", "Mido_Eg"), LanguageManager.tr("علي_20", "Ali_20"), LanguageManager.tr("عباس_x", "Abbas_x"), LanguageManager.tr("مصطفى_99", "Mustafa_99"),
        LanguageManager.tr("يوسف_11", "Yousef_11"), LanguageManager.tr("omar_x", "Omar_x"), LanguageManager.tr("Tareq", "Tareq"), LanguageManager.tr("فواز_99", "Fawaz_99"), LanguageManager.tr("iMajed", "iMajed"),
        LanguageManager.tr("سلمان_x", "Salman_x"), LanguageManager.tr("Saleh_20", "Saleh_20"), LanguageManager.tr("حسن_99", "Hassan_99"), LanguageManager.tr("Hussein_x", "Hussein_x"), LanguageManager.tr("Rami_11", "Rami_11"),
        LanguageManager.tr("شادي_x", "Shadi_x"), LanguageManager.tr("سامي_99", "Sami_99"), LanguageManager.tr("Waleed", "Waleed"), LanguageManager.tr("Zeyad_x", "Zeyad_x"), LanguageManager.tr("Khaled_99", "Khaled_99"),
        LanguageManager.tr("Yasser_11", "Yasser_11"), LanguageManager.tr("فارس_x", "Faris_x"), LanguageManager.tr("Saad_99", "Saad_99"), LanguageManager.tr("Bader_x", "Bader_x"), LanguageManager.tr("Talal_11", "Talal_11"),
        LanguageManager.tr("Faisal_x", "Faisal_x"), LanguageManager.tr("Tariq_99", "Tariq_99"), LanguageManager.tr("Ayman_x", "Ayman_x"), LanguageManager.tr("Hatem_11", "Hatem_11"), LanguageManager.tr("Majed_99", "Majed_99"),
        LanguageManager.tr("Sami_x", "Sami_x"), LanguageManager.tr("Anas_11", "Anas_11"), LanguageManager.tr("العتيبي_511", "Al-Otaibi_511"), LanguageManager.tr("شمري_طناخة", "Shammary_Tanakhah"), LanguageManager.tr("عنزي_ونعم", "Enezi_Wa_Neam"),
        LanguageManager.tr("قحطاني_505", "Qahtani_505"), LanguageManager.tr("دوسري_x", "Dosari_x"), LanguageManager.tr("حربي_F15", "Harbi_F15"), LanguageManager.tr("مطيري_قحطان", "Mutairi_Qahtan"), LanguageManager.tr("سبيعي_مرعب", "Subaie_Terrifying"),
        LanguageManager.tr("غامدي_x", "Ghamdi_x"), LanguageManager.tr("زهراني_07", "Zahrani_07"), LanguageManager.tr("شمراني_x", "Shamrani_x"), LanguageManager.tr("عسيري_07", "Asiri_07"), LanguageManager.tr("شهري_x", "Shehri_x"),
        LanguageManager.tr("قرني_07", "Qarni_07"), LanguageManager.tr("أحمري_x", "Ahmari_x"), LanguageManager.tr("أسمري_07", "Asmari_07"), LanguageManager.tr("عمري_x", "Amri_x"), LanguageManager.tr("شهراني_07", "Shahrani_07"),
        LanguageManager.tr("بلوي_x", "Balawi_x"), LanguageManager.tr("سبيعي_503", "Subaie_503"), LanguageManager.tr("تميمي_x", "Tamimi_x"), LanguageManager.tr("جهني_x", "Juhani_x"), LanguageManager.tr("عنزي_B-52", "Enezi_B-52"),
        LanguageManager.tr("خالدي_x", "Khalidi_x"), LanguageManager.tr("رويلي_x", "Ruwaili_x"), LanguageManager.tr("حويطي_x", "Huwaiti_x"), LanguageManager.tr("شراري_x", "Sharari_x"), LanguageManager.tr("عازمي_x", "Azmi_x"),
        LanguageManager.tr("طفشان_جدا", "Very_Bored"), LanguageManager.tr("طايش_بس_عايش", "Reckless_But_Alive"), LanguageManager.tr("دايخ_في_عالم_بايخ", "Dizzy_In_A_Boring_World"), LanguageManager.tr("رايق", "Chill"), LanguageManager.tr("معصب_لاتكلمني", "Angry_Dont_Talk_To_Me"),
        LanguageManager.tr("مجهول_الهوية", "Unknown_Identity"), LanguageManager.tr("بدون_اسم", "No_Name"), LanguageManager.tr("صمت_الوداع", "Silence_of_Farewell"), LanguageManager.tr("عابر_سبيل", "Wayfarer"), LanguageManager.tr("طير_شلوى", "Bird_of_Prey"),
        LanguageManager.tr("ذذيبان", "The_Wolf"), LanguageManager.tr("شجاع_بس_ميت", "Brave_But_Dead"), LanguageManager.tr("مهايطي", "Show_Off"), LanguageManager.tr("راعي_الفزعة", "The_Helper"), LanguageManager.tr("سنافي", "Snafi"),
        LanguageManager.tr("مزيون", "Handsome"), LanguageManager.tr("كشخة", "Elegant"), LanguageManager.tr("طفران_ومفلس", "Broke_And_Penniless"), LanguageManager.tr("ملك_الليل", "King_of_the_Night"), LanguageManager.tr("أسير_الشوق", "Prisoner_of_Longing"),
        LanguageManager.tr("مجروح", "Wounded"), LanguageManager.tr("ولهان", "Lovesick"), LanguageManager.tr("محتار", "Confused"), LanguageManager.tr("ضايع", "Lost"), LanguageManager.tr("نسيت_اسمي", "Forgot_My_Name"),
        LanguageManager.tr("مين_انا", "Who_Am_I"), LanguageManager.tr("وش_تحس_به", "What_Are_You_Feeling"), LanguageManager.tr("مدري", "Idk"), LanguageManager.tr("لا_تعليق", "No_Comment"), LanguageManager.tr("فاصل_ونواصل", "BRB"),
        LanguageManager.tr("جاري_التحميل", "Loading..."), LanguageManager.tr("خارج_التغطية", "Out_of_Coverage"), LanguageManager.tr("مغلق_للتحسينات", "Closed_for_Improvements"), LanguageManager.tr("ممنوع_الاقتراب", "Keep_Away"), LanguageManager.tr("خطر_جدا", "Very_Dangerous"),
        LanguageManager.tr("ابتعد_عني", "Stay_Away_From_Me"), LanguageManager.tr("زعلان", "Upset"), LanguageManager.tr("مبسوط", "Happy"), LanguageManager.tr("ميت_قهر", "Dying_of_Anger"), LanguageManager.tr("عايش_دور", "Living_The_Role"),
        LanguageManager.tr("ببسي_بارد", "Cold_Pepsi"), LanguageManager.tr("ماك_تشيكن", "Mac_Chicken"), LanguageManager.tr("سواق_تريلا", "Truck_Driver"), LanguageManager.tr("مضيع_البيت", "Lost_My_House"), LanguageManager.tr("شارب_شاني", "Drinking_Shani"),
        LanguageManager.tr("بطاطس_مقلية", "French_Fries"), LanguageManager.tr("بصل", "Onion"), LanguageManager.tr("نايم_بالحرب", "Sleeping_In_War"), LanguageManager.tr("منسدح_بالحوش", "Laying_In_The_Yard"), LanguageManager.tr("شاورما_عربي", "Arabic_Shawarma"),
        LanguageManager.tr("سارونه", "Saroona"), LanguageManager.tr("نوف_x", "Nouf_x"), LanguageManager.tr("Reem99", "Reem99"), LanguageManager.tr("شهد_11", "Shahd_11"), LanguageManager.tr("غدير_x", "Ghadir_x"),
        LanguageManager.tr("Hanan", "Hanan"), LanguageManager.tr("عبير_99", "Abeer_99"), LanguageManager.tr("روان_x", "Rawan_x"), LanguageManager.tr("Maha_11", "Maha_11"), LanguageManager.tr("ندى_x", "Nada_x"),
        LanguageManager.tr("هند_99", "Hind_99"), LanguageManager.tr("Amal_x", "Amal_x"), LanguageManager.tr("نورة_11", "Noura_11"), LanguageManager.tr("Joud_x", "Joud_x"), LanguageManager.tr("دانه_99", "Dana_99"),
        LanguageManager.tr("Layan", "Layan"), LanguageManager.tr("يارا_x", "Yara_x"), LanguageManager.tr("لمى_99", "Lama_99"), LanguageManager.tr("Raghad", "Raghad"), LanguageManager.tr("رغد_x", "Raghad_x"),
        LanguageManager.tr("وجدان_99", "Wejdan_99"), LanguageManager.tr("Afnan", "Afnan"), LanguageManager.tr("أفنان_x", "Afnan_x"), LanguageManager.tr("مروة_99", "Marwa_99"), LanguageManager.tr("Marwa", "Marwa"),
        LanguageManager.tr("إيمان_x", "Eman_x"), LanguageManager.tr("Eman_99", "Eman_99"), LanguageManager.tr("صفاء_x", "Safaa_x"), LanguageManager.tr("Safaa", "Safaa"), LanguageManager.tr("سعاد_99", "Souad_99"),
        LanguageManager.tr("Souad_x", "Souad_x"), LanguageManager.tr("ليلى_11", "Laila_11"), LanguageManager.tr("Laila", "Laila"), LanguageManager.tr("سلمى_x", "Salma_x"), LanguageManager.tr("Salma_99", "Salma_99"),
        LanguageManager.tr("سميرة_x", "Samira_x"), LanguageManager.tr("Samira", "Samira"), LanguageManager.tr("سناء_99", "Sanaa_99"), LanguageManager.tr("Sanaa_x", "Sanaa_x"), LanguageManager.tr("سلوى_11", "Salwa_11"),
        LanguageManager.tr("Salwa", "Salwa"), LanguageManager.tr("فاطمة_x", "Fatima_x"), LanguageManager.tr("Fatima_99", "Fatima_99"), LanguageManager.tr("عائشة_x", "Aisha_x"), LanguageManager.tr("Aisha", "Aisha"),
        LanguageManager.tr("زينب_99", "Zainab_99"), LanguageManager.tr("Zainab_x", "Zainab_x"), LanguageManager.tr("خديجة_11", "Khadija_11"), LanguageManager.tr("Khadija", "Khadija"), LanguageManager.tr("مريم_x", "Maryam_x"),
        LanguageManager.tr("بنت_شيوخ", "Daughter_of_Sheikhs"), LanguageManager.tr("أميرة_بأخلاقي", "Princess_With_Morals"), LanguageManager.tr("وردة_جورية", "Damask_Rose"), LanguageManager.tr("سنيوريتا", "Senorita"), LanguageManager.tr("كيوت_جيرل", "Cute_Girl"),
        LanguageManager.tr("دلوعة_أبوها", "Daddys_Girl"), LanguageManager.tr("نرجس", "Narcissus"), LanguageManager.tr("ياسمين_الشام", "Jasmine_of_Levant"), LanguageManager.tr("زهرة_البنفسج", "Violet_Flower"), LanguageManager.tr("لولو_المزيونة", "Lolo_The_Beautiful"),
        LanguageManager.tr("نونا", "Nona"), LanguageManager.tr("توتة", "Tota"), LanguageManager.tr("كيكة", "Cake"), LanguageManager.tr("نوتيلا", "Nutella"), LanguageManager.tr("قهوة_عربية", "Arabic_Coffee"),
        LanguageManager.tr("ملاك_الرحمة", "Angel_of_Mercy"), LanguageManager.tr("نور_العين", "Light_of_the_Eye"), LanguageManager.tr("بسمة_أمل", "Smile_of_Hope"), LanguageManager.tr("طيف_عابر", "Passing_Shadow"), LanguageManager.tr("همسة_حب", "Whisper_of_Love"),
        LanguageManager.tr("رورو_الكيوت", "Cute_Roro"), LanguageManager.tr("جيجي", "Gigi"), LanguageManager.tr("فوفو", "Fofo"), LanguageManager.tr("شوشو", "Shosho"), LanguageManager.tr("عطر_الورد", "Scent_of_Roses"),
        "xX_Sniper_Xx", "Dark_Knight", "Ghost_99", "Phantom_x", "Venom_11",
        "Shadow_Ninja", "Killer_007", "Ninja_x", "Striker_99", "Assassin_11",
        "Titan_x", "Cyborg_99", "Gladiator_11", "Samurai_x", "Spartan_99",
        "Viking_11", "Warrior_x", "Fighter_99", "Brawler_11", "Champion_x",
        "Hero_99", "Legend_11", "Myth_x", "Epic_99", "Icon_11",
        "Nova_x", "Cosmic_99", "Galaxy_11", "Universe_x", "Space_99",
        "Alien_11", "Martian_x", "Predator_99", "Hunter_11", "Tracker_x",
        "Seeker_99", "Scout_11", "Ranger_x", "Rover_99", "Explorer_11",
        "Pioneer_x", "Voyager_99", "Navigator_11", "Pilot_x", "Captain_99",
        "Commander_11", "Admiral_x", "General_99", "Colonel_11", "Major_x",
        "Itz_Ahmed", "Not_Ali", "Toxic_Boy", "Silent_Kill", "Faisal_505",
        "Saud_Gamer", "A7med_Dz", "iMoath", "TheBoss99", "Mr_Othman",
        "x_John_x", "Dutch_Van", "Sadie_KSA", "Leo_Messi_10", "CR7_Lover",
        "Real_Madrid_Fan", "Barca_Boy", "AlAhly_Club", "Zamalek_Fan", "Hilali_99",
        "Nasrawi_x", "Ittihadi_11", "Shabab_Fan", "Ain_Sniper", "Sadd_Boy",
        "Wydad_Fan", "Raja_Club", "Taraji_Boy", "Ifriqi_Fan", "Ahly_Benghazi",
        "Crazy_Gamer", "Mad_Max", "Wild_Cat", "Fierce_Tiger", "Brave_Lion",
        "Clever_Fox", "Smart_Bear", "Wise_Owl", "Cunning_Wolf", "Sly_Serpent",
        "Swift_Cheetah", "Fast_Leopard", "Quick_Rabbit", "Agile_Monkey", "Nimble_Deer",
        "Loly", "Tota", "Kiki", "Mimi", "Soso", 
        "Roro", "Fofo", "Jojo", "Nono", "Dodo", 
        "Bobo", "Popo", "Zozo", "Xoxo", "Coco", 
        "Vovo", "Bibi", "Cici", "Didi", "Fifi", 
        "Gigi", "Hihi", "Jiji", "Kiki_x", "Lili", 
        "Mimi_x", "Nini", "Pipi", "Qiqi", "Riri", 
        "Sisi", "Titi", "Vivi", "Wiqi", "Yiyi", 
        "Zizi", "Azoz", "D7oom", "Mjeed_x", "Hmod", 
        "Slooh", "Bdor", "Fhod", "S3ood", "Trky", 
        "Nwuf", "Khlood", "Ysoor", "Rmun", "Wlood", 
        "Mjood", "Hson", "Aloo", "Hso", "Mstfa", 
        "A7md", "M7md", "Ibr", "Yosf", "3bd", 
        "Sltn", "Nayf", "Tlal", "Zeyd", "Msh3l", 
        "Thamr", "Bndr", "Mt3b", "Fysl", "S3od", 
        "Saroona", "Nouf_99", "Reemo", "Shahd_x", "Ghadir", 
        "Hano", "Abeer_x", "Rwan", "Mha", "Nda", 
        "Hnd", "Aml", "Nora", "Jod", "Dana", 
        "Lyun", "Yra", "Lma", "Rghd", "Wjdan", 
        "Afnun", "Mrwa", "Emn", "Sfa", "So3ad", 
        "Lyla", "Slma", "Smira", "Sna", "Slwa", 
        "F6ma", "3ysha", "Zynb", "Khdija", "Mrym"
    )

    val playerTroops = mutableListOf<TroopData>()
    
    fun getTroopStats(type: TroopType, tier: Int): TroopTier {
        return when (type) {
            TroopType.INFANTRY -> when (tier) {
                1 -> TroopTier(1, type, 12.0, 40.0, 80.0, 25.0, 10.0, 1, 10, 5, 1)
                2 -> TroopTier(2, type, 20.0, 60.0, 120.0, 30.0, 10.0, 1, 20, 10, 2)
                3 -> TroopTier(3, type, 35.0, 90.0, 180.0, 35.0, 11.0, 2, 40, 20, 3)
                4 -> TroopTier(4, type, 55.0, 140.0, 260.0, 40.0, 11.0, 3, 80, 40, 5)
                else -> TroopTier(5, type, 85.0, 210.0, 380.0, 50.0, 12.0, 5, 150, 80, 8)
            }
            TroopType.CAVALRY -> when (tier) {
                1 -> TroopTier(1, type, 28.0, 18.0, 55.0, 12.0, 18.0, 1, 10, 5, 1)
                2 -> TroopTier(2, type, 45.0, 25.0, 80.0, 15.0, 19.0, 1, 20, 15, 2)
                3 -> TroopTier(3, type, 75.0, 40.0, 120.0, 18.0, 20.0, 2, 40, 35, 3)
                4 -> TroopTier(4, type, 120.0, 60.0, 180.0, 22.0, 21.0, 3, 80, 75, 5)
                else -> TroopTier(5, type, 180.0, 90.0, 270.0, 28.0, 22.0, 5, 150, 150, 8)
            }
            TroopType.ARCHER -> TroopTier(tier, type, 0.0, 0.0, 0.0, 0.0, 0.0, 0, 0, 0, 0)
            TroopType.SIEGE -> TroopTier(tier, type, 0.0, 0.0, 0.0, 0.0, 0.0, 0, 0, 0, 0)
        }
    }

    var playerName: String = LanguageManager.tr("أنت", "You")
    var selectedAvatarUri: String? = null
    var totalGold: Long = 0; var totalIron: Long = 0; var totalWheat: Long = 0
    var playerLevel: Int = 1; var playerExp: Int = 0
    var playerPower: Long = 0; var legionPower: Long = 0 
    var totalBuildingsPower: Long = 0; var totalTroopsPower: Long = 0
    var totalHeroesPower: Long = 0; var totalWeaponsPower: Long = 0
    var summonMedals: Int = 0
    
    var isStarterPackClaimed: Boolean = false
    var tutorialStep: Int = 0
    
    var isPyramidUnlocked = false; var isDiamondUnlocked = false; var isPeacockUnlocked = false
    private val ownedCastleSkins = mutableSetOf(CastleSkin.DEFAULT)
    @Volatile var activeCastleSkin: CastleSkin = CastleSkin.DEFAULT
        private set

    @Synchronized fun ownsCastleSkin(skin: CastleSkin): Boolean = skin in ownedCastleSkins

    /** Rechecking ownership and balance prevents repeat taps from charging twice. */
    @Synchronized fun buyOrEquipCastleSkin(skin: CastleSkin, allowPurchase: Boolean): Boolean {
        if (savesSuppressedForDeletion || savesPausedForIdentitySwitch) return false
        if (skin !in ownedCastleSkins) {
            if (!allowPurchase || totalGold < skin.price) return false
            totalGold -= skin.price
            ownedCastleSkins.add(skin)
        }
        activeCastleSkin = skin
        return true
    }

    var countSpeedup5m: Int = 0; var countSpeedup15m: Int = 0; var countSpeedup30m: Int = 0
    var countSpeedup1Hour: Int = 0; var countSpeedup2h: Int = 0; var countSpeedup8Hour: Int = 0
    var countResourceBox: Int = 0; var countGoldBox: Int = 0
    var vipEndTime: Long = 0L; var countVip8h: Int = 0; var countVip24h: Int = 0; var countVip7d: Int = 0

    var arenaScore: Long = 0L; var arenaStamina: Int = 5 
    var arenaStaminaLastRegenTime: Long = 0L; var arenaSeasonEndTime: Long = 0L
    val arenaLeaderboard = mutableListOf<ArenaPlayer>()

    var arenaAdsWatchedToday: Int = 0
    var arenaAdsLastWatchedTime: Long = 0L

    var surpriseAttackScheduleStr: String = "" 
    var surpriseAttacksExecutedStr: String = "" 

    fun getMaxMarchCapacity(): Long {
        val castleLevel = myPlots.find { it.idCode == "CASTLE" }?.level ?: 1
        return 10000L + (castleLevel * 5000L)
    }

    fun canWatchArenaAd(): Boolean {
        val sdf = java.text.SimpleDateFormat("yyyyMMdd", Locale.US)
        val today = sdf.format(java.util.Date(System.currentTimeMillis()))
        val lastDate = sdf.format(java.util.Date(arenaAdsLastWatchedTime))
        if (today != lastDate) {
            arenaAdsWatchedToday = 0
        }
        return arenaAdsWatchedToday < 5
    }

    fun recordArenaAdWatched() {
        val now = System.currentTimeMillis()
        val sdf = java.text.SimpleDateFormat("yyyyMMdd", Locale.US)
        val today = sdf.format(java.util.Date(now))
        val lastDate = sdf.format(java.util.Date(arenaAdsLastWatchedTime))
        if (today != lastDate) {
            arenaAdsWatchedToday = 1
        } else {
            arenaAdsWatchedToday++
        }
        arenaAdsLastWatchedTime = now
    }

    fun isVipActive(): Boolean = System.currentTimeMillis() < vipEndTime

    val myHeroes = mutableListOf<Hero>()
    val arsenal = mutableListOf<Weapon>() 
    val myPlots = mutableListOf<MapPlot>()
    
    val dailyQuestsList = mutableListOf<DynamicQuest>()
    val weeklyQuestsList = mutableListOf<DynamicQuest>()
    var weeklyQuestEndTime: Long = 0L
    
    val claimedCastleRewards = mutableSetOf<Int>()
    val pendingOfflineMessages = mutableListOf<PendingMessage>()
    var pendingLevelUpCount = 0

    var isHealing: Boolean = false; var healingEndTime: Long = 0L; var healingTotalTime: Long = 0L

    var currentRegionLevel: Int = 1
    val battlefieldNodes = mutableListOf<BattlefieldNode>()
    
    val activeMarches = CopyOnWriteArrayList<ActiveMarch>()
    val pendingBattleReports = CopyOnWriteArrayList<BattleReport>()
    val globalNewsQueue = CopyOnWriteArrayList<String>()

    private var lastPauseWallTime: Long = 0L
    private var lastPauseElapsedTime: Long = 0L

    fun onAppPause() {
        lastPauseWallTime = System.currentTimeMillis()
        lastPauseElapsedTime = android.os.SystemClock.elapsedRealtime()
    }

    fun onAppResume(context: Context) {
        if (lastPauseWallTime == 0L || lastPauseElapsedTime == 0L) return

        val resumeWallTime = System.currentTimeMillis()
        val resumeElapsedTime = android.os.SystemClock.elapsedRealtime()

        val wallDelta = resumeWallTime - lastPauseWallTime
        val elapsedDelta = resumeElapsedTime - lastPauseElapsedTime

        myPlots.forEach {
            if (!it.isUpgrading && !it.isTraining && it.resourceType != ResourceType.NONE && !it.isReady) {
                it.collectTimer += elapsedDelta
                val targetTime = if(isVipActive()) 45000L else 60000L
                if (it.collectTimer >= targetTime) { 
                    it.isReady = true
                    it.collectTimer = targetTime 
                }
            }
        }

        if (kotlin.math.abs(wallDelta - elapsedDelta) > 60000) { 
            val timeShiftOffset = wallDelta - elapsedDelta

            if (arenaSeasonEndTime > 0L) arenaSeasonEndTime += timeShiftOffset
            if (arenaStaminaLastRegenTime > 0L) arenaStaminaLastRegenTime += timeShiftOffset
            if (vipEndTime > 0L) vipEndTime += timeShiftOffset
            if (healingEndTime > 0L) healingEndTime += timeShiftOffset
            if (weeklyQuestEndTime > 0L) weeklyQuestEndTime += timeShiftOffset

            myHeroes.forEach { if (it.upgradeEndTime > 0L) it.upgradeEndTime += timeShiftOffset }
            arsenal.forEach { if (it.upgradeEndTime > 0L) it.upgradeEndTime += timeShiftOffset }
            
            myPlots.forEach {
                if (it.upgradeEndTime > 0L) it.upgradeEndTime += timeShiftOffset
                if (it.trainingEndTime > 0L) it.trainingEndTime += timeShiftOffset
            }
            
            activeMarches.forEach {
                if (it.endTime > 0L) it.endTime += timeShiftOffset
                if (it.gatherEndTime > 0L) it.gatherEndTime += timeShiftOffset
            }
            saveGameData(context) 
        }
        lastPauseWallTime = 0L
        lastPauseElapsedTime = 0L
    }

    fun isHeroBusy(heroId: Int): Boolean = activeMarches.any { it.heroIds.contains(heroId) && it.status != MarchStatus.COMPLETED }
    fun isWeaponBusy(weaponId: Int): Boolean = activeMarches.any { it.weaponIds.contains(weaponId) && it.status != MarchStatus.COMPLETED }
    
    fun getHospitalCapacity(): Long {
        val hospitalLvl = myPlots.find { it.idCode == "HOSPITAL" }?.level ?: 1
        return hospitalLvl * 12000L
    }

    fun getTotalHealthyTroops(): Long = playerTroops.sumOf { it.count }
    fun getTotalWoundedTroops(): Long = playerTroops.sumOf { it.wounded + it.healing }

    fun addQuestProgress(type: QuestType, amount: Int) {
        dailyQuestsList.filter { it.type == type }.forEach { quest ->
            if (!quest.isCollected && !quest.isCompleted) {
                quest.currentAmount += amount; if (quest.currentAmount > quest.targetAmount) quest.currentAmount = quest.targetAmount
            }
        }
        weeklyQuestsList.filter { it.type == type }.forEach { quest ->
            if (!quest.isCollected && !quest.isCompleted) {
                quest.currentAmount += amount; if (quest.currentAmount > quest.targetAmount) quest.currentAmount = quest.targetAmount
            }
        }
    }

    fun hasUnclaimedDailyQuests(): Boolean = dailyQuestsList.any { it.isCompleted && !it.isCollected }
    fun hasUnclaimedWeeklyQuests(): Boolean = weeklyQuestsList.any { it.isCompleted && !it.isCollected }
    fun hasBagItems(): Boolean = countResourceBox > 0 || countGoldBox > 0
    fun hasSummonMedals(): Boolean = summonMedals > 0
    fun hasCastleRewards(): Boolean {
        val castleLvl = myPlots.find { it.idCode == "CASTLE" }?.level ?: 1
        val milestones = listOf(5, 10, 15, 20)
        return milestones.any { castleLvl >= it && !claimedCastleRewards.contains(it) }
    }

    fun completeMarch(marchId: Long) {
        activeMarches.removeAll { it.id == marchId }
        saveGameData(null)
    }

    fun initializeDataLists() {
        if (playerTroops.isEmpty()) {
            for (type in TroopType.values()) {
                for (tier in 1..5) {
                    val td = TroopData(type, tier, 0L, 0L)
                    td.healing = 0L 
                    playerTroops.add(td)
                }
            }
        }

        if (myHeroes.isEmpty()) {
            myHeroes.add(Hero(id=1, name=LanguageManager.tr("صقر البيداء", "Desert Falcon"), iconResId=R.drawable.img_hero_1, isUnlocked=true, shardsOwned=10, shardsRequired=10, rarity=Rarity.COMMON, baseAttackBuff=0.03, baseDefenseBuff=0.03, baseHpBuff=0.03)) 
            myHeroes.add(Hero(id=2, name=LanguageManager.tr("ضرغام الليل", "Night Lion"), iconResId=R.drawable.img_hero_2, isUnlocked=false, shardsOwned=0, shardsRequired=20, rarity=Rarity.COMMON, infAtkBuff=0.05, baseDefenseBuff=0.02))
            myHeroes.add(Hero(id=3, name=LanguageManager.tr("غضب الجبال", "Mountain Wrath"), iconResId=R.drawable.img_hero_3, isUnlocked=false, shardsOwned=0, shardsRequired=30, rarity=Rarity.COMMON, cavAtkBuff=0.05, baseHpBuff=0.04))
            myHeroes.add(Hero(id=4, name=LanguageManager.tr("رعد الصحراء", "Desert Thunder"), iconResId=R.drawable.img_hero_4, isUnlocked=false, shardsOwned=0, shardsRequired=50, rarity=Rarity.RARE, arcAtkBuff=0.12, baseSpeedBuff=0.05))
            myHeroes.add(Hero(id=5, name=LanguageManager.tr("سيف العاصفة", "Storm Sword"), iconResId=R.drawable.img_hero_5, isUnlocked=false, shardsOwned=0, shardsRequired=80, rarity=Rarity.RARE, baseAttackBuff=0.15, baseDefenseBuff=0.08, baseHpBuff=0.10))
            myHeroes.add(Hero(id=6, name=LanguageManager.tr("كاسر الأمواج", "Wave Breaker"), iconResId=R.drawable.img_hero_6, isUnlocked=false, shardsOwned=0, shardsRequired=100, rarity=Rarity.RARE, siegeAtkBuff=0.15, baseHpBuff=0.12))
            myHeroes.add(Hero(id=7, name=LanguageManager.tr("أميرة الحرب", "War Princess"), iconResId=R.drawable.img_hero_7, isUnlocked=false, shardsOwned=0, shardsRequired=150, rarity=Rarity.LEGENDARY, baseAttackBuff=0.25, baseDefenseBuff=0.25, baseHpBuff=0.20, baseSpeedBuff=0.15))
            myHeroes.add(Hero(id=8, name=LanguageManager.tr("ساحرة المجد", "Glory Witch"), iconResId=R.drawable.img_hero_8, isUnlocked=false, shardsOwned=0, shardsRequired=200, rarity=Rarity.LEGENDARY, baseAttackBuff=0.30, baseDefenseBuff=0.30, baseHpBuff=0.20, baseSpeedBuff=0.15))
        }
        if (arsenal.isEmpty()) {
            arsenal.add(Weapon(1, LanguageManager.tr("سيف اللهب الملعون", "Cursed Flame Sword"), R.drawable.ic_weapon_flame_sword, rarity=Rarity.RARE, baseWeaponAttackBuff=0.15, baseWeaponDefenseBuff=0.0))
            arsenal.add(Weapon(2, LanguageManager.tr("فأس الجليد", "Ice Axe"), R.drawable.ic_weapon_ice_axe, rarity=Rarity.RARE, baseWeaponAttackBuff=0.10, baseWeaponDefenseBuff=0.05))
            arsenal.add(Weapon(3, LanguageManager.tr("درع الجبابرة", "Titan Shield"), R.drawable.ic_weapon_titan_shield, rarity=Rarity.LEGENDARY, baseWeaponAttackBuff=0.0, baseWeaponDefenseBuff=0.30))
            arsenal.add(Weapon(4, LanguageManager.tr("رمح التنين الأسطوري", "Legendary Dragon Spear"), R.drawable.ic_weapon_dragon_spear, rarity=Rarity.LEGENDARY, baseWeaponAttackBuff=0.35, baseWeaponDefenseBuff=0.0))
        }
        
        if (dailyQuestsList.isEmpty()) {
            dailyQuestsList.add(DynamicQuest(0, LanguageManager.tr("تسجيل الدخول اليومي", "Daily Login"), QuestType.DAILY_LOGIN, 1, 15000, 25000, 25000, 0))
            dailyQuestsList.add(DynamicQuest(1, LanguageManager.tr("حصاد المزارع والمنجم", "Harvest Farms & Mines"), QuestType.COLLECT_RESOURCES, 10, 5000, 15000, 15000, 0))
            dailyQuestsList.add(DynamicQuest(2, LanguageManager.tr("تدريب 500 جندي", "Train 500 Troops"), QuestType.TRAIN_TROOPS, 500, 5000, 10000, 10000, 0))
            dailyQuestsList.add(DynamicQuest(3, LanguageManager.tr("تطوير مبنيين", "Upgrade 2 Buildings"), QuestType.UPGRADE_BUILDING, 2, 10000, 20000, 20000, 0))
            dailyQuestsList.add(DynamicQuest(4, LanguageManager.tr("دعم الخزينة (شاهد 5 إعلانات)", "Treasury Support (Watch 5 Ads)"), QuestType.WATCH_ADS, 5, 15000, 50000, 50000, 0))
        }
        
        if (weeklyQuestsList.isEmpty()) {
            weeklyQuestsList.add(DynamicQuest(101, LanguageManager.tr("المهمة الأسطورية: تدريب 25K جندي", "Legendary Quest: Train 25K Troops"), QuestType.TRAIN_TROOPS, 25000, 75000, 150000, 150000, 1))
            weeklyQuestsList.add(DynamicQuest(102, LanguageManager.tr("المهمة الأسطورية: تدريب 50K جندي", "Legendary Quest: Train 50K Troops"), QuestType.TRAIN_TROOPS, 50000, 150000, 300000, 300000, 2))
            weeklyQuestsList.add(DynamicQuest(103, LanguageManager.tr("النهضة المعمارية: تطوير 15 مبنى", "Architectural Renaissance: Upgrade 15 Buildings"), QuestType.UPGRADE_BUILDING, 15, 60000, 150000, 150000, 0))
            weeklyQuestsList.add(DynamicQuest(104, LanguageManager.tr("الإمبراطورية الغنية: اجمع 100 مرة", "Rich Empire: Gather 100 Times"), QuestType.COLLECT_RESOURCES, 100, 50000, 100000, 100000, 0))
            weeklyQuestsList.add(DynamicQuest(105, LanguageManager.tr("الداعم الملكي: شاهد 30 إعلاناً", "Royal Supporter: Watch 30 Ads"), QuestType.WATCH_ADS, 30, 120000, 280000, 280000, 1))
            weeklyQuestsList.add(DynamicQuest(106, LanguageManager.tr("قادة الإمبراطورية: ترقية بطل 5 مرات", "Empire Leaders: Upgrade Hero 5 Times"), QuestType.UPGRADE_HERO, 5, 50000, 150000, 150000, 1))
            weeklyQuestsList.add(DynamicQuest(107, LanguageManager.tr("ترسانة الرعب: ترقية سلاح 3 مرات", "Arsenal of Terror: Upgrade Weapon 3 Times"), QuestType.UPGRADE_WEAPON, 3, 100000, 250000, 250000, 1))
        }
        
        if (weeklyQuestEndTime == 0L) {
            val weekMillis = 7L * 24 * 3600000L
            weeklyQuestEndTime = System.currentTimeMillis() + weekMillis
        }

        if (myPlots.isEmpty()) {
            myPlots.add(MapPlot("CASTLE", LanguageManager.tr("القلعة المركزية", "Central Castle"), R.id.plotCastle, 0, ResourceType.NONE, 1))
            myPlots.add(MapPlot("FARM_1", LanguageManager.tr("مزرعة القمح", "Wheat Farm"), R.id.plotFarmR1, 0, ResourceType.WHEAT, 1))
            myPlots.add(MapPlot("MINE_1", LanguageManager.tr("منجم الحديد", "Iron Mine"), R.id.plotHospitalM1, 0, ResourceType.IRON, 1))
            myPlots.add(MapPlot("GOLD_1", LanguageManager.tr("منجم الذهب", "Gold Mine"), R.id.plotFarmR2, 0, ResourceType.GOLD, 1))
            myPlots.add(MapPlot("BARRACKS_1", LanguageManager.tr("ثكنة المشاة", "Infantry Barracks"), R.id.plotBarracksL1, 0, ResourceType.NONE, 1))
            myPlots.add(MapPlot("BARRACKS_2", LanguageManager.tr("ثكنة الفرسان", "Cavalry Barracks"), R.id.plotBarracksL2, 0, ResourceType.NONE, 1))
            myPlots.add(MapPlot("HOSPITAL", LanguageManager.tr("دار الشفاء", "Hospital"), R.id.plotHospitalM2, 0, ResourceType.NONE, 1))
        }

        if (arenaLeaderboard.isEmpty()) {
            val initialNames = FAKE_PLAYER_NAMES.shuffled().take(19)
            initialNames.forEachIndexed { index, fName -> arenaLeaderboard.add(ArenaPlayer(index + 1, fName, 0L, false)) }
            arenaLeaderboard.add(ArenaPlayer(0, playerName, arenaScore, true))
            generateAITiers()
        }
        
        if (arenaStaminaLastRegenTime == 0L) arenaStaminaLastRegenTime = System.currentTimeMillis()

        if (battlefieldNodes.isEmpty()) generateRegion(currentRegionLevel)
    }

    private fun generateEnemyArmy(regionLevel: Int): Pair<MutableList<TroopData>, Double> {
        val troops = mutableListOf<TroopData>()
        
        val baseTroops = 2000L
        val multiplier = 1.0 + (regionLevel * 0.15)
        val totalEnemyTroops = (baseTroops * multiplier.pow(1.5)).toLong() + Random.nextLong(500, 2000)

        val tierProbabilities = mutableMapOf<Int, Double>()
        when {
            regionLevel <= 10 -> { tierProbabilities[1] = 0.8; tierProbabilities[2] = 0.2 }
            regionLevel <= 25 -> { tierProbabilities[1] = 0.3; tierProbabilities[2] = 0.5; tierProbabilities[3] = 0.2 }
            regionLevel <= 50 -> { tierProbabilities[2] = 0.2; tierProbabilities[3] = 0.5; tierProbabilities[4] = 0.3 }
            regionLevel <= 80 -> { tierProbabilities[3] = 0.2; tierProbabilities[4] = 0.6; tierProbabilities[5] = 0.2 }
            else -> { tierProbabilities[4] = 0.3; tierProbabilities[5] = 0.7 } 
        }

        val typeDistribution = mapOf(
            TroopType.INFANTRY to 0.50,
            TroopType.CAVALRY to 0.50
        )

        for ((type, typeRatio) in typeDistribution) {
            val amountForThisType = (totalEnemyTroops * typeRatio).toLong()
            for ((tier, tierRatio) in tierProbabilities) {
                val amountForThisTier = (amountForThisType * tierRatio).toLong()
                if (amountForThisTier > 0) {
                    val td = TroopData(type, tier, amountForThisTier, 0L)
                    td.healing = 0L
                    troops.add(td)
                }
            }
        }

        val aiBuff = (regionLevel * 0.05) + Random.nextDouble(0.0, 0.1)

        return Pair(troops, aiBuff)
    }

    fun generateRegion(level: Int) {
        battlefieldNodes.clear()
        val types = mutableListOf(NodeType.ENEMY_CASTLE, NodeType.ENEMY_CASTLE, NodeType.ENEMY_CASTLE, NodeType.ENEMY_CASTLE, NodeType.ENEMY_CASTLE, NodeType.GOLD_MINE, NodeType.IRON_MINE, NodeType.WHEAT_FARM)
        types.shuffle() 

        val selectedNames = FAKE_PLAYER_NAMES.shuffled().take(5)
        val selectedCastleImages = (1..10).map { "img_enemy_castle_$it" }.shuffled().take(5)
        var castleImageIndex = 0

        for (i in 0 until 8) {
            val t = types[i]
            if (t == NodeType.ENEMY_CASTLE) {
                val nodeLevel = level + Random.nextInt(0, 3)
                val imgName = selectedCastleImages[castleImageIndex]
                val randomPlayerName = selectedNames[castleImageIndex] 
                castleImageIndex++
                
                val (generatedTroops, aiBuff) = generateEnemyArmy(level)
                
                var actualPower = 0L
                generatedTroops.forEach { troop ->
                    actualPower += (troop.count * getTroopStats(troop.type, troop.tier).power)
                }
                
                battlefieldNodes.add(BattlefieldNode(
                    id = i, 
                    type = t, 
                    currentPower = actualPower, 
                    maxPower = actualPower, 
                    level = nodeLevel, 
                    isDefeated = false, 
                    lastAttackedTime = 0L, 
                    resourceAmount = 0L, 
                    imageName = imgName, 
                    playerName = randomPlayerName,
                    enemyTroops = generatedTroops,
                    aiBuffMultiplier = aiBuff
                ))
            } else {
                val farmLevel = level + Random.nextInt(0, 3)
                val resAmount = (farmLevel * 1000L) 
                val imgName = when(t) {
                    NodeType.GOLD_MINE -> "img_node_gold"
                    NodeType.IRON_MINE -> "img_node_iron"
                    else -> "img_node_wheat"
                }
                
                battlefieldNodes.add(BattlefieldNode(i, t, 0L, 0L, farmLevel, false, 0L, resAmount, imgName))
            }
        }
    }

    fun checkRegionCleared(): Boolean {
        val enemyCastles = battlefieldNodes.filter { it.type == NodeType.ENEMY_CASTLE }
        return enemyCastles.isNotEmpty() && enemyCastles.all { it.isDefeated }
    }
    
    fun advanceToNextRegion() {
        currentRegionLevel++
        generateRegion(currentRegionLevel)
    }
    
    fun getDisplayPower(node: BattlefieldNode): Long {
        if (node.currentPower <= 0) return 0L
        val fakeBuildingsPower = (node.level * 500L) + 2500L + (node.id * 100L)
        return node.currentPower + fakeBuildingsPower
    }

    private fun scheduleSurpriseAttacks(currentMillis: Long, context: Context) {
        val chance = Random.nextInt(100)
        val numAttacks = when {
            chance < 20 -> 0     
            chance < 70 -> 1     
            else -> 2            
        }

        val scheduledTimes = mutableListOf<Long>()
        val activeEnemies = battlefieldNodes.filter { it.type == NodeType.ENEMY_CASTLE && !it.isDefeated }
        val attackerName = activeEnemies.maxByOrNull { it.currentPower }?.playerName ?: LanguageManager.tr("عدو مجهول", "Unknown Enemy")

        if (numAttacks > 0) {
            val firstAttackOffset = Random.nextLong(3600000L, 18 * 3600000L) 
            scheduledTimes.add(currentMillis + firstAttackOffset)
            
            LocalNotificationManager.scheduleEvent(context, 8001, "surprise_attack", attackerName, delayMillis = firstAttackOffset)

            if (numAttacks == 2) {
                val secondAttackOffset = firstAttackOffset + Random.nextLong(4 * 3600000L, 8 * 3600000L)
                scheduledTimes.add(currentMillis + secondAttackOffset)
                
                LocalNotificationManager.scheduleEvent(context, 8002, "surprise_attack", attackerName, delayMillis = secondAttackOffset)
            }
        }

        surpriseAttackScheduleStr = scheduledTimes.joinToString(",")
        surpriseAttacksExecutedStr = ""
    }

    private fun launchSurpriseAttack(timestamp: Long) {
        val activeEnemies = battlefieldNodes.filter { it.type == NodeType.ENEMY_CASTLE && !it.isDefeated }
        if (activeEnemies.isEmpty()) return 

        val attackerNode = activeEnemies.maxByOrNull { it.currentPower } ?: return

        val surpriseTroops = mutableListOf<TroopData>()
        attackerNode.enemyTroops.forEach {
            val sendCount = it.count
            if (sendCount > 0) {
                surpriseTroops.add(TroopData(it.type, it.tier, sendCount, 0L).apply { healing = 0L })
            }
        }

        if (surpriseTroops.isEmpty()) return

        val travelTime = Random.nextLong(8000L, 15000L) 

        val newMarch = ActiveMarch(
            id = System.currentTimeMillis() + Random.nextLong(100, 1000), 
            targetNodeId = attackerNode.id,
            type = MarchType.SURPRISE, 
            marchTroops = surpriseTroops,
            heroIds = emptyList(), weaponIds = emptyList(),
            status = MarchStatus.MARCHING,
            endTime = timestamp + travelTime,
            totalTime = travelTime,
            reportEnemyName = attackerNode.playerName
        )

        activeMarches.add(newMarch)
        globalNewsQueue.add(LanguageManager.tr("عاجل: رُصد تحرك عسكري مباغت من قوات ${attackerNode.playerName} باتجاه مدينتك!", "Urgent: A surprise military movement from ${attackerNode.playerName} towards your city has been detected!"))
    }

    private fun simulateOfflineSurpriseAttacks(currentMillis: Long) {
        if (surpriseAttackScheduleStr.isEmpty()) return

        val scheduledTimes = surpriseAttackScheduleStr.split(",").mapNotNull { it.toLongOrNull() }
        val executedTimes = surpriseAttacksExecutedStr.split(",").mapNotNull { it.toLongOrNull() }.toMutableList()

        var hasNewSimulation = false

        scheduledTimes.forEach { attackTime ->
            if (currentMillis >= attackTime && !executedTimes.contains(attackTime)) {
                val activeEnemies = battlefieldNodes.filter { it.type == NodeType.ENEMY_CASTLE && !it.isDefeated }
                if (activeEnemies.isNotEmpty()) {
                    val attackerNode = activeEnemies.maxByOrNull { it.currentPower }!!
                    val surpriseTroops = mutableListOf<TroopData>()
                    attackerNode.enemyTroops.forEach {
                        val sendCount = it.count
                        if (sendCount > 0) surpriseTroops.add(TroopData(it.type, it.tier, sendCount, 0L).apply { healing = 0L })
                    }

                    if (surpriseTroops.isNotEmpty()) {
                        val travelTime = Random.nextLong(8000L, 15000L)
                        val offlineMarch = ActiveMarch(
                            id = attackTime, 
                            targetNodeId = attackerNode.id,
                            type = MarchType.SURPRISE,
                            marchTroops = surpriseTroops,
                            heroIds = emptyList(), weaponIds = emptyList(),
                            status = MarchStatus.MARCHING,
                            endTime = attackTime + travelTime,
                            totalTime = travelTime,
                            reportEnemyName = attackerNode.playerName
                        )
                        activeMarches.add(offlineMarch)
                        hasNewSimulation = true
                    }
                }
                executedTimes.add(attackTime)
            }
        }

        if (hasNewSimulation) {
            surpriseAttacksExecutedStr = executedTimes.joinToString(",")
            processActiveMarches(null) 
        }
    }

    private fun generateAITiers() {
        val selectedNames = FAKE_PLAYER_NAMES.shuffled().take(19)
        var nameIndex = 0
        
        val powerMultiplier = maxOf(1.0, (playerPower / 100_000.0).pow(0.8))

        arenaLeaderboard.filter { !it.isRealPlayer }.forEach { ai ->
            ai.name = selectedNames[nameIndex++] 
            val tier = Random.nextInt(100)
            
            val baseScore = when {
                tier < 5 -> Random.nextLong(150000, 350000) 
                tier < 20 -> Random.nextLong(70000, 150000)
                tier < 50 -> Random.nextLong(20000, 70000)
                else -> Random.nextLong(1000, 20000)
            }
            
            ai.score = (baseScore * powerMultiplier).toLong()
        }
        
        arenaLeaderboard.sortByDescending { it.score }
    }

    fun processAIArenaTick() {
        if (Random.nextInt(100) < 25) {
            val fakePlayers = arenaLeaderboard.filter { !it.isRealPlayer }
            if (fakePlayers.isEmpty()) return
            
            val powerMultiplier = maxOf(1.0, (playerPower / 100_000.0).pow(0.8))
            val fakePlayer = fakePlayers.random()
            
            var pointsEarned = (Random.nextLong(10, 50) * powerMultiplier).toLong()
            
            if (arenaScore > fakePlayer.score * 0.8 && Random.nextInt(100) < 20) {
                pointsEarned += ((arenaScore - fakePlayer.score) * 0.1).toLong().coerceAtLeast(100L * powerMultiplier.toLong())
            }
            
            fakePlayer.score += pointsEarned
        }
    }

    fun calculatePower() {
        totalBuildingsPower = 0L; myPlots.forEach { totalBuildingsPower += it.getPowerProvided() }
        
        totalTroopsPower = 0L
        playerTroops.forEach { troop ->
            val stats = getTroopStats(troop.type, troop.tier)
            totalTroopsPower += (troop.count * stats.power)
        }

        totalHeroesPower = 0L; myHeroes.filter { it.isUnlocked }.forEach { totalHeroesPower += it.getCurrentPower() }
        totalWeaponsPower = 0L; arsenal.filter { it.isOwned }.forEach { totalWeaponsPower += it.getCurrentPower() }
        
        playerPower = (playerLevel * 1500).toLong() + totalBuildingsPower + totalTroopsPower + totalHeroesPower + totalWeaponsPower
        calculateLegionPower()
    }

    fun calculateLegionPower() {
        var basePower = 0L
        playerTroops.forEach { troop ->
            val stats = getTroopStats(troop.type, troop.tier)
            basePower += troop.count * stats.power
        }
        legionPower = basePower
    }

    fun checkPlayerLevelUp(isOffline: Boolean = false): Boolean {
        val expNeeded = playerLevel * 1000
        if (playerExp >= expNeeded) { 
            playerLevel++; playerExp -= expNeeded; calculatePower()
            if (isOffline) pendingLevelUpCount++
            return true 
        }
        return false
    }

    fun checkArenaSeason() {
        val now = System.currentTimeMillis()
        if (now >= arenaSeasonEndTime && arenaSeasonEndTime > 0L) {
            arenaLeaderboard.sortByDescending { it.score }
            val finalRank = arenaLeaderboard.indexOfFirst { it.isRealPlayer } + 1
            
            var rewardMsg = LanguageManager.tr("انتهى موسم الساحة! مركزك النهائي: $finalRank\n\n", "Arena Season Ended! Final Rank: $finalRank\n\n")
            when (finalRank) {
                1 -> { totalGold += 300000; totalIron += 500000; totalWheat += 1000000; summonMedals += 5; countSpeedup1Hour += 3; rewardMsg += LanguageManager.tr("المركز الأول! غنائم أسطورية بانتظارك.", "First Place! Legendary spoils await you.") }
                2 -> { totalGold += 150000; totalIron += 250000; totalWheat += 500000; summonMedals += 2; countSpeedup1Hour += 1; rewardMsg += LanguageManager.tr("المركز الثاني! أداء مذهل.", "Second Place! Amazing performance.") }
                3 -> { totalGold += 100000; totalIron += 165000; totalWheat += 333000; summonMedals += 1; countSpeedup1Hour += 1; rewardMsg += LanguageManager.tr("المركز الثالث! غنائم ممتازة.", "Third Place! Excellent spoils.") }
                in 4..10 -> { totalGold += 50000; totalIron += 50000; totalWheat += 100000; rewardMsg += LanguageManager.tr("ضمن العشرة الأوائل! غنائم جيدة.", "Top 10! Good spoils.") }
                in 11..20 -> { totalGold += 20000; totalIron += 20000; totalWheat += 50000; rewardMsg += LanguageManager.tr("منافس شرس! هذه مكافأتك.", "Fierce Competitor! Here is your reward.") }
                else -> { rewardMsg += LanguageManager.tr("حظاً أوفر في الموسم القادم أيها المهيب!", "Better luck next season, Your Majesty!") }
            }
            
            pendingOfflineMessages.add(PendingMessage(LanguageManager.tr("غنائم الموسم", "Season Spoils"), rewardMsg, R.drawable.ic_arena_rewards))
            arenaScore = 0L; arenaLeaderboard.forEach { if (it.isRealPlayer) it.score = 0L }
            generateAITiers()
            arenaSeasonEndTime = now + (7L * 24 * 3600000L)
        }
    }

    fun triggerRevengeMarch(nodeId: Int) {
        val node = battlefieldNodes.find { it.id == nodeId } ?: return
        if (node.currentPower <= 0) return

        val travelTime = 5000L
        
        val revengeTroops = mutableListOf<TroopData>()
        node.enemyTroops.forEach {
            if (it.count > 0) {
                val td = TroopData(it.type, it.tier, it.count, 0L)
                td.healing = 0L
                revengeTroops.add(td)
            }
        }

        activeMarches.add(ActiveMarch(
            id = System.currentTimeMillis() + Random.nextLong(100, 1000), 
            targetNodeId = node.id,
            type = MarchType.REVENGE,
            marchTroops = revengeTroops,
            heroIds = emptyList(), weaponIds = emptyList(),
            status = MarchStatus.MARCHING,
            endTime = System.currentTimeMillis() + travelTime,
            totalTime = travelTime,
            reportEnemyName = node.playerName
        ))
        
        globalNewsQueue.add(LanguageManager.tr("عاجل: رُصد تحرك فيلق انتقامي من قوات ${node.playerName} باتجاه مدينتك!", "Urgent: A revenge legion from ${node.playerName} has been detected heading towards your city!"))
        saveGameData(null)
    }

    private fun captureTroopState(list: List<TroopData>, resultsMap: Map<String, Long>?, isDefender: Boolean): String {
        val array = JSONArray()
        list.forEach { troop ->
            val key = "${troop.type}_${troop.tier}"
            val sent = resultsMap?.get("${key}_sent") ?: troop.count
            if (sent > 0) {
                val obj = JSONObject()
                obj.put("type", troop.type.name)
                obj.put("tier", troop.tier)
                obj.put("sent", sent)
                obj.put("survived", troop.count)
                obj.put("wounded", resultsMap?.get("${key}_wounded") ?: troop.wounded)
                obj.put("dead", resultsMap?.get("${key}_dead") ?: 0L)
                array.put(obj)
            }
        }
        return array.toString()
    }

    fun processActiveMarches(context: Context?): Boolean {
        val now = System.currentTimeMillis()
        var needsUpdate = false
        val newMarchesToAdd = mutableListOf<ActiveMarch>() 
        val marchesToRemove = mutableListOf<ActiveMarch>()

        if (surpriseAttackScheduleStr.isNotEmpty()) {
            val scheduledTimes = surpriseAttackScheduleStr.split(",").mapNotNull { it.toLongOrNull() }
            val executedTimes = surpriseAttacksExecutedStr.split(",").mapNotNull { it.toLongOrNull() }.toMutableList()
            var triggered = false

            scheduledTimes.forEach { attackTime ->
                if (now >= attackTime && !executedTimes.contains(attackTime)) {
                    launchSurpriseAttack(attackTime)
                    executedTimes.add(attackTime)
                    triggered = true
                }
            }
            if (triggered) {
                surpriseAttacksExecutedStr = executedTimes.joinToString(",")
                needsUpdate = true
            }
        }

        for (march in activeMarches) {

            if (march.status == MarchStatus.COMPLETED) {
                marchesToRemove.add(march)
                continue
            }

            if (march.status == MarchStatus.WAITING) {
                if (now >= march.gatherEndTime) {
                    needsUpdate = true
                    march.status = MarchStatus.MARCHING
                    march.endTime = now + march.totalTime
                }
                continue
            }

            if (march.status == MarchStatus.MARCHING && now >= march.endTime) {
                needsUpdate = true
                val node = battlefieldNodes.find { it.id == march.targetNodeId }
                if (node == null && march.type != MarchType.REVENGE && march.type != MarchType.SURPRISE) { march.status = MarchStatus.COMPLETED; continue }

                if (march.type == MarchType.ATTACK || march.type == MarchType.REVENGE || march.type == MarchType.SURPRISE) {
                    
                    val aiBuff = node?.aiBuffMultiplier ?: 0.0
                    val aiBuffForMarch = if (march.type == MarchType.REVENGE || march.type == MarchType.SURPRISE) aiBuff else 0.0

                    var atkBaseAtk = 0.0; var atkBaseDef = 0.0; var atkBaseHp = 0.0
                    var attackerTotalTroops = 0L
                    var myMaxLoad = 0L

                    val attackerInitialState = mutableMapOf<String, Long>()
                    march.marchTroops.forEach { troop ->
                        val key = "${troop.type}_${troop.tier}"
                        attackerInitialState["${key}_sent"] = troop.count
                        
                        val stats = getTroopStats(troop.type, troop.tier)
                        atkBaseAtk += troop.count * stats.baseAtk
                        atkBaseDef += troop.count * stats.baseDef
                        atkBaseHp += troop.count * stats.baseHp
                        if (march.type == MarchType.ATTACK) myMaxLoad += (troop.count * stats.loadCapacity).toLong()
                        attackerTotalTroops += troop.count
                    }

                    var atkBuffAtk = 0.0; var atkBuffDef = 0.0; var atkBuffHp = 0.0
                    if (march.type == MarchType.ATTACK) {
                        march.heroIds.forEach { id ->
                            myHeroes.find { it.id == id }?.let {
                                atkBuffAtk += it.getCurrentAttackBuff(); atkBuffDef += it.getCurrentDefenseBuff(); atkBuffHp += it.getCurrentHpBuff()
                            }
                        }
                        march.weaponIds.forEach { id ->
                            arsenal.find { it.id == id }?.let {
                                atkBuffAtk += it.getCurrentAttackBuff(); atkBuffDef += it.getCurrentDefenseBuff()
                            }
                        }
                    } else {
                        atkBuffAtk = aiBuff; atkBuffDef = aiBuff; atkBuffHp = aiBuff
                    }

                    if (march.type == MarchType.ATTACK) {
                        atkBuffAtk += activeCastleSkin.attack / 100.0
                        atkBuffDef += activeCastleSkin.defense / 100.0
                    }
                    val finalAtkAtk = atkBaseAtk * (1.0 + atkBuffAtk)
                    val finalAtkDef = atkBaseDef * (1.0 + atkBuffDef)
                    var finalAtkHp = atkBaseHp * (1.0 + atkBuffHp)
                    val initialAtkHp = finalAtkHp
                    
                    var attackerDisplayPower = 0L
                    march.marchTroops.forEach { troop ->
                        attackerDisplayPower += troop.count * getTroopStats(troop.type, troop.tier).power
                    }

                    var defBaseAtk = 0.0; var defBaseDef = 0.0; var defBaseHp = 0.0
                    var defenderTotalTroops = 0L
                    val defenderInitialState = mutableMapOf<String, Long>()

                    if (march.type == MarchType.ATTACK) {
                        node!!.enemyTroops.forEach { troop ->
                            val key = "${troop.type}_${troop.tier}"
                            defenderInitialState["${key}_sent"] = troop.count
                            
                            val stats = getTroopStats(troop.type, troop.tier)
                            defBaseAtk += troop.count * stats.baseAtk
                            defBaseDef += troop.count * stats.baseDef
                            defBaseHp += troop.count * stats.baseHp
                            defenderTotalTroops += troop.count
                        }
                    } else {
                        playerTroops.forEach { troop ->
                            val key = "${troop.type}_${troop.tier}"
                            defenderInitialState["${key}_sent"] = troop.count
                            
                            val stats = getTroopStats(troop.type, troop.tier)
                            defBaseAtk += troop.count * stats.baseAtk
                            defBaseDef += troop.count * stats.baseDef
                            defBaseHp += troop.count * stats.baseHp
                            defenderTotalTroops += troop.count
                        }
                    }

                    var defBuffAtk = 0.0; var defBuffDef = 0.0; var defBuffHp = 0.0
                    if (march.type == MarchType.ATTACK) {
                        defBuffAtk = aiBuff; defBuffDef = aiBuff; defBuffHp = aiBuff
                    } else {
                        myHeroes.filter { it.isUnlocked && it.isEquipped }.forEach {
                            defBuffAtk += it.getCurrentAttackBuff(); defBuffDef += it.getCurrentDefenseBuff(); defBuffHp += it.getCurrentHpBuff()
                        }
                        arsenal.filter { it.isOwned && it.isEquipped }.forEach {
                            defBuffAtk += it.getCurrentAttackBuff(); defBuffDef += it.getCurrentDefenseBuff()
                        }
                    }

                    if (march.type != MarchType.ATTACK) {
                        defBuffAtk += activeCastleSkin.attack / 100.0
                        defBuffDef += activeCastleSkin.defense / 100.0
                    }
                    val finalDefAtk = defBaseAtk * (1.0 + defBuffAtk)
                    val finalDefDef = defBaseDef * (1.0 + defBuffDef)
                    var finalDefHp = defBaseHp * (1.0 + defBuffHp)
                    val initialDefHp = finalDefHp

                    var defenderDisplayPower = 0L
                    if (march.type == MarchType.ATTACK) {
                        defenderDisplayPower = getDisplayPower(node!!)
                    } else {
                        playerTroops.forEach { troop ->
                            defenderDisplayPower += troop.count * getTroopStats(troop.type, troop.tier).power
                        }
                    }

                    var rounds = 0; val maxRounds = 20
                    var actualDmgToAtk = 0.0; var actualDmgToDef = 0.0

                    if (attackerTotalTroops == 0L) {
                        finalAtkHp = 0.0 
                    } else if (defenderTotalTroops == 0L) {
                        finalDefHp = 0.0 
                    } else if (finalAtkHp > 0 && finalDefHp > 0) {
                        while (finalAtkHp > 0 && finalDefHp > 0 && rounds < maxRounds) {
                            rounds++
                            val dmgToDef = (finalAtkAtk.pow(2.0) / (finalAtkAtk + finalDefDef.coerceAtLeast(1.0))) * Random.nextDouble(0.9, 1.1)
                            val dmgToAtk = (finalDefAtk.pow(2.0) / (finalDefAtk + finalAtkDef.coerceAtLeast(1.0))) * Random.nextDouble(0.9, 1.1)

                            finalDefHp -= dmgToDef
                            finalAtkHp -= dmgToAtk
                            actualDmgToDef += dmgToDef
                            actualDmgToAtk += dmgToAtk
                        }
                    }

                    val finalIsAttackerVictory = finalDefHp <= 0

                    val avgHpPerAtkUnit = initialAtkHp / attackerTotalTroops.coerceAtLeast(1)
                    var atkCasualties = (actualDmgToAtk / avgHpPerAtkUnit).toLong()
                    if (atkCasualties > attackerTotalTroops) atkCasualties = attackerTotalTroops

                    val avgHpPerDefUnit = initialDefHp / defenderTotalTroops.coerceAtLeast(1)
                    var defCasualties = (actualDmgToDef / avgHpPerDefUnit).toLong()
                    if (defCasualties > defenderTotalTroops) defCasualties = defenderTotalTroops

                    val (playerCasualties, enemyCasualties) = if (march.type == MarchType.ATTACK) {
                        Pair(atkCasualties, defCasualties)
                    } else {
                        Pair(defCasualties, atkCasualties)
                    }

                    var playerDead = 0L; var playerWounded = 0L
                    var playerPowerLost = 0L 
                    
                    val hospitalCap = getHospitalCapacity()
                    val pendingWounded = activeMarches.filter { it.status == MarchStatus.RETURNING }.sumOf { m -> m.marchTroops.sumOf { t -> t.wounded } }
                    var currentWoundedInHospital = getTotalWoundedTroops() + pendingWounded

                    val playerTroopsList = if (march.type == MarchType.ATTACK) march.marchTroops else playerTroops
                    val playerTotalSent = if (march.type == MarchType.ATTACK) attackerTotalTroops else defenderTotalTroops
                    val playerDeadRate = if (march.type == MarchType.REVENGE || march.type == MarchType.SURPRISE) 0.0 else (if ((march.type == MarchType.ATTACK && finalIsAttackerVictory) || ((march.type == MarchType.REVENGE || march.type == MarchType.SURPRISE) && !finalIsAttackerVictory)) 0.10 else 0.60)

                    val playerReportMap = mutableMapOf<String, Long>()
                    playerTroopsList.forEach { troop ->
                        val key = "${troop.type}_${troop.tier}"
                        playerReportMap["${key}_sent"] = troop.count
                        
                        if (troop.count > 0) {
                            val ratio = troop.count.toDouble() / playerTotalSent.coerceAtLeast(1)
                            val troopCasualties = (playerCasualties * ratio).toLong()
                            
                            val troopDead = (troopCasualties * playerDeadRate).toLong()
                            val troopWounded = troopCasualties - troopDead

                            val availableSpace = hospitalCap - currentWoundedInHospital
                            var admittedWounded = 0L

                            if (availableSpace > 0) {
                                admittedWounded = if (troopWounded <= availableSpace) troopWounded else availableSpace
                                currentWoundedInHospital += admittedWounded
                                
                                if (march.type == MarchType.REVENGE || march.type == MarchType.SURPRISE) {
                                    troop.wounded += admittedWounded
                                } else if (march.type == MarchType.ATTACK) {
                                    troop.wounded = admittedWounded
                                }
                            } else if (march.type == MarchType.ATTACK) {
                                troop.wounded = 0L
                            }

                            val extraDead = troopWounded - admittedWounded
                            val finalDeadForThisTroop = troopDead + extraDead

                            troop.count -= (finalDeadForThisTroop + admittedWounded)
                            if (troop.count < 0) troop.count = 0
                            
                            playerDead += finalDeadForThisTroop
                            playerWounded += admittedWounded
                            
                            val stats = getTroopStats(troop.type, troop.tier)
                            playerPowerLost += (finalDeadForThisTroop + admittedWounded) * stats.power
                            
                            playerReportMap["${key}_dead"] = finalDeadForThisTroop
                            playerReportMap["${key}_wounded"] = admittedWounded
                        }
                    }

                    var enemyDead = 0L
                    var enemyPowerLost = 0L 
                    
                    val enemyTroopsList = if (march.type == MarchType.ATTACK) node!!.enemyTroops else march.marchTroops
                    val enemyTotalSent = if (march.type == MarchType.ATTACK) defenderTotalTroops else attackerTotalTroops

                    val enemyReportMap = mutableMapOf<String, Long>()
                    enemyTroopsList.forEach { troop ->
                        val key = "${troop.type}_${troop.tier}"
                        enemyReportMap["${key}_sent"] = troop.count

                        if (troop.count > 0) {
                            val ratio = troop.count.toDouble() / enemyTotalSent.coerceAtLeast(1)
                            val dead = (enemyCasualties * ratio).toLong()
                            troop.count -= dead
                            if (troop.count < 0) troop.count = 0
                            enemyDead += dead
                            
                            val stats = getTroopStats(troop.type, troop.tier)
                            enemyPowerLost += dead * stats.power
                            
                            enemyReportMap["${key}_dead"] = dead
                            enemyReportMap["${key}_wounded"] = 0L 
                        }
                    }

                    var enemyFinalDisplayPower = 0L
                    enemyTroopsList.forEach { troop ->
                        enemyFinalDisplayPower += troop.count * getTroopStats(troop.type, troop.tier).power
                    }
                    if (march.type == MarchType.REVENGE || march.type == MarchType.SURPRISE) {
                        enemyFinalDisplayPower = (enemyFinalDisplayPower * (1.0 + aiBuffForMarch)).toLong()
                    }
                    
                    if (march.type == MarchType.ATTACK) {
                        node!!.currentPower = enemyFinalDisplayPower
                    } else if (march.type == MarchType.REVENGE || march.type == MarchType.SURPRISE) {
                        node?.let { attackerNode ->
                            attackerNode.enemyTroops.forEach { originalTroop ->
                                val deadCountInMarch = enemyReportMap["${originalTroop.type}_${originalTroop.tier}_dead"] ?: 0L
                                originalTroop.count -= deadCountInMarch
                                if (originalTroop.count < 0) originalTroop.count = 0
                            }
                            
                            var newActualPower = 0L
                            attackerNode.enemyTroops.forEach { tr ->
                                newActualPower += tr.count * getTroopStats(tr.type, tr.tier).power
                            }
                            attackerNode.currentPower = newActualPower
                            
                            if (newActualPower <= 0) {
                                attackerNode.isDefeated = true
                            }
                        }
                    }

                    val enemyName = node?.playerName ?: march.reportEnemyName
                    
                    if (march.type == MarchType.ATTACK) {
                        if (finalIsAttackerVictory || enemyFinalDisplayPower <= 0) {
                            node!!.isDefeated = true; node.currentPower = 0
                            if (node.maxPower > 0) globalNewsQueue.add(LanguageManager.tr("عاجل: هجم القائد $playerName على $enemyName وحقق انتصاراً ساحقاً!", "Urgent: Commander $playerName attacked $enemyName and achieved a crushing victory!"))
                            
                            march.payloadGold = 0L 
                            val availableLootIron = Random.nextLong(10000, 60000)
                            val availableLootWheat = Random.nextLong(10000, 60000)
                            march.payloadIron = minOf(myMaxLoad / 2, availableLootIron).toLong()
                            march.payloadWheat = minOf(myMaxLoad / 2, availableLootWheat).toLong()
                        } else {
                            node!!.lastAttackedTime = now
                        }

                        march.reportDamage = defenderDisplayPower - getDisplayPower(node!!)
                        march.reportDead = playerDead
                        march.reportWounded = playerWounded
                        march.reportIsVictory = finalIsAttackerVictory
                        march.reportRounds = rounds 
                        
                        march.reportMyTotalPowerStr = attackerDisplayPower.toString()
                        march.reportEnemyPowerStr = defenderDisplayPower.toString()
                        
                        march.reportAtkAtk = finalAtkAtk
                        march.reportAtkDef = finalAtkDef
                        march.reportAtkHp = initialAtkHp
                        march.reportDefAtk = finalDefAtk
                        march.reportDefDef = finalDefDef
                        march.reportDefHp = initialDefHp
                        march.reportAtkTroopsJson = captureTroopState(march.marchTroops, playerReportMap, false)
                        march.reportDefTroopsJson = captureTroopState(node!!.enemyTroops, enemyReportMap, true)
                        
                        march.reportMyAtkBuff = atkBuffAtk
                        march.reportMyDefBuff = atkBuffDef
                        march.reportMyHpBuff = atkBuffHp
                        march.reportEnemyAtkBuff = defBuffAtk
                        march.reportEnemyDefBuff = defBuffDef
                        march.reportEnemyHpBuff = defBuffHp
                        march.reportMyPowerLost = playerPowerLost
                        march.reportEnemyPowerLost = enemyPowerLost
                        
                        march.reportEnemyName = enemyName
                        march.hasReport = true

                        march.status = MarchStatus.RETURNING
                        march.endTime = march.endTime + CastleSkin.faster(5000L, activeCastleSkin.march) 
                    } 
                    else {
                        val isCityDefended = !finalIsAttackerVictory
                        val playerSurviving = playerTroops.sumOf { it.count }
                        val isSurprise = march.type == MarchType.SURPRISE
                        val attackTypeStr = if (isSurprise) LanguageManager.tr("المباغت", "Surprise") else LanguageManager.tr("الانتقامي", "Revenge")
                        val attackTypeStrGhadir = if (isSurprise) LanguageManager.tr("غادر", "treacherous") else LanguageManager.tr("انتقامي", "revenge")
                        
                        if (isCityDefended || enemyFinalDisplayPower <= 0) {
                            globalNewsQueue.add(LanguageManager.tr("عاجل: تم صد هجوم $enemyName $attackTypeStr على مدينتنا بنجاح!", "Urgent: The $attackTypeStr attack by $enemyName on our city was successfully repelled!"))
                        } else {
                            val lostIron = minOf(totalIron, Random.nextLong(10000, 60000))
                            val lostWheat = minOf(totalWheat, Random.nextLong(10000, 60000))
                            totalIron -= lostIron
                            totalWheat -= lostWheat
                            globalNewsQueue.add(LanguageManager.tr("عاجل: هجوم $attackTypeStrGhadir من $enemyName ألحق دماراً بقلعة $playerName!", "Urgent: A $attackTypeStrGhadir attack by $enemyName brought destruction to $playerName's castle!"))
                        }

                        pendingBattleReports.add(BattleReport(
                            marchId = march.id,
                            title = if (isCityDefended) LanguageManager.tr("دفاع أسطوري!", "Legendary Defense!") else LanguageManager.tr("هزيمة دفاعية مريرة!", "Bitter Defensive Defeat!"),
                            message = if (isCityDefended) LanguageManager.tr("تم تدمير قوات $enemyName المهاجمة على أسوارنا!", "The attacking forces of $enemyName were destroyed on our walls!") else LanguageManager.tr("دفاعاتنا لم تصمد أمام هجوم $enemyName $attackTypeStr وتم نهب خزائننا!", "Our defenses couldn't hold against $enemyName's $attackTypeStr attack and our vaults were looted!"),
                            enemyName = enemyName,
                            enemyPowerBefore = attackerDisplayPower, 
                            enemyPowerAfter = enemyFinalDisplayPower,
                            myTotalSent = defenderTotalTroops,
                            myDead = playerDead, 
                            myWounded = playerWounded, 
                            mySurviving = playerSurviving,
                            myDamage = attackerDisplayPower - enemyFinalDisplayPower,
                            lootGold = 0, lootIron = if (isCityDefended) 0 else -1, lootWheat = if (isCityDefended) 0 else -1, 
                            isVictory = isCityDefended,
                            battleRounds = rounds,
                            myTotalPowerStr = defenderDisplayPower.toString(),
                            atkTotalAtk = finalDefAtk, atkTotalDef = finalDefDef, atkTotalHp = initialDefHp,
                            defTotalAtk = finalAtkAtk, defTotalDef = finalAtkDef, defTotalHp = initialAtkHp,
                            atkTroopsJson = captureTroopState(playerTroops, playerReportMap, true),
                            defTroopsJson = captureTroopState(march.marchTroops, enemyReportMap, false),
                            isGatherReport = false,
                            myAtkBuff = defBuffAtk, 
                            myDefBuff = defBuffDef,
                            myHpBuff = defBuffHp,
                            enemyAtkBuff = atkBuffAtk, 
                            enemyDefBuff = atkBuffDef,
                            enemyHpBuff = atkBuffHp,
                            myPowerLost = playerPowerLost,
                            enemyPowerLost = enemyPowerLost
                        ))
                        
                        calculatePower()
                        march.status = MarchStatus.COMPLETED
                    }
                    
                } else { 
                    march.status = MarchStatus.GATHERING
                    var myMaxLoad = 0L
                    march.marchTroops.forEach { troop ->
                        val stats = getTroopStats(troop.type, troop.tier)
                        myMaxLoad += (troop.count * stats.loadCapacity).toLong()
                    }

                    val amountToGather = if (myMaxLoad >= node!!.resourceAmount) node.resourceAmount else myMaxLoad
                    
                    var heroSpeedBuff = 0.0
                    march.heroIds.forEach { id -> myHeroes.find { it.id == id }?.let { heroSpeedBuff += it.getCurrentSpeedBuff() } }
                    
                    val gatherSpeedPerSecond = (150.0 * (1.0 + heroSpeedBuff)).toLong()
                    var gatherTimeSeconds = amountToGather / gatherSpeedPerSecond
                    if (gatherTimeSeconds < 10) gatherTimeSeconds = 10L 
                    
                    march.gatherEndTime = now + (gatherTimeSeconds * 1000L)
                }
            }
            else if (march.status == MarchStatus.GATHERING && now >= march.gatherEndTime) {
                needsUpdate = true
                val node = battlefieldNodes.find { it.id == march.targetNodeId }
                if (node != null) {
                    var myMaxLoad = 0L
                    march.marchTroops.forEach { troop -> myMaxLoad += (troop.count * getTroopStats(troop.type, troop.tier).loadCapacity).toLong() }
                    
                    val amountTaken = if (myMaxLoad >= node.resourceAmount) node.resourceAmount else myMaxLoad
                    node.resourceAmount -= amountTaken
                    if (node.resourceAmount <= 0) node.isDefeated = true

                    when(node.type) {
                        NodeType.GOLD_MINE -> march.payloadGold = amountTaken
                        NodeType.IRON_MINE -> march.payloadIron = amountTaken
                        NodeType.WHEAT_FARM -> march.payloadWheat = amountTaken
                        else -> {}
                    }
                }
                march.status = MarchStatus.RETURNING
                march.endTime = march.gatherEndTime + CastleSkin.faster(5000L, activeCastleSkin.march) 
            }
            else if (march.status == MarchStatus.RETURNING && now >= march.endTime) {
                needsUpdate = true
                
                if (march.type != MarchType.REVENGE && march.type != MarchType.SURPRISE) {
                    march.marchTroops.forEach { marchTroop ->
                        val mainTroop = playerTroops.find { it.type == marchTroop.type && it.tier == marchTroop.tier }
                        if (mainTroop != null) { 
                            mainTroop.count += marchTroop.count 
                            if (march.type == MarchType.ATTACK) {
                                mainTroop.wounded += marchTroop.wounded 
                                marchTroop.wounded = 0L
                            }
                        }
                    }
                }

                totalGold += march.payloadGold
                totalIron += march.payloadIron
                totalWheat += march.payloadWheat

                val node = battlefieldNodes.find { it.id == march.targetNodeId }

                if (march.type == MarchType.ATTACK && march.hasReport) {
                    val willRevenge = !march.reportIsVictory && node != null && node.currentPower > 0
                    val surviving = march.marchTroops.sumOf { it.count }
                    
                    pendingBattleReports.add(BattleReport(
                        marchId = march.id,
                        title = if (march.reportIsVictory) LanguageManager.tr("انتصار ساحق!", "Crushing Victory!") else LanguageManager.tr("هزيمة مريرة", "Bitter Defeat"),
                        message = if (march.reportIsVictory) LanguageManager.tr("تم تدمير قلعة ${march.reportEnemyName} بالكامل!", "The castle of ${march.reportEnemyName} was completely destroyed!") else LanguageManager.tr("تراجعت قواتنا أمام ${march.reportEnemyName} بعد مقاومة عنيفة.", "Our forces retreated from ${march.reportEnemyName} after fierce resistance."),
                        enemyName = march.reportEnemyName,
                        enemyPowerBefore = march.reportEnemyPowerStr.toLongOrNull() ?: 0L,
                        enemyPowerAfter = if (node != null) getDisplayPower(node) else 0L,
                        myTotalSent = surviving + march.reportDead + march.reportWounded,
                        myDead = march.reportDead,
                        myWounded = march.reportWounded,
                        mySurviving = surviving,
                        myDamage = march.reportDamage, 
                        lootGold = march.payloadGold,
                        lootIron = march.payloadIron,
                        lootWheat = march.payloadWheat,
                        isVictory = march.reportIsVictory,
                        hasRevenge = willRevenge,
                        revengeNodeId = if (willRevenge) march.targetNodeId else -1,
                        battleRounds = march.reportRounds,
                        myPowerStr = march.reportDamage.toString(),
                        myTotalPowerStr = march.reportMyTotalPowerStr,
                        atkTotalAtk = march.reportAtkAtk, atkTotalDef = march.reportAtkDef, atkTotalHp = march.reportAtkHp,
                        defTotalAtk = march.reportDefAtk, defTotalDef = march.reportDefDef, defTotalHp = march.reportDefHp,
                        atkTroopsJson = march.reportAtkTroopsJson,
                        defTroopsJson = march.reportDefTroopsJson,
                        isGatherReport = false,
                        myAtkBuff = march.reportMyAtkBuff,
                        myDefBuff = march.reportMyDefBuff,
                        myHpBuff = march.reportMyHpBuff,
                        enemyAtkBuff = march.reportEnemyAtkBuff,
                        enemyDefBuff = march.reportEnemyDefBuff,
                        enemyHpBuff = march.reportEnemyHpBuff,
                        myPowerLost = march.reportMyPowerLost,
                        enemyPowerLost = march.reportEnemyPowerLost
                    ))
                } else if (march.type == MarchType.GATHER) {
                    val resName = when(node?.type) { NodeType.GOLD_MINE -> LanguageManager.tr("الذهب", "Gold"); NodeType.IRON_MINE -> LanguageManager.tr("الحديد", "Iron"); else -> LanguageManager.tr("القمح", "Wheat") }
                    val amountCollected = march.payloadGold + march.payloadIron + march.payloadWheat
                    
                    pendingBattleReports.add(BattleReport(
                        marchId = march.id,
                        title = LanguageManager.tr("اكتمل الجمع", "Gathering Complete"),
                        message = LanguageManager.tr("عادت الفيالق وحملت معها ${formatResourceNumber(amountCollected)} من $resName.", "The legions returned carrying ${formatResourceNumber(amountCollected)} of $resName."),
                        enemyName = "", enemyPowerBefore = 0, enemyPowerAfter = 0, 
                        myTotalSent = march.marchTroops.sumOf { it.count }, myDead = 0, myWounded = 0, mySurviving = march.marchTroops.sumOf { it.count },
                        myDamage = 0L, 
                        lootGold = march.payloadGold, lootIron = march.payloadIron, lootWheat = march.payloadWheat, isVictory = true,
                        battleRounds = 0, myPowerStr = "0",
                        isGatherReport = true 
                    ))
                }
                
                march.status = MarchStatus.COMPLETED 
            }
        }

        if (marchesToRemove.isNotEmpty()) { activeMarches.removeAll(marchesToRemove); needsUpdate = true }
        if (newMarchesToAdd.isNotEmpty()) { activeMarches.addAll(newMarchesToAdd); needsUpdate = true }
        if (needsUpdate && context != null) {
            ioScope.launch {
                synchronized(this@GameState) {
                    saveGameData(context)
                }
            }
        }
        return needsUpdate
    }

    fun saveGameData(context: Context?) = saveGameData(context, null)

    fun saveGameData(context: Context?, onSaved: ((Boolean) -> Unit)?) {
        if (context == null || savesSuppressedForDeletion || savesPausedForIdentitySwitch) { onSaved?.invoke(false); return }
        val appContext = context.applicationContext
        val identityAtRequest = PlayerSaveStorage.localIdentity(appContext)
        val generationAtRequest = saveIdentityGeneration
        PlayerSaveStorage.migrateLegacyOnce(appContext, identityAtRequest)
        
        ioScope.launch {
            synchronized(this@GameState) {
                try {
                    if (savesSuppressedForDeletion || savesPausedForIdentitySwitch || generationAtRequest != saveIdentityGeneration || PlayerSaveStorage.localIdentity(appContext) != identityAtRequest) {
                        onSaved?.let { runCatching { it(false) } }; return@synchronized
                    }
                    val identity = identityAtRequest
                    val prefs = PlayerSaveStorage.forIdentity(appContext, identity)
                    val json = JSONObject()
                    
                    json.put("PLAYER_NAME", playerName)
                    json.put("PLAYER_CUSTOM_AVATAR", selectedAvatarUri ?: "")
                    json.put("TOTAL_GOLD", totalGold)
                    json.put("TOTAL_IRON", totalIron)
                    json.put("TOTAL_WHEAT", totalWheat)
                    json.put("PLAYER_LEVEL", playerLevel)
                    json.put("PLAYER_EXP", playerExp)
                    json.put("SELECTED_SKIN_NAME", activeCastleSkin.key)
                    json.put("CASTLE_SKINS_OWNED", CastleSkin.values().filter { it in ownedCastleSkins }.joinToString(",") { it.key })
                    listOf("AV_KING_UNLOCKED", "AV_KNIGHT_UNLOCKED", "AV_ASSASSIN_UNLOCKED", "AV_EMPEROR_UNLOCKED").forEach { key ->
                        json.put(key, prefs.getBoolean(key, false))
                    }
                    
                    val troopsStr = playerTroops.joinToString(";") { "${it.type.name},${it.tier},${it.count},${it.wounded},${it.healing}" }
                    json.put("PLAYER_TROOPS", troopsStr)

                    json.put("SUMMON_MEDALS", summonMedals)
                    json.put("STARTER_PACK_CLAIMED", isStarterPackClaimed)
                    json.put("TUTORIAL_STEP", tutorialStep)
                    
                    json.put("PYRAMID_UNLOCKED", isPyramidUnlocked)
                    json.put("DIAMOND_UNLOCKED", isDiamondUnlocked)
                    json.put("PEACOCK_UNLOCKED", isPeacockUnlocked)
                    json.put("SPEEDUP_5M", countSpeedup5m)
                    json.put("SPEEDUP_15M", countSpeedup15m)
                    json.put("SPEEDUP_30M", countSpeedup30m)
                    json.put("SPEEDUP_1H", countSpeedup1Hour)
                    json.put("SPEEDUP_2H", countSpeedup2h)
                    json.put("SPEEDUP_8H", countSpeedup8Hour)
                    json.put("RESOURCE_BOX", countResourceBox)
                    json.put("GOLD_BOX", countGoldBox)
                    
                    json.put("VIP_END_TIME", vipEndTime)
                    json.put("VIP_8H", countVip8h)
                    json.put("VIP_24H", countVip24h)
                    json.put("VIP_7D", countVip7d)
                    json.put("ARENA_SCORE", arenaScore)
                    json.put("ARENA_STAMINA", arenaStamina)
                    json.put("ARENA_STAMINA_REGEN", arenaStaminaLastRegenTime)
                    json.put("ARENA_SEASON_END", arenaSeasonEndTime)

                    arenaLeaderboard.filter { !it.isRealPlayer }.forEach { 
                        json.put("ARENA_FAKE_SCORE_${it.id}", it.score)
                        json.put("ARENA_FAKE_NAME_${it.id}", it.name) 
                    }
                    
                    json.put("ARENA_ADS_TODAY", arenaAdsWatchedToday)
                    json.put("ARENA_ADS_LAST_TIME", arenaAdsLastWatchedTime)

                    json.put("SURPRISE_ATTACK_SCHEDULE", surpriseAttackScheduleStr)
                    json.put("SURPRISE_ATTACK_EXECUTED", surpriseAttacksExecutedStr)

                    val currentElapsed = android.os.SystemClock.elapsedRealtime()
                    json.put("LAST_LOGIN_TIME", System.currentTimeMillis())
                    json.put("LAST_ELAPSED_TIME", currentElapsed)
                    json.put("PENDING_LEVEL_UP", pendingLevelUpCount)
                    
                    json.put("IS_HEALING", isHealing)
                    json.put("HEALING_END_TIME", healingEndTime)
                    json.put("HEALING_TOTAL_TIME", healingTotalTime)
                    
                    dailyQuestsList.forEachIndexed { i, q -> json.put("QUEST_${i}_PROG", q.currentAmount); json.put("QUEST_${i}_COLL", q.isCollected) }
                    weeklyQuestsList.forEachIndexed { i, q -> json.put("WQUEST_${i}_PROG", q.currentAmount); json.put("WQUEST_${i}_COLL", q.isCollected) }
                    json.put("WEEKLY_QUEST_END", weeklyQuestEndTime)
                    
                    json.put("CLAIMED_CASTLE_REWARDS", claimedCastleRewards.joinToString(","))
                    
                    myHeroes.forEachIndexed { i, h ->
                        json.put("H_${i}_U", h.isUnlocked); json.put("H_${i}_L", h.level); json.put("H_${i}_S", h.shardsOwned)
                        json.put("H_${i}_EQ", h.isEquipped); json.put("H_${i}_UPG", h.isUpgrading)
                        json.put("H_${i}_UEND", h.upgradeEndTime); json.put("H_${i}_UTOT", h.totalUpgradeTime)
                    }
                    arsenal.forEachIndexed { i, w ->
                        json.put("W_${i}_O", w.isOwned); json.put("W_${i}_EQ", w.isEquipped); json.put("W_${i}_L", w.level)
                        json.put("W_${i}_UPG", w.isUpgrading); json.put("W_${i}_UEND", w.upgradeEndTime); json.put("W_${i}_UTOT", w.totalUpgradeTime)
                    }

                    myPlots.forEach { 
                        json.put("L_${it.idCode}", it.level); json.put("U_${it.idCode}", it.isUpgrading)
                        json.put("UT_${it.idCode}", it.upgradeEndTime); json.put("CT_${it.idCode}", it.collectTimer)
                        json.put("IR_${it.idCode}", it.isReady); json.put("TR_${it.idCode}", it.isTraining)
                        json.put("TT_${it.idCode}", it.trainingEndTime); json.put("TA_${it.idCode}", it.trainingAmount)
                        json.put("TRAIN_TIER_${it.idCode}", prefs.getInt("TRAIN_TIER_${it.idCode}", 1))
                    }

                    json.put("CURRENT_REGION_LEVEL", currentRegionLevel)
                    battlefieldNodes.forEach { n ->
                        json.put("BF_NODE_${n.id}_TYPE", n.type.name)
                        json.put("BF_NODE_${n.id}_CUR_PWR", n.currentPower)
                        json.put("BF_NODE_${n.id}_MAX_PWR", n.maxPower)
                        json.put("BF_NODE_${n.id}_LVL", n.level)
                        json.put("BF_NODE_${n.id}_DEF", n.isDefeated)
                        json.put("BF_NODE_${n.id}_TIME", n.lastAttackedTime)
                        json.put("BF_NODE_${n.id}_RES", n.resourceAmount)
                        json.put("BF_NODE_${n.id}_IMG", n.imageName)
                        json.put("BF_NODE_${n.id}_PNAME", n.playerName) 
                        
                        val eTroopsStr = n.enemyTroops.joinToString(";") { "${it.type.name},${it.tier},${it.count},${it.wounded},${it.healing}" }
                        json.put("BF_NODE_${n.id}_TROOPS", eTroopsStr)
                        json.put("BF_NODE_${n.id}_BUFF", n.aiBuffMultiplier.toDouble())
                    }
                    
                    json.put("ACTIVE_MARCH_COUNT", activeMarches.size)
                    activeMarches.forEachIndexed { index, march ->
                        json.put("AM_${index}_ID", march.id)
                        json.put("AM_${index}_NODE", march.targetNodeId)
                        json.put("AM_${index}_TYPE", march.type.name)
                        
                        val mTroopsStr = march.marchTroops.joinToString(";") { "${it.type.name},${it.tier},${it.count},${it.wounded},${it.healing}" }
                        json.put("AM_${index}_TROOPS", mTroopsStr)
                        
                        json.put("AM_${index}_HEROES", march.heroIds.joinToString(","))
                        json.put("AM_${index}_WEAPONS", march.weaponIds.joinToString(","))
                        json.put("AM_${index}_STATUS", march.status.name)
                        json.put("AM_${index}_END", march.endTime)
                        json.put("AM_${index}_TOT", march.totalTime)
                        json.put("AM_${index}_GEND", march.gatherEndTime) 
                        json.put("AM_${index}_PG", march.payloadGold)
                        json.put("AM_${index}_PI", march.payloadIron)
                        json.put("AM_${index}_PW", march.payloadWheat)
                        
                        json.put("AM_${index}_RDAM", march.reportDamage)
                        json.put("AM_${index}_RDEAD", march.reportDead)
                        json.put("AM_${index}_RWND", march.reportWounded)
                        json.put("AM_${index}_RVIC", march.reportIsVictory)
                        json.put("AM_${index}_HR", march.hasReport)
                        
                        json.put("AM_${index}_RROUNDS", march.reportRounds)
                        json.put("AM_${index}_REPWR", march.reportEnemyPowerStr)
                        json.put("AM_${index}_RENAME", march.reportEnemyName)
                        json.put("AM_${index}_RMYPWR", march.reportMyTotalPowerStr)

                        json.put("AM_${index}_RATKATK", march.reportAtkAtk)
                        json.put("AM_${index}_RATKDEF", march.reportAtkDef)
                        json.put("AM_${index}_RATKHP", march.reportAtkHp)
                        json.put("AM_${index}_RDEFATK", march.reportDefAtk)
                        json.put("AM_${index}_RDEFDEF", march.reportDefDef)
                        json.put("AM_${index}_RDEFHP", march.reportDefHp)
                        json.put("AM_${index}_RATKJSON", march.reportAtkTroopsJson)
                        json.put("AM_${index}_RDEFJSON", march.reportDefTroopsJson)
                        
                        json.put("AM_${index}_RMYATKB", march.reportMyAtkBuff)
                        json.put("AM_${index}_RMYDEFB", march.reportMyDefBuff)
                        json.put("AM_${index}_RMYHPB", march.reportMyHpBuff)
                        json.put("AM_${index}_RENATKB", march.reportEnemyAtkBuff)
                        json.put("AM_${index}_RENDEFB", march.reportEnemyDefBuff)
                        json.put("AM_${index}_RENHPB", march.reportEnemyHpBuff)
                        json.put("AM_${index}_RMYPL", march.reportMyPowerLost)
                        json.put("AM_${index}_RENPL", march.reportEnemyPowerLost)
                    }
                    
                    val plaintext = json.toString()
                    val encryptedData = encryptData(appContext, plaintext)
                    val cloudJson = JSONObject(plaintext).put("PLAYER_CUSTOM_AVATAR", "").toString()
                    val previous = prefs.getString("SECURE_SAVE_DATA", null)
                    val editor = prefs.edit()
                    if (!previous.isNullOrBlank()) editor.putString("PREVIOUS_SECURE_SAVE_DATA", previous)
                    editor.putString("SECURE_SAVE_DATA", encryptedData)
                        .putString("CLOUD_EXPORT_DATA", cloudJson)
                        .putInt("LOCAL_SCHEMA_VERSION", 2)
                    if (!editor.commit()) throw java.io.IOException("Unable to commit local game save")
                    CloudSaveRepository.noteLocalSave(appContext, identity)
                    onSaved?.let { callback -> runCatching { callback(true) } }
                } catch (e: Exception) {
                    e.printStackTrace()
                    onSaved?.let { callback -> runCatching { callback(false) } }
                }
            }
        }
    }

    private fun resolveCloudBuiltinAvatar(context: Context, resource: String): Pair<String, String>? {
        val entry = when (resource) {
            "king" -> "img_avatar_king"; "knight" -> "img_avatar_knight"
            "assassin" -> "img_avatar_assassin"; "emperor" -> "img_avatar_emperor"
            else -> {
                // Prior patch versions stored an Android resource URI. Accept it only when
                // the current resource table resolves it to one of the known avatar assets.
                val legacyId = runCatching {
                    val uri = android.net.Uri.parse(resource)
                    if (uri.scheme == "android.resource" && uri.authority == context.packageName) uri.lastPathSegment?.toIntOrNull() ?: 0 else 0
                }.getOrDefault(0)
                runCatching { if (legacyId == 0) "" else context.resources.getResourceEntryName(legacyId) }.getOrDefault("")
            }
        }
        if (entry !in setOf("img_avatar_king", "img_avatar_knight", "img_avatar_assassin", "img_avatar_emperor")) return null
        val id = context.resources.getIdentifier(entry, "drawable", context.packageName)
        if (id == 0) return null
        val stableKey = when (entry) { "img_avatar_king" -> "king"; "img_avatar_knight" -> "knight"; "img_avatar_assassin" -> "assassin"; else -> "emperor" }
        return stableKey to "android.resource://${context.packageName}/$id"
    }

    internal fun restoreCloudProfileOnly(context: Context, profile: FirebaseAccountRepository.CloudPlayerProfile?, profileRevision: Long): Boolean {
        if (profile == null) return true
        if (profile.displayName.isBlank() || profile.displayName.length > 32 || profile.avatarKind !in setOf("default", "builtin", "custom")) return false
        val identity = PlayerSaveStorage.localIdentity(context)
        val prefs = PlayerSaveStorage.forIdentity(context, identity)
        var avatarUri = ""
        var fingerprintAvatarUri: String? = null
        var avatarFile: java.io.File? = null
        when (profile.avatarKind) {
            "default" -> Unit
            "builtin" -> {
                val resolved = resolveCloudBuiltinAvatar(context, profile.avatarResource) ?: return false
                avatarUri = resolved.second
                if (profile.avatarResource.startsWith("android.resource://")) fingerprintAvatarUri = profile.avatarResource
            }
            "custom" -> {
                if (!profile.avatarBase64.startsWith("UklGR") || profile.avatarBase64.length > 32768) return false
                val bytes = runCatching { android.util.Base64.decode(profile.avatarBase64, android.util.Base64.DEFAULT) }.getOrNull()
                    ?.takeIf { it.size in 1..(24 * 1024) } ?: return false
                avatarFile = java.io.File(context.filesDir, "royal_avatar_${java.util.UUID.randomUUID()}.webp")
                if (!runCatching { avatarFile!!.writeBytes(bytes); avatarFile!!.length() == bytes.size.toLong() }.getOrDefault(false)) return false
                avatarUri = android.net.Uri.fromFile(avatarFile).toString()
            }
        }
        val fingerprint = CloudSnapshotIntegrity.sha256("${profile.displayName}\u001f${fingerprintAvatarUri ?: avatarUri}")
        val editor = prefs.edit()
            .putString("PLAYER_NAME", profile.displayName)
            .putString("PLAYER_CUSTOM_AVATAR", avatarUri)
            .putLong("CLOUD_PROFILE_REVISION", profileRevision)
            .remove("CLOUD_PROFILE_OVERRIDE_REVISION")
            .remove("CLOUD_CONFLICT_OVERRIDE_REVISION")
            .putString("CLOUD_PROFILE_SYNCED_FINGERPRINT", fingerprint)
        val previous = prefs.getString("SECURE_SAVE_DATA", null)
        if (!previous.isNullOrBlank()) {
            val updated = runCatching { JSONObject(decryptData(context, previous)).apply {
                put("PLAYER_NAME", profile.displayName); put("PLAYER_CUSTOM_AVATAR", avatarUri)
            }.toString() }.getOrNull()
            val encrypted = updated?.let { runCatching { encryptData(context, it) }.getOrNull() }
            if (updated == null || encrypted.isNullOrBlank() || !encrypted.startsWith("K2:")) { avatarFile?.delete(); return false }
            editor.putString("SECURE_SAVE_DATA", encrypted).putString("PREVIOUS_SECURE_SAVE_DATA", previous)
                .putString("CLOUD_EXPORT_DATA", JSONObject(updated).put("PLAYER_CUSTOM_AVATAR", "").toString())
        }
        val committed = editor.commit()
        if (!committed) avatarFile?.delete()
        else { playerName = profile.displayName; selectedAvatarUri = avatarUri.ifBlank { null } }
        return committed
    }

    internal fun restoreCloudSnapshot(
        context: Context,
        encryptedSnapshot: String,
        cloudRevision: Long? = null,
        playerProfile: FirebaseAccountRepository.CloudPlayerProfile? = null,
        profileRevision: Long = 0L
    ): Boolean {
        val identity = PlayerSaveStorage.localIdentity(context)
        val prefs = PlayerSaveStorage.forIdentity(context, identity)
        var avatarUri = prefs.getString("PLAYER_CUSTOM_AVATAR", "").orEmpty()
        var avatarFile: java.io.File? = null
        if (playerProfile != null) {
            if (playerProfile.displayName.isBlank() || playerProfile.displayName.length > 32) return false
            when (playerProfile.avatarKind) {
                "default" -> avatarUri = ""
                "builtin" -> {
                    val resolved = resolveCloudBuiltinAvatar(context, playerProfile.avatarResource) ?: return false
                    avatarUri = resolved.second
                }
                "custom" -> {
                    if (!playerProfile.avatarBase64.startsWith("UklGR")) return false
                    val bytes = runCatching { android.util.Base64.decode(playerProfile.avatarBase64, android.util.Base64.DEFAULT) }.getOrNull()
                    if (bytes == null || bytes.size !in 1..(24 * 1024)) return false
                    avatarFile = java.io.File(context.filesDir, "royal_avatar_${java.util.UUID.randomUUID()}.webp")
                    if (!runCatching { avatarFile!!.writeBytes(bytes); avatarFile!!.length() == bytes.size.toLong() }.getOrDefault(false)) return false
                    avatarUri = android.net.Uri.fromFile(avatarFile).toString()
                }
                else -> return false
            }
        }
        val localJson = runCatching {
            JSONObject(encryptedSnapshot).apply {
                remove("_cloudSchemaVersion")
                remove("_sourceMode")
                if (playerProfile != null) put("PLAYER_NAME", playerProfile.displayName)
                put("PLAYER_CUSTOM_AVATAR", avatarUri)
            }.toString()
        }.getOrNull() ?: return false
        val cloudJson = runCatching { JSONObject(localJson).put("PLAYER_CUSTOM_AVATAR", "").toString() }.getOrNull() ?: return false
        if (cloudJson.isBlank()) { avatarFile?.delete(); return false }
        val locallyEncrypted = runCatching { encryptData(context, localJson) }.getOrNull()?.takeIf { it.startsWith("K2:") }
            ?: run { avatarFile?.delete(); return false }
        val existing = prefs.getString("SECURE_SAVE_DATA", null)
        val editor = prefs.edit()
        if (!existing.isNullOrBlank()) {
            editor.putString("PREVIOUS_SECURE_SAVE_DATA", existing)
            if (prefs.getBoolean("CLOUD_AUTO_DIRTY", false)) editor.putString("ACCOUNT_RECOVERY_BACKUP", existing)
        }
        editor.putString("SECURE_SAVE_DATA", locallyEncrypted)
            .putString("CLOUD_EXPORT_DATA", cloudJson)
            .putString("PLAYER_CUSTOM_AVATAR", avatarUri)
            .putInt("LOCAL_SCHEMA_VERSION", 2)
        val restoredJson = runCatching { JSONObject(localJson) }.getOrNull() ?: return false
        val restoredSkin = restoredJson.optString("SELECTED_SKIN_NAME", "bg_mobs_city_isometric")
        if (restoredSkin.matches(Regex("^[A-Za-z0-9_]{1,80}$"))) editor.putString("SELECTED_SKIN_NAME", restoredSkin)
        listOf("AV_KING_UNLOCKED", "AV_KNIGHT_UNLOCKED", "AV_ASSASSIN_UNLOCKED", "AV_EMPEROR_UNLOCKED").forEach { key ->
            if (restoredJson.has(key)) editor.putBoolean(key, restoredJson.optBoolean(key, false))
        }
        restoredJson.keys().asSequence().filter { it.startsWith("TRAIN_TIER_") && it.length <= 80 }.forEach { key ->
            val tier = restoredJson.optInt(key, 1).coerceIn(1, 5)
            editor.putInt(key, tier)
        }
        if (cloudRevision != null) editor.putLong("LAST_CLOUD_REVISION", cloudRevision)
        editor.remove("CLOUD_CONFLICT_OVERRIDE_REVISION").remove("CLOUD_PROFILE_OVERRIDE_REVISION")
        if (playerProfile != null) {
            val profileFingerprintAvatar = if (playerProfile.avatarKind == "builtin" && playerProfile.avatarResource.startsWith("android.resource://")) playerProfile.avatarResource else avatarUri
            editor.putLong("CLOUD_PROFILE_REVISION", profileRevision)
                .putString("CLOUD_PROFILE_SYNCED_FINGERPRINT", CloudSnapshotIntegrity.sha256("${playerProfile.displayName}\u001f$profileFingerprintAvatar"))
        }
        val committed = editor.commit()
        if (committed) {
            if (playerProfile != null) playerName = playerProfile.displayName
            selectedAvatarUri = if (avatarUri.isBlank()) null else avatarUri
            CloudSaveRepository.markSnapshotRestored(context, identity)
        } else avatarFile?.delete()
        return committed
    }

    internal fun rewriteCopiedAvatar(context: Context, identity: String, avatarUri: String?): Boolean {
        val prefs = PlayerSaveStorage.forIdentity(context, identity)
        val secureData = prefs.getString("SECURE_SAVE_DATA", null).orEmpty()
        if (secureData.isBlank()) return false
        val original = decryptData(context, secureData)
        if (original.isBlank()) return false
        val avatar = avatarUri.orEmpty()
        val localJson = runCatching { JSONObject(original).put("PLAYER_CUSTOM_AVATAR", avatar).toString() }.getOrNull() ?: return false
        val cloudJson = runCatching { JSONObject(localJson).put("PLAYER_CUSTOM_AVATAR", "").toString() }.getOrNull() ?: return false
        val encrypted = runCatching { encryptData(context, localJson) }.getOrNull() ?: return false
        val previousEncrypted = runCatching { encryptData(context, localJson) }.getOrNull() ?: return false
        return prefs.edit()
            .putString("PLAYER_CUSTOM_AVATAR", avatar)
            .putString("SECURE_SAVE_DATA", encrypted)
            .putString("PREVIOUS_SECURE_SAVE_DATA", previousEncrypted)
            .putString("CLOUD_EXPORT_DATA", cloudJson)
            .putInt("LOCAL_SCHEMA_VERSION", 2)
            .commit()
    }

    fun loadGameDataAndProcessOffline(context: Context) {
        savesSuppressedForDeletion = false
        savesPausedForIdentitySwitch = false
        pendingOfflineMessages.clear()
        val identity = PlayerSaveStorage.localIdentity(context)
        PlayerSaveStorage.migrateLegacyOnce(context, identity)
        val prefs = PlayerSaveStorage.forIdentity(context, identity)
        
        val secureData = prefs.getString("SECURE_SAVE_DATA", "") ?: ""
        var decryptedData = if (secureData.isNotEmpty()) decryptData(context, secureData) else ""
        if (decryptedData.isBlank()) {
            val previous = prefs.getString("PREVIOUS_SECURE_SAVE_DATA", "") ?: ""
            if (previous.isNotBlank()) decryptedData = decryptData(context, previous)
        }
        val isJson = decryptedData.isNotEmpty()
        var json: JSONObject? = null
        if (isJson) {
            try { json = JSONObject(decryptedData) } catch (e: Exception) { e.printStackTrace() }
        }
        
        fun getString(key: String, def: String?): String? = if (isJson && json?.has(key) == true) json?.getString(key) else prefs.getString(key, def)
        fun getLong(key: String, def: Long): Long = if (isJson && json?.has(key) == true) json?.getLong(key) ?: def else prefs.getLong(key, def)
        fun getInt(key: String, def: Int): Int = if (isJson && json?.has(key) == true) json?.getInt(key) ?: def else prefs.getInt(key, def)
        fun getBoolean(key: String, def: Boolean): Boolean = if (isJson && json?.has(key) == true) json?.getBoolean(key) ?: def else prefs.getBoolean(key, def)
        fun getFloat(key: String, def: Float): Float = if (isJson && json?.has(key) == true) json?.getDouble(key)?.toFloat() ?: def else prefs.getFloat(key, def)

        val isFirstLaunch = (!prefs.contains("LAST_LOGIN_TIME") && !isJson)

        playerName = getString("PLAYER_NAME", LanguageManager.tr("أنت", "You")) ?: LanguageManager.tr("أنت", "You")
        val loadedAvatar = getString("PLAYER_CUSTOM_AVATAR", null)
        selectedAvatarUri = if (loadedAvatar.isNullOrEmpty()) null else loadedAvatar
        
        totalGold = getLong("TOTAL_GOLD", 100000); totalIron = getLong("TOTAL_IRON", 100000); totalWheat = getLong("TOTAL_WHEAT", 100000)
        playerLevel = getInt("PLAYER_LEVEL", 1); playerExp = getInt("PLAYER_EXP", 0)
        summonMedals = getInt("SUMMON_MEDALS", 2)
        
        playerTroops.clear()
        val troopsStr = getString("PLAYER_TROOPS", "") ?: ""
        if (troopsStr.isNotEmpty()) {
            troopsStr.split(";").forEach {
                val parts = it.split(",")
                if (parts.size >= 4) {
                    val td = TroopData(TroopType.valueOf(parts[0]), parts[1].toInt(), parts[2].toLong(), parts[3].toLong())
                    if (parts.size >= 5) td.healing = parts[4].toLong()
                    playerTroops.add(td)
                }
            }
        } else {
            initializeDataLists() 
        }

        isStarterPackClaimed = getBoolean("STARTER_PACK_CLAIMED", false)
        tutorialStep = getInt("TUTORIAL_STEP", 0)
        
        isPyramidUnlocked = getBoolean("PYRAMID_UNLOCKED", false); isDiamondUnlocked = getBoolean("DIAMOND_UNLOCKED", false); isPeacockUnlocked = getBoolean("PEACOCK_UNLOCKED", false)
        synchronized(this) {
            ownedCastleSkins.clear()
            ownedCastleSkins.add(CastleSkin.DEFAULT)
            val stored = getString("CASTLE_SKINS_OWNED", null)
            if (stored != null) {
                stored.split(',').forEach { key -> CastleSkin.values().firstOrNull { it.key == key }?.let { ownedCastleSkins.add(it) } }
            } else {
                // Replace old decorations with new ones, retaining the original purchase rank.
                if (isPyramidUnlocked) ownedCastleSkins.add(CastleSkin.INFERNO)
                if (isPeacockUnlocked) ownedCastleSkins.add(CastleSkin.LUNAR)
                if (isDiamondUnlocked) ownedCastleSkins.add(CastleSkin.COSMIC)
            }
            val legacySelection = getString("SELECTED_SKIN_NAME", null) ?: runCatching {
                context.resources.getResourceEntryName(prefs.getInt("SELECTED_SKIN", 0))
            }.getOrNull()
            activeCastleSkin = CastleSkin.fromKey(legacySelection).takeIf { it in ownedCastleSkins } ?: CastleSkin.DEFAULT
        }

        countSpeedup5m = getInt("SPEEDUP_5M", 0); countSpeedup15m = getInt("SPEEDUP_15M", 0); countSpeedup30m = getInt("SPEEDUP_30M", 0)
        countSpeedup1Hour = getInt("SPEEDUP_1H", 5); countSpeedup2h = getInt("SPEEDUP_2H", 0); countSpeedup8Hour = getInt("SPEEDUP_8H", 2)
        countResourceBox = getInt("RESOURCE_BOX", 5); countGoldBox = getInt("GOLD_BOX", 3)

        vipEndTime = getLong("VIP_END_TIME", 0L); countVip8h = getInt("VIP_8H", 0); countVip24h = getInt("VIP_24H", 0); countVip7d = getInt("VIP_7D", 0)
        pendingLevelUpCount = getInt("PENDING_LEVEL_UP", 0)

        isHealing = getBoolean("IS_HEALING", false); healingEndTime = getLong("HEALING_END_TIME", 0L)
        healingTotalTime = getLong("HEALING_TOTAL_TIME", 0L)

        arenaAdsWatchedToday = getInt("ARENA_ADS_TODAY", 0)
        arenaAdsLastWatchedTime = getLong("ARENA_ADS_LAST_TIME", 0L)

        surpriseAttackScheduleStr = getString("SURPRISE_ATTACK_SCHEDULE", "") ?: ""
        surpriseAttacksExecutedStr = getString("SURPRISE_ATTACK_EXECUTED", "") ?: ""

        val currentMillis = System.currentTimeMillis()
        val lastLogin = getLong("LAST_LOGIN_TIME", currentMillis)
        val currentElapsed = android.os.SystemClock.elapsedRealtime()
        val lastElapsed = getLong("LAST_ELAPSED_TIME", currentElapsed)

        val rawOfflineTime = currentMillis - lastLogin
        val trueOfflineTime: Long

        if (currentElapsed >= lastElapsed) {
            val elapsedDelta = currentElapsed - lastElapsed
            if (kotlin.math.abs(rawOfflineTime - elapsedDelta) > 60000) { 
                trueOfflineTime = elapsedDelta 
            } else {
                trueOfflineTime = rawOfflineTime
            }
        } else {
            if (rawOfflineTime < 0) {
                trueOfflineTime = 0 
            } else {
                trueOfflineTime = minOf(rawOfflineTime, 24L * 3600000L) 
            }
        }

        val timeShiftOffset = currentMillis - lastLogin - trueOfflineTime

        if (timeShiftOffset != 0L) {
            if (arenaAdsLastWatchedTime > 0L) arenaAdsLastWatchedTime += timeShiftOffset
            if (vipEndTime > 0L) vipEndTime += timeShiftOffset
            if (healingEndTime > 0L) healingEndTime += timeShiftOffset
            
            if (surpriseAttackScheduleStr.isNotEmpty()) {
                val shiftedSchedule = surpriseAttackScheduleStr.split(",").mapNotNull { it.toLongOrNull()?.plus(timeShiftOffset) }
                surpriseAttackScheduleStr = shiftedSchedule.joinToString(",")
            }
            if (surpriseAttacksExecutedStr.isNotEmpty()) {
                val shiftedExecuted = surpriseAttacksExecutedStr.split(",").mapNotNull { it.toLongOrNull()?.plus(timeShiftOffset) }
                surpriseAttacksExecutedStr = shiftedExecuted.joinToString(",")
            }
        }
        
        val sdf = java.text.SimpleDateFormat("yyyyMMdd", Locale.US)
        if (sdf.format(java.util.Date(currentMillis)) != sdf.format(java.util.Date(arenaAdsLastWatchedTime))) {
            arenaAdsWatchedToday = 0
            arenaAdsLastWatchedTime = currentMillis
        }

        arenaScore = getLong("ARENA_SCORE", 0); arenaStamina = getInt("ARENA_STAMINA", 5)
        arenaStaminaLastRegenTime = getLong("ARENA_STAMINA_REGEN", currentMillis)
        
        arenaSeasonEndTime = getLong("ARENA_SEASON_END", 0L)
        if (timeShiftOffset != 0L && arenaSeasonEndTime > 0L) {
            arenaStaminaLastRegenTime += timeShiftOffset
            arenaSeasonEndTime += timeShiftOffset
        }

        if (arenaSeasonEndTime == 0L) arenaSeasonEndTime = currentMillis + (7L * 24 * 3600000L)
        checkArenaSeason()

        if (arenaStamina < 5) {
            val timePassed = currentMillis - arenaStaminaLastRegenTime
            val staminaToRecover = (timePassed / 3600000L).toInt()
            if (staminaToRecover > 0) {
                arenaStamina += staminaToRecover; if (arenaStamina > 5) arenaStamina = 5
                arenaStaminaLastRegenTime += (staminaToRecover * 3600000L)
            }
        } else arenaStaminaLastRegenTime = currentMillis

        val hoursOffline = (trueOfflineTime / 3600000L).toInt()
        val powerMultiplier = maxOf(1.0, (playerPower / 100_000.0).pow(0.8))

        arenaLeaderboard.filter { !it.isRealPlayer }.forEach { ai ->
            var savedScore = getLong("ARENA_FAKE_SCORE_${ai.id}", 0L)
            val savedName = getString("ARENA_FAKE_NAME_${ai.id}", null)
            if (savedName != null) ai.name = savedName

            if (savedScore == 0L) {
                savedScore = (Random.nextLong(150000, 300000) * powerMultiplier).toLong()
            } else if (hoursOffline > 0) {
                val offlineGrowth = (hoursOffline * Random.nextLong(1000, 4000) * powerMultiplier).toLong()
                
                val catchUp = if (arenaScore > savedScore * 0.8 && Random.nextInt(100) < 30) {
                    ((arenaScore - savedScore) * Random.nextDouble(0.1, 0.5)).toLong().coerceAtLeast(0L)
                } else 0L

                savedScore += offlineGrowth + catchUp
            }
            ai.score = savedScore
        }
        
        arenaLeaderboard.find { it.isRealPlayer }?.let { it.score = arenaScore; it.name = playerName }

        dailyQuestsList.forEachIndexed { i, q -> q.currentAmount = getInt("QUEST_${i}_PROG", 0); q.isCollected = getBoolean("QUEST_${i}_COLL", false) }
        weeklyQuestsList.forEachIndexed { i, q -> q.currentAmount = getInt("WQUEST_${i}_PROG", 0); q.isCollected = getBoolean("WQUEST_${i}_COLL", false) }
        
        weeklyQuestEndTime = getLong("WEEKLY_QUEST_END", 0L)
        if (timeShiftOffset != 0L && weeklyQuestEndTime > 0L) weeklyQuestEndTime += timeShiftOffset
        
        if (weeklyQuestEndTime == 0L) {
            val weekMillis = 7L * 24 * 3600000L
            weeklyQuestEndTime = System.currentTimeMillis() + weekMillis
        }
        
        if (currentMillis >= weeklyQuestEndTime) {
            weeklyQuestsList.forEach { it.currentAmount = 0; it.isCollected = false }
            val weekMillis = 7L * 24 * 3600000L
            weeklyQuestEndTime = currentMillis + weekMillis
            LocalNotificationManager.scheduleEvent(context, 9000, "season_end", delayMillis = weekMillis)
        }

        val claimedStr = getString("CLAIMED_CASTLE_REWARDS", "") ?: ""
        claimedCastleRewards.clear(); if (claimedStr.isNotEmpty()) claimedCastleRewards.addAll(claimedStr.split(",").mapNotNull { it.toIntOrNull() })

        currentRegionLevel = getInt("CURRENT_REGION_LEVEL", 1)
        battlefieldNodes.clear()
        for (i in 0 until 8) {
            val typeStr = getString("BF_NODE_${i}_TYPE", null)
            if (typeStr != null) {
                val eTroopsStr = getString("BF_NODE_${i}_TROOPS", "") ?: ""
                val parsedEnemyTroops = mutableListOf<TroopData>()
                if (eTroopsStr.isNotEmpty()) {
                    eTroopsStr.split(";").forEach {
                        val parts = it.split(",")
                        if (parts.size >= 4) {
                            val td = TroopData(TroopType.valueOf(parts[0]), parts[1].toInt(), parts[2].toLong(), parts[3].toLong())
                            if (parts.size >= 5) td.healing = parts[4].toLong()
                            parsedEnemyTroops.add(td)
                        }
                    }
                }
                val aiBuff = getFloat("BF_NODE_${i}_BUFF", 0.0f).toDouble()
                val lastAtt = getLong("BF_NODE_${i}_TIME", 0L)

                battlefieldNodes.add(
                    BattlefieldNode(
                        i, NodeType.valueOf(typeStr), getLong("BF_NODE_${i}_CUR_PWR", 0L),
                        getLong("BF_NODE_${i}_MAX_PWR", 0L), getInt("BF_NODE_${i}_LVL", 1),
                        getBoolean("BF_NODE_${i}_DEF", false), 
                        if (timeShiftOffset != 0L && lastAtt > 0L) lastAtt + timeShiftOffset else lastAtt,
                        getLong("BF_NODE_${i}_RES", 0L),
                        getString("BF_NODE_${i}_IMG", "img_enemy_castle_1") ?: "img_enemy_castle_1",
                        getString("BF_NODE_${i}_PNAME", LanguageManager.tr("قلعة مجهولة", "Unknown Castle")) ?: LanguageManager.tr("قلعة مجهولة", "Unknown Castle"),
                        enemyTroops = parsedEnemyTroops,
                        aiBuffMultiplier = aiBuff
                    )
                )
            }
        }
        
        var enemyRecovered = false
        battlefieldNodes.filter { it.type == NodeType.ENEMY_CASTLE && !it.isDefeated && it.currentPower < it.maxPower }.forEach { node ->
            if (node.lastAttackedTime > 0) {
                val hPassed = (currentMillis - node.lastAttackedTime) / 3600000L
                if (hPassed > 0) {
                    val recovery = (node.maxPower * 0.10).toLong() * hPassed
                    node.currentPower += recovery
                    if (node.currentPower > node.maxPower) node.currentPower = node.maxPower
                    node.lastAttackedTime = currentMillis
                    enemyRecovered = true
                }
            }
        }
        
        if (enemyRecovered && trueOfflineTime > 3600000L) {
            pendingOfflineMessages.add(PendingMessage(LanguageManager.tr("ساحة المعركة", "Battlefield"), LanguageManager.tr("انتبه! القلاع التي لم تدمرها استعادت جزءاً من قوتها أثناء غيابك، لا تترك لهم فرصة للتعافي!", "Attention! Castles you didn't destroy have recovered some power during your absence. Don't let them recover!"), R.drawable.ic_settings_gear))
        }
        
        val marchCount = getInt("ACTIVE_MARCH_COUNT", 0)
        activeMarches.clear()
        for (i in 0 until marchCount) {
            val mTroopsStr = getString("AM_${i}_TROOPS", "") ?: ""
            val parsedTroops = mutableListOf<TroopData>()
            if (mTroopsStr.isNotEmpty()) {
                mTroopsStr.split(";").forEach {
                    val parts = it.split(",")
                    if (parts.size >= 4) {
                        val td = TroopData(TroopType.valueOf(parts[0]), parts[1].toInt(), parts[2].toLong(), parts[3].toLong())
                        if (parts.size >= 5) td.healing = parts[4].toLong()
                        parsedTroops.add(td)
                    }
                }
            }
            
            val hStr = getString("AM_${i}_HEROES", "") ?: ""
            val wStr = getString("AM_${i}_WEAPONS", "") ?: ""
            
            val loadedEnd = getLong("AM_${i}_END", 0L)
            val loadedGatherEnd = getLong("AM_${i}_GEND", 0L)
            
            activeMarches.add(ActiveMarch(
                id = getLong("AM_${i}_ID", 0L),
                targetNodeId = getInt("AM_${i}_NODE", 0),
                type = MarchType.valueOf(getString("AM_${i}_TYPE", "ATTACK")!!),
                marchTroops = parsedTroops,
                heroIds = if (hStr.isEmpty()) emptyList() else hStr.split(",").map { it.toInt() },
                weaponIds = if (wStr.isEmpty()) emptyList() else wStr.split(",").map { it.toInt() },
                status = MarchStatus.valueOf(getString("AM_${i}_STATUS", "MARCHING")!!),
                endTime = if (timeShiftOffset != 0L && loadedEnd > 0L) loadedEnd + timeShiftOffset else loadedEnd,
                totalTime = getLong("AM_${i}_TOT", 0L),
                gatherEndTime = if (timeShiftOffset != 0L && loadedGatherEnd > 0L) loadedGatherEnd + timeShiftOffset else loadedGatherEnd,
                payloadGold = getLong("AM_${i}_PG", 0L),
                payloadIron = getLong("AM_${i}_PI", 0L),
                payloadWheat = getLong("AM_${i}_PW", 0L),
                reportDamage = getLong("AM_${i}_RDAM", 0L),
                reportDead = getLong("AM_${i}_RDEAD", 0L),
                reportWounded = getLong("AM_${i}_RWND", 0L),
                reportIsVictory = getBoolean("AM_${i}_RVIC", false),
                hasReport = getBoolean("AM_${i}_HR", false),
                reportRounds = getInt("AM_${i}_RROUNDS", 0),
                reportEnemyPowerStr = getString("AM_${i}_REPWR", "") ?: "",
                reportEnemyName = getString("AM_${i}_RENAME", "") ?: "",
                reportMyTotalPowerStr = getString("AM_${i}_RMYPWR", "") ?: "",
                reportAtkAtk = getFloat("AM_${i}_RATKATK", 0.0f).toDouble(),
                reportAtkDef = getFloat("AM_${i}_RATKDEF", 0.0f).toDouble(),
                reportAtkHp = getFloat("AM_${i}_RATKHP", 0.0f).toDouble(),
                reportDefAtk = getFloat("AM_${i}_RDEFATK", 0.0f).toDouble(),
                reportDefDef = getFloat("AM_${i}_RDEFDEF", 0.0f).toDouble(),
                reportDefHp = getFloat("AM_${i}_RDEFHP", 0.0f).toDouble(),
                reportAtkTroopsJson = getString("AM_${i}_RATKJSON", "") ?: "",
                reportDefTroopsJson = getString("AM_${i}_RDEFJSON", "") ?: "",
                reportMyAtkBuff = getFloat("AM_${i}_RMYATKB", 0.0f).toDouble(),
                reportMyDefBuff = getFloat("AM_${i}_RMYDEFB", 0.0f).toDouble(),
                reportMyHpBuff = getFloat("AM_${i}_RMYHPB", 0.0f).toDouble(),
                reportEnemyAtkBuff = getFloat("AM_${i}_RENATKB", 0.0f).toDouble(),
                reportEnemyDefBuff = getFloat("AM_${i}_RENDEFB", 0.0f).toDouble(),
                reportEnemyHpBuff = getFloat("AM_${i}_RENHPB", 0.0f).toDouble(),
                reportMyPowerLost = getLong("AM_${i}_RMYPL", 0L),
                reportEnemyPowerLost = getLong("AM_${i}_RENPL", 0L)
            ))
        }

        simulateOfflineSurpriseAttacks(currentMillis)

        processActiveMarches(context)

        if (isHealing && currentMillis >= healingEndTime) {
            isHealing = false
            playerTroops.forEach { 
                it.count += it.healing
                it.healing = 0L 
            }
            pendingOfflineMessages.add(PendingMessage(LanguageManager.tr("دار الشفاء", "Hospital"), LanguageManager.tr("تم تعافي الجنود بنجاح وعادوا لصفوف الجيش!", "Troops healed successfully and returned to the army!"), R.drawable.ic_settings_gear))
        }

        myHeroes.forEachIndexed { i, h ->
            h.isUnlocked = getBoolean("H_${i}_U", h.isUnlocked); h.level = getInt("H_${i}_L", h.level)
            h.shardsOwned = getInt("H_${i}_S", h.shardsOwned); h.isEquipped = getBoolean("H_${i}_EQ", false)
            h.isUpgrading = getBoolean("H_${i}_UPG", false); h.totalUpgradeTime = getLong("H_${i}_UTOT", 0L)
            
            val loadedUpg = getLong("H_${i}_UEND", 0L)
            h.upgradeEndTime = if (timeShiftOffset != 0L && loadedUpg > 0L) loadedUpg + timeShiftOffset else loadedUpg
            
            if (h.isUpgrading && currentMillis >= h.upgradeEndTime) { h.isUpgrading = false; h.level++; pendingOfflineMessages.add(PendingMessage(LanguageManager.tr("ترقية بطل", "Hero Upgrade"), LanguageManager.tr("تمت ترقية البطل ${h.name} للمستوى ${h.level}!", "Hero ${h.name} upgraded to level ${h.level}!"), h.iconResId)) }
        }
        
        arsenal.forEachIndexed { i, w ->
            w.isOwned = getBoolean("W_${i}_O", false); w.isEquipped = getBoolean("W_${i}_EQ", false)
            w.level = getInt("W_${i}_L", 1); w.isUpgrading = getBoolean("W_${i}_UPG", false)
            w.totalUpgradeTime = getLong("W_${i}_UTOT", 0L)
            
            val loadedUpg = getLong("W_${i}_UEND", 0L)
            w.upgradeEndTime = if (timeShiftOffset != 0L && loadedUpg > 0L) loadedUpg + timeShiftOffset else loadedUpg
            
            if (w.isUpgrading && currentMillis >= w.upgradeEndTime) { w.isUpgrading = false; w.level++; pendingOfflineMessages.add(PendingMessage(LanguageManager.tr("ترقية سلاح", "Weapon Upgrade"), LanguageManager.tr("تمت ترقية السلاح ${w.name} للمستوى ${w.level}!", "Weapon ${w.name} upgraded to level ${w.level}!"), w.iconResId)) }
        }

        myPlots.forEach { 
            it.level = getInt("L_${it.idCode}", 1); it.isUpgrading = getBoolean("U_${it.idCode}", false)
            it.isTraining = getBoolean("TR_${it.idCode}", false)
            it.trainingAmount = getInt("TA_${it.idCode}", 0)
            it.isReady = getBoolean("IR_${it.idCode}", false)
            
            val loadedUpg = getLong("UT_${it.idCode}", 0L)
            val loadedTrn = getLong("TT_${it.idCode}", 0L)
            it.upgradeEndTime = if (timeShiftOffset != 0L && loadedUpg > 0L) loadedUpg + timeShiftOffset else loadedUpg
            it.trainingEndTime = if (timeShiftOffset != 0L && loadedTrn > 0L) loadedTrn + timeShiftOffset else loadedTrn
            
            it.collectTimer = getLong("CT_${it.idCode}", 0L)
            
            if (it.isUpgrading && currentMillis >= it.upgradeEndTime) { it.isUpgrading = false; it.level++; playerExp += it.getExpReward(); pendingOfflineMessages.add(PendingMessage(LanguageManager.tr("أعمال البناء", "Construction"), LanguageManager.tr("تم تطوير ${it.name} بنجاح!", "${it.name} upgraded successfully!"), R.drawable.ic_settings_gear)) }
            
            if (it.isTraining && currentMillis >= it.trainingEndTime) { 
                it.isTraining = false
                val trainedTier = getInt("TRAIN_TIER_${it.idCode}", 1)
                
                if (it.idCode == "BARRACKS_1") {
                    playerTroops.find { troop -> troop.type == TroopType.INFANTRY && troop.tier == trainedTier }?.let { tr -> tr.count += it.trainingAmount }
                } else if (it.idCode == "BARRACKS_2") {
                    playerTroops.find { troop -> troop.type == TroopType.CAVALRY && troop.tier == trainedTier }?.let { tr -> tr.count += it.trainingAmount }
                }
                pendingOfflineMessages.add(PendingMessage(LanguageManager.tr("معسكر التدريب", "Training Camp"), LanguageManager.tr("تم تدريب ${it.trainingAmount} قوات بنجاح!", "${it.trainingAmount} troops trained successfully!"), R.drawable.ic_settings_gear)) 
            }
            if (!it.isUpgrading && !it.isTraining && it.resourceType != ResourceType.NONE && !it.isReady) {
                it.collectTimer += trueOfflineTime
                val targetTime = if(isVipActive()) 45000L else 60000L
                if (it.collectTimer >= targetTime) { 
                    it.isReady = true
                    it.collectTimer = targetTime 
                }
            }
        }
        
        val lastLoginDate = sdf.format(java.util.Date(lastLogin))
        val correctedCurrentMillis = lastLogin + trueOfflineTime
        val todayDate = sdf.format(java.util.Date(correctedCurrentMillis))
        
        if (isFirstLaunch || lastLoginDate != todayDate) {
            dailyQuestsList.forEach { 
                it.currentAmount = 0
                it.isCollected = false 
            }
            addQuestProgress(QuestType.DAILY_LOGIN, 1)
            
            scheduleSurpriseAttacks(currentMillis, context)
        } else {
            if (surpriseAttackScheduleStr.isNotEmpty()) {
                val scheduledTimes = surpriseAttackScheduleStr.split(",").mapNotNull { it.toLongOrNull() }
                val executedTimes = surpriseAttacksExecutedStr.split(",").mapNotNull { it.toLongOrNull() }
                val activeEnemies = battlefieldNodes.filter { it.type == NodeType.ENEMY_CASTLE && !it.isDefeated }
                val attackerName = activeEnemies.maxByOrNull { it.currentPower }?.playerName ?: LanguageManager.tr("عدو مجهول", "Unknown Enemy")

                scheduledTimes.forEachIndexed { index, attackTime ->
                    if (currentMillis < attackTime && !executedTimes.contains(attackTime)) {
                        val delay = attackTime - currentMillis
                        LocalNotificationManager.scheduleEvent(context, 8001 + index, "surprise_attack", attackerName, delayMillis = delay)
                    }
                }
            }
        }
        
        refreshTranslations()
        
        while (checkPlayerLevelUp(true)) { }
    }

    fun refreshTranslations() {
        if (playerName == "أنت" || playerName == "You") {
            playerName = LanguageManager.tr("أنت", "You")
        }

        myHeroes.forEach { h ->
            when (h.id) {
                1 -> h.name = LanguageManager.tr("صقر البيداء", "Desert Falcon")
                2 -> h.name = LanguageManager.tr("ضرغام الليل", "Night Lion")
                3 -> h.name = LanguageManager.tr("غضب الجبال", "Mountain Wrath")
                4 -> h.name = LanguageManager.tr("رعد الصحراء", "Desert Thunder")
                5 -> h.name = LanguageManager.tr("سيف العاصفة", "Storm Sword")
                6 -> h.name = LanguageManager.tr("كاسر الأمواج", "Wave Breaker")
                7 -> h.name = LanguageManager.tr("أميرة الحرب", "War Princess")
                8 -> h.name = LanguageManager.tr("ساحرة المجد", "Glory Witch")
            }
        }

        arsenal.forEach { w ->
            when (w.id) {
                1 -> w.name = LanguageManager.tr("سيف اللهب الملعون", "Cursed Flame Sword")
                2 -> w.name = LanguageManager.tr("فأس الجليد", "Ice Axe")
                3 -> w.name = LanguageManager.tr("درع الجبابرة", "Titan Shield")
                4 -> w.name = LanguageManager.tr("رمح التنين الأسطوري", "Legendary Dragon Spear")
            }
        }

        dailyQuestsList.forEach { q ->
            when (q.id) {
                0 -> q.title = LanguageManager.tr("تسجيل الدخول اليومي", "Daily Login")
                1 -> q.title = LanguageManager.tr("حصاد المزارع والمنجم", "Harvest Farms & Mines")
                2 -> q.title = LanguageManager.tr("تدريب 500 جندي", "Train 500 Troops")
                3 -> q.title = LanguageManager.tr("تطوير مبنيين", "Upgrade 2 Buildings")
                4 -> q.title = LanguageManager.tr("دعم الخزينة (شاهد 5 إعلانات)", "Treasury Support (Watch 5 Ads)")
            }
        }

        weeklyQuestsList.forEach { q ->
            when (q.id) {
                101 -> q.title = LanguageManager.tr("المهمة الأسطورية: تدريب 25K جندي", "Legendary Quest: Train 25K Troops")
                102 -> q.title = LanguageManager.tr("المهمة الأسطورية: تدريب 50K جندي", "Legendary Quest: Train 50K Troops")
                103 -> q.title = LanguageManager.tr("النهضة المعمارية: تطوير 15 مبنى", "Architectural Renaissance: Upgrade 15 Buildings")
                104 -> q.title = LanguageManager.tr("الإمبراطورية الغنية: اجمع 100 مرة", "Rich Empire: Gather 100 Times")
                105 -> q.title = LanguageManager.tr("الداعم الملكي: شاهد 30 إعلاناً", "Royal Supporter: Watch 30 Ads")
                106 -> q.title = LanguageManager.tr("قادة الإمبراطورية: ترقية بطل 5 مرات", "Empire Leaders: Upgrade Hero 5 Times")
                107 -> q.title = LanguageManager.tr("ترسانة الرعب: ترقية سلاح 3 مرات", "Arsenal of Terror: Upgrade Weapon 3 Times")
            }
        }

        myPlots.forEach { p ->
            when (p.idCode) {
                "CASTLE" -> p.name = LanguageManager.tr("القلعة المركزية", "Central Castle")
                "FARM_1" -> p.name = LanguageManager.tr("مزرعة القمح", "Wheat Farm")
                "MINE_1" -> p.name = LanguageManager.tr("منجم الحديد", "Iron Mine")
                "GOLD_1" -> p.name = LanguageManager.tr("منجم الذهب", "Gold Mine")
                "BARRACKS_1" -> p.name = LanguageManager.tr("ثكنة المشاة", "Infantry Barracks")
                "BARRACKS_2" -> p.name = LanguageManager.tr("ثكنة الفرسان", "Cavalry Barracks")
                "HOSPITAL" -> p.name = LanguageManager.tr("دار الشفاء", "Hospital")
            }
        }
        
        battlefieldNodes.forEach { n ->
            if (n.playerName == "قلعة مجهولة" || n.playerName == "Unknown Castle") {
                n.playerName = LanguageManager.tr("قلعة مجهولة", "Unknown Castle")
            }
        }
    }

    private fun formatResourceNumber(num: Long): String = when { 
        num >= 1_000_000_000 -> String.format(Locale.US, "%.1fB", num / 1_000_000_000.0)
        num >= 1_000_000 -> String.format(Locale.US, "%.1fM", num / 1_000_000.0)
        num >= 1_000 -> String.format(Locale.US, "%.1fK", num / 1_000.0)
        else -> num.toString() 
    }
}
