extends Control
## Account profile presentation, never an ownership/entitlement or identity editor.
signal save_requested(name:String,avatarId:String)
signal refresh_requested
const ROYAL=preload("res://scripts/strategy/royal_window.gd")
const PORTRAITS=preload("res://scripts/strategy/profile_portraits.gd")
var language:="ar"
var card:PanelContainer
var field:LineEdit
var portrait:TextureRect
var choices:Dictionary={}
var selected:="default"
var title:Label
var detail:Label
var caption:Label
var status:Label
var save_button:Button
var refresh_button:Button
var close_button:Button
var confirmed_name:=""
var confirmed_avatar:="default"
var busy:=false
var blocked:=false
var locked_pending:=false
var profile_supported:=false

func _t(ar:String,en:String)->String:
	return ar if language=="ar" else en

func _ready()->void:
	name="RoyalProfilePanel"
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter=Control.MOUSE_FILTER_STOP
	var dim:=ColorRect.new()
	dim.color=Color(.035,.02,.01,.88)
	add_child(dim)
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var scroll:=ScrollContainer.new()
	add_child(scroll)
	scroll.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	scroll.offset_left=18
	scroll.offset_right=-18
	scroll.offset_top=24
	scroll.offset_bottom=-24
	scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED
	ROYAL.apply_scroll_skin(scroll)
	var center:=CenterContainer.new()
	center.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	center.size_flags_vertical=Control.SIZE_EXPAND_FILL
	scroll.add_child(center)
	card=PanelContainer.new()
	card.add_theme_stylebox_override("panel",ROYAL.panel_style(20))
	center.add_child(card)
	var body:=VBoxContainer.new()
	body.add_theme_constant_override("separation",12)
	card.add_child(body)
	var head:=ROYAL.title_bar(body)
	title=ROYAL.label("",34,ROYAL.GOLD)
	title.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	head.add_child(title)
	var preview_card:=ROYAL.card(body)
	portrait=ROYAL.icon(PORTRAITS.texture("default"),168)
	preview_card.add_child(portrait)
	detail=ROYAL.label("",22)
	preview_card.add_child(detail)
	caption=ROYAL.label("",22,ROYAL.GOLD)
	body.add_child(caption)
	field=LineEdit.new()
	field.max_length=28
	field.custom_minimum_size.y=64
	field.add_theme_font_override("font",ROYAL.FONT)
	field.add_theme_font_size_override("font_size",26)
	field.add_theme_stylebox_override("normal",ROYAL.frame(Color("#18130e"),12,ROYAL.BRONZE))
	field.add_theme_stylebox_override("focus",ROYAL.frame(Color("#221911"),12,ROYAL.GOLD))
	field.add_theme_color_override("font_color",ROYAL.LIGHT)
	body.add_child(field)
	field.text_changed.connect(func(_v:String):_sync_state())
	var grid:=GridContainer.new()
	grid.columns=3
	grid.add_theme_constant_override("h_separation",8)
	grid.add_theme_constant_override("v_separation",8)
	body.add_child(grid)
	for id in PORTRAITS.IDS:
		var b:=ROYAL.button("",_select.bind(id),20)
		b.icon=PORTRAITS.texture(id)
		b.icon_alignment=HORIZONTAL_ALIGNMENT_CENTER
		b.vertical_icon_alignment=VERTICAL_ALIGNMENT_TOP
		b.expand_icon=true
		b.custom_minimum_size.y=128
		grid.add_child(b)
		choices[id]=b
	status=ROYAL.label("",19,ROYAL.MUTED)
	status.custom_minimum_size.y=55
	body.add_child(status)
	save_button=ROYAL.button("",func():
		var value:=field.text.strip_edges()
		if profile_supported and not busy and not blocked and value.length() in range(2,29):save_requested.emit(value,selected),24)
	body.add_child(save_button)
	var row:=HBoxContainer.new()
	row.add_theme_constant_override("separation",10)
	body.add_child(row)
	refresh_button=ROYAL.button("",func():refresh_requested.emit())
	row.add_child(refresh_button)
	close_button=ROYAL.button("",hide)
	row.add_child(close_button)
	resized.connect(_resize)
	_resize()
	hide()

func _resize()->void:
	if is_instance_valid(card):card.custom_minimum_size.x=maxf(270,minf(650,size.x-48))

func _select(id:String)->void:
	if not profile_supported or busy or locked_pending:return
	selected=PORTRAITS.clean(id)
	portrait.texture=PORTRAITS.texture(selected)
	_sync_state()

func _sync_state()->void:
	if not is_instance_valid(save_button):return
	for id in choices:
		var b:Button=choices[id]
		ROYAL.apply_button_skin(b,8)
		ROYAL.select_button(b,id==selected,8)
		b.disabled=not profile_supported or busy or locked_pending
	field.editable=profile_supported and not busy and not locked_pending
	var value:=field.text.strip_edges()
	save_button.disabled=not profile_supported or busy or blocked or value.length()<2 or value.length()>28 or (not locked_pending and value==confirmed_name and selected==confirmed_avatar)
	refresh_button.disabled=busy
	close_button.disabled=busy
	save_button.text=_t("إعادة تأكيد الحفظ","Retry save") if locked_pending else _t("حفظ التغييرات","Save changes")

func present(data:Dictionary,lang:String,pending:Dictionary,request_busy:bool,reset:bool=false)->void:
	language=lang
	layout_direction=Control.LAYOUT_DIRECTION_RTL if language=="ar" else Control.LAYOUT_DIRECTION_LTR
	var own:Dictionary=data.plots[int(data.ownSeat)]
	confirmed_name=str(own.name)
	confirmed_avatar=PORTRAITS.clean(own.get("avatarId","default"))
	var was_supported:=profile_supported
	profile_supported=data.get("profile") is Dictionary
	busy=request_busy
	locked_pending=pending.get("action","")=="profile"
	blocked=not pending.is_empty() and not locked_pending
	if locked_pending or reset or not profile_supported or not was_supported:
		field.text=str(pending.name) if locked_pending else confirmed_name
		selected=PORTRAITS.clean(pending.avatarId) if locked_pending else confirmed_avatar
	portrait.texture=PORTRAITS.texture(selected)
	title.text=_t("الملف الشخصي","Profile")
	detail.text=_t("المستوى %d • الاسم والصورة الرمزية","Level %d • Name and portrait")%int(own.homeTier)
	caption.text=_t("اسم اللاعب","Player name")
	field.placeholder_text=_t("من حرفين إلى 28 حرفًا","2–28 characters")
	field.accessibility_name=caption.text
	var labels=[_t("الافتراضي","Default"),_t("رفيق الدرب","Companion"),_t("الفارسة","Warrior"),_t("فارس الذئب","Wolf knight"),_t("فارس الشمس","Sun knight")]
	for i in PORTRAITS.IDS.size():choices[PORTRAITS.IDS[i]].text=labels[i]
	refresh_button.text=_t("تحديث","Refresh")
	close_button.text=_t("إغلاق","Close")
	if reset:status.text=""
	if busy:status.text=_t("بانتظار تأكيد السيرفر…","Waiting for server confirmation…")
	elif not profile_supported:status.text=_t("تعديل الملف الشخصي غير متاح مؤقتًا. اسمك وصورتك المحفوظان آمنان.","Profile editing is temporarily unavailable. Your saved name and portrait are safe.")
	elif blocked:status.text=_t("أكد العملية السابقة أولًا.","Confirm the previous action first.")
	_sync_state()

func set_status(message:String)->void:
	status.text=message

func clear()->void:
	field.clear()
	selected="default"
	confirmed_name=""
	confirmed_avatar="default"
	profile_supported=false
	status.text=""
	hide()
