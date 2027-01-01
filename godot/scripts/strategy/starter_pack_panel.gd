extends Control
## Optional welcome pack; the panel cannot grant or edit any balance. Every
## number, availability flag and claim acknowledgement comes from the callable.
signal claim_requested
signal refresh_requested
signal store_requested
const ROYAL_WINDOW=preload("res://scripts/strategy/royal_window.gd")
const FONT=preload("res://assets/ui/LOTV-UI.ttf")
const GOLD=ROYAL_WINDOW.GOLD
const LIGHT=ROYAL_WINDOW.LIGHT
const RESOURCES={
	"gold":["ذهب","Gold"],"wood":["خشب","Wood"],"stone":["حجر","Stone"],
	"marble":["رخام","Marble"],"wheat":["قمح","Wheat"]
}
const MAX_SAFE=9007199254740991.0
var language:="ar"
var card:PanelContainer
var title:Label
var body:Label
var status:Label
var claim:Button
var refresh:Button
var close_button:Button
var store_button:Button
var pack_available:=false
var claimed:=false
var _error:=""
var bag_grid:GridContainer
var bag_items:Dictionary={}

static func valid_pack(data:Dictionary)->bool:
	var p:Variant=data.get("starterPack")
	if not p is Dictionary or p.get("version")!=1 or not p.get("claimed") is bool:return false
	var r:Variant=p.get("resources")
	if not r is Dictionary or r.size()!=RESOURCES.size():return false
	for key in RESOURCES:
		var value:Variant=r.get(key)
		if not (value is int or value is float):return false
		var n:=float(value)
		if not is_finite(n) or n!=floorf(n) or n<=0 or n>MAX_SAFE:return false
	return true

func _ready()->void:
	name="StarterPackPanel"
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter=Control.MOUSE_FILTER_STOP
	var shade:=ColorRect.new()
	shade.color=Color(.035,.02,.01,.86)
	shade.mouse_filter=Control.MOUSE_FILTER_IGNORE
	add_child(shade)
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	# The archived bag was a centered 90% x 85% modal with two illustrated
	# cells per row, a scrollable catalog, and fixed close footer.
	card=PanelContainer.new()
	card.name="HeirBagWindow"
	card.add_theme_stylebox_override("panel",ROYAL_WINDOW.panel_style(15))
	add_child(card)
	card.anchor_left=.05
	card.anchor_right=.95
	card.anchor_top=.075
	card.anchor_bottom=.925
	var column:=VBoxContainer.new()
	column.add_theme_constant_override("separation",8)
	card.add_child(column)
	var title_frame:=PanelContainer.new()
	title_frame.add_theme_stylebox_override("panel",ROYAL_WINDOW.heading_style(10))
	column.add_child(title_frame)
	title=_label(title_frame,GOLD)
	body=_label(column,LIGHT)
	var scroll:=ScrollContainer.new()
	scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED
	scroll.size_flags_vertical=Control.SIZE_EXPAND_FILL
	ROYAL_WINDOW.apply_scroll_skin(scroll)
	scroll.add_theme_stylebox_override("panel",ROYAL_WINDOW.content_surface(8))
	column.add_child(scroll)
	bag_grid=GridContainer.new()
	bag_grid.name="HeirBagTwoColumnGrid"
	bag_grid.columns=2
	bag_grid.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	bag_grid.add_theme_constant_override("h_separation",9)
	bag_grid.add_theme_constant_override("v_separation",9)
	scroll.add_child(bag_grid)
	var icons={"gold":preload("res://assets/castle/icons/gold.png"),"wood":preload("res://assets/castle/icons/wood.png"),"stone":preload("res://assets/castle/icons/stone.png"),"marble":preload("res://assets/castle/icons/stone.png"),"wheat":preload("res://assets/castle/icons/wheat.png")}
	for key in RESOURCES:
		var tile:=ROYAL_WINDOW.card(bag_grid)
		tile.get_parent().add_theme_stylebox_override("panel",ROYAL_WINDOW.panel_style(8))
		tile.add_theme_constant_override("separation",4)
		tile.add_child(ROYAL_WINDOW.icon(ROYAL_WINDOW.marble_icon() if key=="marble" else icons[key],72))
		var label:=ROYAL_WINDOW.label("",21,GOLD)
		tile.add_child(label)
		var balance:=ROYAL_WINDOW.label("",18,ROYAL_WINDOW.MUTED)
		tile.add_child(balance)
		bag_items[key]={"amount":label,"balance":balance}
	status=_label(column,ROYAL_WINDOW.MUTED)
	claim=_button(column)
	claim.pressed.connect(func():claim_requested.emit())
	var secondary:=HBoxContainer.new()
	secondary.name="BagSecondaryActions"
	secondary.add_theme_constant_override("separation",8)
	column.add_child(secondary)
	refresh=_button(secondary)
	refresh.pressed.connect(func():refresh_requested.emit())
	store_button=_button(secondary)
	store_button.pressed.connect(func():store_requested.emit())
	close_button=_button(column)
	close_button.pressed.connect(hide)
	resized.connect(_layout)
	_layout()
	hide()

func _skin(fill:Color,margin:int)->StyleBoxFlat:
	var s:=StyleBoxFlat.new()
	s.bg_color=fill
	s.border_color=GOLD
	s.set_border_width_all(2)
	s.set_corner_radius_all(12)
	s.content_margin_top=margin
	s.content_margin_bottom=margin
	s.content_margin_left=margin
	s.content_margin_right=margin
	return s

func _label(parent:Control,color:Color)->Label:
	var l:=Label.new()
	l.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	l.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	l.add_theme_color_override("font_color",color)
	l.add_theme_font_override("font",FONT)
	parent.add_child(l)
	return l

func _button(parent:Control)->Button:
	var b:=Button.new()
	b.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	b.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	b.add_theme_font_override("font",FONT)
	b.add_theme_color_override("font_color",LIGHT)
	ROYAL_WINDOW.apply_button_skin(b,7)
	parent.add_child(b)
	return b

func _layout()->void:
	if not is_instance_valid(card) or size.x<=0:return
	var unit:=clampf(size.x/720.0,.4,1.55)

	title.add_theme_font_size_override("font_size",maxi(12,int(30*unit)))
	for l in [body,status]:l.add_theme_font_size_override("font_size",maxi(12,int(23*unit)))
	for b in [claim,refresh,store_button,close_button]:
		b.custom_minimum_size=Vector2(0,maxf(52,48*unit))
		b.add_theme_font_size_override("font_size",maxi(12,int(22*unit)))
	close_button.custom_minimum_size.x=180*unit
	close_button.size_flags_horizontal=Control.SIZE_SHRINK_CENTER

func _t(ar:String,en:String)->String:
	return ar if language=="ar" else en

func present(data:Dictionary,lang:String,busy:bool,pending:Dictionary)->void:
	language=lang
	layout_direction=Control.LAYOUT_DIRECTION_RTL if lang=="ar" else Control.LAYOUT_DIRECTION_LTR
	pack_available=valid_pack(data)
	claimed=pack_available and bool(data.starterPack.claimed)
	title.text=_t("زاد الوريث • حزمة البداية","Heir's provisions • Starter pack")
	close_button.text=_t("إغلاق","Close")
	store_button.text=_t("متجر الوادي","Valley store")
	refresh.text=_t("تحديث الحقيبة","Refresh bag")
	bag_grid.visible=pack_available
	body.text=_t("مؤونة مجانية لمرة واحدة، لبناء بيتك وتوظيف العمال.","A free, one-time grant to build your home and hire workers.") if pack_available else _t("ستتاح حزمة البداية عند تحديث سيرفر القرية.","The starter pack becomes available after the village server update.")
	if pack_available:
		for key in RESOURCES:
			bag_items[key].amount.text="%s: %d"%[RESOURCES[key][0 if language=="ar" else 1],int(data.starterPack.resources[key])]
			var has_stock:bool=claimed and data.get("resources") is Dictionary and data.resources.has(key)
			bag_items[key].balance.visible=has_stock
			bag_items[key].balance.text=_t("رصيدك: %d","Your balance: %d")%int(data.resources[key]) if has_stock else ""
	var pending_claim:bool=pending.get("action","")=="claim_starter_pack"
	claim.text=_t("استلمت مؤونتك","Provisions claimed") if claimed else (_t("إعادة تأكيد الاستلام","Retry claim") if pending_claim else _t("استلام حزمة البداية مجانًا","Claim free starter pack"))
	claim.disabled=not pack_available or claimed or busy or (not pending.is_empty() and not pending_claim)
	refresh.disabled=busy
	status.text=_error
	if busy:status.text=_t("جاري التحقق من السيرفر…","Waiting for server confirmation…")
	elif claimed:status.text=_t("أُضيفت المؤونة إلى رصيدك لدى السيرفر. لا يمكن استلامها مرتين.","Provisions are recorded in your server balance. They cannot be claimed twice.")
	elif pending_claim and _error.is_empty():status.text=_t("أعد المحاولة بالطلب نفسه أو حدّث الحقيبة.","Retry with the same request or refresh the bag.")
	elif not pending.is_empty() and _error.is_empty():status.text=_t("أكد العملية السابقة أولًا بتحديث القرية.","Confirm the previous action by refreshing the village.")
	_layout()

func set_error(message:String)->void:
	_error=message
	if is_instance_valid(status):status.text=message

func clear()->void:
	_error=""
	hide()
