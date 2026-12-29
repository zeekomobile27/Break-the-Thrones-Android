extends Control
## Presentation-only fixed-perspective private castle. All values and actions
## originate in the authenticated live village receipt; decorative life has no
## simulated balances, production, characters, ownership, or combat state.
const ART=preload("res://assets/castle/private-valley.jpg")
const WORKERS=preload("res://assets/castle/workers.png")
const ICONS=preload("res://assets/castle/castle-icons.svg")
const WOOD=preload("res://assets/castle/wood-gold.svg")
const FONT=preload("res://assets/ui/LOTV-UI.ttf")
const GOLD=Color("#efcc82")
const LIGHT=Color("#fff0d2")
const DARK=Color("#241309")
const HOTSPOTS={
	"keep":Rect2(.25,.08,.48,.355),
	"orchard":Rect2(.64,.34,.35,.15),
	"farm":Rect2(.025,.49,.43,.225),
	"mine":Rect2(.71,.52,.29,.21),
	"fountain":Rect2(.36,.719,.23,.105),
	"gate":Rect2(.26,.875,.23,.125),
}
const CENTERS={"keep":Vector2(.48,.27),"orchard":Vector2(.78,.407),"farm":Vector2(.18,.62),"mine":Vector2(.875,.64),"fountain":Vector2(.475,.765),"gate":Vector2(.42,.94)}
const PINS={"keep":Vector2(.465,.40),"orchard":Vector2(.76,.46),"farm":Vector2(.20,.695),"mine":Vector2(.865,.715),"gate":Vector2(.43,.94)}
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
var castle_name:=""
var pan:=Vector2.ZERO
var scene_size:=Vector2.ZERO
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
var button_icons:Dictionary={}
var modal:PanelContainer
var modal_heading:Label
var modal_detail:Label
var modal_row:HBoxContainer
var modal_buttons:Dictionary={}
var modal_kind:=""
var error_message:=""
var language:="ar"
var layout_ready:=false
var atlas:Dictionary={}

func setup(host:Node3D)->void:
	village=host
	name="PrivateCastleFixedPerspective"
	mouse_filter=Control.MOUSE_FILTER_STOP
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	for i in ICON_KEYS.size():
		var icon:=AtlasTexture.new()
		icon.atlas=ICONS
		icon.region=Rect2((i%5)*96,(i/5)*96,96,96)
		atlas[ICON_KEYS[i]]=icon
	for key in ILLUSTRATED:atlas[key]=ILLUSTRATED[key]
	_create_buttons()
	_create_modal()
	resized.connect(_layout)
	_layout()
	set_process(true)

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
	for key in ["settings","heroes","tasks","village","market","bag","keep","farm","orchard","mine","palace","refresh","mail","events"]:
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
	modal.add_theme_stylebox_override("panel",_skin(Color(.12,.064,.025,.97),GOLD,12))
	var v:=VBoxContainer.new()
	v.add_theme_constant_override("separation",10)
	modal.add_child(v)
	modal_heading=Label.new()
	modal_heading.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	modal_heading.add_theme_font_override("font",FONT)
	modal_heading.add_theme_font_size_override("font_size",25)
	modal_heading.add_theme_color_override("font_color",GOLD)
	v.add_child(modal_heading)
	modal_detail=Label.new()
	modal_detail.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	modal_detail.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	modal_detail.add_theme_font_override("font",FONT)
	modal_detail.add_theme_font_size_override("font_size",20)
	modal_detail.add_theme_color_override("font_color",LIGHT)
	v.add_child(modal_detail)
	modal_row=HBoxContainer.new()
	modal_row.add_theme_constant_override("separation",5)
	v.add_child(modal_row)
	for key in ["upgrade","expand","farm","village","lang","refresh","logout","close"]:
		var b:=Button.new()
		b.name="Action_"+key
		b.custom_minimum_size=Vector2(0,48)
		b.size_flags_horizontal=Control.SIZE_EXPAND_FILL
		b.add_theme_font_override("font",FONT)
		b.add_theme_font_size_override("font_size",20)
		b.add_theme_color_override("font_color",LIGHT)
		b.add_theme_stylebox_override("normal",_skin(Color("#59351a")))
		b.add_theme_stylebox_override("hover",_skin(Color("#805025")))
		b.add_theme_stylebox_override("pressed",_skin(Color("#2d1b10")))
		b.add_theme_stylebox_override("disabled",_skin(Color("#332d27"),Color("#6d6048")))
		b.pressed.connect(_modal_pressed.bind(key))
		modal_row.add_child(b)
		modal_buttons[key]=b
	add_child(modal)
	modal.hide()

func _label_for(key:String)->String:
	var names={
		"settings":_t("الإعدادات","Settings"),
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
	}
	return str(names.get(key,key))

func _relabel()->void:
	for key in buttons:
		buttons[key].tooltip_text=_label_for(key)
		buttons[key].accessibility_name=_label_for(key)

func language_changed(lang:String)->void:
	language=lang
	_relabel()
	_sync_modal()
	queue_redraw()

func apply_receipt(tier:int,farm:int,expanded:bool)->void:
	loaded_tier=tier
	loaded_farm=farm
	loaded_expanded=expanded
	resources=village.snapshot.get("resources",{}).duplicate()
	castle_name=str(village.lots[village.own_seat].name)
	_sync_modal()
	queue_redraw()

func _layout()->void:
	if size.x<1 or size.y<1:return
	var old_size:=scene_size
	var old_center:=Vector2(.5,.43)
	if layout_ready and old_size.x>0:
		old_center=(play_rect.get_center()-pan)/old_size
	unit=clampf(size.x/720.0,.55,1.65)
	var top_h:=minf(126*unit,size.y*.17)
	var bottom_h:=minf(102*unit,size.y*.15)
	hud_top=Rect2(0,0,size.x,top_h)
	hud_bottom=Rect2(0,size.y-bottom_h,size.x,bottom_h)
	play_rect=Rect2(0,top_h,size.x,size.y-top_h-bottom_h)
	var art_ratio:=float(ART.get_width())/float(ART.get_height())
	# Deliberately a larger canvas than the playable window on both axes.
	var art_w:=maxf(size.x*1.22,play_rect.size.y*1.18*art_ratio)
	scene_size=Vector2(art_w,art_w/art_ratio)
	pan=play_rect.get_center()-old_center*scene_size
	_clamp_pan()
	layout_ready=true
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
	queue_redraw()

func _clamp_pan()->void:
	pan.x=clampf(pan.x,play_rect.end.x-scene_size.x,play_rect.position.x)
	pan.y=clampf(pan.y,play_rect.end.y-scene_size.y,play_rect.position.y)

func reset_input()->void:
	dragging_index=-1
	mouse_grab=false
	dragged=false
	ignored_touches.clear()
	multi_touch=false

func enter_view()->void:
	reset_input()
	modal_kind=""
	error_message=""
	modal.hide()
	show()
	_layout()
	queue_redraw()

func leave_view()->void:
	reset_input()
	hide()
	if is_instance_valid(modal):modal.hide()

func _point(p:Vector2)->Vector2:
	return pan+p*scene_size

func _panning(delta:Vector2)->void:
	pan+=delta
	_clamp_pan()
	queue_redraw()

func _tap(screen:Vector2)->void:
	if not play_rect.has_point(screen):return
	var uv:Vector2=(screen-pan)/scene_size
	var nearest:=""
	var area:=INF
	for key in HOTSPOTS:
		var region:Rect2=HOTSPOTS[key]
		if region.has_point(uv) and region.get_area()<area:
			nearest=key
			area=region.get_area()
	if not nearest.is_empty():select_region(nearest)
	else:_close_modal()

func _gui_input(event:InputEvent)->void:
	if not is_visible_in_tree():return
	if event is InputEventScreenTouch and event.pressed:
		if dragging_index!=-1:
			ignored_touches[event.index]=true
			multi_touch=true
		else:
			dragging_index=event.index
			press_origin=event.position
			previous_point=event.position
			dragged=false
			multi_touch=false
		accept_event()
	elif event is InputEventMouseButton and event.device!=InputEvent.DEVICE_ID_EMULATION and event.button_index==MOUSE_BUTTON_LEFT and event.pressed:
		mouse_grab=true
		press_origin=event.position
		previous_point=event.position
		dragged=false
		accept_event()

func _input(event:InputEvent)->void:
	if not is_visible_in_tree():return
	var handled:=false
	# Once a drag starts on the view, crossing a HUD icon cannot trigger it.
	if event is InputEventScreenTouch:
		if event.pressed and dragging_index!=-1 and event.index!=dragging_index:
			ignored_touches[event.index]=true
			multi_touch=true
			handled=true
		elif not event.pressed and ignored_touches.has(event.index):
			ignored_touches.erase(event.index)
			handled=true
		elif not event.pressed and event.index==dragging_index:
			if not dragged and not multi_touch and not event.is_canceled():_tap(event.position)
			dragging_index=-1
			multi_touch=false
			handled=true
	elif event is InputEventScreenDrag:
		if ignored_touches.has(event.index):
			handled=true
		elif event.index==dragging_index:
			var d:Vector2=event.position-previous_point
			if not dragged and event.position.distance_to(press_origin)>8*unit:
				dragged=true
				d=event.position-press_origin
			if dragged and not multi_touch:_panning(d)
			previous_point=event.position
			handled=true
	elif event.device!=InputEvent.DEVICE_ID_EMULATION:
		if event is InputEventMouseMotion and mouse_grab:
			var d:Vector2=event.position-previous_point
			if not dragged and event.position.distance_to(press_origin)>8*unit:
				dragged=true
				d=event.position-press_origin
			if dragged:_panning(d)
			previous_point=event.position
			handled=true
		elif event is InputEventMouseButton and event.button_index==MOUSE_BUTTON_LEFT and not event.pressed and mouse_grab:
			if not dragged:_tap(event.position)
			mouse_grab=false
			handled=true
	if handled:get_viewport().set_input_as_handled()

func _notification(what:int)->void:
	if what==NOTIFICATION_APPLICATION_FOCUS_OUT:reset_input()

func focus_region(key:String)->void:
	if CENTERS.has(key):
		pan=play_rect.get_center()-Vector2(CENTERS[key])*scene_size
		_clamp_pan()
		queue_redraw()

func select_region(key:String)->void:
	modal_kind=key
	error_message=""
	village._select_private_region(key)
	_sync_modal()

func _close_modal()->void:
	modal_kind=""
	error_message=""
	modal.hide()
	village.private_selection=""
	village.selected=-1
	village._update_info()
	queue_redraw()

func _hud_pressed(key:String)->void:
	match key:
		"village":village._show_village()
		"market":village._focus_market()
		"palace":village._focus_palace()
		"refresh":village._refresh()
		"keep","farm","mine","orchard":
			focus_region(key)
			select_region(key)
		_:
			modal_kind=key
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
		"refresh":village._refresh()
		"logout":
			if village.session:village.session.sign_out()
		"close":_close_modal()

func status_message(message:String)->void:
	error_message=message
	if modal_kind.is_empty():modal_kind="status"
	_sync_modal()

func _sync_modal()->void:
	if not is_instance_valid(modal) or village==null:return
	if modal_kind.is_empty():modal.hide();return
	modal_heading.text=_label_for(modal_kind)
	if modal_kind=="status":modal_heading.text=_t("حالة الاتصال","Connection")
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
			eb.show()
			fb.show()
		elif modal_kind=="gate":
			modal_buttons.village.text=_t("القرية","Village")
			modal_buttons.village.show()
	elif modal_kind=="fountain":
		detail=_t("نافورة القلعة • منظر حي","Castle fountain • Ambient life")
	elif modal_kind=="settings":
		detail=_t("اللغة وإدارة الاتصال بالحساب","Language and account connection")
		for key in ["lang","refresh","logout"]:
			modal_buttons[key].show()
		modal_buttons.lang.text="AR / EN"
		modal_buttons.refresh.text=_t("تحديث","Refresh")
		modal_buttons.refresh.disabled=village.request_busy
		modal_buttons.logout.text=_t("خروج","Sign out")
	elif modal_kind in ["heroes","tasks","bag","mail","events"]:
		detail=_t("هذه الميزة قيد التطوير • ستتاح في مرحلة لاحقة","Coming later • Not available in this release")
	if not error_message.is_empty():detail+=("\n" if not detail.is_empty() else "")+error_message
	modal_detail.text=detail
	modal.show()
	modal.size.y=0
	modal.position.y=maxf(hud_top.end.y+10*unit,hud_bottom.position.y-modal.size.y-10*unit)
	queue_redraw()

func _process(delta:float)->void:
	if not is_visible_in_tree():return
	clock+=delta
	queue_redraw()

func _font_line(text:String,at:Vector2,w:float,fs:int,color:Color=LIGHT)->void:
	draw_string(FONT,at,text,HORIZONTAL_ALIGNMENT_CENTER,w,fs,color)

func _icon(key:String,rect:Rect2)->void:
	if atlas.has(key):draw_texture_rect(atlas[key],rect,false)

func _wood(rect:Rect2)->void:
	draw_texture_rect(WOOD,rect,false)

func _pin(key:String,caption:String)->void:
	var at:=_point(PINS[key])
	if not play_rect.grow(-7*unit).has_point(at):return
	var fs:=int(19*unit)
	var width:=maxf(82*unit,FONT.get_string_size(caption,HORIZONTAL_ALIGNMENT_LEFT,-1,fs).x+24*unit)
	var rect:=Rect2(at-Vector2(width/2,15*unit),Vector2(width,30*unit))
	draw_rect(rect.grow(2*unit),Color(.18,.10,.035,.9))
	draw_rect(rect,Color(.27,.15,.065,.94))
	draw_rect(rect,GOLD,false,1.5*unit)
	draw_colored_polygon(PackedVector2Array([at+Vector2(-5,-15)*unit,at+Vector2(0,-21)*unit,at+Vector2(5,-15)*unit]),GOLD)
	_font_line(caption,rect.position+Vector2(0,21*unit),width,fs)

func _life()->void:
	# Flowing river, waterfall, irrigation spill and fountain shimmer. Positions
	# are tied to the single fixed-perspective illustration, not screen HUD.
	for i in 22:
		var f:=fposmod(clock*.22+i*.083,1.0)
		var p:=Vector2(.145-.11*f,.17+.22*f)
		var a:=_point(p+Vector2(sin(i*5.2)*.009,0))
		var b:=a+Vector2((4+float(i%4)*2)*unit,-1*unit)
		draw_line(a,b,Color(.61,.89,.95,.10+.19*sin(PI*f)),1.4*unit,true)
	for i in 10:
		var f:=fposmod(clock*.65+i*.113,1.0)
		var pos:=_point(Vector2(.143+float(i%5)*.006,.133+.028*f))
		draw_line(pos,pos+Vector2(-.2,5)*unit,Color(.88,.97,1,.45*sin(PI*f)),1.6*unit,true)
	for i in 12:
		var f:=fposmod(clock*.9+i*.09,1.0)
		var x:=.471+sin(i*2.2)*.007*f
		var y:=.735-.024*sin(PI*f)+f*.005
		draw_circle(_point(Vector2(x,y)),(1.0+f*.9)*unit,Color(.83,.97,1,.65*(1-f)),true)
	for i in 3:
		var r:=fposmod(clock*.7+i*.33,1.0)
		var center:=_point(Vector2(.48,.771))
		var pts:=PackedVector2Array()
		for j in 24:
			var a:=TAU*j/23.0
			pts.append(center+Vector2(cos(a)*.05*scene_size.x*r,sin(a)*.012*scene_size.y*r))
		draw_polyline(pts,Color(.72,.97,1,.28*(1-r)),1.2*unit,true)
	# Animated silk banners follow the exact rooftop pennant attachment
	# points of this original art; light folds move without moving scenery.
	for f in [Vector2(.372,.087),Vector2(.619,.033),Vector2(.723,.059)]:
		var points:=PackedVector2Array()
		for j in range(10):
			var u:=float(j)/9
			points.append(_point(f+Vector2(.038*u,.005+u*.015+sin(clock*3.6+u*9+f.x)*.0025*u)))
		draw_polyline(points,Color(.98,.62,.37,.48),1.4*unit,true)
	# Birds fly across the blue sky; a handful of tiny workers walk the
	# courtyard lanes. None are game entities or heroes.
	for i in 5:
		var u:=fposmod(clock*.018+i*.128,1.0)
		var bird:=_point(Vector2(u,.035+.016*sin(u*7+i)))
		var wing:=sin(clock*6+i*1.3)*3.0*unit
		draw_polyline(PackedVector2Array([bird+Vector2(-6*unit,wing),bird+Vector2(-2*unit,-2*unit),bird,bird+Vector2(2*unit,-2*unit),bird+Vector2(6*unit,wing)]),Color(.12,.17,.17,.72),1.35*unit,true)
	var routes:=[ [Vector2(.445,.465),Vector2(.54,.55),Vector2(.49,.67)], [Vector2(.44,.67),Vector2(.52,.61),Vector2(.58,.52)], [Vector2(.38,.835),Vector2(.51,.866),Vector2(.58,.832)], [Vector2(.67,.68),Vector2(.61,.728),Vector2(.60,.805)] ]
	for i in routes.size():
		var route:Array=routes[i]
		var time:=fposmod(clock*.075+i*.61,2.0)
		var reverse:=time>1
		var t:=2-time if reverse else time
		var p:Vector2=route[0].lerp(route[1],t*2) if t<.5 else route[1].lerp(route[2],(t-.5)*2)
		var dx:float=route[1].x-route[0].x if t<.5 else route[2].x-route[1].x
		_worker(_point(p),lerpf(.67,1.38,p.y),i,(dx<0)!=reverse)

func _worker(p:Vector2,s:float,i:int,flip:bool)->void:
	s*=unit
	var frame:=int(clock*5.5+i*.87)%2
	var col:=((i%2)*2)+frame
	var row:=i/2
	var source:=Rect2(col*96,row*160,96,160)
	var height:=32.0*s
	var width:=height*.6
	draw_circle(p+Vector2(1,0)*s,3.2*s,Color(.07,.04,.025,.27),true)
	draw_set_transform(p+Vector2(0,sin(clock*11+i)*.35*s),0,Vector2(-1,1) if flip else Vector2.ONE)
	draw_texture_rect_region(WORKERS,Rect2(-width/2,-height,width,height),source)
	draw_set_transform(Vector2.ZERO)

func _draw()->void:
	if not layout_ready:return
	draw_texture_rect(ART,Rect2(pan,scene_size),false)
	_life()
	# Distinct stage labels are authoritative: the landscape illustration is
	# the location backdrop, not a claim that a building is already unlocked.
	_pin("keep",_t("القلعة • لم تُبنَ","Castle • Unbuilt") if loaded_tier==0 else _t("القلعة • %d","Castle • %d")%loaded_tier)
	_pin("farm",_t("المزرعة • غير مطورة","Farm • Unbuilt") if loaded_farm==0 else _t("المزرعة • %d","Farm • %d")%loaded_farm)
	# An original royal-level seal changes visibly only with a confirmed
	# castle tier. It remains a small graphic badge, never fake geometry.
	if loaded_tier>0:
		var seal:=_point(Vector2(.477,.328))
		if play_rect.has_point(seal):
			var rr:=14.0*unit
			draw_colored_polygon(PackedVector2Array([seal+Vector2(0,-rr),seal+Vector2(rr,0),seal+Vector2(0,rr),seal+Vector2(-rr,0)]),Color("#573019"))
			draw_polyline(PackedVector2Array([seal+Vector2(0,-rr),seal+Vector2(rr,0),seal+Vector2(0,rr),seal+Vector2(-rr,0),seal+Vector2(0,-rr)]),GOLD,1.6*unit,true)
			_font_line(str(loaded_tier),seal+Vector2(-rr,6*unit),2*rr,int(16*unit),GOLD)
	_pin("orchard",_label_for("orchard"))
	_pin("mine",_label_for("mine"))
	if loaded_expanded:
		var corner:=_point(Vector2(.04,.695))
		if play_rect.has_point(corner):draw_circle(corner,4*unit,GOLD,true)
	# Fixed top and bottom wood panels hide scenery behind them.
	_wood(hud_top)
	_wood(hud_bottom)
	var name_width:=112*unit
	_icon("profile",Rect2(27*unit,8*unit,58*unit,58*unit))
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
		draw_line(Vector2(bx,12*unit),Vector2(bx,hud_top.end.y-12*unit),Color(.9,.69,.37,.57),1.3*unit,true)
		_icon(ks[i],Rect2(bx+(rw-41*unit)/2,10*unit,41*unit,41*unit))
		_font_line(names[i],Vector2(bx,71*unit),rw,int(15*unit),GOLD)
		var value:=str(int(resources.get(ks[i],0)))
		var fs:=22
		if value.length()>7:fs=16
		_font_line(value,Vector2(bx,98*unit),rw,int(fs*unit),LIGHT)
	for key in buttons:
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
			draw_rect(Rect2(icon_center.x-label_w/2,label_y-18*unit,label_w,24*unit),Color(.13,.07,.025,.79))
		_font_line(txt,Vector2(rect.position.x,label_y),label_w,int(16*unit),GOLD if is_bottom else LIGHT)
		if key in ["heroes","tasks","bag","mail","events"]:
			var lock_at:=rect.position+Vector2(rect.size.x-13*unit,8*unit)
			draw_arc(lock_at,3.1*unit,PI,TAU,8,GOLD,1.4*unit,true)
			draw_rect(Rect2(lock_at-Vector2(4,0)*unit,Vector2(8,6)*unit),GOLD)
		if is_bottom and key!="heroes":
			draw_line(rect.position+Vector2(0,8*unit),Vector2(rect.position.x,hud_bottom.end.y-9*unit),Color(.81,.59,.29,.8),1.5*unit,true)
