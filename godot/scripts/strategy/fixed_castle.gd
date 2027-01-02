extends Control
## Genuine 3D fixed-oblique private castle HUD. All values and actions
## originate in the authenticated live village receipt; decorative life has no
## simulated balances, production, characters, ownership, or combat state.
const COURT=preload("res://scripts/strategy/private_court.gd")
const ARC=preload("res://scripts/strategy/context_arc.gd")
const STORY_PANEL=preload("res://scripts/strategy/story_panel.gd")
const HERO_PANEL=preload("res://scripts/strategy/hero_panel.gd")
signal production_requested(site:String)
signal market_requested
const ICONS=preload("res://assets/castle/castle-icons.svg")
const WOOD=preload("res://assets/castle/wood-gold.svg")
const ROYAL_WINDOW=preload("res://scripts/strategy/royal_window.gd")
const PORTRAITS=preload("res://scripts/strategy/profile_portraits.gd")
var profile_avatar:="default"
const FONT=preload("res://assets/ui/LOTV-UI.ttf")
const GOLD=Color("#efcc82")
const LIGHT=Color("#fff0d2")
const DARK=Color("#241309")
const CENTERS={"keep":Vector3(-3.6,6.2,-11.8),"orchard":Vector3(-10.6,2.4,-3.7),"farm":Vector3(-25.9,1.05,8),"mine":Vector3(22.0,3.15,-23.8),"fountain":Vector3(8.2,2.8,4.6),"gate":Vector3(0,2,20.2),"marble":Vector3(27.5,1.55,-12.4),"stone":Vector3(28.5,1.55,4.7),"wood":Vector3(27.5,1.55,21.0)}
const PINS={"keep":Vector3(-3.6,6.45,-6.8),"farm":Vector3(-25.9,1.35,7),"orchard":Vector3(-10.6,3,-3.7),"mine":Vector3(22.0,4.35,-21.2),"gate":Vector3(0,3,20.2),"marble":Vector3(27.5,1.25,-8.8),"stone":Vector3(28.5,1.25,8.5),"wood":Vector3(27.5,1.25,24.1)}
var estate:Node3D
var estate_camera:Camera3D
const DEFAULT_TARGET:=Vector2(0.0,-3.5)
const DEFAULT_ZOOM:=34.0
const FOCUS_HEIGHT:=3.3
var target:=DEFAULT_TARGET
const PAN_LIMIT:=Vector2(28,24)
const ZOOM_MIN:=13.0
const ZOOM_MAX:=58.0
var touch_points:Dictionary={}
var pinch_secondary:=-1
var view_target:=DEFAULT_TARGET
var view_zoom:=DEFAULT_ZOOM
var gesture_span:=0.0
var gesture_mid:=Vector2.ZERO
var pan_velocity:=Vector2.ZERO
var pan_sample_usec:=0
var pan_drag_usec:=0
var pan_gliding:=false
var pins_rendered:Array[Rect2]=[]
const ICON_KEYS=["gold","wood","stone","marble","settings","keep","farm","orchard","mine","gate","heroes","tasks","village","market","bag","refresh","palace","mail"]
const ILLUSTRATED={
	"gold":preload("res://assets/castle/icons/gold.png"),
	"wood":preload("res://assets/castle/icons/wood.png"),
	"stone":preload("res://assets/castle/icons/stone.png"),
	"settings":preload("res://assets/castle/icons/settings.png"),
	"keep":preload("res://assets/castle/icons/castle.png"),
	"farm":preload("res://assets/castle/icons/wheat.png"),
	"heroes":preload("res://assets/castle/icons/heroes.png"),
	"tasks":preload("res://assets/castle/icons/missions.png"),
	"village":preload("res://assets/castle/icons/village.png"),
	"market":preload("res://assets/castle/icons/market.png"),
	"bag":preload("res://assets/castle/icons/bag.png"),
	"palace":preload("res://assets/castle/icons/crown.png"),
	"mail":preload("res://assets/castle/icons/mail.png"),
	"profile":preload("res://assets/castle/icons/profile.png"),
	"events":preload("res://assets/castle/icons/events.png"),
	"hunt":preload("res://assets/castle/icons/hunt.png"),
}
var village:Node3D
var loaded_tier:=-1
var loaded_farm:=-1
var loaded_expanded:=false
var resources:Dictionary={}
var displayed_resources:Dictionary={} # UI-only, confirmed resources remain above.
var production_enabled:=false
var castle_name:=""
var pan:=Vector2.ZERO
var play_rect:=Rect2()
var dragging_index:=-1
var mouse_grab:=false
var press_origin:=Vector2.ZERO
var previous_point:=Vector2.ZERO
var dragged:=false
var ignored_touches:Dictionary={}
var multi_touch:=false
var clock:=0.0
var unit:=1.0
var hud_top:=Rect2()
var hud_bottom:=Rect2()
var buttons:Dictionary={}
# Only suppress normal HUD paint during the optional first-scene stage.
var story_presentation_mode:=false
var button_icons:Dictionary={}
var arc:Control
var arc_site:=""
var modal_action:=""
var story_panel:Control
var hero_panel:Control
var modal:PanelContainer
var modal_heading:Label
var modal_detail:Label
var modal_credits_scroll:ScrollContainer
var modal_row:VBoxContainer
var settings_grid:GridContainer
var modal_column:VBoxContainer
var modal_buttons:Dictionary={}
var modal_kind:=""
var error_message:=""
var language:="ar"
var layout_ready:=false
var atlas:Dictionary={}
var legacy_terminal_redraw_review:=false
var _terminal_idle_stamp:Array=[]
# Keep fixed artwork in its own retained canvas; panning only reprojects
# the building labels. The original complete paint remains testable offline.
var legacy_full_hud_pan_redraw_review:=false
var _static_hud:Control
var _static_hud_stamp:Array=[]
var _paint_canvas:CanvasItem
class RetainedCastleHud extends Control:
	var host:Control
	func _draw()->void:
		if is_instance_valid(host):host._draw_retained_hud(self)


func setup(host:Node3D)->void:
	village=host
	name="PrivateCastleFixedPerspective"
	# Geometry and HUD hit boxes use physical screen coordinates in both languages.
	layout_direction=Control.LAYOUT_DIRECTION_LTR
	mouse_filter=Control.MOUSE_FILTER_STOP
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	for i in ICON_KEYS.size():
		var icon:=AtlasTexture.new()
		icon.atlas=ICONS
		icon.region=Rect2((i%5)*96,(i/5)*96,96,96)
		atlas[ICON_KEYS[i]]=icon
	for key in ILLUSTRATED:atlas[key]=ILLUSTRATED[key]
	ensure_estate()
	estate_camera=Camera3D.new()
	estate_camera.projection=Camera3D.PROJECTION_PERSPECTIVE
	estate_camera.fov=village.camera.fov
	estate_camera.keep_aspect=Camera3D.KEEP_WIDTH
	estate_camera.size=DEFAULT_ZOOM
	estate_camera.near=.1
	estate_camera.far=village.camera.far
	village.add_child(estate_camera)
	_sync_estate_camera()
	_static_hud=RetainedCastleHud.new()
	_static_hud.name="RetainedFixedCastleHud"
	_static_hud.host=self
	_static_hud.mouse_filter=Control.MOUSE_FILTER_IGNORE
	_static_hud.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(_static_hud)
	_create_buttons()
	_create_modal()
	arc=ARC.new()
	add_child(arc)
	arc.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	arc.chosen.connect(_arc_chosen)
	arc.dismissed.connect(_arc_dismissed)
	resized.connect(_layout)
	_layout()
	set_process(true)

# Keep the UI and the current verified receipt while the hidden 3D estate
# is released. It is reconstructed only after the outdoor scene is retired.
func ensure_estate()->void:
	if is_instance_valid(estate):return
	estate=COURT.new()
	village.add_child(estate)
	estate.setup(village)
	estate.hide()
	estate.process_mode=Node.PROCESS_MODE_DISABLED

func release_estate()->void:
	if not is_instance_valid(estate):return
	if is_instance_valid(story_panel) and story_panel.visible:story_panel.close()
	if is_instance_valid(hero_panel) and hero_panel.visible:hero_panel.close()
	_terminal_idle_stamp.clear()
	estate.free()
	estate=null
	# Transition barrier: do not queue a whole new exterior while the
	# private estate is still awaiting GPU-resource deletion.
	if village.mobile_runtime_budget:RenderingServer.force_sync()

func _t(ar:String,en:String)->String:
	return ar if language=="ar" else en

func _skin(fill:Color,border:Color=GOLD,radius:int=8)->StyleBoxFlat:
	var s:=StyleBoxFlat.new()
	s.bg_color=fill
	s.border_color=border
	s.set_border_width_all(2)
	s.set_corner_radius_all(radius)
	s.content_margin_left=4
	s.content_margin_right=4
	s.content_margin_top=3
	s.content_margin_bottom=3
	return s

func _create_buttons()->void:
	# Actual accessible Godot controls; the illustrated medallions and labels
	# are drawn by this scene so they scale and do not depend on emoji fonts.
	for key in ["profile","settings","heroes","tasks","village","market","bag","keep","farm","orchard","mine","palace","refresh","mail","events"]:
		var b:=Button.new()
		b.name="HUD_"+key
		b.focus_mode=Control.FOCUS_NONE
		b.mouse_default_cursor_shape=Control.CURSOR_POINTING_HAND
		b.add_theme_stylebox_override("normal",StyleBoxEmpty.new())
		b.add_theme_stylebox_override("hover",_skin(Color(.95,.67,.25,.12),Color(.98,.78,.45,.7),7))
		b.add_theme_stylebox_override("pressed",_skin(Color(.3,.16,.05,.6),GOLD,7))
		b.pressed.connect(_hud_pressed.bind(key))
		add_child(b)
		buttons[key]=b
		button_icons[key]=key
	_relabel()

func _create_modal()->void:
	modal=PanelContainer.new()
	modal.name="CastleActionPanel"
	modal.mouse_filter=Control.MOUSE_FILTER_STOP
	modal.add_theme_stylebox_override("panel",ROYAL_WINDOW.panel_style(12))
	var v:=VBoxContainer.new()
	modal_column=v
	v.add_theme_constant_override("separation",8)
	modal.add_child(v)
	modal_heading=Label.new()
	modal_heading.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	modal_heading.add_theme_font_override("font",FONT)
	modal_heading.add_theme_font_size_override("font_size",25)
	modal_heading.add_theme_color_override("font_color",GOLD)
	var title_frame:=PanelContainer.new()
	title_frame.add_theme_stylebox_override("panel",ROYAL_WINDOW.heading_style(9))
	v.add_child(title_frame)
	title_frame.add_child(modal_heading)
	modal_detail=Label.new()
	modal_detail.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	modal_detail.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	modal_detail.add_theme_font_override("font",FONT)
	modal_detail.add_theme_font_size_override("font_size",20)
	modal_detail.add_theme_color_override("font_color",LIGHT)
	v.add_child(modal_detail)
	modal_credits_scroll=ScrollContainer.new()
	modal_credits_scroll.name="PrivateScrollableCredits"
	modal_credits_scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED
	modal_credits_scroll.add_theme_stylebox_override("panel",ROYAL_WINDOW.content_surface(8))
	ROYAL_WINDOW.apply_scroll_skin(modal_credits_scroll)
	v.add_child(modal_credits_scroll)
	modal_credits_scroll.hide()
	modal_row=VBoxContainer.new()
	modal_row.name="PrivateBuildingVerticalActions"
	modal_row.add_theme_constant_override("separation",5)
	v.add_child(modal_row)
	settings_grid=GridContainer.new()
	settings_grid.name="PrivateSettingsTwoColumnGrid"
	settings_grid.columns=2
	settings_grid.add_theme_constant_override("h_separation",7)
	settings_grid.add_theme_constant_override("v_separation",7)
	v.add_child(settings_grid)
	for key in ["upgrade","expand","farm","village","lang","refresh","logout","close","quality","store"]:
		var b:=Button.new()
		b.name="Action_"+key
		b.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
		b.custom_minimum_size=Vector2(0,48)
		b.size_flags_horizontal=Control.SIZE_EXPAND_FILL
		b.add_theme_font_override("font",FONT)
		b.add_theme_font_size_override("font_size",20)
		b.add_theme_color_override("font_color",LIGHT)
		ROYAL_WINDOW.apply_button_skin(b,7)
		b.pressed.connect(_modal_pressed.bind(key))
		if key=="close":
			b.size_flags_horizontal=Control.SIZE_SHRINK_CENTER
			b.custom_minimum_size.x=240
			v.add_child(b)
		elif key in ["quality","store","lang","refresh","logout"]:settings_grid.add_child(b)
		else:modal_row.add_child(b)
		modal_buttons[key]=b
	for i in ["quality","lang","refresh","store","logout"].size():
		settings_grid.move_child(modal_buttons[["quality","lang","refresh","store","logout"][i]],i)
	add_child(modal)
	modal.hide()

func _label_for(key:String)->String:
	var names={
		"profile":_t("الملف الشخصي","Profile"),"settings":_t("الإعدادات","Settings"),
		"heroes":_t("الأبطال","Heroes"),
		"tasks":_t("المهام","Tasks"),
		"village":_t("القرية","Village"),
		"market":_t("السوق","Market"),
		"bag":_t("الحقيبة","Bag"),
		"keep":_t("القلعة","Castle"),
		"farm":_t("المزرعة","Farm"),
		"orchard":_t("البستان","Orchard"),
		"mine":_t("المنجم","Mine"),
		"palace":_t("قصر القرية","Palace"),
		"refresh":_t("تحديث","Refresh"),
		"mail":_t("البريد","Mail"),
		"events":_t("الأحداث","Events"),
		"gate":_t("البوابة","Gate"),
		"fountain":_t("النافورة","Fountain"),
		"marble":_t("ورشة الرخام","Marble workshop"),
		"stone":_t("ورشة الحجر","Stone workshop"),
		"wood":_t("ورشة الخشب","Wood workshop"),
	}
	return str(names.get(key,key))

func _relabel()->void:
	for key in buttons:
		buttons[key].tooltip_text=_label_for(key)
		buttons[key].accessibility_name=_label_for(key)

func language_changed(lang:String)->void:
	language=lang
	if is_instance_valid(estate):estate.language_changed(lang)
	_relabel()
	_sync_modal()
	if is_instance_valid(arc) and arc.is_open():_refresh_arc()
	queue_redraw()

func apply_receipt(tier:int,farm:int,expanded:bool)->void:
	loaded_tier=tier
	loaded_farm=farm
	loaded_expanded=expanded
	if is_instance_valid(estate):estate.apply_receipt(tier,farm,expanded)
	resources=village.snapshot.get("resources",{}).duplicate()
	set_displayed_resources(resources)
	castle_name=str(village.lots[village.own_seat].name)
	profile_avatar=PORTRAITS.clean(village.snapshot.plots[village.own_seat].get("avatarId","default")) if not village.snapshot.is_empty() else "default"
	set_production_state(village.snapshot.get("production",{}))
	_sync_modal()
	if is_instance_valid(arc) and arc.is_open():_refresh_arc()
	queue_redraw()

func set_displayed_resources(values:Dictionary)->void:
	if displayed_resources==values:return
	displayed_resources=values.duplicate()
	_sync_retained_hud()
	queue_redraw()

func resource_display_text(key:String)->String:
	var confirmed:=int(resources.get(key,0))
	var shown:=int(displayed_resources.get(key,confirmed))
	return ("≈" if shown!=confirmed else "")+str(shown)

func set_production_state(production:Dictionary)->void:
	production_enabled=COURT.is_production_receipt(production)
	if is_instance_valid(estate):estate.apply_production(production if production_enabled else {})
	if is_instance_valid(arc) and arc.is_open():_refresh_arc()

func _layout()->void:
	if size.x<1 or size.y<1:return
	unit=clampf(size.x/720.0,.55,1.65)
	var top_h:=minf(126*unit,size.y*.17)
	var bottom_h:=minf(102*unit,size.y*.15)
	hud_top=Rect2(0,0,size.x,top_h)
	hud_bottom=Rect2(0,size.y-bottom_h,size.x,bottom_h)
	play_rect=Rect2(0,top_h,size.x,size.y-top_h-bottom_h)
	layout_ready=true
	buttons.profile.position=Vector2(5*unit,5*unit)
	buttons.profile.size=Vector2(105*unit,top_h-10*unit)
	buttons.settings.position=Vector2(size.x-78*unit,8*unit)
	buttons.settings.size=Vector2(70*unit,top_h-16*unit)
	var bottom_keys:=["heroes","tasks","village","market","bag"]
	for i in bottom_keys.size():
		var k:String=bottom_keys[i]
		buttons[k].position=Vector2(size.x*i/5.0,hud_bottom.position.y+5*unit)
		buttons[k].size=Vector2(size.x/5.0,bottom_h-10*unit)
	var side_size:=70*unit
	var row_h:=82*unit
	var start_y:=play_rect.position.y+26*unit
	var left:=["keep","farm","orchard","mail"]
	var right:=["mine","palace","refresh","events"]
	for i in left.size():
		for group in [left,right]:
			var k:String=group[i]
			var x:=8*unit if group==left else size.x-side_size-8*unit
			buttons[k].position=Vector2(x,start_y+i*row_h)
			buttons[k].size=Vector2(side_size,78*unit)
	if is_instance_valid(modal):
		modal.position=Vector2(size.x*.07,hud_bottom.position.y-220*unit)
		modal.size=Vector2(size.x*.86,0)
	_sync_modal()
	if is_instance_valid(arc) and arc.is_open():_refresh_arc()
	queue_redraw()

func reset_input()->void:
	dragging_index=-1
	mouse_grab=false
	dragged=false
	ignored_touches.clear()
	touch_points.clear()
	pinch_secondary=-1
	gesture_span=0
	multi_touch=false
	_stop_motion()
	# Selection/overlays freeze the actually displayed frame, not a pending
	# target that would continue drifting underneath the spotlight.
	if is_instance_valid(estate_camera):
		target=view_target
		estate_camera.size=view_zoom

func enter_view()->void:
	reset_input()
	if is_instance_valid(arc):arc.close()
	arc_site=""
	modal_action=""
	modal_kind=""
	error_message=""
	modal.hide()
	show()
	mouse_filter=Control.MOUSE_FILTER_STOP
	estate.process_mode=Node.PROCESS_MODE_INHERIT
	estate.show()
	estate_camera.make_current()
	_sync_estate_camera()
	_layout()
	queue_redraw()

func leave_view()->void:
	reset_input()
	if is_instance_valid(arc):arc.close()
	arc_site=""
	modal_action=""
	if is_instance_valid(estate):
		estate.hide()
		estate.process_mode=Node.PROCESS_MODE_DISABLED
	if is_instance_valid(village.camera):village.camera.make_current()
	hide()
	mouse_filter=Control.MOUSE_FILTER_IGNORE
	if is_instance_valid(modal):modal.hide()

func _estate_distance(width:float)->float:
	return width/(2.0*tan(deg_to_rad(estate_camera.fov*.5)))

func _estate_pose(at_xz:Vector2,width:float)->Transform3D:
	var at:=Vector3(at_xz.x,FOCUS_HEIGHT,at_xz.y)
	# Use the actual exterior camera constants, not an approximate second
	# set of perspective parameters. No independent tilt, yaw or aperture.
	var yaw:float=village.VILLAGE_YAW
	var pitch:float=village.VILLAGE_PITCH
	var direction:=Vector3(sin(yaw)*cos(pitch),sin(pitch),cos(yaw)*cos(pitch))
	var dist:=_estate_distance(width)
	var eye:=at+direction*dist
	# A close camera behind the elevated keep must not enter a solid
	# wall. This is an additional clearance along the same fixed ray.
	if estate.regions.has("keep"):
		var solid:AABB=estate.regions.keep.grow(.18)
		if solid.has_point(eye):
			var extra:=0.0
			for step in 100:
				if not solid.has_point(eye):break
				extra+=.25
				eye=at+direction*(dist+extra)
	return Transform3D(Basis.looking_at(-direction,Vector3.UP),eye)

func _sync_estate_camera(blend:float=1.0)->void:
	if not is_instance_valid(estate_camera):return
	target=target.clamp(-PAN_LIMIT,PAN_LIMIT)
	estate_camera.size=clampf(estate_camera.size,ZOOM_MIN,ZOOM_MAX)
	view_target=view_target.lerp(target,blend)
	view_zoom=exp(lerpf(log(clampf(view_zoom,ZOOM_MIN,ZOOM_MAX)),log(estate_camera.size),blend))
	estate_camera.transform=_estate_pose(view_target,view_zoom)
	queue_redraw()

func _point(p:Vector3)->Vector2:
	return estate_camera.unproject_position(p)

func _desired_pose()->Transform3D:
	return _estate_pose(target,estate_camera.size)

func _anchor_at(screen:Vector2,pose:Transform3D,strict:bool=true)->Vector3:
	var rect:=get_viewport().get_visible_rect()
	var width:=maxf(rect.size.x,1.0)
	var xy:=(screen-rect.get_center())*(2.0*tan(deg_to_rad(estate_camera.fov*.5))/width)
	var ray:Vector3=(pose.basis*Vector3(xy.x,-xy.y,-1)).normalized()
	# Horizon/sky rays should not create a hundred-metre jump that
	# reverses direction, then snaps to the estate boundary.
	if ray.y>-.26:
		if strict:return Vector3.INF
		xy.y=maxf(xy.y,0.0)
		ray=(pose.basis*Vector3(xy.x,-xy.y,-1)).normalized()
	var t:float=(FOCUS_HEIGHT-pose.origin.y)/ray.y
	if not is_finite(t) or t<=0 or t>200.0:
		return Vector3.INF if strict else Vector3(target.x,FOCUS_HEIGHT,target.y)
	return pose.origin+ray*t

func _ground_at(screen:Vector2)->Vector3:
	# Public geometric probe for CI/review, with bounded sky projection.
	return _anchor_at(screen,_desired_pose(),false)

func _shift_anchor(anchor:Vector3,screen:Vector2)->bool:
	var after:=_anchor_at(screen,_desired_pose())
	if not anchor.is_finite() or not after.is_finite():return false
	var shift:=anchor-after
	if shift.length()>_estate_distance(estate_camera.size)*1.8:return false
	target=(target+Vector2(shift.x,shift.z)).clamp(-PAN_LIMIT,PAN_LIMIT)
	return true

func _panning(delta:Vector2)->void:
	pan+=delta
	var shift:Vector3=village._camera_pan_delta(delta,_estate_distance(estate_camera.size))
	target=(target+Vector2(shift.x,shift.z)).clamp(-PAN_LIMIT,PAN_LIMIT)

func _zoom_at(factor:float,anchor:Vector2,immediate:bool=true)->void:
	if not is_finite(factor) or factor<=0.0:return
	var before:=_anchor_at(anchor,_desired_pose())
	estate_camera.size=clampf(estate_camera.size*factor,ZOOM_MIN,ZOOM_MAX)
	_shift_anchor(before,anchor)
	if immediate:_sync_estate_camera()

func _reset_pinch()->void:
	gesture_span=0
	if pinch_secondary==-1 or not touch_points.has(dragging_index) or not touch_points.has(pinch_secondary):return
	var a:Vector2=touch_points[dragging_index]
	var b:Vector2=touch_points[pinch_secondary]
	gesture_mid=(a+b)*.5
	gesture_span=a.distance_to(b)

func _update_pinch()->void:
	if pinch_secondary==-1 or not touch_points.has(dragging_index) or not touch_points.has(pinch_secondary):return
	var a:Vector2=touch_points[dragging_index]
	var b:Vector2=touch_points[pinch_secondary]
	var mid:Vector2=(a+b)*.5
	var span:=a.distance_to(b)
	if gesture_span<12*unit or span<12*unit:
		_reset_pinch()
		return
	if is_equal_approx(span,gesture_span) and mid.is_equal_approx(gesture_mid):return
	var anchor:=_anchor_at(gesture_mid,_desired_pose())
	estate_camera.size=clampf(estate_camera.size*clampf(gesture_span/span,.48,2.10),ZOOM_MIN,ZOOM_MAX)
	if not _shift_anchor(anchor,mid):_panning(mid-gesture_mid)
	gesture_span=span
	gesture_mid=mid

func _stop_motion()->void:
	pan_velocity=Vector2.ZERO
	pan_sample_usec=0
	pan_drag_usec=0
	pan_gliding=false

func _begin_motion()->void:
	_stop_motion()
	target=view_target
	estate_camera.size=view_zoom
	pan_sample_usec=Time.get_ticks_usec()

func _drag_pan(delta:Vector2)->void:
	var before:=target
	_panning(delta)
	var now:=Time.get_ticks_usec()
	var dt:=clampf(float(now-pan_sample_usec)*.000001,.012,.085)
	var v:Vector2=((target-before)/dt).limit_length(maxf(3.0,_estate_distance(estate_camera.size)*1.35))
	pan_velocity=v if pan_drag_usec==0 or now-pan_drag_usec>120000 else pan_velocity.lerp(v,.68)
	pan_drag_usec=now
	pan_sample_usec=now

func _end_motion(allow_glide:bool)->void:
	var recent:=pan_drag_usec!=0 and Time.get_ticks_usec()-pan_drag_usec<100000
	pan_gliding=allow_glide and recent and pan_velocity.length_squared()>.12
	if not pan_gliding:_stop_motion()

func _update_glide(delta:float)->void:
	if not pan_gliding or dragging_index!=-1 or mouse_grab:return
	var decay:=exp(-10.5*delta)
	var wanted:=pan_velocity*((1.0-decay)/10.5)
	var before:=target
	target=(target+wanted).clamp(-PAN_LIMIT,PAN_LIMIT)
	var applied:=target-before
	if absf(applied.x-wanted.x)>.001:pan_velocity.x=0
	if absf(applied.y-wanted.y)>.001:pan_velocity.y=0
	pan_velocity*=decay
	if pan_velocity.length_squared()<.025:_stop_motion()

func _tap(screen:Vector2)->void:
	if is_instance_valid(village) and village.has_method("_palace_practice_active") and village._palace_practice_active():return
	if not play_rect.has_point(screen):return
	var origin:=estate_camera.project_ray_origin(screen)
	var direction:=estate_camera.project_ray_normal(screen)
	var nearest:=""
	var depth:=INF
	for key in estate.regions:
		var region:AABB=estate.regions[key]
		var point:Variant=region.intersects_ray(origin,direction)
		if point!=null and origin.distance_to(point)<depth:
			depth=origin.distance_to(point)
			nearest=key
	if not nearest.is_empty():select_region(nearest)
	else:_close_modal()

func _gui_input(event:InputEvent)->void:
	if (is_instance_valid(story_panel) and story_panel.visible) or (is_instance_valid(hero_panel) and hero_panel.visible):return
	if not is_visible_in_tree() or (is_instance_valid(arc) and arc.is_open()):return
	if is_instance_valid(village) and village.has_method("_production_overlay_open") and village._production_overlay_open():return
	if event is InputEventScreenTouch and event.pressed:
		if dragging_index!=-1:
			ignored_touches[event.index]=true
			multi_touch=true
		else:
			_begin_motion()
			dragging_index=event.index
			touch_points[event.index]=event.position
			press_origin=event.position
			previous_point=event.position
			dragged=false
			multi_touch=false
		accept_event()
	elif event is InputEventMouseButton and event.device!=InputEvent.DEVICE_ID_EMULATION and event.button_index==MOUSE_BUTTON_LEFT and event.pressed:
		_begin_motion()
		mouse_grab=true
		press_origin=event.position
		previous_point=event.position
		dragged=false
		accept_event()

func _input(event:InputEvent)->void:
	if (is_instance_valid(story_panel) and story_panel.visible) or (is_instance_valid(hero_panel) and hero_panel.visible):return
	# The full-screen contextual overlay owns the gesture until dismissed.
	# Do not mark this event handled: the arc must receive it instead.
	if not is_visible_in_tree() or (is_instance_valid(arc) and arc.is_open()):return
	if is_instance_valid(village) and village.has_method("_production_overlay_open") and village._production_overlay_open():return
	var handled:=false
	# Once a drag starts on the view, crossing a HUD icon cannot trigger it.
	if event is InputEventScreenTouch:
		if event.pressed and dragging_index!=-1 and event.index!=dragging_index:
			multi_touch=true
			dragged=true
			_stop_motion()
			if pinch_secondary==-1:
				pinch_secondary=event.index
				touch_points[event.index]=event.position
				_reset_pinch()
			else:ignored_touches[event.index]=true
			handled=true
		elif not event.pressed and ignored_touches.has(event.index):
			ignored_touches.erase(event.index)
			handled=true
		elif not event.pressed and event.index==pinch_secondary:
			_update_pinch()
			touch_points.erase(event.index)
			pinch_secondary=-1
			gesture_span=0
			pan_sample_usec=Time.get_ticks_usec()
			previous_point=touch_points.get(dragging_index,event.position)
			handled=true
		elif not event.pressed and event.index==dragging_index:
			if pinch_secondary!=-1:_update_pinch()
			if not dragged and not multi_touch and not event.is_canceled():
				_stop_motion()
				_tap(event.position)
			elif not multi_touch:
				_end_motion(dragged and not event.is_canceled())
			else:_stop_motion()
			touch_points.erase(event.index)
			if pinch_secondary!=-1:
				dragging_index=pinch_secondary
				pinch_secondary=-1
				previous_point=touch_points.get(dragging_index,event.position)
				pan_sample_usec=Time.get_ticks_usec()
				dragged=true
			else:
				dragging_index=-1
				multi_touch=false
			gesture_span=0
			handled=true
	elif event is InputEventScreenDrag:
		if ignored_touches.has(event.index):
			handled=true
		elif pinch_secondary!=-1 and event.index in [dragging_index,pinch_secondary]:
			touch_points[event.index]=event.position
			handled=true
		elif event.index==dragging_index:
			var d:Vector2=event.position-previous_point
			if not dragged and event.position.distance_to(press_origin)>8*unit:
				dragged=true
				d=event.position-press_origin
			if dragged:_drag_pan(d)
			previous_point=event.position
			touch_points[event.index]=event.position
			handled=true
	elif event.device!=InputEvent.DEVICE_ID_EMULATION:
		if event is InputEventMouseButton and event.pressed and play_rect.has_point(event.position) and event.button_index in [MOUSE_BUTTON_WHEEL_UP,MOUSE_BUTTON_WHEEL_DOWN]:
			_stop_motion()
			_zoom_at(.86 if event.button_index==MOUSE_BUTTON_WHEEL_UP else 1.16,event.position,false)
			handled=true
		elif event is InputEventMouseMotion and mouse_grab:
			var d:Vector2=event.position-previous_point
			if not dragged and event.position.distance_to(press_origin)>8*unit:
				dragged=true
				d=event.position-press_origin
			if dragged:_drag_pan(d)
			previous_point=event.position
			handled=true
		elif event is InputEventMouseButton and event.button_index==MOUSE_BUTTON_LEFT and not event.pressed and mouse_grab:
			if not dragged:
				_stop_motion()
				_tap(event.position)
			else:_end_motion(true)
			mouse_grab=false
			handled=true
	if handled:get_viewport().set_input_as_handled()

func _notification(what:int)->void:
	if what==NOTIFICATION_APPLICATION_FOCUS_OUT:reset_input()

func focus_region(key:String)->void:
	if CENTERS.has(key):
		_stop_motion()
		var center:Vector3=CENTERS[key]
		target=Vector2(center.x,center.z).clamp(-PAN_LIMIT,PAN_LIMIT)
		_sync_estate_camera()
		queue_redraw()

func _arc_actions(site:String)->Array:
	var actions:Array=[{"id":"details","ar":"التفاصيل","en":"Details","icon":"details"}]
	match site:
		"keep":
			actions.push_front({"id":"upgrade","ar":"بناء" if loaded_tier==0 else "ترقية","en":"Build" if loaded_tier==0 else "Upgrade","icon":"build" if loaded_tier==0 else "upgrade","disabled":village.upgrade_button.disabled})
		"farm":
			actions.push_front({"id":"farm","ar":"ترقية","en":"Upgrade","icon":"farm","disabled":village.farm_button.disabled})
			actions.append({"id":"expand","ar":"توسعة","en":"Expand","icon":"expand","disabled":village.expand_button.disabled})
			actions.append({"id":"produce","ar":"الإنتاج","en":"Production","icon":"collect","disabled":not production_enabled})
		"mine","marble","stone","wood":
			actions.append({"id":"produce","ar":"الإنتاج","en":"Production","icon":site,"disabled":not production_enabled})
		"gate":
			actions.push_front({"id":"village","ar":"القرية","en":"Village","icon":"village"})
	return actions

func _arc_obstacles()->Array[Rect2]:
	var exclusions:Array[Rect2]=[hud_top,hud_bottom]
	for key in buttons:
		var button:Button=buttons[key]
		if button.visible:exclusions.append(Rect2(button.position,button.size))
	return exclusions

func _refresh_arc()->void:
	if not is_instance_valid(arc) or not is_instance_valid(estate) or not estate.regions.has(arc_site):return
	var projected:Rect2=ARC.project_aabb(estate_camera,estate.regions[arc_site])
	# Site shortcut may focus an enormous structure or a narrow extreme
	# crop. Use actual projected bounds; no synthetic screen coordinate.
	if projected.size.x<=0.0 or projected.size.y<=0.0:
		focus_region(arc_site)
		projected=ARC.project_aabb(estate_camera,estate.regions[arc_site])
	arc.open(projected,play_rect,_arc_actions(arc_site),language,_arc_obstacles())

func select_region(key:String)->void:
	if not is_instance_valid(estate) or not estate.regions.has(key):return
	reset_input()
	modal_kind=""
	modal_action=""
	error_message=""
	modal.hide()
	arc_site=key
	village._select_private_region(key)
	_refresh_arc()

func _arc_chosen(action:String)->void:
	var site:=arc_site
	arc_site=""
	reset_input()
	if site.is_empty():return
	match action:
		"village":
			village._show_village()
		"produce":
			# Phase 3 attaches the server-authoritative production window.
			# Merely opening this contextual selector never changes economy.
			if production_enabled:production_requested.emit(site)
		"details","upgrade","farm","expand":
			modal_kind=site
			modal_action=action
			error_message=""
			_sync_modal()

func _arc_dismissed()->void:
	arc_site=""
	reset_input()
	modal_kind=""
	modal_action=""
	modal.hide()
	village.private_selection=""
	village.selected=-1
	village._update_info()
	queue_redraw()

func _close_modal()->void:
	if is_instance_valid(arc):arc.close()
	arc_site=""
	modal_kind=""
	modal_action=""
	error_message=""
	modal.hide()
	village.private_selection=""
	village.selected=-1
	village._update_info()
	queue_redraw()

func _clear_story_when_hidden()->void:
	if not is_visible_in_tree():
		if is_instance_valid(story_panel):story_panel.clear_session()
		if is_instance_valid(hero_panel):hero_panel.clear_session()

func _hud_pressed(key:String)->void:
	if is_instance_valid(village) and village.has_method("_palace_practice_active") and village._palace_practice_active():return
	if is_instance_valid(arc) and arc.is_open():return
	match key:
		"profile":
			if village.has_method("_open_profile"):village._open_profile()
		"heroes":
			if village.world_ready and not village.request_busy and is_instance_valid(village.session):
				reset_input()
				_close_modal()
				if not is_instance_valid(hero_panel):
					hero_panel=HERO_PANEL.new()
					add_child(hero_panel)
					if hero_panel.has_signal("trial_claimed_locally") and village.has_method("_local_hero_trial_claimed"):
						hero_panel.connect("trial_claimed_locally",village._local_hero_trial_claimed)
					if hero_panel.has_signal("palace_trial_requested") and village.has_method("_palace_practice_requested"):
						hero_panel.connect("palace_trial_requested",village._palace_practice_requested)
					if not visibility_changed.is_connected(_clear_story_when_hidden):visibility_changed.connect(_clear_story_when_hidden)
				hero_panel.open_for(village.session,language)
				if bool(village.get("palace_trial_claimed")) and hero_panel.has_method("restore_local_trial_claim"):
					hero_panel.restore_local_trial_claim()
		"tasks":
			if village.world_ready and not village.request_busy and is_instance_valid(village.session):
				reset_input()
				_close_modal()
				if not is_instance_valid(story_panel):
					story_panel=STORY_PANEL.new()
					add_child(story_panel)
					story_panel.set_stage_host(self)
					if village.has_method("_open_daily_panel"):story_panel.daily_requested.connect(village._open_daily_panel)
					if not visibility_changed.is_connected(_clear_story_when_hidden):visibility_changed.connect(_clear_story_when_hidden)
				story_panel.set_daily_available(village.has_method("_daily_available") and village._daily_available())
				story_panel.open_for(village.session,language)
		"village":village._show_village()
		"market":market_requested.emit()
		"bag":
			if village.has_method("_starter_pack_available") and village._starter_pack_available():
				_close_modal()
				village._open_starter_pack()
		"palace":village._focus_palace()
		"store":
			if village.has_method("_open_store") and village.world_ready and not village.request_busy:village._open_store()
		"refresh":village._refresh()
		"keep","farm","mine","orchard":
			focus_region(key)
			select_region(key)
		_:
			modal_kind=key
			modal_action=""
			error_message=""
			village.private_selection=""
			village.selected=-1
			_sync_modal()

func _modal_pressed(key:String)->void:
	match key:
		"upgrade":village._request_upgrade()
		"expand","farm":village._request_action(key)
		"village":village._show_village()
		"lang":
			village.language="en" if village.language=="ar" else "ar"
			village._update_info()
		"quality":
			if village.has_method("_cycle_render_quality"):
				village._cycle_render_quality()
				_sync_modal()
		"store":
			if village.has_method("_open_store") and village.world_ready and not village.request_busy:village._open_store()
		"refresh":village._refresh()
		"logout":
			if village.session:village.session.sign_out()
		"close":_close_modal()

func status_message(message:String)->void:
	if is_instance_valid(arc) and arc.is_open():
		arc.close()
		arc_site=""
	error_message=message
	if modal_kind.is_empty():modal_kind="status"
	_sync_modal()

func _sync_modal()->void:
	if not is_instance_valid(modal) or village==null:return
	if modal_kind.is_empty():modal.hide();return
	modal_heading.text=_label_for(modal_kind)
	if modal_kind=="status":modal_heading.text=_t("حالة الاتصال","Connection")
	modal.layout_direction=Control.LAYOUT_DIRECTION_RTL if language=="ar" else Control.LAYOUT_DIRECTION_LTR
	settings_grid.visible=modal_kind=="settings"
	modal_row.visible=modal_kind!="settings"
	# Scroll the attribution block separately; never let its initial text
	# wrapping minimum push settings buttons off screen. Other building
	# detail labels still occupy their original direct column position.
	if modal_kind=="settings":
		if modal_detail.get_parent()!=modal_credits_scroll:
			modal_detail.reparent(modal_credits_scroll,false)
			modal_credits_scroll.scroll_vertical=0
		modal_credits_scroll.show()
		modal_column.move_child(modal_credits_scroll,-1)
		modal_detail.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	else:
		if modal_detail.get_parent()!=modal_column:modal_detail.reparent(modal_column,false)
		modal_credits_scroll.hide()
		if modal_detail.get_index()!=1:modal_column.move_child(modal_detail,1)
	for key in modal_buttons:modal_buttons[key].hide()
	var close:Button=modal_buttons.close
	close.text=_t("إغلاق","Close")
	close.show()
	var detail:=""
	if modal_kind in ["keep","farm","orchard","mine","gate"]:
		detail=village.info.text
		if modal_kind=="keep":
			var b:Button=modal_buttons.upgrade
			b.text=_t("بناء","Build") if loaded_tier==0 else _t("ترقية","Upgrade")
			b.disabled=village.upgrade_button.disabled
			b.show()
		elif modal_kind=="farm":
			var eb:Button=modal_buttons.expand
			var fb:Button=modal_buttons.farm
			eb.text=_t("توسعة","Expand")
			fb.text=_t("ترقية","Upgrade")
			eb.disabled=village.expand_button.disabled
			fb.disabled=village.farm_button.disabled
			if modal_action!="farm":eb.show()
			if modal_action!="expand":fb.show()
		elif modal_kind=="gate":
			modal_buttons.village.text=_t("القرية","Village")
			modal_buttons.village.show()
	elif modal_kind in ["marble","stone","wood"]:
		detail=_t("ورشة تاريخية • الإنتاج لم يُفعّل بعد","Historical workshop • Production not enabled yet")
	elif modal_kind=="fountain":
		detail=_t("نافورة القلعة • منظر حي","Castle fountain • Ambient life")
	elif modal_kind=="settings":
		detail=_t("اللغة وإدارة الاتصال بالحساب\nبيانات الجبال: SRTM / USGS\nMapzen Terrain Tiles\nنموذج الحصان Bay Horse: vinish.dev\nCC BY 4.0 • عُدّل للتصغير واللون\nhttps://vinish.dev/free-3d-models/horses\nhttps://creativecommons.org/licenses/by/4.0/","Language and account connection\nMountain elevation: SRTM / USGS\nMapzen Terrain Tiles\nBay Horse model: vinish.dev • CC BY 4.0\nOptimized and recolored\nhttps://vinish.dev/free-3d-models/horses\nhttps://creativecommons.org/licenses/by/4.0/")
		for key in ["lang","refresh","logout"]:
			modal_buttons[key].show()
		if village.has_method("_render_quality_caption"):
			modal_buttons.quality.text=village._render_quality_caption(language)
			modal_buttons.quality.tooltip_text=_t("جودة عالية ثابتة","Fixed high quality")
			modal_buttons.quality.disabled=true
			modal_buttons.quality.show()
		modal_buttons.store.text=_t("متجر الوادي","Valley store")
		modal_buttons.store.disabled=not village.world_ready or village.request_busy
		modal_buttons.store.show()
		modal_buttons.lang.text="AR / EN"
		modal_buttons.refresh.text=_t("تحديث","Refresh")
		modal_buttons.refresh.disabled=village.request_busy
		modal_buttons.logout.text=_t("خروج","Sign out")
	elif modal_kind in ["heroes","tasks","bag","mail","events"]:
		detail=_t("هذه الميزة قيد التطوير • ستتاح في مرحلة لاحقة","Coming later • Not available in this release")
	if not error_message.is_empty():detail+=("\n" if not detail.is_empty() else "")+error_message
	modal_detail.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	modal_detail.text=detail
	modal.show()
	var fraction:=.90 if modal_kind=="settings" else .85
	modal_heading.add_theme_font_size_override("font_size",maxi(19,int(25*unit)))
	modal_detail.add_theme_font_size_override("font_size",maxi(15,int(20*unit)))
	modal_credits_scroll.custom_minimum_size.y=minf(212*unit,size.y*.22)
	for button in modal_buttons.values():
		button.add_theme_font_size_override("font_size",maxi(16,int(20*unit)))
		button.custom_minimum_size.y=maxf(48,52*unit)
	close.custom_minimum_size.x=minf(240*unit,size.x*.55)
	modal.size=Vector2(size.x*fraction,0)
	modal.position.x=size.x*(1.0-fraction)*.5
	modal.position.y=maxf(hud_top.end.y+10*unit,(size.y-modal.size.y)*.5)
	call_deferred("_settle_modal_height")
	queue_redraw()

func _settle_modal_height()->void:
	if not is_instance_valid(modal) or not modal.visible:return
	modal.size.y=modal.get_combined_minimum_size().y
	modal.position.y=maxf(hud_top.end.y+10*unit,(size.y-modal.size.y)*.5)

# A terminal sync can be a floating-point fixed point rather than an
# exact equality of view_zoom/size. Remember only a sync observed to
# leave ALL camera inputs and projected HUD dependencies unchanged.
# No approximate tolerance, no change to the approved camera solver.
func _terminal_camera_hud_stamp()->Array:
	var available:bool=village.has_method("_starter_pack_available") and village._starter_pack_available()
	var unclaimed:bool=village.has_method("_starter_pack_unclaimed") and village._starter_pack_unclaimed()
	var stamp:Array=[target,view_target,view_zoom,estate_camera.size,estate_camera.fov,
		estate_camera.transform,estate_camera.global_transform,estate_camera.get_camera_transform(),estate_camera.get_camera_projection(),
		estate.regions.get("keep",AABB()),get_viewport().get_visible_rect(),
		size,unit,layout_ready,story_presentation_mode,play_rect,hud_top,hud_bottom,
		language,castle_name,loaded_tier,loaded_farm,loaded_expanded,production_enabled,
		arc_site,modal_kind,modal_action,village.selected,available,unclaimed]
	for key in ["gold","wood","stone","marble"]:stamp.append(resource_display_text(key))
	for key in buttons:
		var button:Button=buttons[key]
		stamp.append(key)
		stamp.append(Rect2(button.position,button.size))
	return stamp

func _terminal_camera_sync()->void:
	# The legacy path exists solely for offline same-frame A/B tests.
	if legacy_terminal_redraw_review:
		_terminal_idle_stamp.clear()
		_sync_estate_camera(1.0)
		return
	var before:=_terminal_camera_hud_stamp()
	if not _terminal_idle_stamp.is_empty() and before==_terminal_idle_stamp:return
	_sync_estate_camera(1.0)
	var after:=_terminal_camera_hud_stamp()
	_terminal_idle_stamp=after if before==after else []

func _process(delta:float)->void:
	if not is_visible_in_tree():return
	# The full-screen, isolated 3D panel owns the visible frame. No
	# background camera/HUD updates until its parent viewport renders again.
	if get_viewport().disable_3d and village.get("legacy_covered_world_motion_review")!=true:return
	clock+=delta
	if not (is_instance_valid(arc) and arc.is_open()) and not (village.has_method("_production_overlay_open") and village._production_overlay_open()):
		_update_pinch()
		_update_glide(delta)
		var remaining:=view_target.distance_to(target)+absf(view_zoom-estate_camera.size)
		if remaining>.001:
			_terminal_idle_stamp.clear()
			var responsiveness:=27.0 if dragging_index!=-1 or mouse_grab else 14.0
			_sync_estate_camera(1.0-exp(-responsiveness*delta))
		elif remaining>0.0:
			_terminal_camera_sync()
		else:_terminal_idle_stamp.clear()
	# Static HUD pins and text do not need re-shaping each frame when
	# the camera is idle; receipt/layout/action changes already redraw.

func _font_line(text:String,at:Vector2,w:float,fs:int,color:Color=LIGHT)->void:
	var width:=FONT.get_string_size(text,HORIZONTAL_ALIGNMENT_LEFT,-1,fs).x
	var adjusted:=maxi(9,int(floor(float(fs)*minf(1.0,(w-4*unit)/maxf(width,1.0)))))
	(_paint_canvas if is_instance_valid(_paint_canvas) else self).draw_string(FONT,at,text,HORIZONTAL_ALIGNMENT_CENTER,w,adjusted,color)

func _icon(key:String,rect:Rect2)->void:
	if atlas.has(key):(_paint_canvas if is_instance_valid(_paint_canvas) else self).draw_texture_rect(atlas[key],rect,false)

func _wood(rect:Rect2)->void:
	(_paint_canvas if is_instance_valid(_paint_canvas) else self).draw_texture_rect(WOOD,rect,false)

func _pin(key:String,caption:String)->void:
	if estate_camera.is_position_behind(PINS[key]):return
	var at:=_point(PINS[key])
	if not play_rect.grow(-7*unit).has_point(at):return
	var fs:=int(17*unit)
	var width:=maxf(82*unit,FONT.get_string_size(caption,HORIZONTAL_ALIGNMENT_LEFT,-1,fs).x+18*unit)
	var safe:=play_rect.grow(-8*unit)
	var initial:=at-Vector2(width/2,15*unit)
	var rect:=Rect2()
	var found:=false
	for offset in [Vector2.ZERO,Vector2(0,-37),Vector2(0,37),Vector2(48,0),Vector2(-48,0),Vector2(0,-72),Vector2(0,72)]:
		var candidate:=Rect2(initial+Vector2(offset)*unit,Vector2(width,30*unit))
		candidate.position.x=clampf(candidate.position.x,safe.position.x+2*unit,safe.end.x-candidate.size.x-2*unit)
		candidate.position.y=clampf(candidate.position.y,safe.position.y+2*unit,safe.end.y-candidate.size.y-2*unit)
		if not safe.encloses(candidate.grow(2*unit)):continue
		var blocked:=false
		for button in buttons.values():
			if Rect2(button.position,button.size).grow(3*unit).intersects(candidate.grow(3*unit)):
				blocked=true
				break
		if blocked:continue
		for placed in pins_rendered:
			if placed.intersects(candidate.grow(6*unit)):
				blocked=true
				break
		if not blocked:
			rect=candidate
			found=true
			break
	if not found:return
	pins_rendered.append(rect)
	draw_rect(rect.grow(2*unit),Color(.18,.10,.035,.9))
	draw_rect(rect,Color(.27,.15,.065,.94))
	draw_rect(rect,GOLD,false,1.5*unit)
	var anchor:=Vector2(rect.get_center().x,rect.end.y)
	if rect.get_center().distance_to(at)>19*unit:
		draw_line(anchor,at,Color(.92,.75,.42,.88),1.5*unit,true)
		draw_circle(at,2.4*unit,GOLD)
	_font_line(caption,rect.position+Vector2(0,21*unit),width,fs)

func _fixed_hud_stamp()->Array:
	# Exact paint inputs. Camera state is intentionally absent: only the
	# projected pins depend on the camera. Update on receipt/language/layout,
	# starter pack availability, or story suppression as before.
	var available:bool=village.has_method("_starter_pack_available") and village._starter_pack_available()
	var unclaimed:bool=village.has_method("_starter_pack_unclaimed") and village._starter_pack_unclaimed()
	var stamp:Array=[layout_ready,story_presentation_mode,size,unit,hud_top,hud_bottom,
		language,castle_name,profile_avatar,loaded_tier,available,unclaimed]
	for key in ["gold","wood","stone","marble"]:stamp.append(resource_display_text(key))
	for key in buttons:
		var button:Button=buttons[key]
		stamp.append(Rect2(button.position,button.size))
	return stamp

func _sync_retained_hud()->void:
	if not is_instance_valid(_static_hud):return
	if legacy_full_hud_pan_redraw_review:
		_static_hud.hide()
		_static_hud_stamp.clear()
		return
	var stamp:=_fixed_hud_stamp()
	if stamp!=_static_hud_stamp:
		_static_hud_stamp=stamp
		_static_hud.visible=layout_ready and not story_presentation_mode
		if _static_hud.visible:_static_hud.queue_redraw()

func _draw()->void:
	_sync_retained_hud()
	if not layout_ready or story_presentation_mode:return
	pins_rendered.clear()
	_pin("keep",_t("القلعة • لم تُبنَ","Castle • Unbuilt") if loaded_tier==0 else _t("القلعة • %d","Castle • %d")%loaded_tier)
	_pin("farm",_t("المزرعة • غير مطورة","Farm • Unbuilt") if loaded_farm==0 else _t("المزرعة • %d","Farm • %d")%loaded_farm)
	_pin("orchard",_label_for("orchard"))
	_pin("mine",_label_for("mine"))
	for workshop in ["marble","stone","wood"]:_pin(workshop,_label_for(workshop))
	if legacy_full_hud_pan_redraw_review:_draw_retained_hud(self)

func _draw_retained_hud(canvas:CanvasItem)->void:
	if not layout_ready or story_presentation_mode:return
	_paint_canvas=canvas
	# Fixed top and bottom wood panels hide scenery behind them.
	_wood(hud_top)
	_wood(hud_bottom)
	var name_width:=112*unit
	canvas.draw_texture_rect(PORTRAITS.texture(profile_avatar),Rect2(27*unit,8*unit,58*unit,58*unit),false)
	var name:=castle_name if not castle_name.is_empty() else _t("قلعتي","My castle")
	if name.length()>13:name=name.left(12)+"…"
	_font_line(name,Vector2(5*unit,87*unit),name_width,int(17*unit),LIGHT)
	_font_line(_t("المستوى %d","Level %d")%maxi(0,loaded_tier),Vector2(5*unit,110*unit),name_width,int(15*unit),GOLD)
	var left:=name_width+3*unit
	var rw:=(size.x-left-82*unit)/4.0
	var ks:=["gold","wood","stone","marble"]
	var names:=[_t("ذهب","Gold"),_t("خشب","Wood"),_t("حجر","Stone"),_t("رخام","Marble")]
	for i in ks.size():
		var bx:=left+rw*i
		canvas.draw_line(Vector2(bx,12*unit),Vector2(bx,hud_top.end.y-12*unit),Color(.9,.69,.37,.57),1.3*unit,true)
		_icon(ks[i],Rect2(bx+(rw-41*unit)/2,10*unit,41*unit,41*unit))
		_font_line(names[i],Vector2(bx,71*unit),rw,int(15*unit),GOLD)
		var value:=resource_display_text(ks[i])
		var fs:=22
		if value.length()>7:fs=16
		_font_line(value,Vector2(bx,98*unit),rw,int(fs*unit),LIGHT)
	for key in buttons:
		if key=="profile":continue
		var b:Button=buttons[key]
		var rect:=Rect2(b.position,b.size)
		var is_bottom:bool=key in ["heroes","tasks","village","market","bag"]
		var icon_h:=54*unit if is_bottom else 48*unit
		var icon_center:=rect.position+Vector2(rect.size.x/2,icon_h/2+3*unit)
		_icon(key,Rect2(icon_center-Vector2.ONE*icon_h/2,Vector2.ONE*icon_h))
		var txt:=_label_for(key)
		var label_w:=rect.size.x
		var label_y:=rect.position.y+icon_h+18*unit
		if not is_bottom and key!="settings":
			canvas.draw_rect(Rect2(icon_center.x-label_w/2,label_y-18*unit,label_w,24*unit),Color(.13,.07,.025,.79))
		_font_line(txt,Vector2(rect.position.x,label_y),label_w,int(minf(16*unit, 16*unit*label_w/maxf(label_w,FONT.get_string_size(txt,HORIZONTAL_ALIGNMENT_LEFT,-1,int(16*unit)).x))),GOLD if is_bottom else LIGHT)
		if key in ["mail","events"] or (key=="bag" and (not village.has_method("_starter_pack_available") or not village._starter_pack_available())):
			var lock_at:=rect.position+Vector2(rect.size.x-13*unit,8*unit)
			canvas.draw_arc(lock_at,3.1*unit,PI,TAU,8,GOLD,1.4*unit,true)
			canvas.draw_rect(Rect2(lock_at-Vector2(4,0)*unit,Vector2(8,6)*unit),GOLD)
		if key=="bag" and village.has_method("_starter_pack_unclaimed") and village._starter_pack_unclaimed():
			canvas.draw_circle(rect.position+Vector2(rect.size.x-13*unit,8*unit),5*unit,GOLD)
		if is_bottom and key!="heroes":
			canvas.draw_line(rect.position+Vector2(0,8*unit),Vector2(rect.position.x,hud_bottom.end.y-9*unit),Color(.81,.59,.29,.8),1.5*unit,true)
	_paint_canvas=null
