package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.InputFilter
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONObject
import java.util.Locale
import java.util.UUID
import java.util.concurrent.Executors

/**
 * Private, debug-only royal alliance chamber. Uses real callable responses from the isolated
 * loopback emulator, never OfflineStrategyClient, GameState, or production Firebase accounts.
 * Two opt-in slots enable testing cooperation on one device without transferring save data.
 */
class SharedAllianceActivity : AppCompatActivity() {
    private val worker = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private lateinit var screen: LinearLayout
    private lateinit var body: LinearLayout
    private var gateway: EmulatorStrategyGateway? = null // worker-only
    private var slot = "A"
    private var busy = false
    private var pending = false
    private var status = ""
    private var data: JSONObject? = null
    private var profile: StrategySnapshot? = null
    private var directory: JSONObject? = null
    private var detail: JSONObject? = null
    private var prefix = ""
    private var cursor: String? = null
    private val previousPages = mutableListOf<String?>()
    private var tab = 0
    private class AcceptedRefreshError(cause: Throwable) : java.io.IOException("ACCEPTED_REFRESH_FAILED", cause)
    private data class ViewData(val dashboard: JSONObject, val snapshot: StrategySnapshot, val directory: JSONObject?, val detail: JSONObject?)
    private val timerLabels = mutableListOf<Triple<TextView, Long, String>>()
    private val tick = object : Runnable {
        override fun run() {
            if (!live) return
            for ((label, deadline, caption) in timerLabels) {
                label.text = caption + timeLeft(deadline)
            }
            main.postDelayed(this, 1000L)
        }
    }
    private val live get() = !isFinishing && !isDestroyed
    private fun t(ar: String, en: String) = LanguageManager.tr(ar, en)
    private fun dp(n: Int) = (n * resources.displayMetrics.density + .5f).toInt()
    override fun attachBaseContext(newBase: Context) = super.attachBaseContext(LanguageManager.localizedContext(newBase))
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Release has neither this source nor its manifest entry. Normal debug builds also stop here.
        if (!BuildConfig.BTT_OFFLINE_PREVIEW) { finish(); return }
        LanguageManager.init(this)
        slot = if (savedInstanceState?.getString("slot") == "B") "B" else "A"
        tab = savedInstanceState?.getInt("tab")?.coerceIn(0, 5) ?: 0
        screen = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            id = R.id.sceneViewport
            background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(0xff382315.toInt(), 0xff14100c.toInt()))
            setPadding(dp(10), dp(8), dp(10), dp(6))
        }
        setContentView(screen)
        EdgeToEdgeImmersive.apply(this)
        refresh()
    }
    override fun onSaveInstanceState(outState: Bundle) { outState.putString("slot", slot); outState.putInt("tab", tab); super.onSaveInstanceState(outState) }
    override fun onResume() { super.onResume(); main.removeCallbacks(tick); main.post(tick) }
    override fun onPause() { main.removeCallbacks(tick); super.onPause() }
    override fun onWindowFocusChanged(hasFocus: Boolean) { super.onWindowFocusChanged(hasFocus); if (hasFocus) EdgeToEdgeImmersive.apply(this) }
    override fun onDestroy() {
        main.removeCallbacksAndMessages(null)
        worker.execute { gateway?.close(); gateway = null }
        worker.shutdown()
        super.onDestroy()
    }
    private fun connection(): EmulatorStrategyGateway {
        val existing = gateway ?: EmulatorStrategyGateway(DemoSessionJournal(applicationContext, "shared_alliance_" + slot)).also { gateway = it }
        existing.openProfile()
        return existing
    }
    private fun capture(g: EmulatorStrategyGateway, query: String, after: String?, tag: String?, listing: Boolean): ViewData {
        val snap = g.sync()
        val dash = g.allianceDashboard()
        return ViewData(dash, snap, if (listing) g.allianceDirectory(query, after) else null, tag?.let { g.alliance(it) })
    }
    private fun accept(v: ViewData) {
        data = v.dashboard; profile = v.snapshot
        directory = v.directory; detail = v.detail
        pending = false
    }
    private fun failure(e: Throwable): String {
        val reason = e.message.orEmpty()
        return when {
            e is AcceptedRefreshError -> t("قُبل الطلب في السيرفر، لكن لم يصل تحديث اللوحة. حدّث الحالة ولا تكرر الطلب.", "Request accepted, but the updated board could not be loaded. Refresh; do not submit again.")
            reason == "EMULATOR_OPERATION_PENDING" -> t("توجد عملية لم يُحسم ردها. أعد إرسال الطلب نفسه.", "An operation is unresolved. Retry the same request.")
            e is StrategyApiError && e.status == "ABORTED" -> t("تغيرت الحالة في السيرفر. حدّث البيانات ثم أكد قرارًا جديدًا.", "Server state changed. Refresh and confirm a new decision.")
            reason == "ALLIANCE_FULL" -> t("اكتمل عدد أعضاء التحالف.", "Alliance membership is full.")
            reason == "ALLIANCE_ALREADY_MEMBER" -> t("أنت عضو في تحالف بالفعل.", "Already an alliance member.")
            reason == "ALLIANCE_PROJECT_OVERFUND" || reason == "ALLIANCE_PROJECT_STAGE_CHANGED" -> t("تغير تمويل المرحلة. حدّث اللوحة.", "Project funding changed. Refresh the board.")
            reason == "ALLIANCE_TAG_RESERVED" -> t("هذا الرمز محجوز. اختر رمزًا آخر.", "This tag is reserved. Choose another.")
            reason == "INSUFFICIENT_RESOURCES" || reason == "ALLIANCE_PROJECT_INSUFFICIENT_RESOURCES" -> t("الرصيد غير كافٍ.", "Insufficient resources.")
            reason == "QUEUE_BUSY" -> t("طابور العمل مشغول.", "Work queue is busy.")
            reason == "CASTLE_LEVEL_REQUIRED" -> t("يلزم رفع مستوى القلعة.", "Castle level requirement not met.")
            reason == "RESEARCH_REQUIREMENTS" -> t("شروط البحث غير مكتملة.", "Research requirements not met.")
            reason.startsWith("BUILDING_REQUIREMENT:") -> t("يلزم تطوير ", "Upgrade required: ") + buildingName(reason.split(":").getOrElse(1){""}) + " " + reason.split(":").getOrElse(2){""}
            reason == "ALLIANCE_HELP_JOB_UNAVAILABLE" -> t("العمل لم يعد متاحًا للمساعدة.", "This work is no longer eligible for help.")
            reason == "ALLIANCE_HELP_LIMIT" -> t("بلغ العمل حد المساعدات.", "Help limit reached.")
            reason == "ALLIANCE_FORBIDDEN" -> t("لا تملك الصلاحية لهذه العملية.", "You lack permission for this action.")
            e is StrategyApiError -> t("رفض السيرفر العملية. تحقق من الشروط وحدّث اللوحة.", "Server rejected the action. Check requirements and refresh.")
            else -> t("تعذر الاتصال بالمحاكي المحلي أو قراءة الرد. تحقق من الاتصال ثم أعد المحاولة.", "Could not reach the local emulator or read its response. Check the connection and retry.")
        }
    }
    private fun <T> run(loading: String, call: (EmulatorStrategyGateway) -> T, done: (T) -> Unit) {
        if (busy || !live) return
        busy = true; status = loading; render()
        worker.execute {
            try {
                val g = connection()
                val result = call(g)
                val unresolved = g.hasPending()
                main.post {
                    if (live) {
                        busy = false; pending = unresolved; status = ""
                        try { done(result) } catch (e: Exception) { uiError(e) }
                    }
                }
            } catch (e: Exception) {
                val unresolved = runCatching { gateway?.hasPending() == true }.getOrDefault(false)
                main.post {
                    if (live) {
                        busy = false; pending = unresolved; status = failure(e)
                        // Never allow modifying from a potentially stale view after any failed request.
                        data = null; profile = null; detail = null; directory = null; render()
                    }
                }
            }
        }
    }
    private fun refresh(tag: String? = null) {
        val q = prefix; val a = cursor; val listing = tab == 1
        run(t("جارٍ تحديث مجلس التحالف…", "Refreshing alliance chamber…"), { g ->
            if (g.hasPending()) throw java.io.IOException("EMULATOR_OPERATION_PENDING")
            capture(g, q, a, tag, listing)
        }) { accept(it); render() }
    }
    private fun retry() {
        val q = prefix; val a = cursor; val listing = tab == 1
        run(t("جارٍ حسم الطلب السابق…", "Resolving the prior request…"), { g ->
            val hadPending = g.hasPending()
            if (hadPending) g.retryPending()
            try { capture(g, q, a, null, listing) } catch (e: Exception) { if (hadPending) throw AcceptedRefreshError(e) else throw e }
        }) { accept(it); status = t("حُسم الطلب وتحدثت الحالة.", "Request resolved; state refreshed."); render() }
    }
    private fun swap() {
        if (busy || pending) return
        val next = if (slot == "A") "B" else "A"
        confirm(t("الحساب التجريبي $next", "Demo profile $next"), t("حساب مستقل في المحاكي؛ لا ينقل تقدم المدينة المحلية.", "Independent emulator account; no local city progress is transferred.")) {
            busy = true; status = t("جارٍ تبديل الحساب…", "Switching profile…"); render()
            worker.execute {
                gateway?.close(); gateway = null
                main.post {
                    if (live) {
                        slot = next; tab = 0; prefix = ""; cursor = null; previousPages.clear(); data = null
                        profile = null; detail = null; directory = null; pending = false; busy = false; refresh()
                    }
                }
            }
        }
    }
    private fun mutation(label: String, tag: String? = null, action: (EmulatorStrategyGateway) -> Unit) {
        val q = prefix; val a = cursor; val listing = tab == 1
        run(t("جارٍ تنفيذ الطلب…", "Submitting request…"), { g ->
            if (g.hasPending()) throw java.io.IOException("EMULATOR_OPERATION_PENDING")
            action(g)
            try { capture(g, q, a, tag, listing) } catch (e: Exception) { throw AcceptedRefreshError(e) }
        }) {
            accept(it); status = label
            if (data?.isNull("membership") == false && tab == 1) { tab = 0; detail = null }
            render()
        }
    }
    private fun command(type: String, tag: String, revision: Long, target: String? = null, mode: String? = null) {
        val title = commandName(type)
        val payload = JSONObject().put("type", type).put("tag", tag).put("revision", revision)
            .put("target", target ?: JSONObject.NULL).put("mode", mode ?: JSONObject.NULL)
        confirm(title, "$tag • $title" + (target?.let { "\n" + memberName(it) } ?: "") +
            (mode?.let { "\n" + modeName(it) } ?: "")) {
            mutation(t("تم تأكيد العملية.", "Operation confirmed."), if (tab == 1) tag else null) { g ->
                g.allianceAction(UUID.randomUUID().toString(), payload)
            }
        }
    }
    private fun bg(active: Boolean = false) = GradientDrawable(
        GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(if (active) 0xff76522c.toInt() else 0xff49321f.toInt(), 0xff241810.toInt())
    ).apply { cornerRadius = dp(5).toFloat(); setStroke(dp(1), if (active) 0xffffd479.toInt() else 0xff946d43.toInt()) }
    private fun label(s: String, size: Float = 14f, bold: Boolean = false): TextView = TextView(this).apply {
        text = s; textSize = size; setTextColor(if (bold) 0xffffdf9b.toInt() else 0xfff1e2cb.toInt())
        if (bold) setTypeface(Typeface.DEFAULT, Typeface.BOLD)
        setPadding(dp(4), dp(4), dp(4), dp(4)); gravity = Gravity.CENTER
        setTextIsSelectable(false)
    }
    private fun row(parent: LinearLayout): LinearLayout = LinearLayout(this).also {
        it.orientation = LinearLayout.HORIZONTAL; it.gravity = Gravity.CENTER_VERTICAL
        parent.addView(it, LinearLayout.LayoutParams(-1, -2))
    }
    private fun button(parent: LinearLayout, title: String, enabled: Boolean = true, selected: Boolean = false, click: () -> Unit) {
        val v = label(title, 13f, true).apply {
            minHeight = dp(48); background = bg(selected); isEnabled = enabled && !busy
            alpha = if (isEnabled) 1f else .55f
            isFocusable = isEnabled; isClickable = isEnabled
            setOnClickListener { if (isEnabled && !busy && live) try { click() } catch (e: Exception) { uiError(e) } }
        }
        val horizontal = parent.orientation == LinearLayout.HORIZONTAL
        parent.addView(v, LinearLayout.LayoutParams(if (horizontal) 0 else -1, -2, if (horizontal) 1f else 0f).apply { setMargins(dp(2), dp(3), dp(2), dp(3)) })
    }
    private fun line(parent: LinearLayout, s: String, bold: Boolean = false) { parent.addView(label(s, 14f, bold), LinearLayout.LayoutParams(-1, -2)) }
    private fun card(parent: LinearLayout, name: String, art: Int, subtitle: String = "", deadline: Long? = null): LinearLayout {
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; background = bg(); setPadding(dp(8), dp(7), dp(8), dp(7)) }
        parent.addView(box, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(6); bottomMargin = dp(4) })
        val header = row(box)
        header.addView(ImageView(this).apply { setImageResource(art); scaleType = ImageView.ScaleType.FIT_CENTER }, LinearLayout.LayoutParams(dp(62), dp(62)))
        val title = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }; header.addView(title, LinearLayout.LayoutParams(0, -2, 1f))
        title.addView(label(name, 17f, true))
        if (deadline != null) {
            val caption = if (subtitle.isEmpty()) "" else subtitle + " • "
            val timer = label(caption + timeLeft(deadline), 12f)
            title.addView(timer); timerLabels.add(Triple(timer, deadline, caption))
        } else if (subtitle.isNotEmpty()) title.addView(label(subtitle, 12f))
        return box
    }
    private fun meter(parent: LinearLayout, value: Long, total: Long) {
        parent.addView(ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 1000; progress = if (total > 0) (1000.0 * value / total).toInt().coerceIn(0, 1000) else 0
            progressDrawable = getDrawable(R.drawable.gold_progress_bar)
            contentDescription = "$value / $total"
        }, LinearLayout.LayoutParams(-1, dp(8)))
    }
    private fun confirm(title: String, message: String, yes: () -> Unit) {
        if (busy || pending || !live) return
        AlertDialog.Builder(this).setTitle(title).setMessage(message).setNegativeButton(t("إلغاء", "Cancel"), null)
            .setPositiveButton(t("تأكيد", "Confirm")) { _, _ -> if (live && !busy && !pending) yes() }.show()
    }
    private fun input(title: String, initial: String, number: Boolean = false, accept: (String) -> Unit) {
        val edit = EditText(this).apply {
            inputType = if (number) InputType.TYPE_CLASS_NUMBER else InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS
            filters = arrayOf<InputFilter>(InputFilter.LengthFilter(if (number) 6 else 8)); setSingleLine(true); setText(initial)
        }
        val dialog = AlertDialog.Builder(this).setTitle(title).setView(edit).setNegativeButton(t("إلغاء", "Cancel"), null)
            .setPositiveButton(t("متابعة", "Continue"), null).create()
        dialog.setOnShowListener { dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            val text = edit.text.toString().trim().uppercase(Locale.ROOT)
            if (!number && !Regex("(?:[A-Z][A-Z0-9]{0,7})?").matches(text)) edit.error = t("حروف إنجليزية وأرقام فقط", "English letters and digits only")
            else if (number && (text.toLongOrNull() ?: 0L) <= 0) edit.error = t("أدخل كمية موجبة", "Enter a positive quantity")
            else { dialog.dismiss(); accept(text) }
        } }
        dialog.show()
    }
    private fun objects(parent: JSONObject?, key: String): List<JSONObject> {
        val a = parent?.optJSONArray(key) ?: return emptyList()
        return (0 until a.length()).mapNotNull { a.optJSONObject(it) }
    }
    private fun memberName(id: String): String = if (id == data?.optString("selfId")) t("أنت", "You") else t("عضو", "Member") + " " + id.take(10).uppercase(Locale.ROOT)
    private fun roleName(role: String) = when (role) { "LEADER" -> t("القائد", "Leader"); "OFFICER" -> t("الضابط", "Officer"); else -> t("عضو", "Member") }
    private fun modeName(mode: String) = if (mode == "OPEN") t("انضمام مفتوح", "Open admission") else t("بطلب قبول", "Approval required")
    private fun commandName(k: String) = when (k) {
        "CREATE" -> t("إنشاء", "Create"); "JOIN" -> t("انضمام", "Join"); "REQUEST" -> t("طلب انضمام", "Request admission")
        "WITHDRAW" -> t("سحب الطلب", "Withdraw request"); "APPROVE" -> t("قبول", "Approve"); "REJECT" -> t("رفض", "Reject")
        "PROMOTE" -> t("ترقية إلى ضابط", "Promote officer"); "DEMOTE" -> t("إعادة إلى عضو", "Demote")
        "TRANSFER" -> t("نقل القيادة", "Transfer leadership"); "REMOVE" -> t("إزالة عضو", "Remove member")
        "LEAVE" -> t("مغادرة التحالف", "Leave alliance"); "CLOSE" -> t("إغلاق التحالف نهائيًا", "Permanently close alliance")
        "MODE" -> t("تعديل نمط الانضمام", "Change admission mode"); else -> k
    }
    private fun resource(k: String) = when (k) { "wheat" -> t("قمح", "Wheat"); "iron" -> t("حديد", "Iron"); else -> t("ذهب", "Gold") }
    private val resourcesList = listOf("wheat", "iron", "gold")
    private fun amounts(obj: JSONObject?): String = resourcesList.joinToString(" • ") { resource(it) + " " + (obj?.optLong(it) ?: 0L) }
    private fun buildingName(k: String) = when (k) {
        "CASTLE" -> t("القلعة", "Castle"); "FARM_1" -> t("مزرعة القمح", "Wheat farm")
        "MINE_1" -> t("منجم الحديد", "Iron mine"); "GOLD_1" -> t("منجم الذهب", "Gold mine")
        "BARRACKS_1" -> t("ثكنة المشاة", "Infantry barracks"); "BARRACKS_2" -> t("ثكنة الفرسان", "Cavalry barracks")
        "ARCHERY_RANGE" -> t("ثكنة الرماة", "Archery barracks"); "HOSPITAL" -> t("دار الشفاء", "Hospital")
        "ROYAL_CAMP" -> t("المعسكر الملكي", "Royal camp")
        "CONSTRUCTION" -> t("البناء", "Construction"); "ECONOMY" -> t("الاقتصاد", "Economy"); "TRAINING" -> t("التدريب", "Training")
        "AGRICULTURE" -> t("الزراعة", "Agriculture"); "METALLURGY" -> t("علم المعادن", "Metallurgy"); "TREASURY" -> t("الخزينة", "Treasury")
        "ENGINEERING" -> t("الهندسة", "Engineering"); "MEDICINE" -> t("الطب", "Medicine"); "LOGISTICS" -> t("الإمداد", "Logistics"); "SCHOLARSHIP" -> t("العلوم", "Scholarship")
        "QANAT" -> t("القناة", "Qanat"); "GRANARY" -> t("مخازن الحبوب", "Granary"); "FOUNDRY" -> t("المسبك", "Foundry"); "CARAVANSERAI" -> t("خان القوافل", "Caravanserai")
        "MINT" -> t("دار السك", "Mint"); "LIBRARY" -> t("المكتبة", "Library"); "BIMARISTAN" -> t("البيمارستان", "Bimaristan")
        "ROYAL_RESERVOIR" -> t("الخزان الملكي", "Royal reservoir"); "GRAND_BAZAAR" -> t("السوق الكبير", "Grand bazaar"); "OBSERVATORY" -> t("المرصد", "Observatory")
        else -> t("عمل ملكي", "Royal work")
    }
    private fun buildingArt(k: String) = when(k) { "CASTLE" -> R.drawable.btt_art_castle; "FARM_1" -> R.drawable.btt_art_wheat_farm; "MINE_1" -> R.drawable.btt_art_iron_mine; "GOLD_1" -> R.drawable.btt_art_gold_mine; "BARRACKS_1" -> R.drawable.btt_art_infantry; "BARRACKS_2" -> R.drawable.btt_art_cavalry; "ARCHERY_RANGE" -> R.drawable.btt_art_archery; else -> R.drawable.btt_art_hospital }
    private fun uiError(e: Exception) {
        android.util.Log.e("BTTSharedAlliance", "Shared preview UI", e)
        data = null; profile = null; detail = null; directory = null
        status = t("تعذر عرض البيانات. حدّث اللوحة دون إعادة العملية.", "Could not display data. Refresh the board without repeating the action.")
        render()
    }
    private fun render() {
        if (!live || !::screen.isInitialized) return
        try { renderContent() } catch (e: Exception) {
            // Known contract failures should not crash the preview or erase a saved request.
            android.util.Log.e("BTTSharedAlliance", "Render shared preview", e)
            data = null; profile = null; detail = null; directory = null
            timerLabels.clear(); screen.removeAllViews()
            line(screen, t("تعذر عرض البيانات.", "Unable to display data."), true)
            button(screen, if (pending) t("إعادة الطلب المحفوظ", "Retry saved request") else t("تحديث", "Refresh")) { if (pending) retry() else refresh() }
            button(screen, t("رجوع", "Back")) { finish() }
        }
    }
    private fun renderContent() {
        timerLabels.clear()
        screen.removeAllViews()
        val head = row(screen)
        button(head, t("رجوع", "Back"), !busy) { finish() }
        head.addView(label(t("مجلس التحالف", "Alliance chamber"), 18f, true), LinearLayout.LayoutParams(0, -2, 2f))
        button(head, t("تحديث", "Refresh"), !busy && !pending) { refresh(detail?.optJSONObject("alliance")?.optString("tag")) }
        val controls = row(screen)
        controls.addView(label(t("محاكي محلي • الحساب $slot", "Local emulator • Profile $slot"), 12f), LinearLayout.LayoutParams(0, -2, 2f))
        button(controls, t("تبديل الحساب", "Switch profile"), !pending) { swap() }
        if (status.isNotEmpty()) line(screen, status, true)
        if (busy) { screen.addView(ProgressBar(this), LinearLayout.LayoutParams(dp(28), dp(28)).apply { gravity = Gravity.CENTER }); return }
        if (pending) { button(screen, t("إعادة الطلب المحفوظ", "Retry saved request")) { retry() }; return }
        if (data == null) { line(screen, t("الاتصال عبر محاكي Firebase المحلي فقط. لا تُرسل بيانات حساب اللعبة.", "Connects only to the local Firebase emulator; no actual game account data is sent.")); return }
        val titles = listOf(t("العضوية", "Membership"), t("الدليل", "Directory"), t("المشاريع", "Projects"), t("المساعدة", "Help"), t("الأعمال", "City works"), t("السجل", "History"))
        for (start in listOf(0, 3)) {
            val tabs = row(screen)
            for (i in start..start+2) button(tabs, titles[i], selected = tab == i) {
                tab = i; detail = null
                if (i == 1) { cursor = null; previousPages.clear(); refresh() } else render()
            }
        }
        val scroll = ScrollView(this).apply { isFillViewport = true; clipToPadding = false }
        body = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(0, 0, 0, dp(16)) }
        screen.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f)); scroll.addView(body, ViewGroup.LayoutParams(-1, -2))
        when (tab) { 0 -> membership(); 1 -> directory(); 2 -> projects(); 3 -> help(); 4 -> works(); 5 -> history() }
    }
    private fun membership() {
        val guild = data?.optJSONObject("alliance")
        if (guild == null) {
            val c = card(body, t("انضم إلى تحالف", "Join an alliance"), R.drawable.btt_art_alliance)
            button(c, t("البحث في الدليل", "Browse directory")) { tab = 1; cursor = null; previousPages.clear(); refresh() }
            button(c, t("إنشاء تحالف جديد", "Create alliance")) {
                input(t("رمز التحالف: 3–8 حروف وأرقام", "Alliance tag: 3–8 letters and digits"), "") { tag ->
                    if (!Regex("[A-Z][A-Z0-9]{2,7}").matches(tag)) { status = t("الرمز غير صالح.", "Invalid tag."); render() }
                    else AlertDialog.Builder(this).setTitle(t("طريقة الانضمام", "Admission method"))
                        .setItems(arrayOf(modeName("OPEN"), modeName("APPROVAL"))) { _, which -> command("CREATE", tag, 0L, mode = if (which == 0) "OPEN" else "APPROVAL") }.show()
                }
            }
            return
        }
        val tag = guild.getString("tag"); val revision = guild.getLong("revision"); val role = guild.optString("role")
        val c = card(body, tag, R.drawable.btt_art_alliance, roleName(role) + " • " + modeName(guild.optString("mode")))
        line(c, t("الأعضاء", "Members") + ": " + guild.optInt("memberCount") + "/" + guild.optInt("memberLimit"))
        meter(c, guild.optLong("memberCount"), guild.optLong("memberLimit"))
        if (role == "LEADER") {
            button(c, t("تغيير طريقة الانضمام", "Change admission mode")) { command("MODE", tag, revision, mode = if (guild.optString("mode") == "OPEN") "APPROVAL" else "OPEN") }
            button(c, t("إغلاق التحالف", "Close alliance"), guild.optInt("memberCount") == 1) { command("CLOSE", tag, revision) }
        } else button(c, t("مغادرة التحالف", "Leave alliance")) { command("LEAVE", tag, revision) }
        for (m in objects(guild, "members")) {
            val id = m.getString("id"); val mr = m.getString("role")
            val member = card(body, memberName(id), R.drawable.btt_art_shield, roleName(mr))
            if (role == "LEADER" && id != data?.optString("selfId")) {
                val r = row(member)
                if (mr == "MEMBER") button(r, commandName("PROMOTE")) { command("PROMOTE", tag, revision, id) }
                else if (mr == "OFFICER") button(r, commandName("DEMOTE")) { command("DEMOTE", tag, revision, id) }
                button(r, commandName("REMOVE")) { command("REMOVE", tag, revision, id) }
                button(member, commandName("TRANSFER")) { command("TRANSFER", tag, revision, id) }
            }
        }
        if (role == "LEADER" || role == "OFFICER") {
            line(body, t("طلبات الانضمام", "Admission requests"), true)
            val requests = objects(guild, "requests")
            if (requests.isEmpty()) line(body, t("لا توجد طلبات.", "No requests."))
            for (r in requests) {
                val id = r.getString("id"); val applicant = card(body, memberName(id), R.drawable.btt_art_mail)
                val actions = row(applicant)
                button(actions, commandName("APPROVE"), guild.optInt("memberCount") < guild.optInt("memberLimit")) { command("APPROVE", tag, revision, id) }
                button(actions, commandName("REJECT")) { command("REJECT", tag, revision, id) }
            }
        }
    }
    private fun directory() {
        button(body, t("بحث بالرمز: ", "Search tag: ") + prefix.ifEmpty { t("الكل", "All") }) {
            input(t("بادئة الرمز، أو اتركها فارغة", "Tag prefix, or leave empty"), prefix) {
                prefix = it; cursor = null; previousPages.clear(); detail = null; refresh()
            }
        }
        val selected = detail?.optJSONObject("alliance")
        if (selected != null) {
            val tag = selected.getString("tag"); val revision = selected.getLong("revision")
            val c = card(body, tag, R.drawable.btt_art_alliance, modeName(selected.optString("mode")))
            line(c, t("الأعضاء", "Members") + ": " + selected.optInt("memberCount") + "/" + selected.optInt("memberLimit"))
            if (!selected.optBoolean("closed")) {
                if (selected.optBoolean("requested")) button(c, commandName("WITHDRAW")) { command("WITHDRAW", tag, revision) }
                else if (data?.isNull("membership") == true) {
                    val type = if (selected.optString("mode") == "OPEN") "JOIN" else "REQUEST"
                    button(c, commandName(type), selected.optInt("memberCount") < selected.optInt("memberLimit")) { command(type, tag, revision) }
                }
            } else line(c, t("التحالف مغلق.", "Alliance closed."))
            button(c, t("إغلاق التفاصيل", "Close details")) { detail = null; render() }
        } else if (detail != null) line(body, t("لم يعد التحالف موجودًا.", "Alliance not found."))
        val entries = objects(directory, "entries")
        if (entries.isEmpty()) line(body, t("لا توجد نتائج في هذه الصفحة.", "No results on this page."))
        for (entry in entries) {
            val tag = entry.getString("tag")
            val c = card(body, tag, R.drawable.btt_art_alliance, modeName(entry.optString("mode")) + " • " + entry.optInt("memberCount") + "/" + entry.optInt("memberLimit"))
            button(c, t("عرض التحالف", "Inspect alliance")) { refresh(tag) }
        }
        val pages = row(body)
        button(pages, t("السابق", "Previous"), previousPages.isNotEmpty()) {
            cursor = previousPages.removeAt(previousPages.lastIndex); detail = null; refresh()
        }
        val next = directory?.optString("nextCursor")?.takeIf { directory?.isNull("nextCursor") == false && it.isNotEmpty() }
        button(pages, t("التالي", "Next"), next != null) { previousPages.add(cursor); cursor = next; detail = null; refresh() }
    }
    private fun projects() {
        val dash = data ?: return
        val coop = dash.optJSONObject("cooperation")
        if (coop == null) { line(body, t("انضم إلى تحالف لتمويل المشاريع.", "Join an alliance to fund projects.")); return }
        val summary = card(body, t("مستوى التحالف", "Alliance level") + " " + coop.optInt("level") + "/10", R.drawable.btt_art_project)
        line(summary, t("رصيدك", "Your balance") + ": " + amounts(dash.optJSONObject("balance")))
        line(summary, t("مساهمتك", "Your contribution") + ": " + amounts(coop.optJSONObject("personalTotal")))
        line(summary, t("إجمالي مساهمة التحالف", "Alliance contribution") + ": " + amounts(coop.optJSONObject("allianceTotal")))
        for (p in objects(coop, "projects")) {
            val id = p.getString("id")
            val name = when (id) { "GRANARY" -> t("مخازن الحبوب", "Granary"); "CARAVANSERAI" -> t("خان القوافل", "Caravanserai"); else -> t("المكتبة", "Library") }
            val c = card(body, name, when (id) { "GRANARY" -> R.drawable.btt_art_granary; "CARAVANSERAI" -> R.drawable.btt_art_caravan; else -> R.drawable.btt_art_academy },
                t("مراحل مكتملة", "Stages completed") + ": " + p.optInt("completed") + "/3 • " + t("المملكة", "Realm") + " " + p.optInt("realmRequired"))
            if (p.isNull("stage")) { line(c, t("اكتمل المشروع.", "Project completed."), true); continue }
            if (!p.optBoolean("unlocked")) line(c, t("مغلق حتى تحقق شرط المملكة والمشروع السابق.", "Locked until realm and prior project requirements are met."))
            for (key in resourcesList) {
                val funded = p.getJSONObject("funded").optLong(key); val total = p.getJSONObject("cost").optLong(key)
                line(c, resource(key) + ": $funded / $total"); meter(c, funded, total)
                val max = minOf(p.getJSONObject("remaining").optLong(key), dash.getJSONObject("balance").optLong(key), coop.optLong("maxDonation"))
                button(c, t("مساهمة ", "Contribute ") + resource(key), max > 0L && p.optBoolean("unlocked")) {
                    input(t("الكمية (الحد $max)", "Quantity (max $max)"), "", true) { value ->
                        val count = value.toLongOrNull() ?: 0L
                        if (count !in 1..max) { status = t("الكمية تتجاوز الحد.", "Quantity exceeds limit."); render() }
                        else confirm(name, t("مساهمة نهائية غير مستردة", "Final non-refundable contribution") + "\n" + resource(key) + " $count") {
                            val payload = JSONObject().put("tag", coop.getString("tag")).put("project", id).put("stage", p.getInt("stage"))
                                .put("resource", key).put("amount", count).put("expectedRevision", dash.getLong("playerRevision"))
                            mutation(t("تم اعتماد المساهمة.", "Contribution accepted.")) { it.donateAllianceProject(UUID.randomUUID().toString(), payload) }
                        }
                    }
                }
            }
        }
    }
    private fun help() {
        val dash = data ?: return
        if (dash.isNull("membership")) { line(body, t("انضم إلى تحالف لتبادل المساعدة.", "Join an alliance to exchange help.")); return }
        line(body, t("أعمالي المؤهلة", "My eligible works"), true)
        val own = objects(dash, "ownJobs")
        if (own.isEmpty()) button(body, t("فتح أعمال المدينة", "Open city works")) { tab = 4; render() }
        for (j in own) {
            val c = card(body, buildingName(j.optString("target")), R.drawable.btt_art_operations, deadline = j.optLong("endsAtMs"))
            button(c, if (j.optBoolean("canRequest")) t("طلب مساعدة", "Request help") else t("تم تقديم الطلب", "Request already filed"), j.optBoolean("canRequest")) {
                val replacement = objects(dash, "requests").any { it.optString("ownerId") == dash.optString("selfId") && it.optString("jobId") != j.optString("id") }
                val explanation = if (replacement) "\n" + t("طلب جديد يستبدل طلبك السابق، ولا يمكن فتح طلب العمل السابق مرة أخرى.", "A new request replaces your prior request; you cannot reopen that prior job.") else ""
                confirm(t("طلب المساعدة", "Request help"), buildingName(j.optString("target")) + explanation) {
                    mutation(t("تم تسجيل الطلب.", "Request recorded.")) { it.requestAllianceHelp(j.getString("id")) }
                }
            }
        }
        line(body, t("طلبات الأعضاء", "Member requests"), true)
        val requests = objects(dash, "requests")
        if (requests.isEmpty()) line(body, t("لا توجد طلبات مساعدة نشطة.", "No active help requests."))
        for (j in requests) {
            val c = card(body, memberName(j.getString("ownerId")), R.drawable.btt_art_operations, buildingName(j.optString("target")), deadline = j.optLong("deadline"))
            line(c, t("المساعدات", "Helps") + ": " + j.optInt("helpCount") + "/" + j.optInt("helpLimit"))
            meter(c, j.optLong("usedMs"), j.optLong("budgetMs"))
            button(c, t("تقديم مساعدة", "Give help"), j.optBoolean("canHelp")) {
                confirm(t("تقديم مساعدة", "Give help"), memberName(j.getString("ownerId"))) {
                    mutation(t("تمت المساعدة.", "Help processed.")) { it.giveAllianceHelp(j.getString("ownerId"), j.getString("jobId")) }
                }
            }
        }
    }
    private fun timeLeft(deadline: Long): String {
        val ms = profile?.remainingMs(deadline) ?: 0L; val seconds = (ms + 999L) / 1000L
        return String.format(Locale.US, "%d:%02d:%02d", seconds/3600, seconds/60%60, seconds%60)
    }
    private fun works() {
        val snap = profile ?: return
        val c = card(body, t("أعمال المدينة التجريبية", "Demo city works"), R.drawable.btt_art_castle, t("رصيد السيرفر عند آخر تحديث", "Server balance at last refresh"))
        line(c, amounts(snap.state.optJSONObject("resources")))
        val collection = row(c)
        for (k in resourcesList) button(collection, t("جمع ", "Collect ") + resource(k)) { quote(JSONObject().put("type", "COLLECT_RESOURCE").put("resource", k), resource(k)) }
        val jobs = objects(snap.state, "jobs")
        if (jobs.isNotEmpty()) line(c, t("أعد التحديث لتسوية المؤقتات لدى السيرفر.", "Refresh to settle timers on the server."))
        for (j in jobs) {
            val b = card(body, buildingName(j.optString("target")), R.drawable.btt_art_operations, deadline = j.optLong("endsAtMs"))
            button(b, t("لوحة المساعدة", "Help board")) { tab = 3; render() }
        }
        val buildings = snap.state.getJSONObject("buildings")
        for (id in listOf("CASTLE","FARM_1","MINE_1","GOLD_1","BARRACKS_1","BARRACKS_2","ARCHERY_RANGE","HOSPITAL")) {
            val b = card(body, buildingName(id), buildingArt(id), t("المستوى", "Level") + " " + buildings.optInt(id))
            button(b, t("معاينة الترقية", "Preview upgrade"), jobs.none { it.optString("kind") in setOf("BUILD","HAZM") }) {
                quote(JSONObject().put("type", "UPGRADE_BUILDING").put("building", id), buildingName(id))
            }
        }
        val research = snap.state.optJSONObject("research")
        for (id in listOf("CONSTRUCTION","ECONOMY","TRAINING")) {
            val b = card(body, when(id) { "CONSTRUCTION" -> t("أبحاث البناء", "Construction research"); "ECONOMY" -> t("أبحاث الاقتصاد", "Economy research"); else -> t("أبحاث التدريب", "Training research") }, R.drawable.btt_art_academy,
                t("المستوى", "Level") + " " + (research?.optInt(id) ?: 0))
            button(b, t("معاينة البحث", "Preview research"), jobs.none { it.optString("kind") in setOf("RESEARCH","ACADEMY") }) {
                quote(JSONObject().put("type", "RESEARCH").put("branch", id), t("بحث", "Research"))
            }
        }
    }
    private fun quote(action: JSONObject, title: String) {
        run(t("جارٍ حساب الشروط والتكلفة…", "Calculating requirements and cost…"), { it.preview(action) }) { q ->
            render()
            val cost = q.getJSONObject("balanceDelta")
            val job = q.optJSONObject("job")
            val time = if (job != null) "\n" + t("المدة بالثواني", "Duration in seconds") + ": " + ((job.getLong("endsAtMs") - job.getLong("startsAtMs")) / 1000L) else ""
            confirm(title, amounts(cost) + time) { mutation(t("تم اعتماد العمل.", "Work accepted.")) { it.execute(action) } }
        }
    }
    private fun history() {
        val logs = objects(data, "history")
        if (logs.isEmpty()) line(body, t("لا توجد عمليات ظاهرة في السجل.", "No visible governance entries."))
        for (log in logs) {
            val c = card(body, commandName(log.optString("type")), R.drawable.btt_art_governance, "#" + log.optLong("revision"))
            line(c, memberName(log.optString("actor")) + if (!log.isNull("target")) " → " + memberName(log.optString("target")) else "")
            if (!log.isNull("mode")) line(c, modeName(log.optString("mode")))
        }
    }
}
