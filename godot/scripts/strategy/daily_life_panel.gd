extends Control
## Bilingual daily-life panel. No timer, countdown, streak or local progress.
signal claim_requested(key:String)
signal refresh_requested
signal weekly_requested
signal resident_requested
const DAILY=preload("res://scripts/strategy/daily_life_contract.gd")
const RESIDENT=preload("res://scripts/strategy/resident_request_contract.gd")
const ROYAL_WINDOW=preload("res://scripts/strategy/royal_window.gd")
const FONT=preload("res://assets/ui/LOTV-UI.ttf")
const GOLD=ROYAL_WINDOW.GOLD
const LIGHT=ROYAL_WINDOW.LIGHT
const MUTED=ROYAL_WINDOW.MUTED
const TEXT={
 "grain":["مؤونة الدار","Household provisions","اجمع القمح من مزرعتك","Collect wheat from your own farm"],
 "materials":["عمارة الوادي","Build the valley","اجمع الخشب أو الحجر أو الرخام من مواقعك","Collect wood, stone or marble from your worksites"],
 "surplus":["تجارة أهل الوادي","Valley merchants","بع حزمة فائضة لتجار القرية","Sell a surplus bundle to village merchants"]
}
var lang:="ar"
var card:PanelContainer
var title:Label
var status:Label
var body:VBoxContainer
var close_button:Button
var weekly_button:Button
var refresh_button:Button
var resident_frame:PanelContainer
var resident_label:Label
var resident_button:Button
var claim_buttons:Dictionary={}
var lines:Dictionary={}
var bars:Dictionary={}
var rep:Label
var intro:Label
var _error:=""
var permanent_button:Button
var active_daily_button:Button
var mission_tabs:HBoxContainer
var mission_scroll:ScrollContainer
var row_icons:Array[Control]=[]

func _ready()->void:
	name="DailyLifePanel"
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter=Control.MOUSE_FILTER_STOP
	var shade:=ColorRect.new()
	shade.color=Color(.035,.02,.01,.86)
	shade.mouse_filter=Control.MOUSE_FILTER_IGNORE
	add_child(shade)
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	# Recovered BTT quest screen: centered 90% x 85%, title/subtitle,
	# category rail, horizontal icon/progress/claim rows, centered footer.
	card=PanelContainer.new()
	card.name="RoyalMissionsWindow"
	card.add_theme_stylebox_override("panel",ROYAL_WINDOW.panel_style(15))
	add_child(card)
	card.anchor_left=.05
	card.anchor_right=.95
	card.anchor_top=.075
	card.anchor_bottom=.925
	var column:=VBoxContainer.new()
	column.add_theme_constant_override("separation",10)
	card.add_child(column)
	var title_frame:=PanelContainer.new()
	title_frame.add_theme_stylebox_override("panel",ROYAL_WINDOW.heading_style(10))
	column.add_child(title_frame)
	title=_label(title_frame,28,GOLD)
	rep=_label(column,23,GOLD)
	intro=_label(column,19,MUTED)
	mission_tabs=HBoxContainer.new()
	mission_tabs.name="MissionCategoryRail"
	mission_tabs.add_theme_constant_override("separation",5)
	column.add_child(mission_tabs)
	permanent_button=_button(mission_tabs)
	permanent_button.disabled=true
	permanent_button.tooltip_text="Permanent goals are not released in Kingdom Banners: Castle War"
	weekly_button=_button(mission_tabs)
	weekly_button.pressed.connect(func():weekly_requested.emit())
	active_daily_button=_button(mission_tabs)
	ROYAL_WINDOW.select_button(active_daily_button,true)
	active_daily_button.disabled=false
	var scroll:=ScrollContainer.new()
	mission_scroll=scroll
	scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED
	ROYAL_WINDOW.apply_scroll_skin(scroll)
	scroll.add_theme_stylebox_override("panel",ROYAL_WINDOW.content_surface(6))
	scroll.size_flags_vertical=Control.SIZE_EXPAND_FILL
	column.add_child(scroll)
	body=VBoxContainer.new()
	body.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	body.add_theme_constant_override("separation",10)
	scroll.add_child(body)
	var icons:Dictionary={"grain":preload("res://assets/castle/icons/wheat.png"),"materials":preload("res://assets/castle/icons/stone.png"),"surplus":preload("res://assets/castle/icons/market.png")}
	for key in DAILY.TASKS:
		var frame:=PanelContainer.new()
		frame.name="Mission_"+key
		frame.add_theme_stylebox_override("panel",ROYAL_WINDOW.panel_style(9))
		body.add_child(frame)
		var row:=HBoxContainer.new()
		row.add_theme_constant_override("separation",8)
		frame.add_child(row)
		var picture:=ROYAL_WINDOW.icon(icons[key],78)
		picture.custom_minimum_size.x=78
		picture.size_flags_vertical=Control.SIZE_SHRINK_CENTER
		row.add_child(picture)
		row_icons.append(picture)
		var text_col:=VBoxContainer.new()
		text_col.size_flags_horizontal=Control.SIZE_EXPAND_FILL
		text_col.add_theme_constant_override("separation",4)
		row.add_child(text_col)
		var name_label:=_label(text_col,21,GOLD)
		var detail_label:=_label(text_col,17,LIGHT)
		var bar:=ProgressBar.new()
		bar.show_percentage=false
		bar.custom_minimum_size=Vector2(0,12)
		bar.add_theme_stylebox_override("background",ROYAL_WINDOW.frame(Color("#141018"),0))
		bar.add_theme_stylebox_override("fill",ROYAL_WINDOW.frame(Color("#ae8037"),0,GOLD))
		text_col.add_child(bar)
		var progress_label:=_label(text_col,17,LIGHT)
		var reward_label:=_label(text_col,17,GOLD)
		bars[key]=bar
		var b:=_button(row)
		b.custom_minimum_size=Vector2(134,74)
		b.size_flags_horizontal=Control.SIZE_SHRINK_END
		b.size_flags_vertical=Control.SIZE_SHRINK_CENTER
		b.add_theme_font_size_override("font_size",18)
		b.pressed.connect(_claim.bind(key))
		claim_buttons[key]=b
		lines[key]={"name":name_label,"detail":detail_label,"progress":progress_label,"reward":reward_label}
	resident_frame=PanelContainer.new()
	resident_frame.add_theme_stylebox_override("panel",ROYAL_WINDOW.panel_style(10))
	body.add_child(resident_frame)
	var request_body:=HBoxContainer.new()
	request_body.add_theme_constant_override("separation",8)
	resident_frame.add_child(request_body)
	var resident_icon:=ROYAL_WINDOW.icon(preload("res://assets/castle/icons/village.png"),78)
	resident_icon.custom_minimum_size.x=78
	resident_icon.size_flags_vertical=Control.SIZE_SHRINK_CENTER
	request_body.add_child(resident_icon)
	row_icons.append(resident_icon)
	resident_label=_label(request_body,18,LIGHT)
	resident_label.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	resident_button=_button(request_body)
	resident_button.custom_minimum_size=Vector2(134,74)
	resident_button.add_theme_font_size_override("font_size",18)
	resident_button.size_flags_horizontal=Control.SIZE_SHRINK_END
	resident_button.size_flags_vertical=Control.SIZE_SHRINK_CENTER
	resident_button.pressed.connect(func():resident_requested.emit())
	resident_frame.hide()
	status=_label(column,20,MUTED)
	refresh_button=_button(column)
	refresh_button.pressed.connect(func():refresh_requested.emit())
	close_button=_button(column)
	close_button.custom_minimum_size.x=276
	close_button.size_flags_horizontal=Control.SIZE_SHRINK_CENTER
	close_button.pressed.connect(hide)
	resized.connect(_layout_compact)
	_layout_compact()
	hide()

func _layout_compact()->void:
	if not is_instance_valid(card) or size.x<=0:return
	var u:=clampf(size.x/720.0,.75,1.0)
	for picture in row_icons:
		picture.custom_minimum_size=Vector2.ONE*roundf(78*u)
	for b in claim_buttons.values():
		b.custom_minimum_size=Vector2(roundf(134*u),maxf(62,74*u))
		b.add_theme_font_size_override("font_size",maxi(17,int(18*u)))
	resident_button.custom_minimum_size=Vector2(roundf(134*u),maxf(62,74*u))
	resident_button.add_theme_font_size_override("font_size",maxi(17,int(18*u)))
	close_button.custom_minimum_size.x=roundf(276*u)
	title.add_theme_font_size_override("font_size",maxi(23,int(28*u)))

func _claim(key:String)->void:
	claim_requested.emit(key)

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
	l.add_theme_color_override("font_color",color)
	l.add_theme_font_override("font",FONT)
	l.add_theme_font_size_override("font_size",fs)
	parent.add_child(l)
	return l

func _button(parent:Control)->Button:
	var b:=Button.new()
	b.custom_minimum_size=Vector2(0,52)
	b.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	b.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	b.add_theme_font_override("font",FONT)
	b.add_theme_font_size_override("font_size",22)
	b.add_theme_color_override("font_color",LIGHT)
	ROYAL_WINDOW.apply_button_skin(b,7)
	parent.add_child(b)
	return b

func _t(ar:String,en:String)->String:
	return ar if lang=="ar" else en

func present(data:Dictionary,language:String,busy:bool,pending:Dictionary)->void:
	lang=language
	layout_direction=Control.LAYOUT_DIRECTION_RTL if lang=="ar" else Control.LAYOUT_DIRECTION_LTR
	title.text=_t("مهام الوادي • أعمال اليوم","Valley missions • Today's work")
	intro.text=_t("أنشطة اختيارية من أعمالك العادية. تتجدد يوميًا بتوقيت الخادم (UTC)، وتبقى سمعتك دون عقوبة عند الغياب.","Optional activities from your regular play. They refresh daily at server UTC; your reputation remains, with no absence penalty.")
	refresh_button.text=_t("تحديث أعمال اليوم","Refresh today's work")
	permanent_button.text=_t("الدائمة • لاحقًا","Permanent • Later")
	permanent_button.tooltip_text=_t("الأهداف الدائمة ليست متاحة في هذه النسخة.","Permanent goals are not released in this version.")
	weekly_button.text=_t("الأسبوعية","Weekly")
	active_daily_button.text=_t("اليومية","Daily")
	close_button.text=_t("إغلاق","Close")
	weekly_button.disabled=busy
	refresh_button.disabled=busy
	var valid:=DAILY.valid(data)
	rep.text=_t("سمعة الوادي: %d","Valley reputation: %d")%int(data.dailyLife.reputation) if valid else _t("غير متاح حاليًا","Currently unavailable")
	var pending_daily:bool=pending.get("action","")==DAILY.ACTION
	for key in DAILY.TASKS:
		var caption:Array=TEXT[key]
		lines[key].name.text=str(caption[0 if lang=="ar" else 1])
		lines[key].detail.text=str(caption[2 if lang=="ar" else 3])
		var row:Dictionary=data.dailyLife.tasks[key] if valid else {}
		bars[key].max_value=int(row.get("goal",1))
		bars[key].set_value_no_signal(int(row.get("progress",0)))
		lines[key].progress.text=_t("التقدم %d من %d","Progress %d / %d")%[int(row.get("progress",0)),int(row.get("goal",0))]
		var reward:=int(row.get("rewardReputation",0))
		lines[key].reward.text=_t("المكافأة: +%d سمعة","Reward: +%d reputation")%reward
		var claimed:=bool(row.get("claimed",false))
		var exact_retry:bool=pending_daily and pending.get("task")==key
		claim_buttons[key].text=_t("تم الاستلام","Claimed") if claimed else (_t("إعادة تأكيد الاستلام","Retry claim") if exact_retry else _t("استلام +%d سمعة","Claim +%d reputation")%reward)
		claim_buttons[key].disabled=busy or not DAILY.allowed(data,key) or (not pending.is_empty() and not exact_retry)
	resident_frame.visible=RESIDENT.valid(data)
	if resident_frame.visible:
		var q:Dictionary=data.residentRequest
		var names:Dictionary={"wheat":["قمح","wheat"],"wood":["خشب","wood"],"stone":["حجر","stone"],"marble":["رخام","marble"]}
		var label:String=names[q.resource][0 if lang=="ar" else 1]
		resident_label.text=_t("طلب اختياري من منزل ساكن رقم %d\n%d %s مقابل +%d سمعة","Optional resident home %d request\n%d %s for +%d reputation")%[int(q.residentIndex)+1,int(q.quantity),label,int(q.reputation)]
		var daily_max:=0
		for task in DAILY.TASKS:daily_max+=int(data.dailyLife.tasks[task].rewardReputation)
		resident_label.text+="\n"+_t("سمعة الأعمال حتى %d يوميًا، والطلب الاختياري +%d (إجمالي %d).","Daily activities up to %d, optional request +%d (%d total).")%[daily_max,int(q.reputation),daily_max+int(q.reputation)]
		resident_button.text=_t("تم تسليم الطلب","Request delivered") if q.completed else _t("زيارة منزل الساكن","Visit resident home")
		var exact_retry:bool=pending.get("action","")==RESIDENT.ACTION and pending.get("contractId")==q.contractId
		resident_button.disabled=busy or bool(q.completed) or not bool(q.available) or (not pending.is_empty() and not exact_retry)
	status.text=_error
	if busy:status.text=_t("جاري تأكيد الخادم…","Waiting for server confirmation…")
	elif not valid or not bool(data.dailyLife.available):status.text=_t("تتاح الأعمال بعد بناء المنزل الأول أو تحديث السيرفر.","Tasks are available after the first home is built or the server is updated.")
	elif not pending.is_empty() and _error.is_empty():status.text=_t("أكد العملية السابقة أو حدّث أعمال اليوم.","Confirm the previous action or refresh today's work.")

func set_error(message:String)->void:
	_error=message
	if is_instance_valid(status):status.text=message

func clear()->void:
	_error=""
	hide()
