extends Control
## On-demand, authenticated weekly chapter overlay around the existing 3D scene.
## Nothing is stored locally or advanced until the server confirms the choice.
signal daily_requested
const SCRIPT=preload("res://scripts/strategy/story_text.gd")
const INTRO_STAGE=preload("res://scripts/strategy/weekly_intro_stage.gd")
const ROYAL_WINDOW=preload("res://scripts/strategy/royal_window.gd")
const FONT=preload("res://assets/ui/LOTV-UI.ttf")
const GOLD=ROYAL_WINDOW.GOLD
const LIGHT=ROYAL_WINDOW.LIGHT
const IDS=["return","first-home","market-request","council-petition"]
const LEVELS=[0,1,1,2]
const CHOICES=[["listen","ask"],["repair","welcome"],["hear-witnesses","inspect-ledger"],["joint-petition","peaceful-mediation"]]
const WEEK_MS=604800000
var session:Node
var lang:="ar"
var story:Dictionary={}
var pending:Dictionary={}
var requesting:=false
var generation:=0
var line_index:=0
var read_all:=false
var status:=""
var heading:Label
var body:VBoxContainer
var reader_actions:VBoxContainer
var reader_close_row:HBoxContainer
var story_header:HBoxContainer
var scroll:ScrollContainer
var close_button:Button
var daily_button:Button
var daily_available:=false
var panel:PanelContainer
var backdrop:ColorRect
var intro_stage:Node
var market_marker:PanelContainer
var market_marker_label:Label

func _ready()->void:
	name="WeeklyStoryPanel"
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter=Control.MOUSE_FILTER_STOP
	var dim:=ColorRect.new()
	backdrop=dim
	dim.color=Color(.045,.025,.012,.46)
	dim.mouse_filter=Control.MOUSE_FILTER_STOP
	add_child(dim)
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	market_marker=PanelContainer.new()
	market_marker.mouse_filter=Control.MOUSE_FILTER_IGNORE
	market_marker.add_theme_stylebox_override("panel",ROYAL_WINDOW.frame(Color("#34241a"),6))
	market_marker_label=ROYAL_WINDOW.label("",19,GOLD)
	market_marker_label.mouse_filter=Control.MOUSE_FILTER_IGNORE
	market_marker.add_child(market_marker_label)
	add_child(market_marker)
	market_marker.hide()
	panel=PanelContainer.new()
	panel.add_theme_stylebox_override("panel",ROYAL_WINDOW.panel_style(18))
	add_child(panel)
	panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	panel.anchor_top=.30
	panel.anchor_bottom=.98
	panel.offset_left=18
	panel.offset_right=-18
	panel.offset_bottom=-12
	var column:=VBoxContainer.new()
	column.add_theme_constant_override("separation",9)
	panel.add_child(column)
	var top:=ROYAL_WINDOW.title_bar(column)
	story_header=top
	heading=_label("",24,GOLD)
	heading.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	top.add_child(heading)
	close_button=_button("",close)
	close_button.custom_minimum_size.x=100
	close_button.size_flags_horizontal=Control.SIZE_SHRINK_END
	top.add_child(close_button)
	daily_button=_button("",_open_daily)
	column.add_child(daily_button)
	daily_button.hide()
	scroll=ScrollContainer.new()
	scroll.size_flags_vertical=Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED
	ROYAL_WINDOW.apply_scroll_skin(scroll)
	column.add_child(scroll)
	body=VBoxContainer.new()
	body.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	body.add_theme_constant_override("separation",12)
	scroll.add_child(body)
	reader_actions=VBoxContainer.new()
	reader_actions.name="StoryReaderPinnedActions"
	reader_actions.add_theme_constant_override("separation",4)
	column.add_child(reader_actions)
	reader_close_row=HBoxContainer.new()
	reader_close_row.name="StoryReaderFixedClose"
	reader_close_row.alignment=BoxContainer.ALIGNMENT_CENTER
	column.add_child(reader_close_row)
	visibility_changed.connect(_on_panel_visibility)
	hide()

func _style(fill:Color,radius:int,padding:int=7)->StyleBoxFlat:
	var style:=StyleBoxFlat.new()
	style.bg_color=fill
	style.border_color=GOLD
	style.set_border_width_all(1)
	style.set_corner_radius_all(radius)
	style.content_margin_left=padding
	style.content_margin_right=padding
	style.content_margin_top=padding
	style.content_margin_bottom=padding
	return style

func _t(ar:String,en:String)->String:
	return ar if lang=="ar" else en

func _label(value:String,font_size:int,color:Color=LIGHT)->Label:
	var node:=Label.new()
	node.text=value
	node.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	# Containers keep normal locale mirroring, but text alignment is explicit
	# rather than being mirrored a second time by Label geometry.
	node.layout_direction=Control.LAYOUT_DIRECTION_LTR
	node.text_direction=Control.TEXT_DIRECTION_RTL if lang=="ar" else Control.TEXT_DIRECTION_LTR
	node.horizontal_alignment=HORIZONTAL_ALIGNMENT_RIGHT if lang=="ar" else HORIZONTAL_ALIGNMENT_LEFT
	node.add_theme_font_override("font",FONT)
	node.add_theme_font_size_override("font_size",font_size)
	node.add_theme_color_override("font_color",color)
	return node

func _button(value:String,cb:Callable)->Button:
	var b:=Button.new()
	b.text=value
	b.custom_minimum_size=Vector2(0,52)
	b.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	b.add_theme_font_override("font",FONT)
	b.add_theme_font_size_override("font_size",20)
	b.add_theme_color_override("font_color",LIGHT)
	ROYAL_WINDOW.apply_button_skin(b,7)
	b.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	b.pressed.connect(cb)
	return b

func _put(value:String,fs:int=21,color:Color=LIGHT)->void:
	body.add_child(_label(value,fs,color))

func _add_btn(value:String,cb:Callable,disabled:=false,parent:Control=null)->Button:
	var b:=_button(value,cb)
	b.disabled=disabled
	var target:Control=parent if parent!=null else (body if _intro_active() else reader_actions)
	target.add_child(b)
	return b

func set_daily_available(available:bool)->void:
	daily_available=available
	if is_instance_valid(daily_button):daily_button.visible=available

func _open_daily()->void:
	if daily_available and not requesting:daily_requested.emit()

func open_for(auth_session:Node,language:String)->void:
	if session!=auth_session:
		clear_session()
	session=auth_session
	lang="ar" if language=="ar" else "en"
	layout_direction=Control.LAYOUT_DIRECTION_RTL if lang=="ar" else Control.LAYOUT_DIRECTION_LTR
	heading.layout_direction=Control.LAYOUT_DIRECTION_LTR
	heading.text_direction=Control.TEXT_DIRECTION_RTL if lang=="ar" else Control.TEXT_DIRECTION_LTR
	heading.horizontal_alignment=HORIZONTAL_ALIGNMENT_RIGHT if lang=="ar" else HORIZONTAL_ALIGNMENT_LEFT
	heading.text=SCRIPT.local(SCRIPT.CHAPTER,lang)
	close_button.text=_t("إغلاق","Close")
	daily_button.text=_t("أعمال اليوم • الحياة في الوادي","Today’s work • Valley life")
	daily_button.visible=daily_available
	show()
	if requesting:
		_render()
		return
	# Reopen refreshes authoritative progress, including another phone's choice.
	_request({"action":"open"})

func close()->void:
	_stop_intro(false)
	hide()

# Only the real private-courtyard panel receives this optional host.
# Outdoor/standalone story panels remain the normal bilingual reader.
func set_stage_host(host:Control)->void:
	if is_instance_valid(intro_stage):return
	intro_stage=INTRO_STAGE.new()
	add_child(intro_stage)
	intro_stage.setup(host)

func _intro_active()->bool:
	return is_instance_valid(intro_stage) and intro_stage.active

func _intro_available()->bool:
	return is_instance_valid(intro_stage) and not requesting and status.is_empty() and not story.is_empty() and not story.complete and story.beat.available and intro_stage.available(story.beat.id)

func _start_intro()->void:
	if not _intro_available():return
	if intro_stage.start(story.beat.id):
		line_index=0
		read_all=false
		intro_stage.present(line_index)
		_render()

func _stop_intro(refresh:bool=true)->void:
	if is_instance_valid(intro_stage):intro_stage.stop()
	if is_instance_valid(panel):panel.anchor_top=.30
	if is_instance_valid(backdrop):backdrop.color=Color(.045,.025,.012,.46)
	if is_instance_valid(market_marker):market_marker.hide()
	if refresh and is_visible_in_tree():_render()

func _on_panel_visibility()->void:
	if not is_visible_in_tree():_stop_intro(false)

func clear_session()->void:
	close()
	generation+=1
	requesting=false
	session=null
	story={}
	pending={}
	status=""
	line_index=0
	read_all=false

static func _integer(value:Variant,minimum:int,maximum:int)->bool:
	return (value is int or value is float) and is_finite(float(value)) and floorf(float(value))==float(value) and float(value)>=minimum and float(value)<=maximum

static func valid_snapshot(s:Variant)->bool:
	if not s is Dictionary or not _integer(s.get("schemaVersion"),1,1) or s.get("chapter")!="heirs-oath" or not _integer(s.get("week"),1,1):return false
	if not _integer(s.get("revision"),0,IDS.size()) or not _integer(s.get("homeTier"),0,1000):return false
	if not _integer(s.get("startedAtMs"),1,9007199254136191) or not _integer(s.get("serverTimeMs"),int(s.startedAtMs),9007199254740991) or not _integer(s.get("nextChapterEarliestMs"),int(s.startedAtMs)+WEEK_MS,int(s.startedAtMs)+WEEK_MS):return false
	var rev:=int(s.revision)
	if not s.get("complete") is bool or s.complete!=(rev==IDS.size()) or s.get("nextChapterPublished")!=false:return false
	if not s.get("choices") is Array or s.choices.size()!=rev:return false
	for i in rev:
		var row:Variant=s.choices[i]
		if not row is Dictionary or row.get("beat")!=IDS[i] or row.get("choice") not in CHOICES[i]:return false
	if rev==IDS.size():return s.has("beat") and s.beat==null
	var beat:Variant=s.get("beat")
	return beat is Dictionary and beat.get("id")==IDS[rev] and _integer(beat.get("minimumHome"),LEVELS[rev],LEVELS[rev]) and beat.get("available") is bool and beat.available==(int(s.homeTier)>=LEVELS[rev]) and beat.get("choices")==CHOICES[rev]

static func matches_choice(s:Dictionary,req:Dictionary)->bool:
	var r:Variant=s.get("receipt")
	if not r is Dictionary or not r.get("replayed") is bool or r.get("requestId")!=req.get("requestId") or r.get("beat")!=req.get("beat") or r.get("choice")!=req.get("choice"):return false
	var rev:=int(req.get("expectedRevision",-1))
	return rev>=0 and int(s.revision)>rev and (r.replayed or int(s.revision)==rev+1) and s.choices[rev].choice==req.choice

func _request(body_data:Dictionary)->void:
	if requesting or not is_instance_valid(session):return
	_stop_intro(false)
	requesting=true
	status=""
	if body_data.action=="choose":pending=body_data.duplicate()
	var request_generation:=generation
	_render()
	var response:Variant=await session.story_request(body_data)
	if request_generation!=generation:return
	requesting=false
	if not response is Dictionary or not response.get("ok",false):
		var reason:=str(response.get("error","STORY_UNAVAILABLE")) if response is Dictionary else "STORY_UNAVAILABLE"
		if reason in ["STORY_STATE_CHANGED","STORY_GOAL_REQUIRED","STORY_CHOICE_INVALID","STORY_REQUEST_REUSED","SESSION_CHANGED"]:
			pending={}
			status=_t("تغيّرت حالة الفصل. حدّثه لتظهر حالتك الحالية.","Chapter state changed. Refresh to see your current progress.")
		else:
			status=_t("تعذّر تحميل الفصل الآن. أعد المحاولة لاحقًا؛ لم يتغير اختيارك محليًا.","The chapter could not be loaded. Try again later; your choice has not been changed locally.")
		_render()
		return
	var incoming:Variant=response.get("story")
	if not valid_snapshot(incoming) or (body_data.action=="choose" and not matches_choice(incoming,body_data)):
		status=_t("لم يُؤكِّد السيرفر حالة الفصل. حدّثه قبل المتابعة.","The server did not confirm the chapter state. Refresh before continuing.")
		_render()
		return
	# The authoritative snapshot can reconcile a lost response without
	# claiming that a concurrent device made the same choice.
	var old_rev:=int(story.get("revision",-1))
	story=incoming.duplicate(true)
	if body_data.action=="choose" or int(story.revision)!=old_rev:
		line_index=0
		read_all=false
	pending={}
	_render()

func _retry()->void:
	_request(pending.duplicate() if not pending.is_empty() else {"action":"open"})

func _refresh()->void:
	_request({"action":"open"})

func _choose(choice:String)->void:
	if requesting or not pending.is_empty() or story.is_empty() or story.complete or not story.beat.available:return
	if not choice in story.beat.choices:return
	var req={"action":"choose","requestId":Crypto.new().generate_random_bytes(16).hex_encode(),"expectedRevision":int(story.revision),"beat":story.beat.id,"choice":choice}
	_request(req)

func _next_line()->void:
	line_index+=1
	_render()

func _read_full()->void:
	_stop_intro(false)
	read_all=true
	_render()

func _render()->void:
	if not is_instance_valid(body):return
	var staged:=_intro_active()
	var market_visible:bool=staged and is_instance_valid(intro_stage.market_stage) and intro_stage.market_stage.active
	market_marker.visible=market_visible
	if market_visible:
		market_marker_label.text=_t("ليان","Layan")
		market_marker.size=Vector2(116,38)
		market_marker.position=intro_stage.market_stage.projected-Vector2(58,72)
	# Archived information dialog: centered 90% x 80%, scrollable text and
	# fixed close. Cinematic presentation retains its original screen region.
	panel.anchor_left=0.0 if staged else .05
	panel.anchor_right=1.0 if staged else .95
	panel.anchor_top=.53 if staged else .10
	panel.anchor_bottom=.98 if staged else .90
	panel.offset_left=18 if staged else 0
	panel.offset_right=-18 if staged else 0
	panel.offset_bottom=-12 if staged else 0
	backdrop.color=Color(.045,.025,.012,.12 if staged else .46)
	reader_actions.visible=not staged
	reader_close_row.visible=not staged
	var closing_parent:=story_header if staged else reader_close_row
	if close_button.get_parent()!=closing_parent:
		close_button.reparent(closing_parent,false)
	close_button.custom_minimum_size.x=100 if staged else 280
	close_button.size_flags_horizontal=Control.SIZE_SHRINK_END if staged else Control.SIZE_SHRINK_CENTER
	daily_button.visible=daily_available and not staged
	for host in [body,reader_actions]:
		for c in host.get_children():
			host.remove_child(c)
			c.queue_free()
	close_button.disabled=requesting
	daily_button.disabled=requesting
	scroll.set_deferred("scroll_vertical",0)
	# Keep the top story title and close button accessible even while loading.
	if requesting:
		_put(_t("جاري استرجاع الفصل من السيرفر…","Retrieving chapter from the server…"),22,GOLD)
		return
	if not status.is_empty():
		_put(status,21)
		_add_btn(_t("إعادة المحاولة","Retry"),_retry)
		_add_btn(_t("تحديث حالة الفصل","Refresh chapter"),_refresh)
		return
	if story.is_empty():
		_put(_t("الفصل غير متاح حاليًا.","The chapter is currently unavailable."))
		_add_btn(_t("محاولة أخرى","Try again"),_refresh)
		return
	_put(SCRIPT.local(SCRIPT.WEEK,lang),19,GOLD)
	if not story.choices.is_empty():
		var last:Dictionary=story.choices.back()
		_put(SCRIPT.reaction(last.beat,last.choice,lang),20)
	if story.complete:
		_put(_t("انتهى الفصل الأول","Chapter One complete"),28,GOLD)
		_put(_t("اختياراتك المحفوظة في هذا الفصل","Your saved chapter decisions"),21,GOLD)
		for row in story.choices:
			_put(SCRIPT.local(SCRIPT.BEATS[row.beat].title,lang)+" • "+SCRIPT.choice_caption(row.beat,row.choice,lang),20)
		_put(_t("حُفظت جميع اختياراتك في حسابك. القضية لم تُحسم بعد، ويمكنك العودة إلى تطوير الدار دون فقدان تقدمك.","Your choices have been saved to your account. The case remains unresolved. You can return to developing your dwelling without losing your progress."))
		if int(story.serverTimeMs)<int(story.nextChapterEarliestMs):
			var days:=ceili(float(int(story.nextChapterEarliestMs)-int(story.serverTimeMs))/86400000.0)
			_put(_t("أقرب موعد للفصل التالي بعد %d يومًا، عند توفره.","The earliest next chapter is in %d day(s), once released.")%days,20,GOLD)
		else:
			_put(_t("لم يصدر الفصل التالي بعد.","The next chapter has not been released yet."),20,GOLD)
		return
	var beat:Dictionary=story.beat
	var data:Dictionary=SCRIPT.BEATS[beat.id]
	_put(SCRIPT.local(data.title,lang),27,GOLD)
	if not beat.available:
		_put(_t("قبل إكمال هذا المشهد، طوّر الدار إلى المستوى %d. مستواك الحالي %d؛ سيأتي تقدمك من أعمالك الحقيقية داخل اللعبة.","Before continuing this scene, develop your dwelling to level %d. Your current level is %d; progress comes from your real actions in the game.")%[int(beat.minimumHome),int(story.homeTier)])
		_add_btn(_t("العودة للتطوير","Return to the dwelling"),close)
		_add_btn(_t("تحديث التقدم","Refresh progress"),_refresh)
		return
	var lines:Array=SCRIPT.dialogue_for(beat.id,story.choices)
	var safe_index:=clampi(line_index,0,lines.size()-1)
	if staged:
		intro_stage.present(safe_index,str(lines[safe_index][1]))
		_add_btn(_t("العودة للقراءة العادية","Return to reading"),_stop_intro)
	elif _intro_available():
		var title:=_t("شاهد المشهد الافتتاحي ثلاثي الأبعاد","Watch the 3D opening scene") if beat.id=="return" else (_t("شاهد مشهد السوق ثلاثي الأبعاد","Watch the 3D market scene") if beat.id=="market-request" else _t("شاهد مشهد الدار ثلاثي الأبعاد","Watch the 3D dwelling scene"))
		_add_btn(title,_start_intro)
	if read_all:
		for row in lines:
			_put(str(row[0] if lang=="ar" else row[1]),19,GOLD)
			_put(str(row[2] if lang=="ar" else row[3]),22)
	else:
		var row:Array=lines[safe_index]
		_put(str(row[0] if lang=="ar" else row[1])+" • "+str(safe_index+1)+"/"+str(lines.size()),20,GOLD)
		var text_value:=str(row[2] if lang=="ar" else row[3])
		_put(text_value,23)
	if not read_all and safe_index<lines.size()-1:
		if staged:
			_add_btn(_t("متابعة الحوار","Continue dialogue"),_next_line)
			_add_btn(_t("قراءة الحوار كاملًا","Read full dialogue"),_read_full)
		else:
			var nav:=HBoxContainer.new()
			nav.name="StoryReaderNavigation"
			nav.add_theme_constant_override("separation",6)
			reader_actions.add_child(nav)
			_add_btn(_t("متابعة الحوار","Continue dialogue"),_next_line,false,nav)
			_add_btn(_t("قراءة الحوار كاملًا","Read full dialogue"),_read_full,false,nav)
	else:
		_put(_t("كيف تتصرف؟","What will you do?"),24,GOLD)
		if staged:
			for choice in beat.choices:_add_btn(SCRIPT.local(data.choices[choice],lang),_choose.bind(choice))
		else:
			# Archived choice dialog's paired fixed buttons; genuine chapter
			# decisions remain bound to the existing server-only handler.
			var choices:=HBoxContainer.new()
			choices.name="StoryReaderChoicePair"
			choices.add_theme_constant_override("separation",6)
			reader_actions.add_child(choices)
			for choice in beat.choices:_add_btn(SCRIPT.local(data.choices[choice],lang),_choose.bind(choice),false,choices)
