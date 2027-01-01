extends Control
const EXIT_DIAGNOSTICS=preload("res://scripts/diagnostics/local_exit_diagnostics.gd")
## Fast, lightweight production entry. The idle sign-in form never loads meshes.
## After a real sign-in/restore starts, read-only local art loads concurrently
## with authentication. No world is instantiated before an authoritative receipt.
const Session=preload("res://scripts/net/village_session.gd")
const SPLASH=preload("res://scripts/strategy/legacy_splash.gd")
static var _splash_shown_this_process:=false
var legacy_splash:Control
var login_scenery:TextureRect
const ROYAL=preload("res://scripts/strategy/royal_window.gd")
const FONT=preload("res://assets/ui/LOTV-UI.ttf")
const WORLD="res://scenes/strategy/live_village.tscn"
# Future approved opening cinematic. Optional while its asset is absent;
# once supplied it precedes all sign-in/restore and world prewarming.
const INTRO_SCENE="res://scenes/strategy/onboarding_cinematic.tscn"
const INTRO_MARKER="user://lotv_onboarding_seen_v1"
var entry_intro:Control
var session:VillageSession
var body:VBoxContainer
var page:PanelContainer
var status:Label
var email_field:LineEdit
var password_field:LineEdit
var progress:ProgressBar
var action_buttons:Array[Button]=[]
var language:="ar"
var state:="restore"
var awaiting_world:=false
var handoff:=false
var initial_snapshot:Dictionary={}
var busy:=false
var pending_email:=""
var first_frame_ready:=false
var load_deadline_msec:=0
var warm_in_flight:=false
var keep_warm:=false
var loaded_world:PackedScene
# Local-only diagnostic timestamps; not user/server data.
var warm_started_msec:=0
var warm_ready_msec:=0
var receipt_msec:=0

func _ready() -> void:
	if _try_entry_intro():return
	_start_auth()

func _intro_candidate()->Control:
	if not ResourceLoader.exists(INTRO_SCENE,"PackedScene"):return null
	var packed:=load(INTRO_SCENE) as PackedScene
	if packed==null:return null
	var instance:=packed.instantiate()
	if instance is Control:return instance
	if instance!=null:instance.free()
	return null

func _entry_intro_seen()->bool:
	return FileAccess.file_exists(INTRO_MARKER) and FileAccess.get_file_as_string(INTRO_MARKER)=="1"

func _remember_intro_seen()->void:
	# Local presentation flag only; no name, account, payment or server data.
	var file:=FileAccess.open(INTRO_MARKER,FileAccess.WRITE)
	if file!=null:file.store_string("1")

func _try_entry_intro()->bool:
	if _entry_intro_seen():return false
	var candidate:=_intro_candidate()
	if candidate==null:return false
	# The approved future scene owns its animation and visible skip control.
	# Never gate authentication on a scene without explicit completion/skip.
	if not candidate.has_signal("completed") or not candidate.has_signal("skip_requested"):
		candidate.free()
		return false
	entry_intro=candidate
	entry_intro.connect("completed",_finish_intro,CONNECT_ONE_SHOT)
	entry_intro.connect("skip_requested",_finish_intro,CONNECT_ONE_SHOT)
	add_child(entry_intro)
	entry_intro.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	return true

func _finish_intro()->void:
	if not is_instance_valid(entry_intro):return
	var intro:=entry_intro
	entry_intro=null
	_remember_intro_seen()
	remove_child(intro)
	intro.queue_free()
	call_deferred("_start_auth")

func _start_auth()->void:
	_build()
	if session==null:
		session=Session.new()
	session.status_changed.connect(_status_changed)
	session.failure.connect(_failure)
	session.account_ready.connect(_account_ready)
	session.strategy_ready.connect(_strategy_ready)
	session.signed_out.connect(_signed_out)
	add_child(session)
	_show_restore()
	if not _splash_shown_this_process:
		_splash_shown_this_process=true
		legacy_splash=SPLASH.new()
		add_child(legacy_splash)
		legacy_splash.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	# Let the branded screen paint before accessing Android Keystore or network.
	await get_tree().process_frame
	first_frame_ready=true
	session.restore(true)

func _dismiss_splash()->void:
	if is_instance_valid(legacy_splash):
		legacy_splash.release_textures()
		remove_child(legacy_splash)
		legacy_splash.queue_free()
		legacy_splash=null

func _t(ar:String,en:String)->String:
	return ar if language=="ar" else en

func _build()->void:
	var scenery:=TextureRect.new()
	login_scenery=scenery
	scenery.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
	scenery.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_COVERED
	scenery.mouse_filter=Control.MOUSE_FILTER_IGNORE
	add_child(scenery)
	scenery.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var bg:=ColorRect.new()
	bg.color=Color(.075,.046,.025)
	add_child(bg)
	bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	bg.mouse_filter=Control.MOUSE_FILTER_IGNORE
	var glow:=ShaderMaterial.new()
	var sh:=Shader.new()
	sh.code="""shader_type canvas_item;
void fragment() {
	vec2 p=UV-vec2(.5,.35);
	float falloff=1.0-smoothstep(.08,.72,length(p));
	float grain=fract(sin(dot(floor(UV*vec2(540.,960.)),vec2(12.9898,78.233)))*43758.5453);
	COLOR=vec4(mix(vec3(.055,.032,.019),vec3(.19,.103,.043),falloff)+grain*.010,mix(.88,.53,falloff));
}"""
	glow.shader=sh
	bg.material=glow
	var scroll:=ScrollContainer.new()
	add_child(scroll)
	scroll.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	scroll.offset_left=16
	scroll.offset_right=-16
	scroll.offset_top=20
	scroll.offset_bottom=-20
	scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED
	var center:=CenterContainer.new()
	center.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	center.size_flags_vertical=Control.SIZE_EXPAND_FILL
	scroll.add_child(center)
	page=PanelContainer.new()
	center.add_child(page)
	page.custom_minimum_size.x=minf(610.0,maxf(280.0,get_viewport_rect().size.x-42.0))
	var theme:=Theme.new()
	theme.default_font=FONT
	theme.default_font_size=24
	var panel:=StyleBoxFlat.new()
	panel.bg_color=Color(.12,.071,.037,.98)
	panel.border_color=Color(.67,.43,.18)
	panel.set_border_width_all(2)
	panel.set_corner_radius_all(16)
	panel.content_margin_left=26
	panel.content_margin_right=26
	panel.content_margin_top=24
	panel.content_margin_bottom=24
	theme.set_stylebox("panel","PanelContainer",panel)
	var normal:=panel.duplicate() as StyleBoxFlat
	normal.bg_color=Color(.29,.16,.072)
	normal.content_margin_top=12
	normal.content_margin_bottom=12
	for key in ["normal","hover","pressed","focus","disabled"]:
		theme.set_stylebox(key,"Button",normal)
	var field:=panel.duplicate() as StyleBoxFlat
	field.bg_color=Color(.072,.045,.026)
	field.content_margin_left=14
	field.content_margin_right=14
	theme.set_stylebox("normal","LineEdit",field)
	theme.set_stylebox("focus","LineEdit",field)
	theme.set_color("font_color","Label",Color(1,.87,.64))
	theme.set_color("font_color","Button",Color(1,.9,.72))
	theme.set_color("font_color","LineEdit",Color(1,.92,.78))
	theme.set_color("font_placeholder_color","LineEdit",Color(.70,.57,.42))
	page.theme=theme
	page.add_theme_stylebox_override("panel",ROYAL.panel_style(26))
	body=VBoxContainer.new()
	body.add_theme_constant_override("separation",15)
	page.add_child(body)

func _clear()->void:
	for child in body.get_children():
		body.remove_child(child)
		child.queue_free()
	action_buttons.clear()
	status=null
	progress=null
	var seal:=TextureRect.new()
	seal.texture=load("res://assets/ui/lotv-auth-seal.png")
	seal.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
	seal.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	seal.custom_minimum_size.y=190 if state=="login" else 104
	body.add_child(seal)
	var mark:=Label.new()
	mark.text="✦ ─── ✦ ─── ✦"
	mark.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	mark.add_theme_color_override("font_color",Color(.77,.49,.20))
	body.add_child(mark)
	var title:=Label.new()
	title.text=_t("رايات الممالك: حرب القلاع","Kingdom Banners: Castle War")
	title.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	title.add_theme_font_size_override("font_size",38)
	var title_frame:=PanelContainer.new()
	title_frame.add_theme_stylebox_override("panel",ROYAL.heading_style(12))
	body.add_child(title_frame)
	title_frame.add_child(title)
	var subtitle:=Label.new()
	subtitle.text=_t("تسجيل الدخول إلى عالمك","Sign in to your world") if state=="login" else _t("مرحبًا بك في الوادي","Welcome to the valley")
	subtitle.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	subtitle.add_theme_font_size_override("font_size",19)
	body.add_child(subtitle)
	var lang:=_button("English" if language=="ar" else "العربية",_toggle_language,false)
	lang.custom_minimum_size.y=42
	lang.disabled=state=="loading" or busy

func _toggle_language()->void:
	if state=="login" and is_instance_valid(email_field):
		pending_email=email_field.text
	language="en" if language=="ar" else "ar"
	match state:
		"login":_show_login()
		"verify":_show_verify()
		"error":_show_retry()
		"restore":_show_restore()

func _button(label:String,action:Callable,lock:bool=true)->Button:
	var b:=Button.new()
	b.text=label
	b.custom_minimum_size.y=66
	ROYAL.apply_button_skin(b,9)
	b.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	b.pressed.connect(action)
	body.add_child(b)
	if lock:
		action_buttons.append(b)
	return b

func _message(text:String)->void:
	if is_instance_valid(status):
		status.text=text

func _status_label()->void:
	status=Label.new()
	status.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	status.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	status.custom_minimum_size.y=46
	body.add_child(status)

func _set_busy(value:bool)->void:
	busy=value
	for b in action_buttons:
		if is_instance_valid(b):
			b.disabled=value

func _show_restore()->void:
	state="restore"
	_clear()
	_status_label()
	_message(_t("جاري التحقق من جلستك المحفوظة…","Restoring your saved session…"))
	_button(_t("استخدام حساب آخر","Use another account"),func():session.sign_out(),false)

func _show_login()->void:
	_dismiss_splash()
	_release_warm_world()
	# Login-only artwork; saved sessions never load it.
	if is_instance_valid(login_scenery) and login_scenery.texture==null:
		login_scenery.texture=ResourceLoader.load("res://assets/ui/showroom/reference-hall-distant.jpg","Texture2D",ResourceLoader.CACHE_MODE_IGNORE) as Texture2D
	state="login"
	_clear()
	body.add_child(ROYAL.label(_t("حسابك","Your account"),26,ROYAL.GOLD))
	email_field=LineEdit.new()
	email_field.layout_direction=Control.LAYOUT_DIRECTION_LTR
	email_field.placeholder_text=_t("البريد الإلكتروني","Email address")
	email_field.accessibility_name=email_field.placeholder_text
	email_field.virtual_keyboard_type=LineEdit.KEYBOARD_TYPE_EMAIL_ADDRESS
	email_field.text=pending_email
	email_field.custom_minimum_size.y=70
	body.add_child(email_field)
	password_field=LineEdit.new()
	password_field.layout_direction=Control.LAYOUT_DIRECTION_LTR
	password_field.placeholder_text=_t("كلمة المرور","Password")
	password_field.accessibility_name=password_field.placeholder_text
	password_field.secret=true
	password_field.virtual_keyboard_type=LineEdit.KEYBOARD_TYPE_PASSWORD
	password_field.custom_minimum_size.y=70
	body.add_child(password_field)
	password_field.text_submitted.connect(func(_value:String):
		if not busy:_password_action(false))
	var sign_in:=_button(_t("تسجيل الدخول","Sign in"),func():_password_action(false))
	ROYAL.select_button(sign_in,true,9)
	body.add_child(ROYAL.label(_t("أو","or"),18,ROYAL.MUTED))
	var google:=_button(_t("المتابعة باستخدام Google","Continue with Google"),func():
		_set_busy(true)
		_message(_t("اختر حسابك في Google…","Choose your Google account…"))
		session.sign_in_google(true))
	google.add_theme_color_override("font_color",Color(.27,.22,.15))
	var white:=StyleBoxFlat.new()
	white.bg_color=Color(.96,.94,.88)
	white.set_corner_radius_all(9)
	for style in ["normal","hover","pressed","focus"]:
		google.add_theme_stylebox_override(style,white)
	_button(_t("إنشاء حساب","Create account"),func():_password_action(true))
	_button(_t("نسيت كلمة المرور؟","Reset password"),func():
		pending_email=email_field.text.strip_edges()
		if pending_email.is_empty():
			_message(_t("أدخل البريد الإلكتروني أولًا.","Enter your email first."))
			return
		_set_busy(true)
		session.reset_password(pending_email))
	body.add_child(ROYAL.label(_t("يمكنك تعديل اسمك وصورتك الرمزية من ملفك الشخصي بعد الدخول.","You can edit your name and portrait in your profile after signing in."),18,ROYAL.MUTED))
	_status_label()
	_set_busy(false)

func _password_action(create:bool)->void:
	pending_email=email_field.text.strip_edges()
	var password:=password_field.text
	if pending_email.is_empty() or password.is_empty():
		_message(_t("أدخل البريد وكلمة المرور.","Enter your email and password."))
		return
	password_field.text=""
	_set_busy(true)
	_message(_t("جاري تسجيل الدخول…","Signing in…"))
	session.sign_in(pending_email,password,create,true)

func _show_verify()->void:
	_dismiss_splash()
	_release_warm_world()
	state="verify"
	_clear()
	_status_label()
	_message(_t("تحقق من بريدك ثم تابع.","Verify your email, then continue."))
	_button(_t("تحققت من بريدي","I verified my email"),func():
		_set_busy(true)
		_warm_world()
		session.verify_email())
	_button(_t("إعادة إرسال التحقق","Resend verification"),func():
		_set_busy(true)
		session.resend_verification())
	_button(_t("خروج","Sign out"),func():session.sign_out(),false)
	_set_busy(false)

func _show_retry()->void:
	_dismiss_splash()
	state="error"
	_clear()
	_status_label()
	_button(_t("إعادة المحاولة","Retry"),func():
		if not initial_snapshot.is_empty():
			_load_world(initial_snapshot)
		elif session.verified:
			_set_busy(true)
			_warm_world()
			session.strategy_request({"action":"enter","autoName":true})
		else:
			_show_restore()
			session.restore(true))
	_button(_t("استخدام حساب آخر","Use another account"),func():session.sign_out(),false)
	_set_busy(false)

func _status_changed(code:String)->void:
	match code:
		"LOGIN_REQUIRED":_show_login()
		"RESTORING_SESSION":_message(_t("جاري استعادة الجلسة…","Restoring your session…"))
		"PREPARING_LOCAL_WORLD":_warm_world()
		"AUTHENTICATING":
			_message(_t("جاري التحقق…","Authenticating…"))
			_warm_world()
		"ALLOCATING_STRATEGY":
			_message(_t("جاري استعادة أرضك…","Restoring your village…"))
			_warm_world()
		"GOOGLE_SELECT_ACCOUNT":_message(_t("اختر حساب Google.","Choose your Google account."))
		"VERIFICATION_SENT":
			_set_busy(false)
			_message(_t("أُرسلت رسالة التحقق.","Verification email sent."))
		"PASSWORD_RESET_SENT":
			_set_busy(false)
			_message(_t("أُرسل رابط استعادة كلمة المرور.","Password reset email sent."))
		"SESSION_NOT_PERSISTED":
			_message(_t("تعذر حفظ الجلسة على الجهاز.","Could not save the session on this device."))

func _account_ready(_email:String,verified:bool)->void:
	_set_busy(false)
	if not verified:
		_show_verify()
		return
	state="restore"
	_clear()
	_status_label()
	_message(_t("جاري استعادة أرضك…","Restoring your village…"))
	_button(_t("خروج","Sign out"),func():session.sign_out(),false)
	_warm_world()
	session.strategy_request({"action":"enter","autoName":true})

func _strategy_ready(data:Dictionary)->void:
	_set_busy(false)
	if data.get("needsName",false)==true:
		_failure("STRATEGY_SERVER_UPDATE_REQUIRED")
		return
	if int(data.get("schemaVersion",0))!=2 or not data.get("plots") is Array or data.plots.size()!=100:
		_failure("BAD_STRATEGY_RESPONSE")
		return
	_load_world(data)

func _load_world(data:Dictionary)->void:
	_dismiss_splash()
	initial_snapshot=data.duplicate(true)
	receipt_msec=Time.get_ticks_msec()
	state="loading"
	_clear()
	_status_label()
	_message(_t("جاري تجهيز الوادي…","Preparing the valley…"))
	progress=ProgressBar.new()
	progress.custom_minimum_size.y=20
	progress.max_value=100
	progress.show_percentage=false
	body.add_child(progress)
	_button(_t("خروج","Sign out"),func():session.sign_out(),false)
	load_deadline_msec=Time.get_ticks_msec()+60000
	if _warm_world():
		awaiting_world=true
	else:
		_failure("WORLD_LOAD_FAILED")

func _warm_world()->bool:
	# Release the legacy 2D picture references before loading large 3D art.
	_dismiss_splash()
	if is_instance_valid(login_scenery):login_scenery.texture=null
	# ResourceLoader may not cancel an in-flight load. Drain it once, but
	# only keep its reference while an account action really needs it.
	keep_warm=true
	if loaded_world!=null or warm_in_flight:
		return true
	EXIT_DIAGNOSTICS.stage(self,"world_resource_load")
	var err:=ResourceLoader.load_threaded_request(WORLD,"PackedScene",not OS.has_feature("android"))
	var load_status:=ResourceLoader.load_threaded_get_status(WORLD)
	warm_in_flight=err==OK or load_status==ResourceLoader.THREAD_LOAD_LOADED or load_status==ResourceLoader.THREAD_LOAD_IN_PROGRESS
	if warm_in_flight:
		warm_started_msec=Time.get_ticks_msec()
		warm_ready_msec=0
	return warm_in_flight

func _release_warm_world()->void:
	keep_warm=false
	loaded_world=null
	# Do not cancel a Godot threaded load by destroying its scene. Let the
	# orphaned read finish and drop its returned resource, if it was started.

func _process(_delta:float)->void:
	if warm_in_flight:
		var amount:Array=[]
		var result:=ResourceLoader.load_threaded_get_status(WORLD,amount)
		if awaiting_world and is_instance_valid(progress) and not amount.is_empty():
			progress.value=float(amount[0])*100.0
		if result==ResourceLoader.THREAD_LOAD_LOADED:
			var packed:=ResourceLoader.load_threaded_get(WORLD) as PackedScene
			warm_in_flight=false
			if keep_warm:
				loaded_world=packed
				warm_ready_msec=Time.get_ticks_msec()
		elif result==ResourceLoader.THREAD_LOAD_FAILED or result==ResourceLoader.THREAD_LOAD_INVALID_RESOURCE:
			warm_in_flight=false
	if not awaiting_world or handoff:
		return
	if loaded_world!=null:
		awaiting_world=false
		handoff=true
		if is_instance_valid(progress):
			progress.value=100
		_message(_t("القرية جاهزة…","Entering the valley…"))
		call_deferred("_enter_world")
	elif not warm_in_flight or Time.get_ticks_msec()>load_deadline_msec:
		awaiting_world=false
		_failure("WORLD_LOAD_FAILED")

func _enter_world()->void:
	await get_tree().process_frame
	if not handoff or session==null or not session.verified or initial_snapshot.is_empty():
		return
	var packed:=loaded_world
	if packed==null:
		handoff=false
		_failure("WORLD_LOAD_FAILED")
		return
	EXIT_DIAGNOSTICS.stage(self,"world_instantiate")
	var world:=packed.instantiate()
	# PackedScene can instantiate a node even when an exported GDScript failed
	# to parse. Never remove the visible boot UI or session in that case.
	if world==null or world.get_script()==null or not world.has_method("_strategy_ready") or not world.has_method("_setup_live_controls"):
		if world!=null:
			world.free()
		handoff=false
		_failure("WORLD_LOAD_FAILED")
		return
	session.status_changed.disconnect(_status_changed)
	session.failure.disconnect(_failure)
	session.account_ready.disconnect(_account_ready)
	session.strategy_ready.disconnect(_strategy_ready)
	session.signed_out.disconnect(_signed_out)
	remove_child(session)
	world.add_child(session)
	world.session=session
	world.boot_snapshot=initial_snapshot
	world.language=language
	EXIT_DIAGNOSTICS.stage(self,"world_attach")
	get_tree().root.add_child(world)
	get_tree().current_scene=world
	EXIT_DIAGNOSTICS.stage(self,"village_ready")
	queue_free()

func _signed_out()->void:
	awaiting_world=false
	handoff=false
	initial_snapshot={}
	pending_email=""
	_show_login()

func _failure(code:String)->void:
	_set_busy(false)
	var message:String
	match code:
		"INVALID_LOGIN_CREDENTIALS","INVALID_PASSWORD","EMAIL_NOT_FOUND":message=_t("البريد أو كلمة المرور غير صحيحين.","Incorrect email or password.")
		"EMAIL_EXISTS","GOOGLE_ACCOUNT_CONFLICT","ACCOUNT_EXISTS_WITH_DIFFERENT_CREDENTIAL","FEDERATED_USER_ID_ALREADY_LINKED":message=_t("هذا البريد مرتبط بحساب قائم. سجل بالطريقة الأصلية حتى لا تنشئ ملكية أخرى.","This email belongs to an existing account. Use its original sign-in method.")
		"GOOGLE_CANCELED":message=_t("أُلغي تسجيل Google.","Google sign-in canceled.")
		"GOOGLE_NO_ACCOUNT":message=_t("أضف حساب Google إلى هاتفك أو استخدم البريد.","Add a Google account to your phone or use email.")
		"GOOGLE_UNAVAILABLE","GOOGLE_SIGN_IN_FAILED","GOOGLE_BAD_CREDENTIAL","GOOGLE_TIMEOUT","INVALID_IDP_RESPONSE","OPERATION_NOT_ALLOWED":message=_t("تعذر تسجيل Google. يمكنك المحاولة مجددًا أو استخدام البريد.","Google sign-in unavailable. Retry or use email.")
		"SESSION_STORAGE_UNAVAILABLE":message=_t("تعذر فتح الجلسة المحفوظة مؤقتًا. أعد المحاولة دون حذف الحساب.","Saved session temporarily unavailable. Retry without clearing it.")
		"NETWORK_ERROR":message=_t("الاتصال غير متاح. أعد المحاولة؛ لن نحذف جلستك.","Network unavailable. Retry; your session is retained.")
		"BAD_REFRESH_RESPONSE","BAD_ACCOUNT_RESPONSE","BAD_SERVER_RESPONSE":message=_t("تعذر التحقق من الجلسة مؤقتًا. أعد المحاولة دون حذفها.","Could not verify the session temporarily. Retry without clearing it.")
		"STRATEGY_AUTH_DENIED":message=_t("تعذّر اعتماد جلسة الدخول. أعد المحاولة أو استخدم حسابًا آخر.","The server could not authorize this session. Retry or use another account.")
		"WORLD_LOAD_FAILED":message=_t("تعذر تحميل القرية. أعد المحاولة.","Could not load the village. Retry.")
		"STRATEGY_SERVER_UPDATE_REQUIRED":message=_t("يلزم تحديث سيرفر القرية للدخول المباشر.","The village server must be updated for automatic entry.")
		_:message=_t("تعذر إكمال العملية: ","Action failed: ")+code
	_release_warm_world()
	if state=="restore" or state=="loading" or code in ["SESSION_STORAGE_UNAVAILABLE","STRATEGY_SERVER_UPDATE_REQUIRED"] or (state=="login" and session.has_session()):
		awaiting_world=false
		handoff=false
		_show_retry()
	_message(message)

