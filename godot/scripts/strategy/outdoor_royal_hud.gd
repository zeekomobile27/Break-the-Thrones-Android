extends Control
## Historical HUD shared visual language with private castle.
signal action_requested(key:String)
const ICONS=preload("res://assets/castle/castle-icons.svg")
const WOOD=preload("res://assets/castle/wood-gold.svg")
const ROYAL_WINDOW=preload("res://scripts/strategy/royal_window.gd")
const PORTRAITS=preload("res://scripts/strategy/profile_portraits.gd")
var profile_avatar:="default"
const FONT=preload("res://assets/ui/LOTV-UI.ttf")
const GOLD=Color("#efcc82")
const LIGHT=Color("#fff0d2")
const BOTTOM_KEYS=["heroes","tasks","castle","market","bag"]
const LOCKED:Array[String]=[]
const RES_KEYS=["gold","wood","stone","marble"]
const ILLUSTRATED={
	"gold":preload("res://assets/castle/icons/gold.png"),
	"wood":preload("res://assets/castle/icons/wood.png"),
	"stone":preload("res://assets/castle/icons/stone.png"),
	"settings":preload("res://assets/castle/icons/settings.png"),
	"castle":preload("res://assets/castle/icons/castle.png"),
	"heroes":preload("res://assets/castle/icons/heroes.png"),
	"tasks":preload("res://assets/castle/icons/missions.png"),
	"market":preload("res://assets/castle/icons/market.png"),
	"bag":preload("res://assets/castle/icons/bag.png"),
	"profile":preload("res://assets/castle/icons/profile.png"),
}
var atlas:Dictionary={}
var buttons:Dictionary={}
var modal_buttons:Dictionary={}
var resources:Dictionary={}
var displayed_resources:Dictionary={}
var castle_name:=""
var castle_tier:=-1
var village_name:=""
var member_count:=0
var local_preview_enabled:=false
var local_preview_count:=0
var receipt_ready:=false
var busy:=false
var starter_pack_available:=false
var starter_pack_unclaimed:=false
var language:="ar"
var quality_caption:="الجودة: عالية (80%)"
var unit:=1.0
var hud_top:=Rect2()
var hud_bottom:=Rect2()
var status_rect:=Rect2()
var top_block:Control
var bottom_block:Control
var modal:PanelContainer
var modal_heading:Label
var modal_detail:Label
var modal_credits_scroll:ScrollContainer
var settings_grid:GridContainer
var layout_ready:=false

func setup()->void:
	name="OutdoorRoyalHUD"
	# Drawn resource cells and hitboxes use fixed physical left/right columns.
	# Inherit neither device locale RTL mirroring nor a parent's RTL layout:
	# an Arabic phone previously displaced Settings into Marble and hid Heroes.
	layout_direction=Control.LAYOUT_DIRECTION_LTR
	mouse_filter=Control.MOUSE_FILTER_IGNORE
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	atlas=ILLUSTRATED.duplicate()
	var marble:=AtlasTexture.new()
	marble.atlas=ICONS
	marble.region=Rect2(3*96,0,96,96)
	atlas.marble=marble
	top_block=Control.new()
	bottom_block=Control.new()
	for block in [top_block,bottom_block]:
		block.mouse_filter=Control.MOUSE_FILTER_STOP
		add_child(block)
	for key in ["profile","settings"]+BOTTOM_KEYS:
		var b:=Button.new()
		b.name="HUD_"+key
		b.focus_mode=Control.FOCUS_NONE
		b.mouse_default_cursor_shape=Control.CURSOR_POINTING_HAND
		b.add_theme_stylebox_override("normal",StyleBoxEmpty.new())
		b.add_theme_stylebox_override("disabled",StyleBoxEmpty.new())
		b.add_theme_stylebox_override("hover",_skin(Color(.95,.67,.25,.12)))
		b.add_theme_stylebox_override("pressed",_skin(Color(.3,.16,.05,.6)))
		b.pressed.connect(_pressed.bind(key))
		add_child(b)
		buttons[key]=b
	_create_modal()
	resized.connect(_layout)
	_relabel()
	_layout()

func _t(ar:String,en:String)->String:
	return ar if language=="ar" else en

func _skin(fill:Color)->StyleBoxFlat:
	var s:=StyleBoxFlat.new()
	s.bg_color=fill
	s.border_color=GOLD
	s.set_border_width_all(2)
	s.set_corner_radius_all(8)
	s.content_margin_left=5
	s.content_margin_right=5
	s.content_margin_top=4
	s.content_margin_bottom=4
	return s

func _label(key:String)->String:
	return str({"profile":_t("الملف الشخصي","Profile"),"settings":_t("الإعدادات","Settings"),"store":_t("متجر الوادي","Valley store"),"heroes":_t("الأبطال","Heroes"),"tasks":_t("المهام","Tasks"),"castle":_t("قلعتي","My castle"),"market":_t("السوق","Market"),"bag":_t("الحقيبة","Bag"),"lang":"AR / EN","refresh":_t("تحديث","Refresh"),"logout":_t("خروج","Sign out"),"close":_t("إغلاق","Close")}.get(key,key))

func _locked(key:String)->bool:
	return key in LOCKED or (key=="bag" and not starter_pack_available)

func _relabel()->void:
	for key in buttons:
		var label:=_label(key)
		if _locked(key):label+=" • "+_t("لاحقًا","Coming later")
		buttons[key].tooltip_text=label
		buttons[key].accessibility_name=label
		buttons[key].disabled=_locked(key) or (key in ["profile","castle","market","bag","tasks","heroes"] and not receipt_ready)
	if is_instance_valid(modal):
		modal.layout_direction=Control.LAYOUT_DIRECTION_RTL if language=="ar" else Control.LAYOUT_DIRECTION_LTR
		modal_heading.text=_label("settings")
		modal_detail.text=_t("اللغة وإدارة الحساب\nبيانات الجبال: SRTM / USGS\nMapzen Terrain Tiles\nنموذج Bay Horse: vinish.dev • CC BY 4.0\nعُدّل للتصغير واللون\nhttps://vinish.dev/free-3d-models/horses\nhttps://creativecommons.org/licenses/by/4.0/","Language and account\nMountain elevation: SRTM / USGS\nMapzen Terrain Tiles\nBay Horse: vinish.dev • CC BY 4.0\nOptimized and recolored\nhttps://vinish.dev/free-3d-models/horses\nhttps://creativecommons.org/licenses/by/4.0/")
		for key in modal_buttons:modal_buttons[key].text=_label(key)
		modal_buttons.quality.text=quality_caption
		modal_buttons.quality.tooltip_text=_t("جودة عالية ثابتة","Fixed high quality")
		modal_buttons.quality.disabled=true
		modal_buttons.refresh.disabled=not receipt_ready or busy
		modal_buttons.logout.disabled=not receipt_ready
		modal_buttons.store.disabled=not receipt_ready or busy
		modal_buttons.local_castles.text=_t("إخفاء القلاع التجريبية","Hide test castles") if local_preview_enabled else _t("إظهار القلاع التجريبية","Show test castles")
		modal_buttons.local_castles.disabled=not receipt_ready or busy

func _create_modal()->void:
	modal=PanelContainer.new()
	modal.name="OutdoorSettings"
	modal.mouse_filter=Control.MOUSE_FILTER_STOP
	modal.add_theme_stylebox_override("panel",ROYAL_WINDOW.panel_style(12))
	var v:=VBoxContainer.new()
	v.add_theme_constant_override("separation",8)
	modal.add_child(v)
	modal_heading=Label.new()
	modal_heading.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	modal_heading.add_theme_font_override("font",FONT)
	modal_heading.add_theme_color_override("font_color",GOLD)
	var title_frame:=PanelContainer.new()
	title_frame.add_theme_stylebox_override("panel",ROYAL_WINDOW.heading_style(9))
	v.add_child(title_frame)
	title_frame.add_child(modal_heading)
	modal_detail=Label.new()
	modal_detail.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	modal_detail.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	modal_detail.add_theme_font_override("font",FONT)
	modal_detail.add_theme_color_override("font_color",LIGHT)
	var grid:=GridContainer.new()
	settings_grid=grid
	grid.name="OutdoorSettingsTwoColumnGrid"
	grid.columns=2
	grid.add_theme_constant_override("h_separation",7)
	grid.add_theme_constant_override("v_separation",7)
	v.add_child(grid)
	for key in ["quality","lang","refresh","store","logout","local_castles","close"]:
		var b:=Button.new()
		b.name="Action_"+key
		b.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
		b.size_flags_horizontal=Control.SIZE_EXPAND_FILL
		b.add_theme_font_override("font",FONT)
		b.add_theme_color_override("font_color",LIGHT)
		ROYAL_WINDOW.apply_button_skin(b,7)
		b.pressed.connect(_modal_pressed.bind(key))
		if key=="local_castles":
			v.add_child(b)
		elif key=="close":
			b.size_flags_horizontal=Control.SIZE_SHRINK_CENTER
			v.add_child(b)
		else:grid.add_child(b)
		modal_buttons[key]=b
	# Credits/long URLs must never inflate the whole settings modal from
	# stale initial wrapped-label minimums on small Android displays.
	modal_credits_scroll=ScrollContainer.new()
	modal_credits_scroll.name="OutdoorScrollableCredits"
	modal_credits_scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED
	modal_credits_scroll.add_theme_stylebox_override("panel",ROYAL_WINDOW.content_surface(8))
	ROYAL_WINDOW.apply_scroll_skin(modal_credits_scroll)
	modal_detail.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	v.add_child(modal_credits_scroll)
	modal_credits_scroll.add_child(modal_detail)
	add_child(modal)
	modal.hide()

func _pressed(key:String)->void:
	if _locked(key):return
	if key=="settings":
		modal.visible=not modal.visible
		if modal.visible:
			modal_credits_scroll.scroll_vertical=0
			_layout_modal()
	elif key in ["profile","castle","market","bag","tasks","heroes"] and receipt_ready:
		hide_modal()
		action_requested.emit(key)

func _modal_pressed(key:String)->void:
	if key=="close":hide_modal();return
	if key=="refresh" and (not receipt_ready or busy):return
	if key=="logout" and not receipt_ready:return
	if key=="local_castles":
		if receipt_ready and not busy:
			hide_modal()
			action_requested.emit(key)
		return
	if key=="store":
		if receipt_ready and not busy:
			hide_modal()
			action_requested.emit(key)
		return
	if key in ["quality","lang","refresh","logout"]:
		if key=="logout":hide_modal()
		action_requested.emit(key)

func set_quality_caption(caption:String)->void:
	quality_caption=caption
	if is_instance_valid(modal):
		modal_buttons.quality.text=caption
		modal_buttons.quality.disabled=true

func hide_modal()->void:
	if is_instance_valid(modal):modal.hide()

func language_changed(lang:String)->void:
	language=lang
	_relabel()
	_layout_modal()
	queue_redraw()

func set_local_preview(enabled:bool,count:int)->void:
	local_preview_enabled=enabled
	local_preview_count=clampi(count,0,99)
	_relabel()
	queue_redraw()

func apply_receipt(receipt_resources:Dictionary,owner_name:String,tier:int,region_name:String,members:int,is_ready:bool,is_busy:bool,avatar_id:String="default")->void:
	resources=receipt_resources.duplicate() if is_ready else {}
	displayed_resources=resources.duplicate()
	castle_name=owner_name if is_ready else ""
	profile_avatar=PORTRAITS.clean(avatar_id) if is_ready else "default"
	castle_tier=tier if is_ready else -1
	village_name=region_name if is_ready else ""
	member_count=clampi(members,0,100) if is_ready else 0
	receipt_ready=is_ready
	busy=is_busy
	_relabel()
	queue_redraw()

func set_displayed_resources(values:Dictionary)->void:
	if displayed_resources==values:return
	displayed_resources=values.duplicate()
	queue_redraw()

func resource_display_text(key:String)->String:
	if not receipt_ready or not resources.has(key):return "—"
	var confirmed:=int(resources[key])
	var shown:=int(displayed_resources.get(key,confirmed))
	return ("≈" if shown!=confirmed else "")+str(shown)

func _layout()->void:
	if size.x<1 or size.y<1:return
	unit=clampf(size.x/720.0,.4,1.65)
	var top_h:=minf(126*unit,size.y*.17)
	var bottom_h:=minf(102*unit,size.y*.15)
	hud_top=Rect2(0,0,size.x,top_h)
	hud_bottom=Rect2(0,size.y-bottom_h,size.x,bottom_h)
	status_rect=Rect2(0,top_h,size.x,27*unit)
	top_block.position=Vector2.ZERO
	top_block.size=Vector2(size.x,status_rect.end.y)
	bottom_block.position=hud_bottom.position
	bottom_block.size=hud_bottom.size
	buttons.profile.position=Vector2(5*unit,5*unit)
	buttons.profile.size=Vector2(105*unit,top_h-10*unit)
	buttons.settings.position=Vector2(size.x-78*unit,8*unit)
	buttons.settings.size=Vector2(70*unit,top_h-16*unit)
	for i in BOTTOM_KEYS.size():
		var b:Button=buttons[BOTTOM_KEYS[i]]
		b.position=Vector2(size.x*i/5.0,hud_bottom.position.y+5*unit)
		b.size=Vector2(size.x/5.0,bottom_h-10*unit)
	layout_ready=true
	_layout_modal()
	queue_redraw()

func _layout_modal()->void:
	if not is_instance_valid(modal) or not layout_ready:return
	modal_heading.add_theme_font_size_override("font_size",int(25*unit))
	modal_detail.add_theme_font_size_override("font_size",maxi(13,int(18*unit)))
	modal_credits_scroll.custom_minimum_size.y=minf(212*unit,size.y*.22)
	for b in modal_buttons.values():
		b.custom_minimum_size=Vector2(0,maxf(48,52*unit))
		b.add_theme_font_size_override("font_size",maxi(10,int(20*unit)))
	modal_buttons.close.custom_minimum_size.x=220*unit
	modal.size=Vector2(size.x*.90,0)
	modal.position=Vector2(size.x*.05,status_rect.end.y+10*unit)
	if modal.visible:call_deferred("_settle_modal_height")

func _settle_modal_height()->void:
	if not is_instance_valid(modal) or not modal.visible or not layout_ready:return
	# Wrapped Arabic labels initially report a tall minimum when opened from
	# hidden state; measure again after the actual width has propagated.
	modal.size=Vector2(size.x*.90,modal.get_combined_minimum_size().y)
	modal.position=Vector2(size.x*.05,maxf(status_rect.end.y+10*unit,(size.y-modal.size.y)*.5))

func _font_line(txt:String,at:Vector2,w:float,fs:int,color:Color=LIGHT)->void:
	var width:=FONT.get_string_size(txt,HORIZONTAL_ALIGNMENT_LEFT,-1,fs).x
	var adjusted:=maxi(9,int(floor(float(fs)*minf(1.0,(w-4*unit)/maxf(width,1.0)))))
	draw_string(FONT,at,txt,HORIZONTAL_ALIGNMENT_CENTER,w,adjusted,color)

func _icon(key:String,rect:Rect2)->void:
	if atlas.has(key):draw_texture_rect(atlas[key],rect,false)

func _draw()->void:
	if not layout_ready:return
	draw_texture_rect(WOOD,hud_top,false)
	draw_texture_rect(WOOD,hud_bottom,false)
	draw_rect(status_rect,Color(.15,.08,.03,.92))
	draw_line(status_rect.end-Vector2(status_rect.size.x,0),status_rect.end,Color(.81,.59,.29,.8),1.3*unit,true)
	var status:=_t("اتصل بحسابك","Sign in")
	if receipt_ready:
		status="%s | %d/100 • %s"%[village_name,member_count,_t("200 موقع: 20 ساكنًا • 80 احتياط","200 sites: 20 residents • 80 reserve")]
		if local_preview_enabled and local_preview_count>0:
			status="%s | %d/100 • %s"%[village_name,member_count,_t("+%d قلعة تجريبية محلية","+%d local test castles")%local_preview_count]
	_font_line(status,Vector2(0,status_rect.position.y+19*unit),size.x,int(17*unit),GOLD)
	var name_width:=112*unit
	draw_texture_rect(PORTRAITS.texture(profile_avatar),Rect2(27*unit,8*unit,58*unit,58*unit),false)
	var owner:=castle_name if not castle_name.is_empty() else _t("قلعتي","My castle")
	if owner.length()>13:owner=owner.left(12)+"…"
	_font_line(owner,Vector2(5*unit,87*unit),name_width,int(17*unit),LIGHT)
	_font_line(_t("المستوى %d","Level %d")%castle_tier if receipt_ready else "—",Vector2(5*unit,110*unit),name_width,int(15*unit),GOLD)
	var left:=name_width+3*unit
	var rw:=(size.x-left-82*unit)/4.0
	var names:=[_t("ذهب","Gold"),_t("خشب","Wood"),_t("حجر","Stone"),_t("رخام","Marble")]
	for i in RES_KEYS.size():
		var bx:=left+rw*i
		draw_line(Vector2(bx,12*unit),Vector2(bx,hud_top.end.y-12*unit),Color(.9,.69,.37,.57),1.3*unit,true)
		_icon(RES_KEYS[i],Rect2(bx+(rw-41*unit)/2,10*unit,41*unit,41*unit))
		_font_line(names[i],Vector2(bx,71*unit),rw,int(15*unit),GOLD)
		var value:=resource_display_text(RES_KEYS[i])
		_font_line(value,Vector2(bx,98*unit),rw,int((16 if value.length()>7 else 22)*unit),LIGHT)
	for key in buttons:
		if key=="profile":continue
		var b:Button=buttons[key]
		var rect:=Rect2(b.position,b.size)
		var bottom:bool=key in BOTTOM_KEYS
		var icon_h:=54*unit if bottom else 48*unit
		var icon_center:=rect.position+Vector2(rect.size.x/2,icon_h/2+3*unit)
		_icon(key,Rect2(icon_center-Vector2.ONE*icon_h/2,Vector2.ONE*icon_h))
		_font_line(_label(key),Vector2(rect.position.x,rect.position.y+icon_h+18*unit),rect.size.x,int(16*unit),GOLD if bottom else LIGHT)
		if _locked(key):
			var lock_at:=rect.position+Vector2(rect.size.x-13*unit,8*unit)
			draw_arc(lock_at,3.1*unit,PI,TAU,8,GOLD,1.4*unit,true)
			draw_rect(Rect2(lock_at-Vector2(4,0)*unit,Vector2(8,6)*unit),GOLD)
		if key=="bag" and starter_pack_unclaimed and not _locked(key):
			draw_circle(rect.position+Vector2(rect.size.x-13*unit,8*unit),5*unit,GOLD)
		if bottom and key!="heroes":
			draw_line(rect.position+Vector2(0,8*unit),Vector2(rect.position.x,hud_bottom.end.y-9*unit),Color(.81,.59,.29,.8),1.5*unit,true)
