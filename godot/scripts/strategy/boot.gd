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
var brand_logo:TextureRect
var language_button:Button
var last_failure_code:=""
const LOGIN_ART="res://assets/ui/branding/kingdom_banners_login_background.jpg"
const FALLBACK_ART="res://assets/ui/showroom/reference-hall-distant.jpg"
const BRAND_ART="res://assets/ui/branding/kingdom_banners_icon.png"
const GOLD_ACCENT=Color("#d8b77b")
const IVORY=Color("#f5efdf")
const QUIET=Color("#b9bdba")
const ROYAL=preload("res://scripts/strategy/royal_window.gd")
const FONT=preload("res://assets/ui/LOTV-UI.ttf")
const WORLD="res://scenes/strategy/live_village.tscn"
# Future approved opening cinematic. Optional while its asset is absent;
# once supplied it precedes all sign-in/restore and world prewarming.
const INTRO_SCENE="res://scenes/strategy/onboarding_cinematic.tscn"
const INTRO_MARKER="user://lotv_onboarding_seen_v2"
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

func _flat(fill:Color,border:Color,radius:int=12,margin_x:int=16,margin_y:int=12)->StyleBoxFlat:
	var skin:=StyleBoxFlat.new()
	skin.bg_color=fill
	skin.border_color=border
	skin.set_border_width_all(1)
	skin.set_corner_radius_all(radius)
	skin.content_margin_left=margin_x
	skin.content_margin_right=margin_x
	skin.content_margin_top=margin_y
	skin.content_margin_bottom=margin_y
	return skin

func _build()->void:
	# Solid graphite base remains intentional even with all 2D art released.
	var base:=ColorRect.new()
	base.color=Color("#10191b")
	base.mouse_filter=Control.MOUSE_FILTER_IGNORE
	add_child(base)
	base.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	login_scenery=TextureRect.new()
	login_scenery.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
	login_scenery.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_COVERED
	login_scenery.mouse_filter=Control.MOUSE_FILTER_IGNORE
	add_child(login_scenery)
	login_scenery.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	# Tonal vignette only; no grain, animation, viewport or 3D behind login.
	var overlay:=ColorRect.new()
	overlay.mouse_filter=Control.MOUSE_FILTER_IGNORE
	add_child(overlay)
	overlay.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var material:=ShaderMaterial.new()
	var shader:=Shader.new()
	shader.code="""shader_type canvas_item;
void fragment(){
	float edge=smoothstep(.24,.78,abs(UV.x-.5)*1.55);
	float shade=mix(.13,.54,smoothstep(.18,.98,UV.y));
	COLOR=vec4(.035,.065,.068,clamp(shade+edge*.16,.0,.76));
}"""
	material.shader=shader
	overlay.material=material
	var scroll:=ScrollContainer.new()
	add_child(scroll)
	scroll.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	scroll.offset_left=18
	scroll.offset_right=-18
	scroll.offset_top=20
	scroll.offset_bottom=-20
	scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED
	ROYAL.apply_scroll_skin(scroll)
	var layout:=VBoxContainer.new()
	layout.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	layout.size_flags_vertical=Control.SIZE_EXPAND_FILL
	layout.add_theme_constant_override("separation",0)
	scroll.add_child(layout)
	var top:=Control.new()
	top.custom_minimum_size.y=22
	top.size_flags_vertical=Control.SIZE_EXPAND_FILL
	top.size_flags_stretch_ratio=1.45
	top.mouse_filter=Control.MOUSE_FILTER_IGNORE
	layout.add_child(top)
	var row:=CenterContainer.new()
	row.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	layout.add_child(row)
	page=PanelContainer.new()
	row.add_child(page)
	var bottom:=Control.new()
	bottom.custom_minimum_size.y=12
	bottom.size_flags_vertical=Control.SIZE_EXPAND_FILL
	bottom.size_flags_stretch_ratio=.55
	bottom.mouse_filter=Control.MOUSE_FILTER_IGNORE
	layout.add_child(bottom)
	var theme:=Theme.new()
	theme.default_font=FONT
	theme.default_font_size=23
	var panel:=_flat(Color(.043,.066,.072,.91),Color(.72,.59,.36,.70),22,26,26)
	panel.shadow_color=Color(0,0,0,.45)
	panel.shadow_size=14
	panel.shadow_offset=Vector2(0,7)
	theme.set_stylebox("panel","PanelContainer",panel)
	theme.set_stylebox("normal","LineEdit",_flat(Color("#101d20"),Color("#536162"),12,17,12))
	theme.set_stylebox("focus","LineEdit",_flat(Color("#172427"),GOLD_ACCENT,12,17,12))
	theme.set_stylebox("read_only","LineEdit",_flat(Color("#111a1b"),Color("#414c4d"),12,17,12))
	theme.set_color("font_color","Label",IVORY)
	theme.set_color("font_color","Button",IVORY)
	theme.set_color("font_color","LineEdit",IVORY)
	theme.set_color("font_placeholder_color","LineEdit",Color("#929f9f"))
	page.theme=theme
	body=VBoxContainer.new()
	body.add_theme_constant_override("separation",12)
	page.add_child(body)
	resized.connect(_layout_entry)
	_layout_entry()

func _layout_entry()->void:
	if is_instance_valid(page):page.custom_minimum_size.x=minf(622.0,maxf(260.0,size.x-44.0))

func _ensure_login_art()->void:
	# If a canceled auth prewarm is still draining, don't overlap a large
	# world import with fresh 2D textures. The graphite base remains visible.
	if warm_in_flight:return
	if not is_instance_valid(login_scenery) or login_scenery.texture!=null:return
	var path:=LOGIN_ART if ResourceLoader.exists(LOGIN_ART,"Texture2D") else FALLBACK_ART
	login_scenery.texture=ResourceLoader.load(path,"Texture2D",ResourceLoader.CACHE_MODE_IGNORE) as Texture2D

func _label(text:String,fs:int,color:Color=IVORY,align:HorizontalAlignment=HORIZONTAL_ALIGNMENT_CENTER)->Label:
	var l:=Label.new()
	l.text=text
	l.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	l.horizontal_alignment=align
	l.add_theme_font_size_override("font_size",fs)
	l.add_theme_color_override("font_color",color)
	return l

func _field_label(text:String)->void:
	body.add_child(_label(text,20,QUIET,HORIZONTAL_ALIGNMENT_RIGHT if language=="ar" else HORIZONTAL_ALIGNMENT_LEFT))

func _view_heading(title:String,subtitle:String="")->void:
	body.add_child(_label(title,36,IVORY))
	if not subtitle.is_empty():body.add_child(_label(subtitle,21,QUIET))

func _divider(text:String)->void:
	var row:=HBoxContainer.new()
	row.add_theme_constant_override("separation",14)
	for i in range(2):
		var line:=HSeparator.new()
		line.size_flags_horizontal=Control.SIZE_EXPAND_FILL
		row.add_child(line)
		if i==0:row.add_child(_label(text,18,QUIET))
	body.add_child(row)

func _clear()->void:
	if is_instance_valid(brand_logo):brand_logo.texture=null
	for child in body.get_children():
		body.remove_child(child)
		child.queue_free()
	action_buttons.clear()
	status=null
	progress=null
	email_field=null
	password_field=null
	brand_logo=null
	body.layout_direction=Control.LAYOUT_DIRECTION_RTL if language=="ar" else Control.LAYOUT_DIRECTION_LTR
	var brand:=HBoxContainer.new()
	brand.add_theme_constant_override("separation",12)
	body.add_child(brand)
	if state in ["login","verify","error"]:
		brand_logo=TextureRect.new()
		if not warm_in_flight:
			brand_logo.texture=ResourceLoader.load(BRAND_ART,"Texture2D",ResourceLoader.CACHE_MODE_IGNORE) as Texture2D
		brand_logo.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
		brand_logo.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		brand_logo.custom_minimum_size=Vector2(72,72)
		brand_logo.mouse_filter=Control.MOUSE_FILTER_IGNORE
		brand.add_child(brand_logo)
	var title:=_label(_t("رايات الممالك: حرب القلاع","Kingdom Banners: Castle War"),26,GOLD_ACCENT,HORIZONTAL_ALIGNMENT_RIGHT if language=="ar" else HORIZONTAL_ALIGNMENT_LEFT)
	title.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	title.vertical_alignment=VERTICAL_ALIGNMENT_CENTER
	brand.add_child(title)
	language_button=_make_button("English" if language=="ar" else "العربية",_toggle_language,"text",false)
	language_button.size_flags_horizontal=Control.SIZE_SHRINK_CENTER
	language_button.custom_minimum_size=Vector2(96,48)
	language_button.disabled=state=="loading" or busy
	brand.add_child(language_button)
	var rule:=HSeparator.new()
	body.add_child(rule)

func _toggle_language()->void:
	if busy:return
	if state=="login" and is_instance_valid(email_field):
		pending_email=email_field.text
	language="en" if language=="ar" else "ar"
	match state:
		"login":_show_login()
		"verify":_show_verify()
		"error":_show_retry()
		"restore":_show_restore()

func _make_button(label:String,action:Callable,kind:String,lock:bool)->Button:
	var b:=Button.new()
	b.text=label
	b.accessibility_name=label
	b.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	b.custom_minimum_size.y=64
	b.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	b.add_theme_font_size_override("font_size",23 if kind!="text" else 19)
	var fill:=Color(.05,.09,.10,.88)
	var edge:=Color("#667675")
	var text:=IVORY
	if kind=="primary":
		fill=GOLD_ACCENT
		edge=Color("#e0c18b")
		text=Color("#182121")
	elif kind=="google":
		fill=Color("#faf9f4")
		edge=Color("#dfdfd7")
		text=Color("#212824")
	elif kind=="text":
		fill=Color.TRANSPARENT
		edge=Color.TRANSPARENT
		text=GOLD_ACCENT
		b.custom_minimum_size.y=44
	for key in ["normal","hover","pressed","disabled","focus"]:
		var color:=fill
		var border:=edge
		if key=="hover" and kind!="text":color=fill.lightened(.08)
		if key=="pressed" and kind!="text":color=fill.darkened(.10)
		if key=="disabled":color=Color("#263334");border=Color("#566263")
		if key=="focus":
			b.add_theme_stylebox_override(key,_flat(Color.TRANSPARENT,GOLD_ACCENT,12,0,0))
		else:b.add_theme_stylebox_override(key,_flat(color,border,12,12,10))
	b.add_theme_color_override("font_color",text)
	b.add_theme_color_override("font_hover_color",text)
	b.add_theme_color_override("font_pressed_color",text)
	b.add_theme_color_override("font_focus_color",text)
	b.add_theme_color_override("font_disabled_color",Color("#a4afac"))
	b.pressed.connect(action)
	if lock:action_buttons.append(b)
	return b

func _button(label:String,action:Callable,lock:bool=true,kind:String="secondary")->Button:
	var b:=_make_button(label,action,kind,lock)
	body.add_child(b)
	return b

func _message(text:String)->void:
	if is_instance_valid(status):
		status.text=text
		status.visible=not text.is_empty()

func _status_label()->void:
	status=_label("",20,GOLD_ACCENT)
	status.visible=false
	body.add_child(status)

func _set_busy(value:bool)->void:
	busy=value
	for b in action_buttons:
		if is_instance_valid(b):b.disabled=value
	if is_instance_valid(language_button):language_button.disabled=value or state=="loading"
	if is_instance_valid(email_field):email_field.editable=not value
	if is_instance_valid(password_field):password_field.editable=not value

func _show_restore()->void:
	state="restore"
	_clear()
	_view_heading(_t("جاري تسجيل الدخول","Signing in"))
	_status_label()
	_message(_t("جاري التحقق من جلستك المحفوظة…","Restoring your saved session…"))
	_button(_t("استخدام حساب آخر","Use another account"),func():session.sign_out(),false)

func _show_login()->void:
	_dismiss_splash()
	_release_warm_world()
	_ensure_login_art()
	state="login"
	last_failure_code=""
	_clear()
	_view_heading(_t("مرحبًا بعودتك","Welcome"),_t("سجّل دخولك إلى حسابك، أو أنشئ حسابًا جديدًا.","Sign in to your account, or create a new one."))
	_field_label(_t("البريد الإلكتروني","Email"))
	email_field=LineEdit.new()
	email_field.layout_direction=Control.LAYOUT_DIRECTION_LTR
	email_field.placeholder_text=_t("أدخل بريدك الإلكتروني","Enter your email")
	email_field.accessibility_name=_t("البريد الإلكتروني","Email address")
	email_field.virtual_keyboard_type=LineEdit.KEYBOARD_TYPE_EMAIL_ADDRESS
	email_field.text=pending_email
	email_field.clear_button_enabled=true
	email_field.custom_minimum_size.y=67
	body.add_child(email_field)
	_field_label(_t("كلمة المرور","Password"))
	password_field=LineEdit.new()
	password_field.layout_direction=Control.LAYOUT_DIRECTION_LTR
	password_field.placeholder_text=_t("أدخل كلمة المرور","Enter your password")
	password_field.accessibility_name=_t("كلمة المرور","Password")
	password_field.secret=true
	password_field.virtual_keyboard_type=LineEdit.KEYBOARD_TYPE_PASSWORD
	password_field.custom_minimum_size.y=67
	body.add_child(password_field)
	password_field.text_submitted.connect(func(_value:String):
		if not busy:_password_action(false))
	_status_label()
	_button(_t("تسجيل الدخول","Sign in"),func():_password_action(false),true,"primary")
	_divider(_t("أو","OR"))
	_button(_t("المتابعة باستخدام Google","Continue with Google"),func():
		if busy:return
		_set_busy(true)
		_message(_t("اختر حسابك في Google…","Choose your Google account…"))
		session.sign_in_google(true),true,"google")
	var links:=HBoxContainer.new()
	links.add_theme_constant_override("separation",8)
	body.add_child(links)
	var create:=_make_button(_t("إنشاء حساب","Create account"),func():_password_action(true),"text",true)
	links.add_child(create)
	var reset:=_make_button(_t("نسيت كلمة المرور؟","Forgot password?"),func():
		if busy:return
		pending_email=email_field.text.strip_edges()
		if pending_email.is_empty():
			_message(_t("أدخل بريدك الإلكتروني أولًا.","Enter your email first."))
			return
		_set_busy(true)
		session.reset_password(pending_email),"text",true)
	links.add_child(reset)
	_set_busy(false)

func _password_action(create:bool)->void:
	if busy:return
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
	_ensure_login_art()
	state="verify"
	_clear()
	_view_heading(_t("تحقق من بريدك","Verify your email"))
	_status_label()
	_message(_t("تحقق من بريدك ثم تابع.","Verify your email, then continue."))
	_button(_t("تحققت من بريدي","I verified my email"),func():
		_set_busy(true)
		_warm_world()
		session.verify_email(),true,"primary")
	_button(_t("إعادة إرسال التحقق","Resend verification"),func():
		_set_busy(true)
		session.resend_verification())
	_button(_t("خروج","Sign out"),func():session.sign_out(),false)
	_set_busy(false)

func _show_retry()->void:
	_dismiss_splash()
	_ensure_login_art()
	state="error"
	_clear()
	_view_heading(_t("لم يكتمل تسجيل الدخول","Sign-in not completed"))
	_status_label()
	_message(_failure_message(last_failure_code))
	_button(_t("إعادة المحاولة","Retry"),func():
		if not initial_snapshot.is_empty():
			_load_world(initial_snapshot)
		elif session.verified:
			_set_busy(true)
			_warm_world()
			session.strategy_request({"action":"enter"})
		else:
			_show_restore()
			session.restore(true),true,"primary")
	_button(_t("استخدام حساب آخر","Use another account"),func():session.sign_out(),false,"text")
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
	_view_heading(_t("جاري تجهيز حسابك","Preparing your account"))
	_status_label()
	_message(_t("جاري استعادة أرضك…","Restoring your village…"))
	_button(_t("خروج","Sign out"),func():session.sign_out(),false)
	_warm_world()
	session.strategy_request({"action":"enter"})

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
	_view_heading(_t("جاري تجهيز القرية","Preparing your village"))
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
	if is_instance_valid(brand_logo):brand_logo.texture=null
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
	if not warm_in_flight and not keep_warm and state in ["login","verify","error"]:
		_ensure_login_art()
		if is_instance_valid(brand_logo) and brand_logo.texture==null:
			brand_logo.texture=ResourceLoader.load(BRAND_ART,"Texture2D",ResourceLoader.CACHE_MODE_IGNORE) as Texture2D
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

func _failure_message(code:String)->String:
	var message:String
	match code:
		"INVALID_LOGIN_CREDENTIALS","INVALID_PASSWORD","EMAIL_NOT_FOUND":message=_t("البريد أو كلمة المرور غير صحيحين.","Incorrect email or password.")
		"EMAIL_EXISTS","GOOGLE_ACCOUNT_CONFLICT","ACCOUNT_EXISTS_WITH_DIFFERENT_CREDENTIAL","FEDERATED_USER_ID_ALREADY_LINKED":message=_t("هذا البريد مرتبط بحساب قائم. سجل بالطريقة الأصلية حتى لا تنشئ ملكية أخرى.","This email belongs to an existing account. Use its original sign-in method.")
		"GOOGLE_CANCELED":message=_t("أُلغي تسجيل Google.","Google sign-in canceled.")
		"GOOGLE_NO_ACCOUNT":message=_t("أضف حساب Google إلى هاتفك أو استخدم البريد.","Add a Google account to your phone or use email.")
		"GOOGLE_PROVIDER_UNAVAILABLE":message=_t("تعذر فتح تسجيل Google. حدّث خدمات Google Play ثم أعد المحاولة.","Could not open Google sign-in. Update Google Play services and retry.")
		"GOOGLE_UNAVAILABLE","GOOGLE_BRIDGE_UNAVAILABLE","GOOGLE_ACTIVITY_UNAVAILABLE","GOOGLE_BRIDGE_CALL_FAILED","GOOGLE_BRIDGE_RESPONSE_INVALID","GOOGLE_REQUEST_NOT_STARTED":message=_t("تعذر استلام نتيجة الدخول من التطبيق. أعد المحاولة دون حذف حسابك.","The app could not receive the sign-in result. Retry without clearing your account.")
		"GOOGLE_SIGN_IN_FAILED","GOOGLE_PROVIDER_CUSTOM_ERROR","GOOGLE_PROVIDER_UNKNOWN_ERROR":message=_t("تعذر اختيار حساب Google. أعد المحاولة.","Could not select a Google account. Retry.")
		"GOOGLE_INTERRUPTED","GOOGLE_TIMEOUT":message=_t("توقف اختيار حساب Google أو انتهت مهلته. أعد المحاولة.","Google account selection was interrupted or timed out. Retry.")
		"GOOGLE_BAD_CREDENTIAL","GOOGLE_CREDENTIAL_TYPE_INVALID","GOOGLE_CREDENTIAL_PARSE_FAILED","GOOGLE_NONCE_MISMATCH","GOOGLE_AUDIENCE_MISMATCH":message=_t("تعذر التحقق الآمن من بيانات Google. أعد المحاولة.","Could not securely verify Google credentials. Retry.")
		"INVALID_IDP_RESPONSE","INVALID_ID_TOKEN","GOOGLE_FIREBASE_FAILED","GOOGLE_FIREBASE_BAD_RESPONSE":message=_t("تعذر اعتماد تسجيل Google في خادم الحسابات. أعد المحاولة.","Could not complete Google sign-in with the account server. Retry.")
		"GOOGLE_CONFIG_INVALID","OPERATION_NOT_ALLOWED","API_KEY_ANDROID_APP_BLOCKED","INVALID_API_KEY":message=_t("إعداد تسجيل الدخول يحتاج مراجعة. أعد المحاولة لاحقًا.","Sign-in configuration needs review. Retry later.")
		"SESSION_STORAGE_UNAVAILABLE":message=_t("تعذر فتح الجلسة المحفوظة مؤقتًا. أعد المحاولة دون حذف الحساب.","Saved session temporarily unavailable. Retry without clearing it.")
		"NETWORK_ERROR":message=_t("الاتصال غير متاح. أعد المحاولة؛ لن نحذف جلستك.","Network unavailable. Retry; your session is retained.")
		"BAD_REFRESH_RESPONSE","BAD_ACCOUNT_RESPONSE","BAD_SERVER_RESPONSE":message=_t("تعذر التحقق من الجلسة مؤقتًا. أعد المحاولة دون حذفها.","Could not verify the session temporarily. Retry without clearing it.")
		"STRATEGY_AUTH_DENIED":message=_t("تعذّر اعتماد جلسة الدخول. أعد المحاولة أو استخدم حسابًا آخر.","The server could not authorize this session. Retry or use another account.")
		"WORLD_LOAD_FAILED":message=_t("تعذر تحميل القرية. أعد المحاولة.","Could not load the village. Retry.")
		"STRATEGY_SERVER_UPDATE_REQUIRED":message=_t("يلزم تحديث سيرفر القرية للدخول المباشر.","The village server must be updated for automatic entry.")
		"ACTION_FIELDS_INVALID","ACTION_INVALID":message=_t("تعذر الدخول مؤقتًا. أعد المحاولة؛ حسابك محفوظ.","Sign-in is temporarily unavailable. Retry; your account is retained.")
		_:message=_t("تعذر إكمال العملية. أعد المحاولة لاحقًا.","Could not complete this action. Please retry later.")
	# Only fixed, non-sensitive diagnostic categories reach the screen.
	if code in ["GOOGLE_UNAVAILABLE","GOOGLE_BRIDGE_UNAVAILABLE","GOOGLE_ACTIVITY_UNAVAILABLE","GOOGLE_BRIDGE_CALL_FAILED","GOOGLE_BRIDGE_RESPONSE_INVALID","GOOGLE_REQUEST_NOT_STARTED","GOOGLE_CONFIG_INVALID","GOOGLE_PROVIDER_UNAVAILABLE","GOOGLE_SIGN_IN_FAILED","GOOGLE_PROVIDER_CUSTOM_ERROR","GOOGLE_PROVIDER_UNKNOWN_ERROR","GOOGLE_INTERRUPTED","GOOGLE_TIMEOUT","GOOGLE_BAD_CREDENTIAL","GOOGLE_CREDENTIAL_TYPE_INVALID","GOOGLE_CREDENTIAL_PARSE_FAILED","GOOGLE_NONCE_MISMATCH","GOOGLE_AUDIENCE_MISMATCH","GOOGLE_NO_ACCOUNT","INVALID_IDP_RESPONSE","INVALID_ID_TOKEN","GOOGLE_FIREBASE_FAILED","GOOGLE_FIREBASE_BAD_RESPONSE","OPERATION_NOT_ALLOWED","API_KEY_ANDROID_APP_BLOCKED","INVALID_API_KEY"]:
		message+="\n"+code
	return message

func _failure(code:String)->void:
	_set_busy(false)
	last_failure_code=code
	_release_warm_world()
	if state=="restore" or state=="loading" or code in ["SESSION_STORAGE_UNAVAILABLE","STRATEGY_SERVER_UPDATE_REQUIRED"] or (state=="login" and session.has_session()):
		awaiting_world=false
		handoff=false
		_show_retry()
	else:
		if state in ["login","verify"]:
			_ensure_login_art()
			if not warm_in_flight and is_instance_valid(brand_logo) and brand_logo.texture==null:
				brand_logo.texture=ResourceLoader.load(BRAND_ART,"Texture2D",ResourceLoader.CACHE_MODE_IGNORE) as Texture2D
	_message(_failure_message(code))

