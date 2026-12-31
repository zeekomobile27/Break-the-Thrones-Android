extends Control
## Authenticated free readiness progression. This roster does not manufacture
## a combat unit, weapon, resource reward, equipped skin or traveling character.
## The on-screen timer is illustrative; only a verified server receipt advances.
const FONT=preload("res://assets/ui/LOTV-UI.ttf")
const GOLD=Color("#efcc82")
const LIGHT=Color("#fff0d2")
const DURATIONS={1:1200000,2:5400000}
const ACTIONS=["recruit","start_training","finish_training"]
var session:Node
var language:="ar"
var snapshot:Dictionary={}
var pending:Dictionary={}
var generation:=0
var requesting:=false
var status:=""
var heading:Label
var body:VBoxContainer
var close_button:Button
var time_label:Label
var finish_button:Button
var timer:Timer
var receipt_tick:=0

func _ready()->void:
	name="HeroReadinessPanel"
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter=Control.MOUSE_FILTER_STOP
	var dim:=ColorRect.new()
	dim.color=Color(.045,.025,.012,.58)
	dim.mouse_filter=Control.MOUSE_FILTER_STOP
	add_child(dim)
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var panel:=PanelContainer.new()
	panel.add_theme_stylebox_override("panel",_skin(Color(.12,.064,.03,.98),14,18))
	add_child(panel)
	panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	panel.anchor_top=.19
	panel.anchor_bottom=.92
	panel.offset_left=18
	panel.offset_right=-18
	var column:=VBoxContainer.new()
	column.add_theme_constant_override("separation",10)
	panel.add_child(column)
	var top:=HBoxContainer.new()
	column.add_child(top)
	heading=_label("",28,GOLD)
	heading.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	top.add_child(heading)
	close_button=_button("",close)
	close_button.size_flags_horizontal=Control.SIZE_SHRINK_END
	close_button.custom_minimum_size.x=100
	top.add_child(close_button)
	var scroll:=ScrollContainer.new()
	scroll.size_flags_vertical=Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED
	column.add_child(scroll)
	body=VBoxContainer.new()
	body.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	body.add_theme_constant_override("separation",11)
	scroll.add_child(body)
	timer=Timer.new()
	timer.wait_time=1.0
	add_child(timer)
	timer.timeout.connect(_update_countdown)
	hide()

func _t(ar:String,en:String)->String:return ar if language=="ar" else en

func _skin(fill:Color,radius:int,pad:int)->StyleBoxFlat:
	var s:=StyleBoxFlat.new()
	s.bg_color=fill
	s.border_color=GOLD
	s.set_border_width_all(1)
	s.set_corner_radius_all(radius)
	s.content_margin_left=pad
	s.content_margin_right=pad
	s.content_margin_top=pad
	s.content_margin_bottom=pad
	return s

func _label(value:String,fs:int,color:Color=LIGHT)->Label:
	var l:=Label.new()
	l.text=value
	l.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	l.horizontal_alignment=HORIZONTAL_ALIGNMENT_RIGHT if language=="ar" else HORIZONTAL_ALIGNMENT_LEFT
	l.add_theme_font_override("font",FONT)
	l.add_theme_font_size_override("font_size",fs)
	l.add_theme_color_override("font_color",color)
	return l

func _button(value:String,cb:Callable)->Button:
	var b:=Button.new()
	b.text=value
	b.custom_minimum_size=Vector2(0,52)
	b.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	b.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	b.add_theme_font_override("font",FONT)
	b.add_theme_font_size_override("font_size",20)
	b.add_theme_color_override("font_color",LIGHT)
	b.add_theme_stylebox_override("normal",_skin(Color("#59351a"),8,7))
	b.add_theme_stylebox_override("hover",_skin(Color("#805025"),8,7))
	b.add_theme_stylebox_override("pressed",_skin(Color("#2d1b10"),8,7))
	b.add_theme_stylebox_override("disabled",_skin(Color("#332d27"),8,7))
	b.pressed.connect(cb)
	return b

func _put(value:String,fs:=21,color:=LIGHT)->Label:
	var l:=_label(value,fs,color)
	body.add_child(l)
	return l

func _btn(value:String,cb:Callable)->Button:
	var b:=_button(value,cb)
	body.add_child(b)
	return b

static func _integer(value:Variant,lo:int,hi:int)->bool:
	return (value is int or value is float) and is_finite(float(value)) and floorf(float(value))==float(value) and float(value)>=lo and float(value)<=hi

static func valid_snapshot(data:Variant)->bool:
	if not data is Dictionary or not _integer(data.get("schemaVersion"),1,1) or data.get("hero")!="road-companion" or not _integer(data.get("maxLevel"),3,3) or not _integer(data.get("lockedCompanions"),2,2):return false
	if not _integer(data.get("level"),0,3) or not _integer(data.get("revision"),0,5) or not _integer(data.get("homeTier"),0,1000) or not _integer(data.get("minimumHome"),2,2) or not _integer(data.get("serverTimeMs"),1,9007199254740991):return false
	if not data.get("chapterComplete") is bool or not data.get("recruitAvailable") is bool:return false
	var level:=int(data.level)
	if data.recruitAvailable!=(level==0 and data.chapterComplete and int(data.homeTier)>=2):return false
	if not data.has("training"):return false
	var tr:Variant=data.training
	if tr==null:
		if int(data.revision)!=(0 if level==0 else 1+(level-1)*2):return false
		return _integer(data.get("trainingDurationMs"),DURATIONS.get(level,0),DURATIONS.get(level,0))
	if not tr is Dictionary or level<1 or level>=3 or int(data.revision)!=level*2:return false
	if not _integer(tr.get("targetLevel"),level+1,level+1) or not _integer(tr.get("startedAtMs"),1,int(data.serverTimeMs)):return false
	if not _integer(tr.get("readyAtMs"),int(tr.startedAtMs)+DURATIONS[level],int(tr.startedAtMs)+DURATIONS[level]):return false
	var remaining:=maxi(0,int(tr.readyAtMs)-int(data.serverTimeMs))
	return _integer(tr.get("remainingMs"),remaining,remaining) and tr.get("ready") is bool and tr.ready==(remaining==0) and _integer(data.get("trainingDurationMs"),0,0)

static func matching_receipt(data:Dictionary,req:Dictionary)->bool:
	var r:Variant=data.get("receipt")
	if not r is Dictionary or r.get("requestId")!=req.get("requestId") or r.get("action")!=req.get("action") or not r.get("replayed") is bool:return false
	return int(data.revision)>int(req.expectedRevision) and (r.replayed or int(data.revision)==int(req.expectedRevision)+1)

func open_for(auth_session:Node,lang:String)->void:
	if session!=auth_session:clear_session()
	session=auth_session
	language="ar" if lang=="ar" else "en"
	layout_direction=Control.LAYOUT_DIRECTION_RTL if language=="ar" else Control.LAYOUT_DIRECTION_LTR
	heading.horizontal_alignment=HORIZONTAL_ALIGNMENT_RIGHT if language=="ar" else HORIZONTAL_ALIGNMENT_LEFT
	heading.text=_t("الأبطال • تأهيل الرفيق","Heroes • Companion readiness")
	close_button.text=_t("إغلاق","Close")
	show()
	if requesting:_render()
	else:_request({"action":"open"})

func close()->void:
	if is_instance_valid(timer):timer.stop()
	hide()

func clear_session()->void:
	close()
	generation+=1
	session=null
	requesting=false
	status=""
	snapshot={}
	pending={}
	receipt_tick=0

func _request(req:Dictionary)->void:
	if requesting or not is_instance_valid(session):return
	requesting=true
	status=""
	if req.action!="open":pending=req.duplicate()
	var epoch:=generation
	_render()
	var reply:Variant=await session.hero_request(req)
	if epoch!=generation:return
	requesting=false
	if not reply is Dictionary or not reply.get("ok",false):
		var reason:=str(reply.get("error","HERO_UNAVAILABLE")) if reply is Dictionary else "HERO_UNAVAILABLE"
		if reason in ["HERO_STATE_CHANGED","HERO_REQUIREMENTS_NOT_MET","HERO_TRAINING_NOT_READY","HERO_TRAINING_UNAVAILABLE","HERO_ALREADY_RECRUITED","HERO_REQUEST_REUSED"]:
			pending={}
			status=_t("تغيّرت حالة الرفيق. حدّث البيانات قبل المتابعة.","Companion state changed. Refresh before continuing.")
		else:status=_t("تعذّر الاتصال. أعد المحاولة؛ لم نغير حالتك محليًا.","Connection unavailable. Retry; your local state has not advanced.")
		_render()
		return
	var received:Variant=reply.get("hero")
	if not valid_snapshot(received) or (req.action!="open" and not matching_receipt(received,req)):
		status=_t("لم يُؤكِّد السيرفر التقدم. حدّث الحالة.","The server did not confirm progress. Refresh the state.")
		_render()
		return
	snapshot=received.duplicate(true)
	pending={}
	receipt_tick=Time.get_ticks_msec()
	_render()

func _refresh()->void:_request({"action":"open"})
func _retry()->void:_request(pending.duplicate() if not pending.is_empty() else {"action":"open"})

func _action(action:String)->void:
	if requesting or snapshot.is_empty() or not pending.is_empty() or not action in ACTIONS:return
	if action=="recruit" and not snapshot.recruitAvailable:return
	if action=="start_training" and int(snapshot.trainingDurationMs)<=0:return
	if action=="finish_training" and snapshot.training==null:return
	_request({"action":action,"hero":"road-companion","expectedRevision":int(snapshot.revision),"requestId":Crypto.new().generate_random_bytes(16).hex_encode()})

func _estimate_remaining()->int:
	if snapshot.is_empty() or snapshot.training==null:return 0
	return maxi(0,int(snapshot.training.remainingMs)-maxi(0,Time.get_ticks_msec()-receipt_tick))

func _update_countdown()->void:
	if not visible or not is_instance_valid(time_label) or not is_instance_valid(finish_button):
		timer.stop()
		return
	var secs:=ceili(float(_estimate_remaining())/1000)
	var display:="%02d:%02d:%02d"%[secs/3600,(secs%3600)/60,secs%60]
	time_label.text=_t("الوقت التقريبي المتبقي: ","Estimated remaining time: ")+display
	finish_button.disabled=secs>0 or requesting
	if secs==0:timer.stop()

func _render()->void:
	if not is_instance_valid(body):return
	timer.stop()
	time_label=null
	finish_button=null
	for c in body.get_children():
		body.remove_child(c)
		c.queue_free()
	close_button.disabled=requesting
	if requesting:
		_put(_t("جاري استرجاع حالة الرفيق…","Retrieving companion state…"),21,GOLD)
		return
	if not status.is_empty():
		_put(status)
		_btn(_t("إعادة المحاولة","Retry"),_retry)
		_btn(_t("تحديث الحالة","Refresh"),_refresh)
		return
	if snapshot.is_empty():
		_put(_t("حالة الرفيق غير متاحة حاليًا.","The companion is currently unavailable."))
		_btn(_t("تحديث","Refresh"),_refresh)
		return
	_put(_t("رفيق الدرب","Road companion"),29,GOLD)
	_put(_t("أول رفيق أساسي • تأهيل خيّال بلا قتال أو شراء","First basic companion • Rider readiness, no combat or purchase"),20)
	var level:=int(snapshot.level)
	if level==0:
		_put(_t("شروط الانضمام: إنهاء الفصل الأول، وبلوغ القلعة المستوى %d.","Recruitment requires completing Chapter One and reaching castle level %d.")%int(snapshot.minimumHome))
		_put(_t("الفصل الأول: %s","Chapter One: %s")%(_t("مكتمل","Complete") if snapshot.chapterComplete else _t("غير مكتمل","Incomplete")))
		_put(_t("مستوى القلعة: %d","Castle level: %d")%int(snapshot.homeTier))
		var b:=_btn(_t("استقبال الرفيق مجانًا","Welcome companion for free"),_action.bind("recruit"))
		b.disabled=not snapshot.recruitAvailable
	else:
		_put(_t("درجة التأهيل %d من %d","Readiness %d of %d")%[level,int(snapshot.maxLevel)],24,GOLD)
		_put(_t("التأهيل يجهّز الرفيق لمهام القوافل المستقبلية. لا يفتح قتالًا أو مسيرًا قبل اكتمال تلك الأنظمة.","Readiness prepares the companion for future caravan missions. It does not unlock combat or travel before those systems are implemented."))
		if snapshot.training!=null:
			time_label=_put("",22,GOLD)
			finish_button=_btn(_t("تأكيد اكتمال التأهيل","Confirm readiness"),_action.bind("finish_training"))
			_update_countdown()
			if _estimate_remaining()>0:timer.start()
		elif level<int(snapshot.maxLevel):
			var minutes:=int(snapshot.trainingDurationMs)/60000
			_put(_t("التأهيل التالي يستغرق %d دقيقة دون إنفاق موارد أو أموال.","Next readiness step takes %d minutes and costs no resources or money.")%minutes)
			_btn(_t("بدء التأهيل المجاني","Start free readiness"),_action.bind("start_training"))
		else:
			_put(_t("اكتمل التأهيل الأساسي. ستتاح مهام الرفيق عند صدورها.","Basic readiness is complete. Companion missions will become available when released."),23,GOLD)
	_btn(_t("تحديث الحالة","Refresh"),_refresh)
	_put(_t("الرفيق الثاني • مقفل حتى مهمته","Second companion • Locked until their mission"),21,GOLD)
	_put(_t("الرفيق الثالث • مقفل حتى مهمته","Third companion • Locked until their mission"),21,GOLD)
