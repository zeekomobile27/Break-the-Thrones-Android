extends Control
## Optional welcome pack; the panel cannot grant or edit any balance. Every
## number, availability flag and claim acknowledgement comes from the callable.
signal claim_requested
signal refresh_requested
signal store_requested
const FONT=preload("res://assets/ui/LOTV-UI.ttf")
const GOLD=Color("#efcc82")
const LIGHT=Color("#fff0d2")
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
	shade.color=Color(.035,.02,.01,.76)
	shade.mouse_filter=Control.MOUSE_FILTER_IGNORE
	add_child(shade)
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var center:=CenterContainer.new()
	add_child(center)
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	center.mouse_filter=Control.MOUSE_FILTER_STOP
	card=PanelContainer.new()
	card.add_theme_stylebox_override("panel",_skin(Color("#25150b"),18))
	center.add_child(card)
	var column:=VBoxContainer.new()
	column.add_theme_constant_override("separation",12)
	card.add_child(column)
	var icon:=TextureRect.new()
	icon.texture=preload("res://assets/castle/icons/bag.png")
	icon.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
	icon.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	icon.custom_minimum_size=Vector2(0,70)
	column.add_child(icon)
	title=_label(column,GOLD)
	body=_label(column,LIGHT)
	status=_label(column,Color("#c7b58d"))
	claim=_button(column)
	claim.pressed.connect(func():claim_requested.emit())
	refresh=_button(column)
	refresh.pressed.connect(func():refresh_requested.emit())
	store_button=_button(column)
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

func _label(parent:VBoxContainer,color:Color)->Label:
	var l:=Label.new()
	l.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	l.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	l.add_theme_color_override("font_color",color)
	l.add_theme_font_override("font",FONT)
	parent.add_child(l)
	return l

func _button(parent:VBoxContainer)->Button:
	var b:=Button.new()
	b.add_theme_font_override("font",FONT)
	b.add_theme_color_override("font_color",LIGHT)
	b.add_theme_stylebox_override("normal",_skin(Color("#59351a"),7))
	b.add_theme_stylebox_override("hover",_skin(Color("#805025"),7))
	b.add_theme_stylebox_override("pressed",_skin(Color("#2d1b10"),7))
	b.add_theme_stylebox_override("disabled",_skin(Color("#332d27"),7))
	parent.add_child(b)
	return b

func _layout()->void:
	if not is_instance_valid(card) or size.x<=0:return
	var unit:=clampf(size.x/720.0,.4,1.55)
	card.custom_minimum_size=Vector2(size.x*.84,0)
	title.add_theme_font_size_override("font_size",maxi(12,int(30*unit)))
	for l in [body,status]:l.add_theme_font_size_override("font_size",maxi(12,int(23*unit)))
	for b in [claim,refresh,store_button,close_button]:
		b.custom_minimum_size=Vector2(0,48*unit)
		b.add_theme_font_size_override("font_size",maxi(12,int(22*unit)))

func _t(ar:String,en:String)->String:
	return ar if language=="ar" else en

func present(data:Dictionary,lang:String,busy:bool,pending:Dictionary)->void:
	language=lang
	pack_available=valid_pack(data)
	claimed=pack_available and bool(data.starterPack.claimed)
	title.text=_t("زاد الوريث • حزمة البداية","Heir's provisions • Starter pack")
	close_button.text=_t("إغلاق","Close")
	store_button.text=_t("متجر الوادي","Valley store")
	refresh.text=_t("تحديث الحقيبة","Refresh bag")
	var lines:Array[String]=[]
	if pack_available:
		lines.append(_t("مؤونة مجانية لمرة واحدة، لبناء بيتك وتوظيف العمال.","A free, one-time grant to build your home and hire workers."))
		for key in RESOURCES:
			lines.append("%s: %d"%[RESOURCES[key][0 if language=="ar" else 1],int(data.starterPack.resources[key])])
		if claimed and data.get("resources") is Dictionary:
			var stock:Array[String]=[]
			for key in RESOURCES:
				if data.resources.has(key):
					stock.append("%s %d"%[RESOURCES[key][0 if language=="ar" else 1],int(data.resources[key])])
			lines.append(_t("رصيدك الحالي:","Current balance:")+" "+ " • ".join(stock))
	body.text="\n".join(lines) if pack_available else _t("ستتاح حزمة البداية عند تحديث سيرفر القرية.","The starter pack becomes available after the village server update.")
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
