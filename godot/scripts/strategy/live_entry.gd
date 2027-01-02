extends "res://scripts/strategy/village.gd"
## The production entry has no writable local gameplay state. All plots,
## upgrades, side land and farm levels are applied from verified server receipts.
const PROFILE=preload("res://scripts/strategy/profile_panel.gd")
const PORTRAITS=preload("res://scripts/strategy/profile_portraits.gd")
var profile_panel:Control
const Session = preload("res://scripts/net/village_session.gd")
const PrivateCourt = preload("res://scripts/strategy/fixed_castle.gd")
const OutdoorHUD=preload("res://scripts/strategy/outdoor_royal_hud.gd")
const ARC=preload("res://scripts/strategy/context_arc.gd")
const PRODUCTION=preload("res://scripts/strategy/production_coordinator.gd")
const STORE=preload("res://scripts/strategy/store_panel.gd")
const LION_PREVIEW=preload("res://scripts/strategy/lion_preview_panel.gd")
const OVERNIGHT_ASSETS=preload("res://scripts/strategy/overnight_assets.gd")
const PRACTICE_MODEL_LOADER=preload("res://scripts/strategy/practice_model_loader.gd")
const PALACE_PRACTICE=preload("res://scripts/strategy/palace_practice.gd")
var palace_practice:Node
const HOUSE_PRACTICE=preload("res://scripts/strategy/house_practice.gd")
var house_practice:Node
var palace_trial_claimed:=false
var lion_preview_panel:Control
var lion_preview_seat:=-1
const STARTER_PACK=preload("res://scripts/strategy/starter_pack_panel.gd")
const DAILY=preload("res://scripts/strategy/daily_life_contract.gd")
const DAILY_PANEL=preload("res://scripts/strategy/daily_life_panel.gd")
const RESIDENT_REQUEST=preload("res://scripts/strategy/resident_request_contract.gd")
const RESIDENT_PANEL=preload("res://scripts/strategy/resident_request_panel.gd")
var starter_pack_panel:Control
var store_panel:Control
var daily_panel:Control
var resident_request_panel:Control
var resident_panel_index:=-1
var production_coordinator:Node
signal outdoor_context_requested(action:String,landmark:Dictionary)
var outdoor_royal_hud:Control
var outdoor_arc:Control
var outdoor_arc_layer:CanvasLayer
var outdoor_panel_mode:=""
# Stage 3 enables a real hire route only after its server contract is available.
var outdoor_hire_enabled:=false
var private_court: Control
var private_layer: CanvasLayer
var village_hud: Control
var private_view:=false
var private_selection:=""
var session: VillageSession
var boot_snapshot:Dictionary={}
var from_boot:=false
var account_layer: CanvasLayer
var account_box: PanelContainer
var account_body: VBoxContainer
var status_label: Label
var email_field: LineEdit
var password_field: LineEdit
var resource_label: Label
var farm_button: Button
var expand_button: Button
var refresh_button: Button
var snapshot: Dictionary = {}
var pending_action: Dictionary = {}
var request_busy := false
const ECONOMY=preload("res://scripts/strategy/economy_intent_queue.gd")
const ECONOMY_FEEDBACK=preload("res://scripts/strategy/economy_feedback.gd")
var economy:=ECONOMY.new()
var economy_feedback:CanvasLayer
var _economy_message:=""
var _economy_state:=""
var _economy_refreshing:=false
var world_ready := false
var own_seat := -1
# Temporary owner-requested Android load rehearsal. Fill only vacant seats,
# using visual-only plot records; the verified receipt and player count are
# never modified, and none of these models can send a gameplay action.
var local_village_preview_enabled:=OS.has_feature("android")
var local_village_preview_count:=0
const LOCAL_PREVIEW_TIERS:Array[int]=[2,5,10]
var account_state := "login"
var language_button: Button
# The hero/lion panels already disable this viewport's rendering because
# their opaque isolated scenes cover it. Suspend ONLY its decorative world
# roots too; receipt handling, authenticated session, UI and preview remain
# on their original process modes. Never pause the SceneTree or network.
var _opaque_suspended_roots:Array[WeakRef]=[]
var legacy_covered_world_motion_review:=false

func _suspend_opaque_visual_root(node:Node3D)->void:
	if not is_instance_valid(node) or not node.is_visible_in_tree():return
	if node.process_mode!=Node.PROCESS_MODE_INHERIT:return
	for ref in _opaque_suspended_roots:
		if ref.get_ref()==node:
			node.process_mode=Node.PROCESS_MODE_DISABLED
			return
	_opaque_suspended_roots.append(weakref(node))
	node.process_mode=Node.PROCESS_MODE_DISABLED

func _sync_opaque_world_motion()->bool:
	if get_viewport().disable_3d and not legacy_covered_world_motion_review:
		_suspend_opaque_visual_root(root_geometry)
		if is_instance_valid(private_court):_suspend_opaque_visual_root(private_court.estate)
		return true
	if not _opaque_suspended_roots.is_empty():
		for ref in _opaque_suspended_roots:
			var node:Variant=ref.get_ref()
			# A normal view switch may have hidden this node in the interim.
			# The existing enter/leave code owns hidden-root process states.
			if is_instance_valid(node) and node.is_visible_in_tree() and node.process_mode==Node.PROCESS_MODE_DISABLED:
				node.process_mode=Node.PROCESS_MODE_INHERIT
		_opaque_suspended_roots.clear()
	return false

# A bounded rapid-switch cache: the inactive 3D world is never rendered
# or animated. Only devices with ample real memory retain it briefly.
# Low/unknown-memory devices keep the proven exclusive-residency path.
const SWITCH_CACHE_SECONDS:=10.0
var switch_cache_review:=false
var _switch_cache_deadline:=0
var _switch_cache_check:=0
var _switch_cache_evictions:=0

func _switch_cache_safe()->bool:
	if switch_cache_review:return true
	if not OS.has_feature("android"):return false
	var ram:=OS.get_memory_info()
	var physical:int=ram.get("physical",-1)
	var available:int=ram.get("available",-1)
	var static_bytes:=int(Performance.get_monitor(Performance.MEMORY_STATIC))
	var video_bytes:=int(RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_VIDEO_MEM_USED))
	return physical>=3584*1024*1024 and available>=1536*1024*1024 and static_bytes<300*1024*1024 and video_bytes<450*1024*1024

func _retain_inactive_world()->bool:
	if not _switch_cache_safe():
		_switch_cache_deadline=0
		return false
	_switch_cache_deadline=Time.get_ticks_msec()+int(SWITCH_CACHE_SECONDS*1000)
	return true

func _evict_inactive_world()->void:
	_switch_cache_deadline=0
	if private_view:
		if exterior_ready and not _palace_practice_active():
			_release_exterior()
			_switch_cache_evictions+=1
	elif is_instance_valid(private_court) and is_instance_valid(private_court.estate):
		private_court.release_estate()
		_switch_cache_evictions+=1

func _tick_switch_cache()->void:
	if _switch_cache_deadline==0:return
	var now:=Time.get_ticks_msec()
	if now<_switch_cache_check:return
	_switch_cache_check=now+500
	# Avoid an expiry-triggered GL sync during active camera movement.
	var interacting:=not fingers.is_empty() or mouse_down or mouse_orbit or pan_gliding
	if private_view and is_instance_valid(private_court):
		interacting=private_court.dragging_index!=-1 or private_court.mouse_grab or private_court.pan_gliding
	if not _switch_cache_safe() or (now>=_switch_cache_deadline and not interacting):
		_evict_inactive_world()

func _notification(what:int)->void:
	super._notification(what)
	if what in [NOTIFICATION_APPLICATION_PAUSED,NOTIFICATION_APPLICATION_FOCUS_OUT] and _switch_cache_deadline>0:
		_evict_inactive_world()

func _process(delta:float)->void:
	if _sync_opaque_world_motion():return
	_tick_switch_cache()
	super._process(delta)

func _ready() -> void:
	visual_review_mode=false
	defer_exterior_build=defer_exterior_build or OS.has_feature("android")
	super._ready()
	_setup_live_controls()
	_setup_account()
	production_coordinator=PRODUCTION.new()
	add_child(production_coordinator)
	production_coordinator.setup(self)
	economy_feedback=ECONOMY_FEEDBACK.new()
	add_child(economy_feedback)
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

func _palace_practice_active()->bool:
	return (is_instance_valid(palace_practice) and palace_practice.active) or (is_instance_valid(house_practice) and house_practice.active)

func _local_hero_trial_claimed()->void:
	if world_ready and is_instance_valid(session) and session.verified:
		palace_trial_claimed=true
		if is_instance_valid(palace_practice):palace_practice.claimed=true

func _palace_practice_requested()->void:
	if _palace_practice_active() or not palace_trial_claimed or not world_ready or request_busy or not is_instance_valid(session) or not session.verified:return
	if not is_instance_valid(palace_practice):
		palace_practice=PALACE_PRACTICE.new()
		palace_practice.name="LocalPalacePractice"
		add_child(palace_practice)
		palace_practice.setup(self)
	palace_practice.claimed=true
	palace_practice.begin()

func _house_practice_requested()->void:
	# The 20 resident sites are staging locations for a separate simulated
	# player-castle model. No resident or live player property is damaged.
	if _palace_practice_active() or not world_ready or private_view or request_busy or not is_instance_valid(session) or not session.verified:return
	if selected_landmark.get("kind","")!="resident":return
	var index:=int(selected_landmark.get("index",-1))
	if index<0 or index>=npc_homes.size() or selected_landmark.get("node")!=npc_homes[index]:return
	if not is_instance_valid(house_practice):
		house_practice=HOUSE_PRACTICE.new()
		add_child(house_practice)
		house_practice.setup(self)
	house_practice.begin(index)

func _setup_live_controls() -> void:
	village_hud=title_label.get_parent().get_parent().get_parent()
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
	for child in village_hud.get_children():
		if child is PanelContainer and child!=panel:child.hide()
	outdoor_royal_hud=OutdoorHUD.new()
	village_hud.add_child(outdoor_royal_hud)
	outdoor_royal_hud.setup()
	outdoor_royal_hud.set_quality_caption(_render_quality_caption(language))
	outdoor_royal_hud.action_requested.connect(_outdoor_hud_action)
	outdoor_royal_hud.resized.connect(_position_outdoor_panel)
	outdoor_arc_layer=CanvasLayer.new()
	outdoor_arc_layer.name="OutdoorContextCanvas"
	outdoor_arc_layer.layer=20
	add_child(outdoor_arc_layer)
	outdoor_arc=ARC.new()
	outdoor_arc_layer.add_child(outdoor_arc)
	outdoor_arc.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	outdoor_arc.chosen.connect(_outdoor_arc_chosen)
	outdoor_arc.dismissed.connect(_clear_outdoor_selection)
	_position_outdoor_panel()
	_update_info()

func _position_outdoor_panel()->void:
	if not is_instance_valid(outdoor_royal_hud):return
	var u:float=outdoor_royal_hud.unit
	var bottom:float=outdoor_royal_hud.hud_bottom.size.y+12*u
	panel.offset_top=-bottom-245*u
	panel.offset_bottom=-bottom

func _outdoor_hud_action(key:String)->void:
	if _palace_practice_active() and key not in ["quality","lang","logout"]:return
	if key=="local_castles":
		_toggle_local_village_preview()
		return
	if key=="quality":
		_cycle_render_quality()
		outdoor_royal_hud.set_quality_caption(_render_quality_caption(language))
		return
	_clear_outdoor_selection()
	match key:
		"profile":_open_profile()
		"castle":_focus_own()
		"market":_focus_market()
		"bag":_open_starter_pack()
		"store":_open_store()
		"tasks","heroes":
			if world_ready and not request_busy and is_instance_valid(session):
				_focus_own()
				if private_view and is_instance_valid(private_court):private_court._hud_pressed(key)
		"refresh":_refresh()
		"logout":
			if session:session.sign_out()
		"lang":
			language="en" if language=="ar" else "ar"
			_update_info()

func _clear_outdoor_selection()->void:
	if is_instance_valid(outdoor_arc):outdoor_arc.close()
	outdoor_panel_mode=""
	if is_instance_valid(panel):panel.hide()
	if is_instance_valid(selection):selection.hide()
	selected=-1
	selected_landmark={}
	_update_info()

func _close_outdoor_overlays()->void:
	if is_instance_valid(profile_panel):profile_panel.hide()
	lion_preview_seat=-1
	if is_instance_valid(lion_preview_panel):lion_preview_panel.clear()
	if is_instance_valid(store_panel):store_panel.hide()
	if is_instance_valid(outdoor_arc):outdoor_arc.close()
	if is_instance_valid(outdoor_royal_hud):outdoor_royal_hud.hide_modal()
	outdoor_panel_mode=""

func _outdoor_arc_action(id:String,ar:String,en:String,icon:String="",disabled:bool=false)->Dictionary:
	return {"id":id,"ar":ar,"en":en,"icon":id if icon.is_empty() else icon,"disabled":disabled}

func _open_outdoor_arc(bounds:AABB,actions:Array)->void:
	if not world_ready or private_view or not is_instance_valid(outdoor_arc):return
	_stop_camera_motion()
	fingers.clear()
	_reset_gesture()
	_release_world_mouse()
	# Stop interpolating a previous navigation target while its spotlight is open.
	desired_focus=focus
	desired_distance=distance
	panel.hide()
	outdoor_panel_mode=""
	var h:Rect2=outdoor_royal_hud.status_rect
	var b:Rect2=outdoor_royal_hud.hud_bottom
	var safe:=Rect2(0,h.end.y,get_viewport().get_visible_rect().size.x,b.position.y-h.end.y)
	outdoor_arc.open(ARC.project_aabb(camera,bounds),safe,actions,language)

func _outdoor_arc_chosen(key:String)->void:
	if not world_ready or private_view:return
	match key:
		"castle":
			if selected==own_seat:_focus_own()
		"move":
			_focus_landmark()
			_clear_outdoor_selection()
		"hire":
			if outdoor_hire_enabled and selected_landmark.get("kind","")=="market":
				outdoor_context_requested.emit(key,selected_landmark.duplicate())
		"resident_request":_open_resident_request()
		"house_practice":_house_practice_requested()
		"details","build","upgrade","expand","farm":
			if key!="details" and selected!=own_seat:return
			outdoor_panel_mode=key
			_update_info()
			panel.show()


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
	h.text=_t("رايات الممالك: حرب القلاع","Kingdom Banners: Castle War")
	h.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	h.add_theme_font_size_override("font_size",34)
	account_body.add_child(h)
	language_button=_button("AR / EN",func():
		language="en" if language=="ar" else "ar"
		match account_state:
			"verify":_show_verify()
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
	if is_instance_valid(private_court):private_court.leave_view()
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

var legacy_full_plot_receipt_review:=false

func _strategy_ready(data: Dictionary) -> void:
	# Session transport is single-flight and verifies its request ID. Also
	# reject delayed/replayed UI callbacks before they clear another intent.
	var economy_pending:=ECONOMY.supports(str(pending_action.get("action","")))
	if world_ready and not snapshot.is_empty():
		if data.get("receipt")!=null and pending_action.is_empty():return
		if int(data.get("ownRevision",snapshot.ownRevision))<int(snapshot.ownRevision) and str(data.get("villageId",""))==str(snapshot.villageId):return
		if economy_pending:
			if data.get("receipt")!=null and not Session._strategy_matches_mutation(pending_action,data):return
			if data.get("receipt")==null and request_busy and not _economy_refreshing:return
			if str(data.get("villageId",snapshot.villageId))!=str(snapshot.villageId) or int(data.get("ownSeat",own_seat))!=own_seat:
				_failure("STRATEGY_STATE_CHANGED")
				return
	request_busy=false
	_economy_refreshing=false
	if data.get("needsName",false)==true:
		_failure("STRATEGY_SERVER_UPDATE_REQUIRED")
		return
	if not _valid_snapshot(data):
		_failure("BAD_STRATEGY_RESPONSE")
		return
	if not production_coordinator.accept_receipt(data):
		_failure("BAD_PRODUCTION_RECEIPT")
		return
	if _daily_pending() and (not DAILY.valid(data) or (data.get("receipt")!=null and not DAILY.matches(data,pending_action,snapshot))):
		_failure("BAD_DAILY_RECEIPT")
		return
	if _resident_pending() and (not RESIDENT_REQUEST.valid(data) or (data.get("receipt")!=null and not RESIDENT_REQUEST.matches(data,pending_action,snapshot))):
		_failure("BAD_RESIDENT_RECEIPT")
		return
	if _profile_pending() and data.get("receipt")!=null:
		if not Session._strategy_matches_mutation(pending_action,data):
			_failure("BAD_PROFILE_RECEIPT")
			return
	var economy_confirmed:bool=economy_pending and data.get("receipt")!=null
	var economy_changed:bool=economy_pending and data.get("receipt")==null and int(data.ownRevision)>int(pending_action.expectedRevision)
	var confirmed_title:=""
	if economy_pending:confirmed_title=ECONOMY.title(str(pending_action.action),ECONOMY.body_scope(pending_action),language)
	var was_ready:=world_ready
	snapshot=data
	outdoor_hire_enabled=PRODUCTION.valid_production(snapshot)
	var previous_test_seat:=local_lion_test_seat
	own_seat=int(data.ownSeat)
	if local_lion_test_seat!=own_seat:local_lion_test_seat=-1
	if lion_preview_seat!=-1 and lion_preview_seat!=own_seat:
		lion_preview_seat=-1
		if is_instance_valid(lion_preview_panel):lion_preview_panel.clear()
	world_ready=true
	if _profile_pending():
		var own:Dictionary=data.plots[int(data.ownSeat)]
		var confirmed:bool=data.get("receipt")!=null or (own.name==pending_action.name and own.get("avatarId","default")==pending_action.avatarId)
		var changed:=int(data.ownRevision)>int(pending_action.expectedRevision)
		if data.get("receipt")!=null or changed:
			pending_action={}
			if is_instance_valid(profile_panel):
				profile_panel.present(data,language,pending_action,false,true)
				profile_panel.set_status(_t("تم حفظ الملف الشخصي.","Profile saved.") if confirmed else _t("تغيرت البيانات. راجع الملف الشخصي ثم أعد المحاولة.","Profile changed; review it before retrying."))
	elif _resident_pending():
		if data.get("receipt")!=null or RESIDENT_REQUEST.resolves_snapshot(data,pending_action):
			pending_action={}
			if is_instance_valid(resident_request_panel):resident_request_panel.set_error("")
	elif _daily_pending():
		if data.get("receipt")!=null or DAILY.resolves_snapshot(data,pending_action):
			pending_action={}
			if is_instance_valid(daily_panel):daily_panel.set_error("")
	elif _starter_pending():
		# Permanent claim marker resolves even a lost response. An unclaimed
		# current snapshot retains the same request unless revision changed.
		if STARTER_PACK.valid_pack(data) and (bool(data.starterPack.claimed) or int(data.ownRevision)!=int(pending_action.expectedRevision)):
			pending_action={}
	elif economy_pending:
		if economy_confirmed:
			pending_action={}
			economy.active={}
		elif economy_changed:
			# Snapshot advanced without the old mutation receipt. Do not
			# assume success, re-spend or drain an old queue.
			pending_action={}
			economy.clear()
	elif production_coordinator.should_clear_pending(data):pending_action={}
	_apply_village_display(data,previous_test_seat)
	account_layer.hide()
	if not was_ready:
		_focus_own()
	else:
		_refresh_private()
		_update_info()
	production_coordinator.update_receipt(snapshot)
	if economy_confirmed:
		_economy_feedback_now(confirmed_title+" • "+_t("تم التأكيد","Confirmed"),"confirmed")
		_economy_dispatch_next()
	elif economy_changed:
		_economy_feedback_now(_t("تغيرت بياناتك. راجع النتيجة قبل طلب جديد.","State changed. Review the result before a new request."),"failed")
	elif economy_pending:
		_economy_feedback_now(_t("النتيجة غير مؤكدة. أعد المحاولة بنفس الطلب.","Result unconfirmed. Retry the same request."),"failed")
	_economy_sync_controls()

# A projection of the accepted receipt; visual placeholders never enter
# snapshot, the coordinator, request payloads, or the real player count.
func _apply_village_display(data:Dictionary,previous_test_seat:int=-1)->void:
	local_village_preview_count=0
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
		var demo:bool=local_village_preview_enabled and item==null and i!=own_seat
		if demo:
			tier=LOCAL_PREVIEW_TIERS[i%LOCAL_PREVIEW_TIERS.size()]
			owner_name="LOCAL_CASTLE_%03d"%(i+1)
			local_village_preview_count+=1
		var previous_tier:=int(lots[i].tier)
		var previous_farm:=int(lots[i].get("farmTier",0))
		var previous_expanded:=bool(lots[i].get("expanded",false))
		var previous_name:=str(lots[i].name)
		var stage_changed:=CASTLE_APPEARANCE.stage_for(previous_tier)!=CASTLE_APPEARANCE.stage_for(tier)
		var had_residence:=previous_tier>0 or not previous_name.is_empty()
		var has_residence:=tier>0 or not owner_name.is_empty()
		var changed:=stage_changed or had_residence!=has_residence or bool(lots[i].get("local_demo",false))!=demo or (i==previous_test_seat and previous_test_seat!=local_lion_test_seat)
		var farm_changed:=previous_expanded!=expanded or (expanded and previous_farm!=farm)
		# Old path retained only for offline same-receipt A/B timing.
		if legacy_full_plot_receipt_review:
			changed=stage_changed or previous_farm!=farm or previous_expanded!=expanded or previous_name!=owner_name
		lots[i].tier=tier
		lots[i].farmTier=farm
		lots[i].expanded=expanded
		lots[i].name=owner_name
		lots[i].owned=i==own_seat
		lots[i]["local_demo"]=demo
		if not exterior_ready:continue
		if changed:
			_build_plot(i)
			_filter_materials(lots[i].visual)
		else:
			if farm_changed and has_residence:_refresh_plot_farm(i)
			if previous_tier!=tier and home_bounds_by_tier.has(previous_tier):
				# Same architectural stage: retain the existing structure, trees
				# and decor. The real level still advances in HUD/price receipts.
				home_bounds_by_tier[tier]=home_bounds_by_tier[previous_tier]
	configure_distant_architecture(int(data.memberCount)+local_village_preview_count)

func _toggle_local_village_preview()->void:
	if not world_ready or private_view or request_busy or _palace_practice_active():return
	_clear_outdoor_selection()
	outdoor_royal_hud.hide_modal()
	local_village_preview_enabled=not local_village_preview_enabled
	_apply_village_display(snapshot,local_lion_test_seat)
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
	# Backward compatibility: old receipts omit profile and avatarId.
	# A newer profile projection must agree with the authenticated own slot.
	if data.has("profile"):
		var profile:Variant=data.profile
		if not profile is Dictionary or profile.get("name")!=incoming[seat].get("name") or profile.get("avatarId") not in PORTRAITS.IDS or profile.avatarId!=incoming[seat].get("avatarId","default"):return false
	var catalog: Variant=data.get("catalog")
	if not catalog is Dictionary:return false
	var home_prices: Variant=catalog.get("home")
	# Existing server supplies five row prices. Accept a future longer server
	# catalog, with a bounded number of rows, not invented in this client.
	if not home_prices is Array or home_prices.size()<5 or home_prices.size()>1000:return false
	var count:=0
	for i in incoming.size():
		var item: Variant=incoming[i]
		if item==null:
			continue
		if item is Dictionary and item.has("avatarId") and item.avatarId not in PORTRAITS.IDS:return false
		if not item is Dictionary or int(item.get("seat",-1))!=i or int(item.get("homeTier",-1))<0 or int(item.get("homeTier",-1))>home_prices.size() or int(item.get("farmTier",-1)) not in range(4) or not item.get("expanded") is bool or not item.get("name") is String:
			return false
		count+=1
	if count!=int(data.get("memberCount",-1)):
		return false
	var resources: Variant=data.get("resources")
	if not resources is Dictionary or not catalog is Dictionary or not data.get("villageName") is Dictionary:
		return false
	for k in ["gold","wood","stone","marble"]:
		if not resources.has(k) or int(resources[k])<0:
			return false
	for key in ["home","farm"]:
		var prices: Variant = catalog.get(key)
		if not prices is Array or (key=="farm" and prices.size()!=3):
			return false
		for price: Variant in prices:
			if not _valid_price(price):
				return false
	if data.has("starterPack") and not STARTER_PACK.valid_pack(data):return false
	if data.has("dailyLife") and not DAILY.valid(data):return false
	if data.has("residentRequest") and not RESIDENT_REQUEST.valid(data):return false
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

func _economy_action_allowed(action:String,scope:String)->bool:
	if not world_ready or not is_instance_valid(session) or not session.verified:return false
	if action in ECONOMY.BUILD:
		if not ECONOMY.construction_allowed(snapshot,action):return false
	else:
		if not PRODUCTION.valid_production(snapshot) or not is_instance_valid(production_coordinator):return false
		if not production_coordinator._action_allowed(snapshot,action,scope):return false
	# Check the current confirmed balance only, never an estimated credit.
	var costs:=ECONOMY.debit(snapshot,action,scope)
	for r in costs:
		if int(snapshot.resources.get(r,0))<int(costs[r]):return false
	return true

func _economy_can_offer(action:String,scope:String="")->bool:
	if not ECONOMY.supports(action) or not world_ready or not is_instance_valid(session) or not session.verified:return false
	if not pending_action.is_empty():
		if not ECONOMY.supports(str(pending_action.action)):return false
		if not request_busy:
			# Only an explicit retry with the immutable original request.
			return str(pending_action.action)==action and ECONOMY.body_scope(pending_action)==scope
		if economy.active.is_empty() or _economy_refreshing:return false
	elif request_busy or session.is_busy():return false
	return _economy_action_allowed(action,scope) and economy.can_enqueue(snapshot,action,scope)

func _economy_feedback_now(message:String,state:String)->void:
	if _economy_message==message and _economy_state==state:return
	_economy_message=message;_economy_state=state
	if not is_instance_valid(economy_feedback):return
	economy_feedback.show_state(message,state)

func _economy_pending_caption()->String:
	if economy.active.is_empty():return ""
	var title:=ECONOMY.forecast(economy.active,language)
	var marked:=title+"\n"+_t("بانتظار تأكيد السيرفر • الأرقام بـ ≈ تقديرية حتى التأكيد","Awaiting server confirmation • ≈ amounts are provisional")
	if not economy.waiting.is_empty():
		var names:Array[String]=[]
		for row:Dictionary in economy.waiting:names.append(ECONOMY.title(row.action,row.scope,language))
		marked+="\n"+_t("في الانتظار: ","Queued: ")+" | ".join(names)
	return marked

func _economy_display_resources()->Dictionary:
	if request_busy and not _economy_refreshing and ECONOMY.supports(str(pending_action.get("action",""))) and not economy.active.is_empty():
		return economy.projected_resources(snapshot)
	return snapshot.get("resources",{}).duplicate()

func _sync_economy_hud()->void:
	var shown:=_economy_display_resources()
	if is_instance_valid(private_court):private_court.set_displayed_resources(shown)
	if is_instance_valid(outdoor_royal_hud):outdoor_royal_hud.set_displayed_resources(shown)

func _economy_sync_controls()->void:
	_sync_economy_hud()
	if is_instance_valid(production_coordinator):production_coordinator._apply_pending_ui()
	if request_busy and ECONOMY.supports(str(pending_action.get("action",""))) and not economy.active.is_empty():
		_economy_feedback_now(_economy_pending_caption(),"pending")

func _economy_send(body:Dictionary)->void:
	pending_action=body.duplicate(true)
	request_busy=true
	_economy_refreshing=false
	# Preserve the coordinator's receipt contract; the local queue is
	# shared, and never creates a second simultaneous wire request.
	if is_instance_valid(production_coordinator):
		production_coordinator.awaiting_mutation=str(body.action) in PRODUCTION.ACTIONS
		production_coordinator.failure_message=""
	_update_info()
	_economy_sync_controls()
	session.strategy_request(body.duplicate(true))

func _economy_dispatch_next()->void:
	if not world_ready or request_busy or not pending_action.is_empty():return
	while not economy.waiting.is_empty():
		var intent:=economy.next_intent()
		if not _economy_action_allowed(intent.action,intent.scope):
			economy.clear()
			_economy_feedback_now(_t("تغيرت الشروط. راجع العملية التالية وأعد اختيارها.","Requirements changed. Review and select the next action again."),"failed")
			break
		var body:=economy.dispatch(snapshot,intent)
		if body.is_empty():
			economy.clear()
			_economy_feedback_now(_t("تغير السعر أو المستوى. راجع العملية التالية.","Quote or level changed. Review the next action."),"failed")
			break
		_economy_send(body)
		return
	_update_info()
	_economy_sync_controls()

func _economy_submit(action:String,scope:String="")->bool:
	if not _economy_can_offer(action,scope):
		# Never replace a pending token or silently queue the same purchase.
		return false
	if not pending_action.is_empty() and not request_busy:
		_economy_send(pending_action)
		return true
	var local_stock:=-1
	if action=="collect_production" and is_instance_valid(production_coordinator) and is_instance_valid(production_coordinator.panel):
		local_stock=int(production_coordinator.panel._estimated_stock(scope))
	if not economy.enqueue(snapshot,action,scope,local_stock):return false
	if request_busy:
		_economy_feedback_now(_economy_pending_caption(),"pending")
		_update_info()
		_economy_sync_controls()
	else:_economy_dispatch_next()
	return true

func _request_action(action: String) -> void:
	if not world_ready or selected!=own_seat or action not in ECONOMY.BUILD:return
	_economy_submit(action)

func _refresh() -> void:
	if not world_ready or request_busy:
		return
	request_busy=true
	_economy_refreshing=ECONOMY.supports(str(pending_action.get("action","")))
	_update_info()
	session.strategy_request({"action":"snapshot"})

func _prepare_private() -> void:
	if is_instance_valid(private_court):
		private_court.ensure_estate()
		return
	private_layer=CanvasLayer.new()
	private_layer.name="PrivateFixedCastleCanvas"
	private_layer.layer=10
	add_child(private_layer)
	private_court=PrivateCourt.new()
	private_layer.add_child(private_court)
	private_court.setup(self)
	private_court.production_requested.connect(production_coordinator.open_site)
	private_court.market_requested.connect(_focus_market)
	private_court.hide()

func _refresh_private() -> void:
	if not is_instance_valid(private_court) or own_seat<0:
		return
	if is_instance_valid(private_court.estate):private_court.estate.lion_local_enabled=local_lion_test_seat==own_seat
	private_court.apply_receipt(int(lots[own_seat].tier),int(lots[own_seat].farmTier),bool(lots[own_seat].expanded))
	private_court.language_changed(language)
	_sync_economy_hud()

func _focus_own() -> void:
	if own_seat<0 or not world_ready:
		return
	if is_instance_valid(production_coordinator):production_coordinator.close()
	_close_outdoor_overlays()
	_stop_camera_motion()
	fingers.clear()
	_release_world_mouse()
	private_view=true
	if mobile_runtime_budget:get_viewport().mesh_lod_threshold=MOBILE_COURT_LOD_PIXELS
	private_selection=""
	if is_instance_valid(distant_architecture_review):distant_architecture_review.deactivate()
	root_geometry.hide()
	root_geometry.process_mode=Node.PROCESS_MODE_DISABLED
	if defer_exterior_build and not _palace_practice_active() and exterior_ready and not _retain_inactive_world():_release_exterior()
	EXIT_DIAGNOSTICS.stage(self,"private_load")
	_prepare_private()
	village_hud.hide()
	selected=own_seat
	selected_landmark={}
	selection.hide()
	panel.hide()
	_refresh_private()
	private_court.enter_view()
	_apply_mobile_shadow_budget()
	var batch:Node=private_court.estate.get_node_or_null("FixedSectorInstances")
	if is_instance_valid(batch):batch.sync_camera(true)
	_update_info()
	EXIT_DIAGNOSTICS.stage(self,"private_ready")

func _show_village() -> void:
	if not world_ready:return
	# First retire the hidden private render tree on Android; then construct
	# the real exterior from the accepted logical receipt. Never both large
	# worlds resident by design, and never an additional server request.
	if is_instance_valid(production_coordinator):production_coordinator.close()
	_close_outdoor_overlays()
	# End all private gestures and restore the original outdoor camera.
	_stop_camera_motion()
	fingers.clear()
	_reset_gesture()
	_release_world_mouse()
	private_view=false
	if mobile_runtime_budget:get_viewport().mesh_lod_threshold=MOBILE_VILLAGE_LOD_PIXELS
	private_selection=""
	if is_instance_valid(private_court):
		private_court.leave_view()
		if defer_exterior_build and is_instance_valid(private_court.estate) and not _retain_inactive_world():private_court.release_estate()
	_ensure_exterior()
	if is_instance_valid(distant_architecture_review):distant_architecture_review.deactivate()
	root_geometry.process_mode=Node.PROCESS_MODE_INHERIT
	root_geometry.show()
	village_hud.show()
	camera.make_current()
	selected=-1
	selected_landmark={}
	selection.hide()
	panel.hide()
	# Enter the shared village looking at the authenticated owner's actual
	# parcel and the entrance of their own castle, not the ruling palace.
	if own_seat>=0 and own_seat<lots.size():
		desired_focus=lots[own_seat].position
		desired_distance=24.0
	else:
		desired_focus=Vector3.ZERO
		desired_distance=150.0
	_clamp_focus()
	_sync_camera(1.0)
	# The camera is now current and the exterior is visible. Prepare the shared
	# plot stream before the first frame, without altering the approved camera.
	if is_instance_valid(occupied_plot_renderer):occupied_plot_renderer.sync_camera(true)
	_apply_mobile_shadow_budget()
	var batch:Node=root_geometry.get_node_or_null("FixedSectorInstances")
	if is_instance_valid(batch):batch.sync_camera(true)
	_update_info()
	# Resource prefetch is opportunistic and begins only after the exterior is live.
	call_deferred("_warm_local_heroes")

func _warm_local_heroes()->void:
	if world_ready and not private_view and not _palace_practice_active():
		PRACTICE_MODEL_LOADER.obtain(self).prefetch()

func _focus_top() -> void:
	if not private_view:super._focus_top()

func _focus_market() -> void:
	if private_view:_show_village()
	super._focus_market()

func _focus_palace() -> void:
	if private_view:_show_village()
	super._focus_palace()

func _pick(screen:Vector2) -> void:
	if _palace_practice_active():return
	if private_view:
		if is_instance_valid(private_court):private_court._tap(screen)
	else:super._pick(screen)

func _select_private_region(key:String)->void:
	if not world_ready or not private_view:return
	private_selection=key
	selected=own_seat if key in ["keep","farm"] else -1
	selected_landmark={}
	selection.hide()
	_update_info()

func _focus_landmark() -> void:
	if private_view:
		if private_selection=="gate":_show_village()
		return
	super._focus_landmark()

func _select_landmark(landmark:Dictionary) -> void:
	outdoor_panel_mode=""
	if private_view:_show_village()
	super._select_landmark(landmark)
	var actions:Array=[_outdoor_arc_action("details","التفاصيل","Details")]
	if landmark.kind!="person":actions.append(_outdoor_arc_action("move","زيارة الموقع","Visit site"))
	if landmark.kind=="market" and outdoor_hire_enabled:
		actions.append(_outdoor_arc_action("hire","سوق القرية" if PRODUCTION.MARKET.valid(snapshot) else "توظيف العمال","Village market" if PRODUCTION.MARKET.valid(snapshot) else "Hire workers"))
	if landmark.kind=="resident":
		actions.append(_outdoor_arc_action("house_practice","قلعة افتراضية","Castle simulation","heroes",request_busy))
	if landmark.kind=="resident" and RESIDENT_REQUEST.valid(snapshot) and int(landmark.index)==int(snapshot.residentRequest.residentIndex):
		actions.append(_outdoor_arc_action("resident_request","طلب الساكن","Resident request","tasks",request_busy))
	var node:Node3D=landmark.node
	var box:AABB=landmark.bounds
	_open_outdoor_arc(node.global_transform*box,actions)
	if landmark.kind=="resident":call_deferred("_warm_selected_practice",int(landmark.index))

func _warm_selected_practice(index:int)->void:
	if not world_ready or private_view or _palace_practice_active() or selected_landmark.get("kind","")!="resident" or int(selected_landmark.get("index",-1))!=index:return
	if not is_instance_valid(house_practice):
		house_practice=HOUSE_PRACTICE.new()
		add_child(house_practice)
		house_practice.setup(self)
	PRACTICE_MODEL_LOADER.obtain(self).prefetch()
	house_practice.prefetch_route(index)

func _select(index:int) -> void:
	outdoor_panel_mode=""
	if private_view:_show_village()
	super._select(index)
	var actions:Array=[_outdoor_arc_action("details","التفاصيل","Details")]
	var lot:Dictionary=lots[index]
	var tier:=int(lot.tier)
	if index==own_seat:
		actions.append(_outdoor_arc_action("castle","دخول قلعتي","Enter castle"))
		if tier<snapshot.catalog.home.size():
			actions.append(_outdoor_arc_action("build" if tier==0 else "upgrade","بناء" if tier==0 else "ترقية","Build" if tier==0 else "Upgrade","castle",not _economy_can_offer("build" if tier==0 else "upgrade")))
		if tier>0 and not bool(lot.expanded):
			actions.append(_outdoor_arc_action("expand","توسعة","Expand","expand",not _economy_can_offer("expand")))
		if bool(lot.expanded) and int(lot.farmTier)<3:
			actions.append(_outdoor_arc_action("farm","المزرعة","Farm","farm",not _economy_can_offer("farm")))
	var box:=AABB(Vector3(lot.position)-Vector3(6.2,0,5.5),Vector3(12.4,.2,11.0))
	var residence:Node3D=lot.get("residence")
	if is_instance_valid(residence) and home_bounds_by_tier.has(tier):
		box=residence.global_transform*home_bounds_by_tier[tier]
	_open_outdoor_arc(box,actions)

func _profile_pending()->bool:
	return pending_action.get("action","")=="profile"

func _open_profile()->void:
	if not world_ready or request_busy or _palace_practice_active() or not is_instance_valid(session) or not session.verified:return
	production_coordinator.close()
	_close_outdoor_overlays()
	_stop_camera_motion()
	fingers.clear()
	_reset_gesture()
	_release_world_mouse()
	if is_instance_valid(private_court):
		private_court.reset_input()
		private_court._close_modal()
	if not is_instance_valid(profile_panel):
		var layer:=CanvasLayer.new()
		layer.name="RoyalProfileCanvas"
		layer.layer=47
		add_child(layer)
		profile_panel=PROFILE.new()
		layer.add_child(profile_panel)
		profile_panel.save_requested.connect(_save_profile)
		profile_panel.refresh_requested.connect(_refresh)
	profile_panel.present(snapshot,language,pending_action,request_busy,true)
	profile_panel.show()

func _save_profile(value:String,avatar:String)->void:
	if not world_ready or request_busy or not is_instance_valid(profile_panel) or not profile_panel.visible:return
	if not is_instance_valid(session) or not session.verified:return
	# Older village receipts have no profile contract. Never fake or send
	# a mutation the backend has not advertised.
	if not snapshot.has("profile"):
		profile_panel.present(snapshot,language,{},false,true)
		return
	var clean:=value.strip_edges()
	if clean.length()<2 or clean.length()>28 or avatar not in PORTRAITS.IDS:return
	if pending_action.is_empty():
		pending_action={"action":"profile","name":clean,"avatarId":avatar,"requestId":Crypto.new().generate_random_bytes(16).hex_encode(),"expectedRevision":int(snapshot.ownRevision)}
	elif not _profile_pending() or pending_action.name!=clean or pending_action.avatarId!=avatar:return
	request_busy=true
	_update_info()
	session.strategy_request(pending_action.duplicate(true))

func _open_store()->void:
	if not world_ready or request_busy:return
	production_coordinator.close()
	_close_outdoor_overlays()
	_stop_camera_motion()
	fingers.clear()
	_reset_gesture()
	_release_world_mouse()
	if is_instance_valid(private_court):
		private_court.reset_input()
		private_court._close_modal()
	if is_instance_valid(starter_pack_panel):starter_pack_panel.hide()
	if not is_instance_valid(store_panel):
		var layer:=CanvasLayer.new()
		layer.name="RoyalStoreCanvas"
		layer.layer=46
		add_child(layer)
		store_panel=STORE.new()
		layer.add_child(store_panel)
		store_panel.route_requested.connect(_store_route)
	store_panel.present(snapshot,language,request_busy)
	store_panel.show()

func _store_route(key:String)->void:
	if not world_ready or request_busy:return
	match key:
		"lion_preview":_open_lion_preview()
		"castle","farm":
			_focus_own()
			if private_view and is_instance_valid(private_court):
				private_court.select_region("keep" if key=="castle" else "farm")
		"market":
			_focus_market()
			if PRODUCTION.MARKET.valid(snapshot):
				for landmark:Dictionary in landmarks:
					if landmark.kind=="market":
						_select_landmark(landmark)
						production_coordinator.open_market()
						break
		"bag":_open_starter_pack()
		"heroes":
			_focus_own()
			if private_view and is_instance_valid(private_court):private_court._hud_pressed("heroes")

func _open_lion_preview()->void:
	if not world_ready or own_seat<0 or request_busy or not OVERNIGHT_ASSETS.lion_available():return
	if not is_instance_valid(store_panel):return
	if not is_instance_valid(lion_preview_panel):
		lion_preview_panel=LION_PREVIEW.new()
		store_panel.get_parent().add_child(lion_preview_panel)
		lion_preview_panel.closed.connect(_open_store)
		lion_preview_panel.apply_requested.connect(_set_lion_local_test)
	lion_preview_seat=own_seat
	lion_preview_panel.present(language,local_lion_test_seat==own_seat)

func _set_lion_local_test(enabled:bool)->void:
	# Device/session-local trial. Never alter receipt, balance, tier, names,
	# backend requests, or other plots. It resets when signing out.
	if not world_ready or own_seat<0 or own_seat>=lots.size() or lion_preview_seat!=own_seat or not bool(lots[own_seat].get("owned",false)):return
	lion_preview_seat=-1
	if enabled and not OVERNIGHT_ASSETS.lion_available():return
	var next:=own_seat if enabled else -1
	if next==local_lion_test_seat:return
	local_lion_test_seat=next
	if exterior_ready:_build_plot(own_seat)
	_refresh_private()
	var private_lion_ok:=is_instance_valid(private_court) and is_instance_valid(private_court.estate) and is_instance_valid(private_court.estate.keep_root.get_node_or_null("FloatingLionDecoration"))
	if enabled and (exterior_ready and not bool(lots[own_seat].get("lion_preview_active",false)) or not exterior_ready and not private_lion_ok):
		local_lion_test_seat=-1
		if exterior_ready:_build_plot(own_seat)
		_status_message(_t("تعذر تجهيز الزينة؛ بقي المظهر الأصلي.","Decoration unavailable; default appearance preserved."))
	if exterior_ready:_filter_materials(lots[own_seat].visual)
	_refresh_private()
	_update_info()

func _starter_pack_available()->bool:
	return world_ready and STARTER_PACK.valid_pack(snapshot)

func _starter_pack_unclaimed()->bool:
	return _starter_pack_available() and not bool(snapshot.starterPack.claimed)

func _starter_pending()->bool:
	return pending_action.get("action","")=="claim_starter_pack"

func _open_starter_pack()->void:
	if not _starter_pack_available():return
	production_coordinator.close()
	_stop_camera_motion()
	fingers.clear()
	_reset_gesture()
	_release_world_mouse()
	if is_instance_valid(private_court):private_court.reset_input()
	if not is_instance_valid(starter_pack_panel):
		var layer:=CanvasLayer.new()
		layer.name="StarterPackCanvas"
		layer.layer=45
		add_child(layer)
		starter_pack_panel=STARTER_PACK.new()
		layer.add_child(starter_pack_panel)
		starter_pack_panel.claim_requested.connect(_claim_starter_pack)
		starter_pack_panel.refresh_requested.connect(_refresh)
		starter_pack_panel.store_requested.connect(_open_store)
	starter_pack_panel.present(snapshot,language,request_busy,pending_action)
	starter_pack_panel.show()

func _claim_starter_pack()->void:
	if not world_ready or request_busy or not is_instance_valid(starter_pack_panel) or not starter_pack_panel.visible:return
	if not is_instance_valid(session) or not session.verified or not STARTER_PACK.valid_pack(snapshot) or bool(snapshot.starterPack.claimed):return
	if not pending_action.is_empty() and not _starter_pending():return
	if pending_action.is_empty():
		pending_action={"action":"claim_starter_pack","requestId":Crypto.new().generate_random_bytes(16).hex_encode(),"expectedRevision":int(snapshot.ownRevision)}
	starter_pack_panel.set_error("")
	request_busy=true
	_update_info()
	session.strategy_request(pending_action.duplicate(true))

func _daily_available()->bool:
	return world_ready and DAILY.valid(snapshot)

func _daily_pending()->bool:
	return pending_action.get("action","")==DAILY.ACTION

func _open_daily_panel()->void:
	if not _daily_available() or request_busy:return
	production_coordinator.close()
	_stop_camera_motion()
	fingers.clear()
	_reset_gesture()
	_release_world_mouse()
	if is_instance_valid(private_court):
		private_court.reset_input()
		if is_instance_valid(private_court.story_panel):private_court.story_panel.close()
	if not is_instance_valid(daily_panel):
		var layer:=CanvasLayer.new()
		layer.name="DailyLifeCanvas"
		layer.layer=45
		add_child(layer)
		daily_panel=DAILY_PANEL.new()
		layer.add_child(daily_panel)
		daily_panel.claim_requested.connect(_claim_daily_task)
		daily_panel.refresh_requested.connect(_refresh)
		daily_panel.weekly_requested.connect(_open_weekly_from_daily)
		daily_panel.resident_requested.connect(_visit_resident_offer)
	daily_panel.present(snapshot,language,request_busy,pending_action)
	daily_panel.show()

func _open_weekly_from_daily()->void:
	if request_busy or not is_instance_valid(daily_panel):return
	daily_panel.hide()
	if not private_view:_focus_own()
	if is_instance_valid(private_court):private_court._hud_pressed("tasks")

func _claim_daily_task(key:String)->void:
	if not _daily_available() or request_busy or not is_instance_valid(daily_panel) or not daily_panel.visible:return
	if not is_instance_valid(session) or not session.verified or not DAILY.allowed(snapshot,key):return
	if not pending_action.is_empty() and (not _daily_pending() or pending_action.get("task")!=key):return
	if pending_action.is_empty():
		pending_action={"action":DAILY.ACTION,"task":key,"dailyVersion":int(snapshot.dailyLife.version),"dailyDay":int(snapshot.dailyLife.day),"requestId":Crypto.new().generate_random_bytes(16).hex_encode(),"expectedRevision":int(snapshot.ownRevision)}
	daily_panel.set_error("")
	request_busy=true
	_update_info()
	session.strategy_request(pending_action.duplicate(true))

func _resident_pending()->bool:
	return pending_action.get("action","")==RESIDENT_REQUEST.ACTION

func _visit_resident_offer()->void:
	if request_busy or not world_ready or not RESIDENT_REQUEST.valid(snapshot) or not bool(snapshot.residentRequest.available):return
	if is_instance_valid(daily_panel):daily_panel.hide()
	_show_village()
	var index:=int(snapshot.residentRequest.residentIndex)
	for landmark in landmarks:
		if str(landmark.kind)=="resident" and int(landmark.index)==index:
			# Reuse the established real resident-home focus. This visit does
			# not open a purchase, execute a trade or mutate account state.
			super._select_landmark(landmark)
			_focus_landmark()
			_clear_outdoor_selection()
			return

func _open_resident_request()->void:
	if not world_ready or private_view or request_busy or not RESIDENT_REQUEST.valid(snapshot) or str(selected_landmark.get("kind",""))!="resident":return
	var index:=int(selected_landmark.get("index",-1))
	if index!=int(snapshot.residentRequest.residentIndex):return
	resident_panel_index=index
	production_coordinator.close()
	_clear_outdoor_selection()
	_stop_camera_motion()
	fingers.clear()
	_reset_gesture()
	_release_world_mouse()
	if not is_instance_valid(resident_request_panel):
		var layer:=CanvasLayer.new()
		layer.name="ResidentRequestCanvas"
		layer.layer=45
		add_child(layer)
		resident_request_panel=RESIDENT_PANEL.new()
		layer.add_child(resident_request_panel)
		resident_request_panel.deliver_requested.connect(_deliver_resident_request)
		resident_request_panel.refresh_requested.connect(_refresh)
	resident_request_panel.present(snapshot,language,request_busy,pending_action,resident_panel_index)
	resident_request_panel.show()

func _deliver_resident_request()->void:
	if not world_ready or private_view or request_busy or not is_instance_valid(resident_request_panel) or not resident_request_panel.visible:return
	if not is_instance_valid(session) or not session.verified or not RESIDENT_REQUEST.allowed(snapshot,resident_panel_index):return
	var q:Dictionary=snapshot.residentRequest
	if not pending_action.is_empty() and (not _resident_pending() or pending_action.get("contractId")!=q.contractId):return
	if pending_action.is_empty():
		pending_action={"action":RESIDENT_REQUEST.ACTION,"contractId":q.contractId,"residentIndex":int(q.residentIndex),"contractVersion":int(q.version),"contractDay":int(q.day),"requestId":Crypto.new().generate_random_bytes(16).hex_encode(),"expectedRevision":int(snapshot.ownRevision)}
	resident_request_panel.set_error("")
	request_busy=true
	_update_info()
	session.strategy_request(pending_action.duplicate(true))

func _production_overlay_open()->bool:
	return (is_instance_valid(profile_panel) and profile_panel.is_visible_in_tree()) or (is_instance_valid(lion_preview_panel) and lion_preview_panel.is_visible_in_tree()) or (is_instance_valid(store_panel) and store_panel.is_visible_in_tree()) or (is_instance_valid(resident_request_panel) and resident_request_panel.is_visible_in_tree()) or (is_instance_valid(daily_panel) and daily_panel.is_visible_in_tree()) or (is_instance_valid(starter_pack_panel) and starter_pack_panel.is_visible_in_tree()) or (is_instance_valid(production_coordinator) and production_coordinator.blocks_world_touch()) or (is_instance_valid(private_court) and ((is_instance_valid(private_court.story_panel) and private_court.story_panel.is_visible_in_tree()) or (is_instance_valid(private_court.hero_panel) and private_court.hero_panel.is_visible_in_tree())))

func _input(event:InputEvent)->void:
	if _production_overlay_open():return
	super._input(event)

func _unhandled_input(event: InputEvent) -> void:
	if _production_overlay_open():return
	if world_ready and not private_view:
		if (is_instance_valid(outdoor_arc) and outdoor_arc.is_open()) or (is_instance_valid(outdoor_royal_hud) and outdoor_royal_hud.modal.visible):
			get_viewport().set_input_as_handled()
			return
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
	_economy_refreshing=false
	if ECONOMY.supports(str(pending_action.get("action",""))):
		# A denial or unknown result stops the waiting queue and clears the
		# forecast. No local spend/award was ever applied. On ambiguity
		# keep the original exact body, never generate a new transaction.
		var action_title:=ECONOMY.title(str(pending_action.action),ECONOMY.body_scope(pending_action),language)
		economy.waiting.clear()
		var uncertain:=code not in PRODUCTION.DEFINITIVE_ERRORS and code not in ["HOME_ALREADY_BUILT","HOME_LEVEL_INVALID","EXPANSION_INVALID","FARM_EXPANSION_REQUIRED","OWNERSHIP_REQUIRED","VERIFIED_EMAIL_REQUIRED"]
		var production_handled:bool=is_instance_valid(production_coordinator) and production_coordinator.on_failure(code)
		if not uncertain:
			pending_action={}
			economy.active={}
		_economy_feedback_now(action_title+" • "+(_t("النتيجة غير مؤكدة؛ أعد الطلب نفسه أو حدّث البيانات.","Unconfirmed; retry the same request or refresh.") if uncertain else (_t("تغيرت البيانات؛ حدّثها قبل إعادة العملية.","State changed; refresh before retrying.") if code in ["STRATEGY_STATE_CHANGED","REQUEST_ID_REUSED","MARKET_QUOTE_CHANGED"] else _t("لم تُقبل العملية. لم يتم تعديل الرصيد محليًا.","Action rejected. No local balance was changed."))),"failed")
		_update_info()
		_economy_sync_controls()
		if not production_handled and is_instance_valid(private_court) and private_view:private_court.status_message(_economy_message)
		return
	if _profile_pending():
		var uncertain:=code in ["NETWORK_ERROR","BAD_STRATEGY_RESPONSE","BAD_ADMISSION_RESPONSE","SERVER_ERROR","ACTION_BUSY","BAD_PRODUCTION_RECEIPT","BAD_PROFILE_RECEIPT"]
		if not uncertain:pending_action={}
		_update_info()
		if is_instance_valid(profile_panel):
			if code in ["ACTION_INVALID","ACTION_FIELDS_INVALID","STRATEGY_SERVER_UPDATE_REQUIRED"]:
				# A definite unsupported action cannot alter confirmed profile.
				profile_panel.present(snapshot,language,{},false,true)
				profile_panel.set_status(_t("تعديل الملف الشخصي غير متاح مؤقتًا. اسمك وصورتك المحفوظان لم يتغيرا.","Profile editing is temporarily unavailable. Your saved name and portrait are unchanged."))
				return
			var msg:=_t("تعذر تأكيد الحفظ. حدّث الملف أو أعد المحاولة بنفس الطلب.","Save not confirmed. Refresh or retry the same request.")
			if code=="NAME_INVALID":msg=_t("اختر اسمًا صالحًا من حرفين إلى 28 حرفًا.","Choose a valid name of 2–28 characters.")
			elif code=="STRATEGY_STATE_CHANGED":msg=_t("تغيرت البيانات. حدّث الملف قبل إعادة المحاولة.","State changed. Refresh before retrying.")
			profile_panel.set_status(msg)
		return
	if _resident_pending():
		var uncertain:bool=code in ["NETWORK_ERROR","BAD_STRATEGY_RESPONSE","BAD_ADMISSION_RESPONSE","SERVER_ERROR","ACTION_BUSY","BAD_PRODUCTION_RECEIPT","BAD_RESIDENT_RECEIPT"]
		if not uncertain:pending_action={}
		if is_instance_valid(resident_request_panel):
			var msg:=_t("تعذر تأكيد التسليم. أعد المحاولة أو حدّث الطلب.","Delivery not confirmed. Retry or refresh the request.")
			if code=="RESOURCES_INSUFFICIENT":msg=_t("رصيد المورد غير كافٍ.","Insufficient material.")
			elif code in ["RESIDENT_ALREADY_DELIVERED","RESIDENT_EXPIRED","RESIDENT_QUOTE_CHANGED","RESIDENT_WRONG_HOME","STRATEGY_STATE_CHANGED"]:msg=_t("تغير الطلب، حدّث البيانات ثم زُر المنزل المحدد.","The request changed. Refresh and visit the indicated home.")
			resident_request_panel.set_error(msg)
		_update_info()
		return
	if _daily_pending():
		var uncertain:bool=code in ["NETWORK_ERROR","BAD_STRATEGY_RESPONSE","BAD_ADMISSION_RESPONSE","SERVER_ERROR","ACTION_BUSY","BAD_PRODUCTION_RECEIPT","BAD_DAILY_RECEIPT"]
		if not uncertain:pending_action={}
		if is_instance_valid(daily_panel):
			var msg:=_t("تعذر تأكيد استلام السمعة. أعد المحاولة أو حدّث أعمال اليوم.","Reputation receipt not confirmed. Retry or refresh today's work.")
			if code in ["DAILY_ALREADY_CLAIMED","DAILY_DAY_CHANGED","DAILY_CATALOG_CHANGED","STRATEGY_STATE_CHANGED"]:msg=_t("تغيّرت أعمال اليوم؛ حدّث البيانات.","Today's work changed; refresh.")
			elif code=="DAILY_GOAL_REQUIRED":msg=_t("لم يكتمل العمل بعد وفق السيرفر.","The server has not confirmed the goal yet.")
			daily_panel.set_error(msg)
		_update_info()
		return
	if _starter_pending():
		# Unknown network outcome: preserve the original transaction ID.
		# A current receipt or a changed revision resolves the pending slot.
		var uncertain:bool=code in ["NETWORK_ERROR","BAD_STRATEGY_RESPONSE","BAD_ADMISSION_RESPONSE","SERVER_ERROR","ACTION_BUSY","BAD_PRODUCTION_RECEIPT"]
		if not uncertain:pending_action={}
		if is_instance_valid(starter_pack_panel):
			var msg:=_t("تعذر تأكيد الاستلام. أعد المحاولة أو حدّث الحقيبة.","Claim not confirmed. Retry or refresh the bag.")
			if code=="STARTER_PACK_ALREADY_CLAIMED":msg=_t("سبق استلام المؤونة. حدّث الحقيبة.","Provisions were already claimed. Refresh the bag.")
			elif code=="STRATEGY_STATE_CHANGED":msg=_t("تغيرت بيانات القرية. حدّث الحقيبة.","Village state changed. Refresh the bag.")
			starter_pack_panel.set_error(msg)
		_update_info()
		return
	if is_instance_valid(production_coordinator) and production_coordinator.on_failure(code):
		_update_info()
		return
	var message: String
	match code:
		"RESOURCES_INSUFFICIENT":message=_t("الموارد غير كافية.","Insufficient resources.")
		"STRATEGY_STATE_CHANGED":message=_t("تغيرت البيانات، حدّث القرية.","State changed. Refresh the village.")
		"STRATEGY_SERVER_UPDATE_REQUIRED":message=_t("يتطلب هذا الإصدار تحديث سيرفر القرية.","This release requires the village server update.")
		"NAME_INVALID":message=_t("اختر اسمًا صالحًا للقلعة من حرفين إلى 28 حرفًا.","Choose a valid castle name (2–28 characters).")
		"INVALID_LOGIN_CREDENTIALS","INVALID_PASSWORD","EMAIL_NOT_FOUND":message=_t("البريد أو كلمة المرور غير صحيحين.","Incorrect email or password.")
		"EMAIL_EXISTS":message=_t("هذا البريد مسجل بالفعل. سجّل الدخول أو استعد كلمة المرور.","This account already exists. Sign in or reset the password.")
		"NETWORK_ERROR":message=_t("تعذر الاتصال. أعد المحاولة للتحقق من العملية.","Network unavailable. Retry to confirm the action.")
		_:message=_t("تعذر إكمال العملية. أعد المحاولة لاحقًا.","Could not complete this action. Please retry later.")
	if world_ready:
		if code!="NETWORK_ERROR":
			pending_action={}
		_update_info()
		_status_message(message)
	else:
		_account_status(message)

func _signed_out() -> void:
	if _switch_cache_deadline>0:_evict_inactive_world()
	economy.clear()
	_economy_refreshing=false
	_economy_message="";_economy_state=""
	if is_instance_valid(economy_feedback):economy_feedback.clear()
	if is_instance_valid(profile_panel):profile_panel.clear()
	if is_instance_valid(house_practice):house_practice.cancel()
	if is_instance_valid(palace_practice):
		palace_practice.cancel(false)
		palace_practice.claimed=false
	palace_trial_claimed=false
	lion_preview_seat=-1
	local_lion_test_seat=-1
	if is_instance_valid(lion_preview_panel):lion_preview_panel.clear()
	# Stop any optional story presentation synchronously, even when the
	# boot flow uses a deferred scene change. Never retain a staged actor.
	if is_instance_valid(private_court):
		if is_instance_valid(private_court.story_panel):private_court.story_panel.clear_session()
		if is_instance_valid(private_court.hero_panel):private_court.hero_panel.clear_session()
	local_village_preview_count=0
	configure_distant_architecture(0)
	if is_instance_valid(resident_request_panel):resident_request_panel.clear()
	resident_panel_index=-1
	if is_instance_valid(daily_panel):daily_panel.clear()
	if is_instance_valid(starter_pack_panel):starter_pack_panel.clear()
	if is_instance_valid(store_panel):store_panel.clear()
	if is_instance_valid(production_coordinator):production_coordinator.clear()
	outdoor_hire_enabled=false
	_close_outdoor_overlays()
	_stop_camera_motion()
	if from_boot:
		get_tree().call_deferred("change_scene_to_file","res://scenes/strategy/boot.tscn")
		return
	private_view=false
	private_selection=""
	if is_instance_valid(private_court):private_court.leave_view()
	root_geometry.process_mode=Node.PROCESS_MODE_INHERIT
	root_geometry.show()
	village_hud.show()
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
		lots[i]["local_demo"]=false
		if changed and exterior_ready:
			_build_plot(i)
	panel.hide()
	selection.hide()
	selected=-1
	selected_landmark={}
	_show_login()
	_update_info()

func _status_message(message:String) -> void:
	if private_view and is_instance_valid(private_court):
		private_court.status_message(message)
		return
	if is_instance_valid(info) and selected>=0:
		info.text+="\n"+message
	elif is_instance_valid(resource_label):
		resource_label.text=message
	# The legacy resource label is hidden; expose errors in a real dialog.
	if not private_view and is_instance_valid(panel):
		if selected<0:
			info.text=message
			upgrade_button.hide()
			expand_button.hide()
			farm_button.hide()
			landmark_focus_button.hide()
		outdoor_panel_mode="status" if selected<0 else outdoor_panel_mode
		panel.show()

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
	if world_ready and is_instance_valid(profile_panel) and profile_panel.visible:profile_panel.present(snapshot,language,pending_action,request_busy)
	if is_instance_valid(resident_request_panel):resident_request_panel.present(snapshot,language,request_busy,pending_action,resident_panel_index)
	if is_instance_valid(daily_panel):daily_panel.present(snapshot,language,request_busy,pending_action)
	if is_instance_valid(starter_pack_panel):starter_pack_panel.present(snapshot,language,request_busy,pending_action)
	if is_instance_valid(store_panel) and store_panel.visible:store_panel.present(snapshot,language,request_busy)
	if is_instance_valid(production_coordinator) and production_coordinator.panel.language!=language:
		production_coordinator.sync_language()
	if not is_instance_valid(resource_label):
		return
	if not world_ready:
		resource_label.text=_t("اتصل بحسابك لتظهر القرى الحقيقية","Sign in to load the real village")
		upgrade_button.disabled=true
		farm_button.disabled=true
		expand_button.disabled=true
		refresh_button.disabled=true
		if is_instance_valid(outdoor_royal_hud):
			outdoor_royal_hud.starter_pack_available=false
			outdoor_royal_hud.starter_pack_unclaimed=false
			outdoor_royal_hud.language_changed(language)
			outdoor_royal_hud.set_quality_caption(_render_quality_caption(language))
			outdoor_royal_hud.set_local_preview(false,0)
			outdoor_royal_hud.apply_receipt({},"",-1,"",0,false,false)
		return
	var r: Dictionary=snapshot.resources
	var title: Dictionary=snapshot.villageName
	title_label.text="%s | %d/100\n%s"%[str(title.get(language,"")),int(snapshot.memberCount),_t("200 موقع: 20 ساكنًا • 80 احتياط","200 sites: 20 residents • 80 reserve")]
	resource_label.text=_price_text(r)
	refresh_button.disabled=request_busy
	var is_own:=selected==own_seat
	# Landmarks are shared village landmarks, not player property. Their panel
	# is informational only; never offer private construction or farm actions.
	var plot_selected:=selected>=0
	expand_button.visible=plot_selected
	farm_button.visible=plot_selected
	var own: Dictionary=lots[own_seat]
	if is_instance_valid(outdoor_royal_hud):
		outdoor_royal_hud.starter_pack_available=_starter_pack_available()
		outdoor_royal_hud.starter_pack_unclaimed=_starter_pack_unclaimed()
		outdoor_royal_hud.language_changed(language)
		outdoor_royal_hud.set_quality_caption(_render_quality_caption(language))
		outdoor_royal_hud.set_local_preview(local_village_preview_enabled,local_village_preview_count)
		outdoor_royal_hud.apply_receipt(r,str(own.name),int(own.tier),str(title.get(language,"")),int(snapshot.memberCount),true,request_busy,str(snapshot.plots[own_seat].get("avatarId","default")))
	_sync_economy_hud()
	upgrade_button.disabled=not is_own or not _economy_can_offer("build" if int(own.tier)==0 else "upgrade")
	expand_button.disabled=not is_own or not _economy_can_offer("expand")
	farm_button.disabled=not is_own or not _economy_can_offer("farm")
	upgrade_button.text=_t("بناء القلعة","Build castle") if int(own.tier)==0 else _t("ترقية القلعة","Upgrade castle")
	if selected>=0:
		var lot: Dictionary=lots[selected]
		var name:=str(lot.name) if not str(lot.name).is_empty() else _t("أرض متاحة","Available land")
		if bool(lot.get("local_demo",false)):
			name=_t("قلعة تجريبية محلية","Local test castle")
		info.text=_t("الأرض %d | %s | القلعة %d | المزرعة %d","Plot %d | %s | Castle %d | Farm %d")%[selected+1,name,int(lot.tier),int(lot.farmTier)]
		if is_own and int(own.tier)<snapshot.catalog.home.size():
			var prices: Array=snapshot.catalog.home
			info.text+="\n"+_t("تكلفة البناء/الترقية: ","Build/upgrade cost: ")+_price_text(prices[int(own.tier)])
		if is_own and int(own.tier)>0 and not bool(own.expanded):
			info.text+="\n"+_t("التوسعة: ","Expansion: ")+_price_text(snapshot.catalog.expand)
		if is_own and bool(own.expanded) and int(own.farmTier)<3:
			info.text+="\n"+_t("المزرعة: ","Farm: ")+_price_text(snapshot.catalog.farm[int(own.farmTier)])
		if request_busy and economy.active.is_empty():
			info.text+="\n"+_t("جاري تأكيد السيرفر…","Waiting for server confirmation…")


	if private_view:
		title_label.text=_t("قلعتي | المستوى %d","My castle | Level %d")%int(own.tier)
		upgrade_button.visible=private_selection=="keep"
		expand_button.visible=private_selection=="farm"
		farm_button.visible=private_selection=="farm"
		landmark_focus_button.visible=private_selection=="gate"
		if private_selection=="keep":
			info.text=_t("القلعة | المستوى %d","Castle | Level %d")%int(own.tier)+("\n"+_t("تكلفة البناء/الترقية: ","Build/upgrade cost: ")+_price_text(snapshot.catalog.home[int(own.tier)]) if int(own.tier)<snapshot.catalog.home.size() else "")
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

		if request_busy and economy.active.is_empty() and selected==own_seat and not private_selection.is_empty():
			info.text+="\n"+_t("جاري تأكيد السيرفر…","Waiting for server confirmation…")

		if is_instance_valid(private_court):
			private_court.language_changed(language)
			private_court._sync_modal()

	if not private_view and not outdoor_panel_mode.is_empty():
		upgrade_button.visible=outdoor_panel_mode in ["build","upgrade"] and selected==own_seat
		expand_button.visible=outdoor_panel_mode=="expand" and selected==own_seat
		farm_button.visible=outdoor_panel_mode=="farm" and selected==own_seat
		landmark_focus_button.hide()
