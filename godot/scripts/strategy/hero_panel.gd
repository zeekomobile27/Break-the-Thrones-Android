extends Control
## Authenticated free readiness progression. This roster does not manufacture
## a combat unit, weapon, resource reward, equipped skin or traveling character.
## The on-screen timer is illustrative; only a verified server receipt advances.
const ROYAL=preload("res://scripts/strategy/royal_window.gd")
const PREVIEW=preload("res://scripts/strategy/hero_model_preview.gd")
const STAGE_ART=preload("res://assets/ui/royal/hero-stage.svg")
const EMBLEM=preload("res://assets/castle/icons/heroes.png")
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
var roster:HBoxContainer
var collection:Label
var stage:VBoxContainer
var help_button:Button
var slot:=0
var preview:Control
var preview_label:Label
var detail:=""


func _ready()->void:
	name="HeroReadinessPanel"
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter=Control.MOUSE_FILTER_STOP
	ROYAL.background(self)
	var panel:=MarginContainer.new()
	for margin in ["left","right","top","bottom"]:panel.add_theme_constant_override("margin_"+margin,16)
	add_child(panel)
	panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var column:=VBoxContainer.new()
	column.add_theme_constant_override("separation",14)
	panel.add_child(column)
	var top:=ROYAL.title_bar(column)
	top.layout_direction=Control.LAYOUT_DIRECTION_LTR
	close_button=ROYAL.button("",close,20)
	close_button.size_flags_horizontal=Control.SIZE_SHRINK_BEGIN
	close_button.custom_minimum_size.x=92
	top.add_child(close_button)
	heading=ROYAL.label("",30,GOLD)
	heading.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	top.add_child(heading)
	help_button=ROYAL.button("",_show_detail.bind("help"),20)
	help_button.size_flags_horizontal=Control.SIZE_SHRINK_END
	help_button.custom_minimum_size.x=108
	top.add_child(help_button)
	collection=ROYAL.label("",21,ROYAL.MUTED)
	column.add_child(collection)
	roster=HBoxContainer.new()
	roster.add_theme_constant_override("separation",8)
	column.add_child(roster)
	var scroll:=ScrollContainer.new()
	scroll.size_flags_vertical=Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED
	column.add_child(scroll)
	var content:=VBoxContainer.new()
	content.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	content.size_flags_vertical=Control.SIZE_EXPAND_FILL
	content.add_theme_constant_override("separation",14)
	scroll.add_child(content)
	stage=ROYAL.card(content)
	stage.get_parent().size_flags_vertical=Control.SIZE_EXPAND_FILL
	body=ROYAL.card(content)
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
	l.layout_direction=Control.LAYOUT_DIRECTION_LTR
	l.horizontal_alignment=HORIZONTAL_ALIGNMENT_RIGHT if language=="ar" else HORIZONTAL_ALIGNMENT_LEFT
	l.add_theme_font_override("font",FONT)
	l.add_theme_font_size_override("font_size",fs)
	l.add_theme_color_override("font_color",color)
	return l

func _button(value:String,cb:Callable)->Button:
	return ROYAL.button(value,cb)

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
	heading.text=_t("الأبطال","Heroes")
	help_button.text=_t("مساعدة","Help")
	slot=0
	detail=""
	close_button.text=_t("إغلاق","Close")
	show()
	if requesting:_render()
	else:_request({"action":"open"})

func close()->void:
	_release_preview()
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
	slot=0
	detail=""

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

func _empty_node(host:Node)->void:
	for c in host.get_children():
		host.remove_child(c)
		c.queue_free()

func _choose_slot(i:int)->void:
	slot=clampi(i,0,2)
	detail=""
	_render()

func _show_detail(key:String)->void:
	detail="" if detail==key else key
	_render()

func _render_roster()->void:
	_empty_node(roster)
	var names:=[_t("رفيق الدرب","Road companion"),_t("الرفيق الثاني","Second companion"),_t("الرفيق الثالث","Third companion")]
	var owned:=not snapshot.is_empty() and int(snapshot.level)>0
	collection.text=_t("الرفاق المنضمون: %d من 3","Companions recruited: %d / 3")%int(owned)
	for i in 3:
		var b:=ROYAL.button(names[i]+("\n"+_t("مقفل","Locked") if i>0 else ""),_choose_slot.bind(i),18)
		b.icon=EMBLEM
		b.expand_icon=true
		b.icon_alignment=HORIZONTAL_ALIGNMENT_CENTER
		b.vertical_icon_alignment=VERTICAL_ALIGNMENT_TOP
		b.custom_minimum_size=Vector2(0,108)
		if i==slot:b.add_theme_stylebox_override("normal",ROYAL.frame(Color("#76502a"),7,GOLD))
		roster.add_child(b)

func _release_preview()->void:
	if is_instance_valid(preview):
		preview.release()
		if is_instance_valid(preview.get_parent()):preview.get_parent().remove_child(preview)
		preview.queue_free()
	preview=null
	preview_label=null

func _on_preview_ready()->void:
	if is_instance_valid(preview_label):preview_label.text=_t("عرض الرفيق ثلاثي الأبعاد","3D companion preview")

func _render_stage()->void:
	# Receipt changes can redraw text without allocating another renderer.
	# Detach/reparent the same preview; release it when a different slot is selected.
	if is_instance_valid(preview) and is_instance_valid(preview.get_parent()):preview.get_parent().remove_child(preview)
	if slot!=0 or not visible:_release_preview()
	_empty_node(stage)
	var title:=_t("رفيق الدرب","Road companion") if slot==0 else (_t("الرفيق الثاني","Second companion") if slot==1 else _t("الرفيق الثالث","Third companion"))
	stage.add_child(ROYAL.label(title,28,GOLD))
	var stage_holder:=Control.new()
	stage_holder.custom_minimum_size.y=398
	stage_holder.size_flags_vertical=Control.SIZE_EXPAND_FILL
	stage.add_child(stage_holder)
	var scenery:=TextureRect.new()
	scenery.texture=STAGE_ART
	scenery.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
	scenery.mouse_filter=Control.MOUSE_FILTER_IGNORE
	stage_holder.add_child(scenery)
	scenery.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var row:=HBoxContainer.new()
	row.add_theme_constant_override("separation",8)
	stage_holder.add_child(row)
	row.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var left:=VBoxContainer.new()
	left.custom_minimum_size.x=103
	left.alignment=BoxContainer.ALIGNMENT_CENTER
	row.add_child(left)
	left.add_child(ROYAL.button(_t("التأهيل","Readiness"),_show_detail.bind("readiness"),17))
	left.add_child(ROYAL.button(_t("المهارات","Skills"),_show_detail.bind("skills"),17))
	var center:=VBoxContainer.new()
	center.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	center.alignment=BoxContainer.ALIGNMENT_CENTER
	row.add_child(center)
	if slot==0 and visible and ResourceLoader.exists(PREVIEW.MODEL):
		if not is_instance_valid(preview):
			preview=PREVIEW.new()
			preview.ready_model.connect(_on_preview_ready)
		center.add_child(preview)
		preview_label=ROYAL.label(_t("عرض الرفيق ثلاثي الأبعاد","3D companion preview") if preview.ready_for_display else _t("شارة الرفيق","Companion emblem"),19,ROYAL.MUTED)
		center.add_child(preview_label)
		preview.open_model(language)
	else:
		var emblem:=ROYAL.icon(EMBLEM,264)
		if slot>0:emblem.modulate=Color(.36,.36,.36,1)
		center.add_child(emblem)
		center.add_child(ROYAL.label(_t("شارة الرفيق","Companion emblem") if slot==0 else _t("مقفل","Locked"),19,ROYAL.MUTED))
	var right:=VBoxContainer.new()
	right.custom_minimum_size.x=103
	right.alignment=BoxContainer.ALIGNMENT_CENTER
	row.add_child(right)
	right.add_child(ROYAL.button(_t("القصة","Story"),_show_detail.bind("story"),17))
	right.add_child(ROYAL.button(_t("التجهيز","Gear"),_show_detail.bind("gear"),17))
	var nav:=HBoxContainer.new()
	stage.add_child(nav)
	var prev:=ROYAL.button(_t("السابق","Previous"),_choose_slot.bind(slot-1),18)
	prev.disabled=slot==0
	nav.add_child(prev)
	var indicator:=ROYAL.label("%d / 3"%(slot+1),23,GOLD)
	indicator.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	nav.add_child(indicator)
	var next:=ROYAL.button(_t("التالي","Next"),_choose_slot.bind(slot+1),18)
	next.disabled=slot==2
	nav.add_child(next)
	if detail!="":
		var msg:=""
		match detail:
			"help":msg=_t("تتقدم عبر المهام والتأهيل المجاني. يؤكد السيرفر كل خطوة.","Progress through missions and free readiness. Every step is confirmed by the server.")
			"readiness":msg=_t("الدرجة المؤكدة: %d / 3","Confirmed readiness: %d / 3")%int(snapshot.get("level",0)) if slot==0 and not snapshot.is_empty() else _t("التأهيل غير متاح لهذا الرفيق.","Readiness is unavailable for this companion.")
			"story":msg=_t("تفتح الشخصية من القصة والمهام الخاصة بها.","This companion unlocks through their own story and missions.")
			"skills","gear":msg=_t("ستتاح بعد اكتمال النظام الخاص بالرفاق.","Available when the companion system is complete.")
		stage.add_child(ROYAL.label(msg,20))
		stage.add_child(ROYAL.button(_t("إغلاق التفاصيل","Close details"),_show_detail.bind(detail),18))

func _render()->void:
	if not is_instance_valid(body):return
	timer.stop()
	time_label=null
	finish_button=null
	_empty_node(body)
	_render_roster()
	_render_stage()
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
	if slot!=0:
		_put(_t("مقفل حتى مهمته الخاصة","Locked until their own mission"),25,GOLD)
		_put(_t("لا يمكن شراؤه أو فتحه الآن.","Cannot be purchased or unlocked yet."))
		return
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
		var progress:=ProgressBar.new()
		progress.max_value=3
		progress.value=level
		progress.show_percentage=false
		progress.custom_minimum_size.y=18
		progress.add_theme_stylebox_override("background",ROYAL.frame(Color("#141018"),0))
		progress.add_theme_stylebox_override("fill",ROYAL.frame(Color("#ae8037"),0,GOLD))
		body.add_child(progress)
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
