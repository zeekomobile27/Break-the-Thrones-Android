extends "res://scripts/strategy/village.gd"
## The production entry has no writable local gameplay state. All plots,
## upgrades, side land and farm levels are applied from verified server receipts.
const Session = preload("res://scripts/net/village_session.gd")
const PrivateCourt = preload("res://scripts/strategy/private_court.gd")
var private_court: Node3D
var private_view:=false
var private_selection:=""
var original_sky:Sky
var castle_sky:Sky
var game_environment:Environment
var session: VillageSession
var boot_snapshot:Dictionary={}
var from_boot:=false
var account_layer: CanvasLayer
var account_box: PanelContainer
var account_body: VBoxContainer
var status_label: Label
var email_field: LineEdit
var password_field: LineEdit
var name_field: LineEdit
var resource_label: Label
var farm_button: Button
var expand_button: Button
var refresh_button: Button
var snapshot: Dictionary = {}
var pending_action: Dictionary = {}
var request_busy := false
var world_ready := false
var own_seat := -1
var account_state := "login"
var language_button: Button

func _ready() -> void:
	visual_review_mode=false
	super._ready()
	_setup_live_controls()
	_setup_account()
	from_boot=session!=null and not boot_snapshot.is_empty()
	if session==null:
		session=Session.new()
		add_child(session)
	session.account_ready.connect(_account_ready)
	session.strategy_ready.connect(_strategy_ready)
	session.failure.connect(_failure)
	session.status_changed.connect(_status_changed)
	session.signed_out.connect(_signed_out)
	if from_boot:
		_strategy_ready(boot_snapshot)
		boot_snapshot={}
	else:
		session.restore()

func _setup_live_controls() -> void:
	var actions: VBoxContainer = panel.get_child(0)
	var row:=HBoxContainer.new()
	actions.add_child(row)
	expand_button=_localized_button("توسعة","Expand",func():_request_action("expand"))
	farm_button=_localized_button("مزرعة","Farm",func():_request_action("farm"))
	row.add_child(expand_button)
	row.add_child(farm_button)
	var header_controls:=title_label.get_parent()
	resource_label=Label.new()
	resource_label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	resource_label.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	header_controls.add_child(resource_label)
	var utility:=HBoxContainer.new()
	header_controls.add_child(utility)
	refresh_button=_localized_button("تحديث","Refresh",_refresh)
	utility.add_child(refresh_button)
	utility.add_child(_localized_button("قلعتي","My castle",_focus_own))
	utility.add_child(_localized_button("القرية","Village",_show_village))
	utility.add_child(_localized_button("خروج","Sign out",func():
		if session:
			session.sign_out()))
	panel.offset_top=-355
	_update_info()

func _setup_account() -> void:
	account_layer=CanvasLayer.new()
	account_layer.layer=90
	add_child(account_layer)
	var cover:=ColorRect.new()
	cover.color=Color(0.05,0.04,0.02,0.92)
	account_layer.add_child(cover)
	cover.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	cover.mouse_filter=Control.MOUSE_FILTER_STOP
	account_box=PanelContainer.new()
	cover.add_child(account_box)
	account_box.set_anchors_preset(Control.PRESET_CENTER)
	account_box.offset_left=-280
	account_box.offset_right=280
	account_box.offset_top=-270
	account_box.offset_bottom=270
	var theme:=Theme.new()
	theme.default_font=FONT
	theme.default_font_size=24
	var style:=StyleBoxFlat.new()
	style.bg_color=Color(0.14,0.085,0.046,0.98)
	style.border_color=Color(.68,.46,.20)
	style.set_border_width_all(2)
	style.set_corner_radius_all(12)
	style.content_margin_left=24
	style.content_margin_right=24
	style.content_margin_top=20
	style.content_margin_bottom=20
	theme.set_stylebox("panel","PanelContainer",style)
	theme.set_color("font_color","Label",Color(1,.9,.72))
	theme.set_color("font_color","Button",Color(1,.88,.67))
	account_box.theme=theme
	account_body=VBoxContainer.new()
	account_body.add_theme_constant_override("separation",15)
	account_box.add_child(account_body)
	_show_login()

func _clear_account() -> void:
	for c in account_body.get_children():
		c.free()
	var h:=Label.new()
	h.text=_t("سادة الوادي","Lords of the Valley")
	h.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	h.add_theme_font_size_override("font_size",34)
	account_body.add_child(h)
	language_button=_button("AR / EN",func():
		language="en" if language=="ar" else "ar"
		match account_state:
			"verify":_show_verify()
			"name":_show_name()
			_:_show_login()
		_update_info())
	account_body.add_child(language_button)

func _account_status(text: String="") -> void:
	if is_instance_valid(status_label):
		status_label.text=text

func _add_status() -> void:
	status_label=Label.new()
	status_label.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	status_label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	account_body.add_child(status_label)

func _show_login() -> void:
	account_state="login"
	account_layer.show()
	_clear_account()
	email_field=LineEdit.new()
	email_field.placeholder_text=_t("البريد الإلكتروني","Email address")
	email_field.custom_minimum_size.y=50
	account_body.add_child(email_field)
	password_field=LineEdit.new()
	password_field.placeholder_text=_t("كلمة المرور","Password")
	password_field.secret=true
	password_field.custom_minimum_size.y=50
	account_body.add_child(password_field)
	account_body.add_child(_button(_t("تسجيل الدخول","Sign in"),func():
		if session:
			_account_status(_t("جاري الاتصال…","Connecting…"))
			session.sign_in(email_field.text,password_field.text,false)))
	account_body.add_child(_button(_t("إنشاء حساب","Create account"),func():
		if session:
			_account_status(_t("جاري إنشاء الحساب…","Creating account…"))
			session.sign_in(email_field.text,password_field.text,true)))
	account_body.add_child(_button(_t("نسيت كلمة المرور","Reset password"),func():
		if session:session.reset_password(email_field.text)))
	_add_status()

func _show_verify() -> void:
	account_state="verify"
	account_layer.show()
	_clear_account()
	account_body.add_child(_button(_t("تحققت من بريدي","I verified my email"),func():session.verify_email()))
	account_body.add_child(_button(_t("إعادة إرسال التحقق","Resend verification"),func():session.resend_verification()))
	account_body.add_child(_button(_t("خروج","Sign out"),func():session.sign_out()))
	_add_status()
	_account_status(_t("افتح رسالة التحقق من البريد، ثم اضغط الزر.","Open your email verification link, then continue."))

func _show_name() -> void:
	account_state="name"
	account_layer.show()
	_clear_account()
	name_field=LineEdit.new()
	name_field.placeholder_text=_t("اسم القلعة في القرية","Village castle name")
	name_field.max_length=28
	name_field.custom_minimum_size.y=50
	account_body.add_child(name_field)
	account_body.add_child(_button(_t("استلام الأرض","Claim my land"),func():
		if not request_busy:
			request_busy=true
			session.strategy_request({"action":"enter","name":name_field.text.strip_edges()})))
	account_body.add_child(_button(_t("خروج","Sign out"),func():session.sign_out()))
	_add_status()

func _account_ready(_email: String,verified: bool) -> void:
	if not verified:
		_show_verify()
		return
	if is_instance_valid(password_field):
		password_field.text=""
	_account_status(_t("جاري تخصيص أرضك…","Allocating your land…"))
	if not request_busy:
		request_busy=true
		session.strategy_request({"action":"enter"})

func _strategy_ready(data: Dictionary) -> void:
	request_busy=false
	if data.get("needsName",false)==true:
		_show_name()
		return
	if not _valid_snapshot(data):
		_failure("BAD_STRATEGY_RESPONSE")
		return
	var was_ready:=world_ready
	snapshot=data
	own_seat=int(data.ownSeat)
	world_ready=true
	pending_action={}
	for i in LOT_COUNT:
		var item: Variant=data.plots[i]
		var tier:=0
		var farm:=0
		var expanded:=false
		var owner_name:=""
		if item is Dictionary:
			tier=int(item.homeTier)
			farm=int(item.farmTier)
			expanded=bool(item.expanded)
			owner_name=str(item.name)
		var changed:=int(lots[i].tier)!=tier or int(lots[i].get("farmTier",0))!=farm or bool(lots[i].get("expanded",false))!=expanded or str(lots[i].name)!=owner_name
		lots[i].tier=tier
		lots[i].farmTier=farm
		lots[i].expanded=expanded
		lots[i].name=owner_name
		lots[i].owned=i==own_seat
		if changed:
			_build_plot(i)
			_filter_materials(lots[i].visual)
	account_layer.hide()
	if not was_ready:
		_focus_own()
	else:
		_refresh_private()
		_update_info()

func _valid_snapshot(data: Dictionary) -> bool:
	if int(data.get("schemaVersion",0))!=2 or int(data.get("capacity",0))!=LOT_COUNT or int(data.get("npcHomes",0))!=20:
		return false
	var incoming: Variant=data.get("plots")
	if not incoming is Array or incoming.size()!=LOT_COUNT:
		return false
	var seat:=int(data.get("ownSeat",-1))
	if seat<0 or seat>=LOT_COUNT or not incoming[seat] is Dictionary:
		return false
	if int(data.get("ownRevision",-1))<0 or int(data.get("revision",-1))<0:
		return false
	var count:=0
	for i in incoming.size():
		var item: Variant=incoming[i]
		if item==null:
			continue
		if not item is Dictionary or int(item.get("seat",-1))!=i or int(item.get("homeTier",-1)) not in range(6) or int(item.get("farmTier",-1)) not in range(4) or not item.get("expanded") is bool or not item.get("name") is String:
			return false
		count+=1
	if count!=int(data.get("memberCount",-1)):
		return false
	var resources: Variant=data.get("resources")
	var catalog: Variant=data.get("catalog")
	if not resources is Dictionary or not catalog is Dictionary or not data.get("villageName") is Dictionary:
		return false
	for k in ["gold","wood","stone","marble"]:
		if not resources.has(k) or int(resources[k])<0:
			return false
	for key in ["home","farm"]:
		var prices: Variant = catalog.get(key)
		if not prices is Array or prices.size()!=(5 if key=="home" else 3):
			return false
		for price: Variant in prices:
			if not _valid_price(price):
				return false
	return _valid_price(catalog.get("expand"))

func _valid_price(price: Variant) -> bool:
	if not price is Dictionary:
		return false
	for k in ["gold","wood","stone","marble"]:
		if not price.has(k) or int(price[k])<0:
			return false
	return true

func _request_upgrade() -> void:
	if selected!=own_seat or not world_ready:
		return
	_request_action("build" if int(lots[own_seat].tier)==0 else "upgrade")

func _request_action(action: String) -> void:
	if not world_ready or selected!=own_seat or request_busy:
		return
	if not pending_action.is_empty():
		if pending_action.action!=action:
			_status_message(_t("حدّث القرية أولًا لتأكيد العملية السابقة.","Refresh the village to confirm the previous action first."))
			return
	else:
		pending_action={"action":action,"requestId":Crypto.new().generate_random_bytes(16).hex_encode(),"expectedRevision":int(snapshot.ownRevision)}
	request_busy=true
	_update_info()
	session.strategy_request(pending_action)

func _refresh() -> void:
	if not world_ready or request_busy:
		return
	request_busy=true
	_update_info()
	session.strategy_request({"action":"snapshot"})

func _prepare_private() -> void:
	if is_instance_valid(private_court):
		return
	private_court=PrivateCourt.new()
	add_child(private_court)
	private_court.setup(self)
	private_court.hide()
	for node in get_children():
		if node is WorldEnvironment:
			game_environment=node.environment
			break
	if game_environment:
		original_sky=game_environment.sky
		var mat:=ProceduralSkyMaterial.new()
		mat.sky_top_color=Color(.10,.38,.77)
		mat.sky_horizon_color=Color(.60,.79,.95)
		mat.ground_horizon_color=Color(.66,.72,.67)
		mat.ground_bottom_color=Color(.32,.30,.25)
		mat.sun_angle_max=15
		mat.sun_curve=.10
		castle_sky=Sky.new()
		castle_sky.sky_material=mat

func _refresh_private() -> void:
	if not is_instance_valid(private_court) or own_seat<0:
		return
	private_court.apply_receipt(int(lots[own_seat].tier),int(lots[own_seat].farmTier),bool(lots[own_seat].expanded))
	private_court.language_changed(language)

func _focus_own() -> void:
	if own_seat<0 or not world_ready:
		return
	_stop_camera_motion()
	_prepare_private()
	_refresh_private()
	private_view=true
	private_selection=""
	root_geometry.hide()
	private_court.show()
	if game_environment and castle_sky:game_environment.sky=castle_sky
	selected=own_seat
	selected_landmark={}
	selection.hide()
	panel.hide()
	yaw=.17
	pitch=.51
	desired_focus=Vector3(-1.8,0,-.7)
	desired_distance=41.0
	_sync_camera(1.0)
	_update_info()

func _show_village() -> void:
	if not world_ready:return
	_stop_camera_motion()
	private_view=false
	private_selection=""
	if is_instance_valid(private_court):private_court.hide()
	root_geometry.show()
	if game_environment and original_sky:game_environment.sky=original_sky
	selected=-1
	selected_landmark={}
	selection.hide()
	panel.hide()
	desired_focus=Vector3.ZERO
	desired_distance=150.0
	pitch=1.27
	_sync_camera(1.0)
	_update_info()

func _focus_top() -> void:
	_stop_camera_motion()
	if private_view:
		pitch=1.45
		desired_distance=54.0
		desired_focus=Vector3(-2,0,0)
	else:
		super._focus_top()

func _focus_market() -> void:
	if private_view:_show_village()
	super._focus_market()

func _focus_palace() -> void:
	if private_view:_show_village()
	super._focus_palace()

func _camera_pose(at:Vector3,zoom:float,heading:float,elevation:float)->Transform3D:
	var pose:=super._camera_pose(at,zoom,heading,elevation)
	if private_view and is_instance_valid(private_court) and private_court.loaded_tier>0:
		var box:AABB=private_court.keep_box
		if box.has_point(pose.origin):
			pose.origin.y=box.end.y+.45
			var aim:=at+Vector3(0,.65,0)
			pose.basis=Basis.looking_at(aim-pose.origin,Vector3.UP) if absf((aim-pose.origin).normalized().y)<.9999 else Basis.looking_at(aim-pose.origin,Vector3.FORWARD)
	return pose

func _clamp_focus() -> void:
	if private_view:
		desired_focus.x=clampf(desired_focus.x,-21,14)
		desired_focus.y=0
		desired_focus.z=clampf(desired_focus.z,-16,17)
		desired_distance=clampf(desired_distance,3,58)
	else:
		super._clamp_focus()

func _camera_zoom_max()->float:
	return 58.0 if private_view else super._camera_zoom_max()

func _zoom(factor:float,anchor_screen:Vector2=Vector2.INF) -> void:
	super._zoom(factor,anchor_screen)
	if private_view:_clamp_focus()

func _pick(screen:Vector2) -> void:
	if not private_view:
		super._pick(screen)
		return
	var origin:=camera.project_ray_origin(screen)
	var direction:=camera.project_ray_normal(screen)
	var nearest:=""
	var best:=INF
	for key in private_court.regions:
		var box:AABB=private_court.regions[key]
		var d:=_ray_box_distance(origin,direction,private_court,box)
		if d<best:
			best=d
			nearest=key
	if nearest.is_empty():return
	private_selection=nearest
	selected=own_seat if nearest=="keep" or nearest=="farm" else -1
	selected_landmark={}
	selection.hide()
	panel.show()
	_update_info()

func _focus_landmark() -> void:
	_stop_camera_motion()
	if private_view:
		if private_selection=="gate":
			_show_village()
			return
		if not private_selection.is_empty():
			var box:AABB=private_court.regions[private_selection]
			desired_focus=box.get_center()
			desired_focus.y=0
			desired_distance=10.5
			pitch=.52
			_clamp_focus()
			panel.hide()
		return
	super._focus_landmark()

func _select_landmark(landmark:Dictionary) -> void:
	if private_view:_show_village()
	super._select_landmark(landmark)

func _select(index:int) -> void:
	if private_view:_show_village()
	super._select(index)

func _unhandled_input(event: InputEvent) -> void:
	if world_ready:
		super._unhandled_input(event)

func _status_changed(code: String) -> void:
	if code=="LOGIN_REQUIRED":
		_show_login()
	elif code=="VERIFICATION_SENT":
		_account_status(_t("أُرسلت رسالة التحقق.","Verification email sent."))
	elif code=="PASSWORD_RESET_SENT":
		_account_status(_t("أُرسل رابط إعادة كلمة المرور.","Password reset email sent."))
	elif code=="SESSION_NOT_PERSISTED":
		_account_status(_t("تعذر حفظ جلسة تسجيل الدخول على الجهاز.","Could not persist sign-in on the device."))

func _failure(code: String) -> void:
	request_busy=false
	var message: String
	match code:
		"RESOURCES_INSUFFICIENT":message=_t("الموارد غير كافية.","Insufficient resources.")
		"STRATEGY_STATE_CHANGED":message=_t("تغيرت البيانات، حدّث القرية.","State changed. Refresh the village.")
		"STRATEGY_SERVER_UPDATE_REQUIRED":message=_t("يتطلب هذا الإصدار تحديث سيرفر القرية.","This release requires the village server update.")
		"NAME_INVALID":message=_t("اختر اسمًا صالحًا للقلعة من حرفين إلى 28 حرفًا.","Choose a valid castle name (2–28 characters).")
		"INVALID_LOGIN_CREDENTIALS","INVALID_PASSWORD","EMAIL_NOT_FOUND":message=_t("البريد أو كلمة المرور غير صحيحين.","Incorrect email or password.")
		"EMAIL_EXISTS":message=_t("هذا البريد مسجل بالفعل. سجّل الدخول أو استعد كلمة المرور.","This account already exists. Sign in or reset the password.")
		"NETWORK_ERROR":message=_t("تعذر الاتصال. أعد المحاولة للتحقق من العملية.","Network unavailable. Retry to confirm the action.")
		_:message=_t("تعذرت العملية: ","Action failed: ")+code
	if world_ready:
		if code!="NETWORK_ERROR":
			pending_action={}
		_update_info()
		_status_message(message)
	else:
		_account_status(message)

func _signed_out() -> void:
	_stop_camera_motion()
	if from_boot:
		get_tree().call_deferred("change_scene_to_file","res://scenes/strategy/boot.tscn")
		return
	private_view=false
	private_selection=""
	if is_instance_valid(private_court):private_court.hide()
	root_geometry.show()
	if game_environment and original_sky:game_environment.sky=original_sky
	world_ready=false
	own_seat=-1
	request_busy=false
	pending_action={}
	snapshot={}
	for i in LOT_COUNT:
		var changed:=int(lots[i].tier)!=0 or bool(lots[i].get("expanded",false)) or not str(lots[i].name).is_empty()
		lots[i].tier=0
		lots[i].farmTier=0
		lots[i].expanded=false
		lots[i].name=""
		lots[i].owned=false
		if changed:
			_build_plot(i)
	panel.hide()
	selection.hide()
	selected=-1
	selected_landmark={}
	_show_login()

func _status_message(message:String) -> void:
	if is_instance_valid(info) and selected>=0:
		info.text+="\n"+message
	elif is_instance_valid(resource_label):
		resource_label.text=message

func _price_text(price: Dictionary) -> String:
	var pieces: Array[String]=[]
	for k in ["gold","wood","stone","marble"]:
		var value:=int(price.get(k,0))
		if value>0:
			var label: Dictionary={"gold":_t("ذهب","Gold"),"wood":_t("خشب","Wood"),"stone":_t("حجر","Stone"),"marble":_t("رخام","Marble")}
			pieces.append("%s %d"%[label[k],value])
	return " • ".join(pieces)

func _update_info() -> void:
	super._update_info()
	if not is_instance_valid(resource_label):
		return
	if not world_ready:
		resource_label.text=_t("اتصل بحسابك لتظهر القرى الحقيقية","Sign in to load the real village")
		upgrade_button.disabled=true
		farm_button.disabled=true
		expand_button.disabled=true
		refresh_button.disabled=true
		return
	var r: Dictionary=snapshot.resources
	var title: Dictionary=snapshot.villageName
	title_label.text="%s | %d/100"%[str(title.get(language,"")),int(snapshot.memberCount)]
	resource_label.text=_price_text(r)
	refresh_button.disabled=request_busy
	var is_own:=selected==own_seat
	# Landmarks are shared village landmarks, not player property. Their panel
	# is informational only; never offer private construction or farm actions.
	var plot_selected:=selected>=0
	expand_button.visible=plot_selected
	farm_button.visible=plot_selected
	var own: Dictionary=lots[own_seat]
	upgrade_button.disabled=request_busy or not is_own or int(own.tier)>=5
	expand_button.disabled=request_busy or not is_own or int(own.tier)<1 or bool(own.expanded)
	farm_button.disabled=request_busy or not is_own or not bool(own.expanded) or int(own.farmTier)>=3
	upgrade_button.text=_t("بناء القلعة","Build castle") if int(own.tier)==0 else _t("ترقية القلعة","Upgrade castle")
	if selected>=0:
		var lot: Dictionary=lots[selected]
		var name:=str(lot.name) if not str(lot.name).is_empty() else _t("أرض متاحة","Available land")
		info.text=_t("الأرض %d | %s | القلعة %d | المزرعة %d","Plot %d | %s | Castle %d | Farm %d")%[selected+1,name,int(lot.tier),int(lot.farmTier)]
		if is_own and int(own.tier)<5:
			var prices: Array=snapshot.catalog.home
			info.text+="\n"+_t("تكلفة البناء/الترقية: ","Build/upgrade cost: ")+_price_text(prices[int(own.tier)])
		if is_own and int(own.tier)>0 and not bool(own.expanded):
			info.text+="\n"+_t("التوسعة: ","Expansion: ")+_price_text(snapshot.catalog.expand)
		if is_own and bool(own.expanded) and int(own.farmTier)<3:
			info.text+="\n"+_t("المزرعة: ","Farm: ")+_price_text(snapshot.catalog.farm[int(own.farmTier)])
		if request_busy:
			info.text+="\n"+_t("جاري تأكيد السيرفر…","Waiting for server confirmation…")


	if private_view:
		title_label.text=_t("قلعتي | المستوى %d","My castle | Level %d")%int(own.tier)
		if is_instance_valid(private_court):private_court.language_changed(language)
		upgrade_button.visible=private_selection=="keep"
		expand_button.visible=private_selection=="farm"
		farm_button.visible=private_selection=="farm"
		landmark_focus_button.visible=private_selection=="gate"
		if private_selection=="keep":
			info.text=_t("القلعة | المستوى %d","Castle | Level %d")%int(own.tier)+("\n"+_t("تكلفة البناء/الترقية: ","Build/upgrade cost: ")+_price_text(snapshot.catalog.home[int(own.tier)]) if int(own.tier)<5 else "")
		elif private_selection=="farm":
			info.text=_t("المزارع | المستوى %d","Farms | Level %d")%int(own.farmTier)
			if not bool(own.expanded):
				info.text+="\n"+_t("توسعة الأرض: ","Expand land: ")+_price_text(snapshot.catalog.expand)
			elif int(own.farmTier)<3:
				info.text+="\n"+_t("تطوير المزرعة: ","Farm upgrade: ")+_price_text(snapshot.catalog.farm[int(own.farmTier)])
			if int(own.tier)==0:info.text+="\n"+_t("ابنِ القلعة أولاً","Build your castle first")
		elif private_selection=="orchard":
			info.text=_t("البستان | منظر طبيعي، لا ينتج موارد بعد","Orchard | Landscape only; no production yet")
		elif private_selection=="mine":
			info.text=_t("منجم الذهب | معلم مرئي، الإنتاج لاحقًا","Gold mine | Visual landmark; production later")
		elif private_selection=="gate":
			info.text=_t("بوابة القلعة | العودة إلى القرية","Castle gate | Return to the village")
			landmark_focus_button.text=_t("القرية","Village")

		if request_busy and selected==own_seat and not private_selection.is_empty():
			info.text+="\n"+_t("جاري تأكيد السيرفر…","Waiting for server confirmation…")
