extends Control
## One real system-home request. Visiting/opening does not debit materials;
## only an exact confirmed server delivery earns persistent reputation.
signal deliver_requested
signal refresh_requested
const CONTRACT=preload("res://scripts/strategy/resident_request_contract.gd")
const ROYAL_WINDOW=preload("res://scripts/strategy/royal_window.gd")
const FONT=preload("res://assets/ui/LOTV-UI.ttf")
const GOLD=ROYAL_WINDOW.GOLD
const LIGHT=ROYAL_WINDOW.LIGHT
const MUTED=ROYAL_WINDOW.MUTED
const GOODS={
 "wheat":["قمح","Wheat","يحتاج أحد سكان القرية إلى القمح لمؤونة أسرته.","A household in the village needs wheat for its provisions."],
 "wood":["خشب","Wood","يحتاج أحد السكان إلى الخشب لإصلاح داره.","A resident needs wood to repair the dwelling."],
 "stone":["حجر","Stone","يحتاج أحد السكان إلى الحجر لإصلاح سور داره.","A resident needs stone to mend the dwelling wall."],
 "marble":["رخام","Marble","يحتاج أحد السكان إلى الرخام لعمل حرفي صغير.","A resident needs marble for a small artisan project."]
}
var lang:="ar"
var card:PanelContainer
var title:Label
var detail:Label
var quote_line:Label
var status:Label
var deliver_button:Button
var refresh_button:Button
var close_button:Button
var _error:=""

func _ready()->void:
	name="ResidentRequestPanel"
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter=Control.MOUSE_FILTER_STOP
	var dim:=ColorRect.new()
	dim.color=Color(.035,.02,.01,.86)
	dim.mouse_filter=Control.MOUSE_FILTER_IGNORE
	add_child(dim)
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var scroll:=ScrollContainer.new()
	scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED
	ROYAL_WINDOW.apply_scroll_skin(scroll)
	add_child(scroll)
	scroll.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	scroll.offset_left=16
	scroll.offset_right=-16
	scroll.offset_top=22
	scroll.offset_bottom=-22
	var center:=CenterContainer.new()
	scroll.add_child(center)
	center.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	center.size_flags_vertical=Control.SIZE_EXPAND_FILL
	center.mouse_filter=Control.MOUSE_FILTER_STOP
	card=PanelContainer.new()
	card.add_theme_stylebox_override("panel",ROYAL_WINDOW.panel_style(18))
	center.add_child(card)
	var body:=VBoxContainer.new()
	body.add_theme_constant_override("separation",12)
	card.add_child(body)
	var title_frame:=PanelContainer.new()
	title_frame.add_theme_stylebox_override("panel",ROYAL_WINDOW.heading_style(10))
	body.add_child(title_frame)
	title=_label(title_frame,30,GOLD)
	detail=_label(body,23,LIGHT)
	quote_line=_label(body,23,GOLD)
	status=_label(body,20,MUTED)
	refresh_button=_button(body)
	refresh_button.pressed.connect(func():refresh_requested.emit())
	var actions:=HBoxContainer.new()
	actions.add_theme_constant_override("separation",8)
	body.add_child(actions)
	deliver_button=_button(actions)
	deliver_button.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	deliver_button.pressed.connect(func():deliver_requested.emit())
	close_button=_button(actions)
	close_button.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	close_button.pressed.connect(hide)
	resized.connect(_layout)
	_layout()
	hide()

func _layout()->void:
	if is_instance_valid(card) and size.x>0:card.custom_minimum_size=Vector2(minf(650,size.x-48),0)

func _skin(fill:Color,padding:int)->StyleBoxFlat:
	var s:=StyleBoxFlat.new()
	s.bg_color=fill
	s.border_color=GOLD
	s.set_border_width_all(2)
	s.set_corner_radius_all(12)
	s.content_margin_top=padding
	s.content_margin_bottom=padding
	s.content_margin_left=padding
	s.content_margin_right=padding
	return s

func _label(parent:Control,fs:int,color:Color)->Label:
	var l:=Label.new()
	l.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	l.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	l.add_theme_font_override("font",FONT)
	l.add_theme_font_size_override("font_size",fs)
	l.add_theme_color_override("font_color",color)
	parent.add_child(l)
	return l

func _button(parent:Control)->Button:
	var b:=Button.new()
	b.custom_minimum_size=Vector2(0,58)
	b.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	b.add_theme_font_override("font",FONT)
	b.add_theme_font_size_override("font_size",22)
	b.add_theme_color_override("font_color",LIGHT)
	ROYAL_WINDOW.apply_button_skin(b,7)
	parent.add_child(b)
	return b

func _t(ar:String,en:String)->String:
	return ar if lang=="ar" else en

func present(data:Dictionary,language:String,busy:bool,pending:Dictionary,selected_index:int)->void:
	lang=language
	layout_direction=Control.LAYOUT_DIRECTION_RTL if lang=="ar" else Control.LAYOUT_DIRECTION_LTR
	var valid:=CONTRACT.valid(data)
	title.text=_t("طلب أحد سكان القرية","Village resident request")
	refresh_button.text=_t("تحديث الطلب","Refresh request")
	close_button.text=_t("إغلاق","Close")
	refresh_button.disabled=busy
	deliver_button.disabled=true
	deliver_button.text=_t("تسليم المؤونة","Deliver supplies")
	status.text=_error
	if not valid:
		detail.text=_t("لا يتوفر طلب مؤكد من الخادم الآن.","No confirmed request is currently available from the server.")
		quote_line.text=""
		return
	var q:Dictionary=data.residentRequest
	var name:Array=GOODS[q.resource]
	title.text=_t("طلب منزل الساكن رقم %d","Resident home %d request")%(int(q.residentIndex)+1)
	detail.text=str(name[2 if lang=="ar" else 3])+"\n"+_t("يمكنك مساعدته من فائضك؛ يتغير الطلب يوميًا بتوقيت الخادم (UTC)، ولا عقوبة إذا تركته.","You may help from your surplus. The request changes daily at server UTC; skipping carries no penalty.")
	var label:String=str(name[0 if lang=="ar" else 1])
	var stock:int=int(data.resources.get(q.resource,0))
	quote_line.text=_t("التسليم: %d %s • رصيدك: %d\nالمقابل: +%d سمعة الوادي","Deliver: %d %s • Your stock: %d\nReward: +%d valley reputation")%[int(q.quantity),label,stock,int(q.reputation)]
	var exact_retry:bool=pending.get("action","")==CONTRACT.ACTION and pending.get("contractId")==q.contractId
	deliver_button.text=_t("تم التسليم","Delivered") if q.completed else (_t("إعادة تأكيد التسليم","Retry delivery") if exact_retry else _t("تسليم %d %s","Deliver %d %s")%[int(q.quantity),label])
	deliver_button.disabled=busy or not CONTRACT.allowed(data,selected_index) or (not pending.is_empty() and not exact_retry)
	if busy:status.text=_t("جاري تأكيد الخادم…","Waiting for server confirmation…")
	elif q.completed:status.text=_t("حُفظ التسليم وازدادت السمعة في حسابك.","The delivery and reputation are recorded in your account.")
	elif selected_index!=int(q.residentIndex):status.text=_t("تغير الطلب؛ زُر المنزل المذكور من القرية.","The request changed; visit the indicated home in the village.")
	elif stock<int(q.quantity):status.text=_t("تحتاج إلى كمية أكبر من هذا المورد.","You need more of this resource.")
	elif not bool(q.available):status.text=_t("الطلب غير متاح الآن.","The request is currently unavailable.")
	elif not pending.is_empty() and _error.is_empty():status.text=_t("أكد العملية السابقة أولًا.","Confirm the previous action first.")

func set_error(message:String)->void:
	_error=message
	if is_instance_valid(status):status.text=message

func clear()->void:
	_error=""
	hide()
