extends Control
## Authenticated free readiness progression. This roster does not manufacture
## a combat unit, weapon, resource reward, equipped skin or traveling character.
## The on-screen timer is illustrative; only a verified server receipt advances.
const ROYAL=preload("res://scripts/strategy/royal_window.gd")
const SH=preload("res://scripts/strategy/hero_showroom_skin.gd")
signal palace_trial_requested
signal trial_claimed_locally
const PREVIEW=preload("res://scripts/strategy/hero_living_portrait.gd")
const ASSETS=preload("res://scripts/strategy/overnight_assets.gd")
const STAGE_ART=preload("res://assets/ui/royal/hero-stage.svg")
const EMBLEM=preload("res://assets/castle/icons/heroes.png")
const ROSTER_PORTRAITS=[
	preload("res://assets/ui/showroom/roster-road-companion.png"),
	preload("res://assets/ui/showroom/roster-royal-warrior.png"),
	preload("res://assets/ui/showroom/roster-wolf-knight.png"),
	preload("res://assets/ui/showroom/roster-sun-knight.png")
]
const FONT=preload("res://assets/ui/LOTV-UI.ttf")
const GOLD=ROYAL.GOLD
const LIGHT=ROYAL.LIGHT
const DURATIONS={1:1200000,2:5400000}
const ACTIONS=["recruit","start_training","finish_training"]
const SHARD_ACTIONS=["claim_shard_reward","upgrade_with_shards"]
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
var request_action:=""
var rendered_roster:Array=[]
var rendered_stage:Array=[]
var roster:HBoxContainer
var roster_scroll:ScrollContainer
var hero_stage_holder:Control
var hero_footer:Control
var collection:Label
var stage:VBoxContainer
var help_button:Button
var slot:=0
var preview:Control
var trial_claimed:=false
var trial_unlock_button:Button
var trial_attack_button:Button
var covered_world_view:Viewport
var covered_world_was_disabled:=false
var detail:=""
# One exact-aspect static hall resource, no live SubViewport/actors after close.
var hall_mesh_cache:Dictionary={}


func _ready()->void:
	name="HeroReadinessPanel"
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter=Control.MOUSE_FILTER_STOP
	ROYAL.background(self)
	var panel:=MarginContainer.new()
	for margin in ["left","right","top","bottom"]:panel.add_theme_constant_override("margin_"+margin,10)
	add_child(panel)
	panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var column:=VBoxContainer.new()
	column.add_theme_constant_override("separation",6)
	panel.add_child(column)
	var top:=ROYAL.title_bar(column)
	top.get_parent().add_theme_stylebox_override("panel",SH.panel(8))
	top.layout_direction=Control.LAYOUT_DIRECTION_LTR
	close_button=SH.button("",close,23)
	close_button.size_flags_horizontal=Control.SIZE_SHRINK_BEGIN
	close_button.custom_minimum_size.x=108
	top.add_child(close_button)
	heading=ROYAL.label("",34,Color("#f5d7a3"))
	heading.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	top.add_child(heading)
	help_button=SH.button("",_show_detail.bind("help"),23)
	help_button.size_flags_horizontal=Control.SIZE_SHRINK_END
	help_button.custom_minimum_size.x=108
	top.add_child(help_button)
	# Archived BTT production reference: fixed LTR compact portrait rail,
	# count beneath the rail, flexible stage, pinned readiness footer.
	roster_scroll=ScrollContainer.new()
	roster_scroll.name="HeroRosterRail"
	roster_scroll.custom_minimum_size.y=117
	roster_scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_AUTO
	roster_scroll.vertical_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED
	roster_scroll.layout_direction=Control.LAYOUT_DIRECTION_LTR
	var roster_frame:=PanelContainer.new()
	roster_frame.name="HeroRosterFrame"
	roster_frame.add_theme_stylebox_override("panel",SH.panel(5))
	column.add_child(roster_frame)
	roster_frame.add_child(roster_scroll)
	roster=HBoxContainer.new()
	roster.layout_direction=Control.LAYOUT_DIRECTION_LTR
	roster.add_theme_constant_override("separation",7)
	roster_scroll.add_child(roster)
	
	stage=ROYAL.card(column)
	stage.name="HeroStage"
	stage.get_parent().size_flags_vertical=Control.SIZE_EXPAND_FILL
	stage.get_parent().add_theme_stylebox_override("panel",SH.panel(4))
	stage.add_theme_constant_override("separation",2)
	body=ROYAL.card(column)
	body.name="HeroReadinessFooter"
	hero_footer=body.get_parent() as Control
	hero_footer.add_theme_stylebox_override("panel",SH.panel(6))
	body.add_theme_constant_override("separation",4)
	timer=Timer.new()
	timer.wait_time=1.0
	add_child(timer)
	timer.timeout.connect(_update_countdown)
	hide()
	visibility_changed.connect(_sync_covered_world_render)

func _sync_covered_world_render()->void:
	# This full-screen opaque window covers the entire world. Suspend the
	# parent viewport's 3D draw, not its gameplay, camera or network processing.
	# The hero has its own isolated SubViewport and remains fully rendered.
	if is_visible_in_tree():
		if is_instance_valid(covered_world_view):return
		covered_world_view=get_viewport()
		if is_instance_valid(covered_world_view):
			covered_world_was_disabled=covered_world_view.disable_3d
			covered_world_view.disable_3d=true
	else:
		_restore_covered_world_render()

func _restore_covered_world_render()->void:
	if is_instance_valid(covered_world_view):covered_world_view.disable_3d=covered_world_was_disabled
	covered_world_view=null

func _exit_tree()->void:
	_restore_covered_world_render()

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
	return SH.button(value,cb)

func _put(value:String,fs:=21,color:=LIGHT)->Label:
	var l:=_label(value,fs,color)
	body.add_child(l)
	return l

func _btn(value:String,cb:Callable)->Button:
	var b:=_button(value,cb)
	body.add_child(b)
	return b

func _primary(value:String,cb:Callable,level:int)->Button:
	var row:=HBoxContainer.new()
	row.name="HeroReadinessAndGearFooter"
	row.layout_direction=Control.LAYOUT_DIRECTION_LTR
	row.add_theme_constant_override("separation",7)
	body.add_child(row)
	var badge:=Control.new()
	badge.custom_minimum_size=Vector2(70,62)
	row.add_child(badge)
	var outline:=TextureRect.new()
	outline.texture=SH.LEVEL
	outline.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
	outline.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	outline.mouse_filter=Control.MOUSE_FILTER_IGNORE
	badge.add_child(outline)
	outline.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var level_text:=ROYAL.label(str(level),26,GOLD)
	badge.add_child(level_text)
	level_text.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	level_text.vertical_alignment=VERTICAL_ALIGNMENT_CENTER
	level_text.mouse_filter=Control.MOUSE_FILTER_IGNORE
	level_text.tooltip_text=_t("درجة التأهيل المؤكدة","Confirmed readiness level")
	var level_caption:=ROYAL.label(_t("المستوى","Level"),16,GOLD)
	level_caption.custom_minimum_size.x=72
	level_caption.vertical_alignment=VERTICAL_ALIGNMENT_CENTER
	row.add_child(level_caption)
	var primary:=SH.button(value,cb,17)
	primary.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	primary.custom_minimum_size.y=62
	row.add_child(primary)
	var gear:=SH.button(_t("التجهيز","Gear"),_show_detail.bind("gear"),20)
	gear.custom_minimum_size=Vector2(112,62)
	gear.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	row.add_child(gear)
	return primary

static func _integer(value:Variant,lo:int,hi:int)->bool:
	return (value is int or value is float) and is_finite(float(value)) and floorf(float(value))==float(value) and float(value)>=lo and float(value)<=hi

static func _valid_shards(wallet:Variant,level:int)->bool:
	if not wallet is Dictionary or not _integer(wallet.get("balance"),0,320000) or not _integer(wallet.get("revision"),0,32):return false
	if not _integer(wallet.get("upgradeCount"),0,maxi(0,level-1)) or int(wallet.upgradeCount)>int(wallet.revision):return false
	if not _integer(wallet.get("upgradeCost"),0,10000) or not wallet.get("availableRewards") is Array or wallet.availableRewards.size()>32:return false
	if level in [0,3] and int(wallet.upgradeCost)!=0:return false
	var seen:Dictionary={}
	for reward in wallet.availableRewards:
		if not reward is Dictionary or not reward.get("key") is String or reward.key.is_empty() or reward.key.length()>40 or seen.has(reward.key) or not _integer(reward.get("amount"),1,10000):return false
		seen[reward.key]=true
	return true

static func valid_snapshot(data:Variant)->bool:
	if not data is Dictionary or not _integer(data.get("schemaVersion"),1,1) or data.get("hero")!="road-companion" or not _integer(data.get("maxLevel"),3,3) or not _integer(data.get("lockedCompanions"),2,2):return false
	if not _integer(data.get("level"),0,3) or not _integer(data.get("revision"),0,5) or not _integer(data.get("homeTier"),0,1000) or not _integer(data.get("minimumHome"),2,2) or not _integer(data.get("serverTimeMs"),1,9007199254740991):return false
	if not data.get("chapterComplete") is bool or not data.get("recruitAvailable") is bool:return false
	var level:=int(data.level)
	var upgrades:=0
	if data.has("shards"):
		if not _valid_shards(data.shards,level):return false
		upgrades=int(data.shards.upgradeCount)
	if data.recruitAvailable!=(level==0 and data.chapterComplete and int(data.homeTier)>=2):return false
	if not data.has("training"):return false
	var tr:Variant=data.training
	if tr==null:
		if int(data.revision)!=(0 if level==0 else 1+(level-1)*2-upgrades):return false
		return _integer(data.get("trainingDurationMs"),DURATIONS.get(level,0),DURATIONS.get(level,0))
	if not tr is Dictionary or level<1 or level>=3 or int(data.revision)!=level*2-upgrades:return false
	if not _integer(tr.get("targetLevel"),level+1,level+1) or not _integer(tr.get("startedAtMs"),1,int(data.serverTimeMs)):return false
	if not _integer(tr.get("readyAtMs"),int(tr.startedAtMs)+DURATIONS[level],int(tr.startedAtMs)+DURATIONS[level]):return false
	var remaining:=maxi(0,int(tr.readyAtMs)-int(data.serverTimeMs))
	return _integer(tr.get("remainingMs"),remaining,remaining) and tr.get("ready") is bool and tr.ready==(remaining==0) and _integer(data.get("trainingDurationMs"),0,0)

static func matching_receipt(data:Dictionary,req:Dictionary)->bool:
	var r:Variant=data.get("receipt")
	if not r is Dictionary or r.get("requestId")!=req.get("requestId") or r.get("action")!=req.get("action") or not r.get("replayed") is bool:return false
	if req.action in SHARD_ACTIONS:
		if not data.has("shards") or int(data.shards.revision)<=int(req.expectedShardRevision):return false
		if req.action=="upgrade_with_shards" and int(data.revision)<=int(req.expectedRevision):return false
		return r.replayed or int(data.shards.revision)==int(req.expectedShardRevision)+1
	return int(data.revision)>int(req.expectedRevision) and (r.replayed or int(data.revision)==int(req.expectedRevision)+1)

func open_for(auth_session:Node,lang:String)->void:
	if session!=auth_session:clear_session()
	session=auth_session
	language="ar" if lang=="ar" else "en"
	layout_direction=Control.LAYOUT_DIRECTION_RTL if language=="ar" else Control.LAYOUT_DIRECTION_LTR
	heading.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	heading.text=_t("الأبطال","Heroes")
	help_button.text=_t("مساعدة","Help")
	slot=0
	detail=""
	close_button.text=_t("إغلاق","Close")
	show()
	if not requesting and pending.is_empty():_request({"action":"open"})
	else:_render()

func close()->void:
	_release_preview()
	rendered_stage.clear()
	# The single ~6.4 MiB exact scene cache is useful for repeat opens,
	# but never retain it if Android cannot report 512 MiB of free memory.
	if OS.has_feature("android") and int(OS.get_memory_info().get("available",-1))<512*1024*1024:
		hall_mesh_cache.clear()
	if is_instance_valid(timer):timer.stop()
	hide()

func clear_session()->void:
	close()
	hall_mesh_cache.clear()
	trial_claimed=false
	generation+=1
	session=null
	requesting=false
	request_action=""
	status=""
	snapshot={}
	pending={}
	receipt_tick=0
	slot=0
	detail=""

func _request(req:Dictionary)->void:
	if requesting or not is_instance_valid(session):return
	requesting=true
	request_action=req.action
	status=""
	if req.action!="open":pending=req.duplicate()
	var epoch:=generation
	_render()
	var reply:Variant=await session.hero_request(req)
	if epoch!=generation:return
	requesting=false
	request_action=""
	if not reply is Dictionary or not reply.get("ok",false):
		var reason:=str(reply.get("error","HERO_UNAVAILABLE")) if reply is Dictionary else "HERO_UNAVAILABLE"
		if reason in ["HERO_STATE_CHANGED","HERO_REQUIREMENTS_NOT_MET","HERO_TRAINING_NOT_READY","HERO_TRAINING_UNAVAILABLE","HERO_ALREADY_RECRUITED","HERO_REQUEST_REUSED","HERO_SHARD_STATE_CHANGED","HERO_SHARD_REWARD_UNAVAILABLE","HERO_SHARD_UPGRADE_UNAVAILABLE"]:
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
	if not snapshot.is_empty() and int(received.revision)<int(snapshot.revision):
		status=_t("لم يُؤكِّد السيرفر التقدم. حدّث الحالة.","The server did not confirm progress. Refresh the state.")
		_render()
		return
	if req.action=="open" and not snapshot.is_empty() and int(received.revision)==int(snapshot.revision) and int(received.serverTimeMs)<int(snapshot.serverTimeMs):
		_render()
		return
	snapshot=received.duplicate(true)
	# An ambiguous response keeps the original ID until a receipt or a
	# newer authoritative revision resolves that attempt.
	if req.action!="open" or _pending_advanced(snapshot):
		pending={}
	receipt_tick=Time.get_ticks_msec()
	_render()

func _pending_advanced(data:Dictionary)->bool:
	if pending.is_empty():return false
	if pending.action in SHARD_ACTIONS:
		return data.has("shards") and int(data.shards.revision)>int(pending.expectedShardRevision)
	return int(data.revision)>int(pending.expectedRevision)

func _refresh()->void:_request({"action":"open"})
func _retry()->void:_request(pending.duplicate() if not pending.is_empty() else {"action":"open"})

func _action(action:String)->void:
	if slot!=0 or requesting or snapshot.is_empty() or not pending.is_empty() or not action in ACTIONS:return
	if action=="recruit" and not snapshot.recruitAvailable:return
	if action=="start_training" and int(snapshot.trainingDurationMs)<=0:return
	if action=="finish_training" and snapshot.training==null:return
	_request({"action":action,"hero":"road-companion","expectedRevision":int(snapshot.revision),"requestId":Crypto.new().generate_random_bytes(16).hex_encode()})

func _shard_action(action:String,reward:String="")->void:
	if slot!=0 or requesting or not pending.is_empty() or not snapshot.has("shards") or action not in SHARD_ACTIONS:return
	var wallet:Dictionary=snapshot.shards
	var req:={"action":action,"hero":"road-companion","expectedRevision":int(snapshot.revision),"expectedShardRevision":int(wallet.revision),"requestId":Crypto.new().generate_random_bytes(16).hex_encode()}
	if action=="claim_shard_reward":
		if not wallet.availableRewards.any(func(option):return option.key==reward):return
		req.reward=reward
	elif int(wallet.upgradeCost)==0 or int(wallet.balance)<int(wallet.upgradeCost):return
	_request(req)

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
	finish_button.disabled=secs>0 or requesting or not pending.is_empty()
	if secs==0:timer.stop()

func _empty_node(host:Node)->void:
	for c in host.get_children():
		host.remove_child(c)
		c.queue_free()

func _choose_slot(i:int)->void:
	slot=clampi(i,0,ASSETS.HERO_PATHS.size()-1)
	detail=""
	_render()

func _show_detail(key:String)->void:
	detail="" if detail==key else key
	_render()

func _render_roster()->void:
	var stamp:=[language,slot,trial_claimed,int(snapshot.get("level",0))]
	if stamp==rendered_roster:return
	rendered_roster=stamp
	_empty_node(roster)
	var names:Array=ASSETS.AR if language=="ar" else ASSETS.EN
	var owned:=not snapshot.is_empty() and int(snapshot.level)>0
	var practice_label:=_t("تجربة مجانية","Free practice")
	
	for i in ASSETS.HERO_PATHS.size():
		var card_state:=_t("معاينة فقط","Preview only") if i>0 else _t("غير منضم","Not recruited")
		if i==0 and owned:card_state=_t("درجة %d","Lv %d")%int(snapshot.level)
		elif trial_claimed:card_state=practice_label
		var b:=SH.button(names[i]+"\n"+card_state,_choose_slot.bind(i),18 if language=="ar" else 15)
		b.icon=ROSTER_PORTRAITS[i]
		b.expand_icon=true
		b.icon_alignment=HORIZONTAL_ALIGNMENT_CENTER
		b.vertical_icon_alignment=VERTICAL_ALIGNMENT_TOP
		b.custom_minimum_size=Vector2(136,116)
		b.size_flags_horizontal=Control.SIZE_SHRINK_BEGIN
		b.size_flags_vertical=Control.SIZE_SHRINK_BEGIN
		SH.apply(b,i==slot)
		roster.add_child(b)
	collection=ROYAL.label(_t("المملوك\n%d من 4","Owned\n%d / 4")%int(owned),17,ROYAL.MUTED)
	# Explicit bidi paragraph direction; English digits and slash must
	# never be reordered by the current Arabic system locale.
	collection.layout_direction=Control.LAYOUT_DIRECTION_RTL if language=="ar" else Control.LAYOUT_DIRECTION_LTR
	collection.text_direction=Control.TEXT_DIRECTION_RTL if language=="ar" else Control.TEXT_DIRECTION_LTR
	collection.custom_minimum_size.x=100
	collection.vertical_alignment=VERTICAL_ALIGNMENT_CENTER
	collection.tooltip_text=_t("عدد الرفاق المنضمين المؤكد","Confirmed recruited companion count")
	roster.add_child(collection)
	call_deferred("_ensure_selected_visible")

func _ensure_selected_visible()->void:
	if is_instance_valid(roster) and roster.get_child_count()>slot:roster_scroll.ensure_control_visible(roster.get_child(slot))

func _release_preview()->void:
	if is_instance_valid(preview):
		preview.release()
		if is_instance_valid(preview.get_parent()):preview.get_parent().remove_child(preview)
		preview.queue_free()
	preview=null

func claim_all_for_trial()->void:
	# Explicit local practice, no receipt, equipment, entitlement or network.
	if trial_claimed:return
	trial_claimed=true
	trial_claimed_locally.emit()
	_render()

func restore_local_trial_claim()->void:
	if trial_claimed:return
	trial_claimed=true
	if visible:_render()

func _request_palace_trial()->void:
	if trial_claimed and visible:
		palace_trial_requested.emit()

func _render_trial_actions()->void:
	var rail:=HBoxContainer.new()
	rail.name="HeroLocalPracticeActions"
	rail.layout_direction=Control.LAYOUT_DIRECTION_LTR
	rail.add_theme_constant_override("separation",6)
	body.add_child(rail)
	trial_unlock_button=SH.button(_t("الأربعة متاحون للتجربة","4 unlocked for practice") if trial_claimed else _t("فتح الأربعة للتجربة","Unlock 4 for practice"),claim_all_for_trial,17)
	trial_unlock_button.name="HeroUnlockLocalPractice"
	trial_unlock_button.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	trial_unlock_button.custom_minimum_size.y=52
	trial_unlock_button.disabled=trial_claimed
	rail.add_child(trial_unlock_button)
	trial_attack_button=SH.button(_t("سيطرة تجريبية على القصر","Palace capture trial"),_request_palace_trial,17)
	trial_attack_button.name="HeroPalaceLocalPractice"
	trial_attack_button.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	trial_attack_button.custom_minimum_size.y=52
	trial_attack_button.disabled=not trial_claimed
	rail.add_child(trial_attack_button)

func _side_button(text:String,key:String,texture:Texture2D)->Button:
	var b:=SH.button(text,_show_detail.bind(key),18)
	b.icon=texture
	b.expand_icon=true
	b.icon_alignment=HORIZONTAL_ALIGNMENT_CENTER
	b.vertical_icon_alignment=VERTICAL_ALIGNMENT_TOP
	b.custom_minimum_size=Vector2(90,104)
	b.size_flags_horizontal=Control.SIZE_SHRINK_CENTER
	return b

func _stage_state_text()->String:
	if trial_claimed:return _t("متاح للتجربة مجانًا","Unlocked for free practice")
	if slot>0:return _t("معاينة فقط","Preview only")
	return _t("درجة التأهيل %d / 3","Readiness %d / 3")%int(snapshot.get("level",0))

func _render_stage()->void:
	var stamp:=[visible,language,slot,detail]
	if slot==0 and detail=="help":
		stamp.append_array([snapshot.get("level"),snapshot.get("minimumHome")])
	if slot==0 and detail=="gear" and snapshot.has("shards"):
		stamp.append_array([snapshot.shards.revision,requesting,not pending.is_empty(),status])
	if stamp==rendered_stage:
		hero_stage_holder.get_node("HeroNameBanner").tooltip_text=_stage_state_text()
		return
	rendered_stage=stamp
	if is_instance_valid(preview) and is_instance_valid(preview.get_parent()):preview.get_parent().remove_child(preview)
	if not visible:_release_preview()
	_empty_node(stage)
	var name_text:=ASSETS.hero_name(slot,language)
	var stage_holder:=Control.new()
	hero_stage_holder=stage_holder
	stage_holder.name="HeroStageCanvas"
	stage_holder.custom_minimum_size.y=440
	stage_holder.size_flags_vertical=Control.SIZE_EXPAND_FILL
	stage_holder.clip_contents=true
	stage_holder.layout_direction=Control.LAYOUT_DIRECTION_LTR
	stage.add_child(stage_holder)
	var scenery:=TextureRect.new()
	scenery.texture=STAGE_ART
	scenery.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
	scenery.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_COVERED
	scenery.mouse_filter=Control.MOUSE_FILTER_IGNORE
	stage_holder.add_child(scenery)
	scenery.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	# True 2D owner-supplied portrait, animated in place; never load any
	# combat hero scene to present this roster. Reuse the frozen hall.
	var center:=Control.new()
	center.name="HeroCentralPreview"
	center.mouse_filter=Control.MOUSE_FILTER_IGNORE
	stage_holder.add_child(center)
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	if visible:
		if not is_instance_valid(preview):
			preview=PREVIEW.new()
			preview.hall_mesh_cache=hall_mesh_cache
			preview.configure_slot(slot,language)
		center.add_child(preview)
		preview.configure_slot(slot,language)
		preview.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		preview.set_motion_active(detail=="")
	var banner:=PanelContainer.new()
	banner.name="HeroNameBanner"
	banner.mouse_filter=Control.MOUSE_FILTER_IGNORE
	banner.add_theme_stylebox_override("panel",SH.panel(6))
	stage_holder.add_child(banner)
	banner.anchor_left=.21
	banner.anchor_right=.79
	banner.offset_top=-2
	var words:=VBoxContainer.new()
	words.add_theme_constant_override("separation",1)
	banner.add_child(words)
	words.add_child(ROYAL.label(name_text,25,GOLD))
	banner.tooltip_text=_stage_state_text()
	var surround:=Panel.new()
	surround.name="HeroOrnateStageBorder"
	surround.mouse_filter=Control.MOUSE_FILTER_IGNORE
	surround.add_theme_stylebox_override("panel",SH.stage_border())
	stage_holder.add_child(surround)
	surround.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var left:=VBoxContainer.new()
	left.name="HeroLeftActions"
	left.add_theme_constant_override("separation",13)
	stage_holder.add_child(left)
	left.set_anchors_and_offsets_preset(Control.PRESET_CENTER_LEFT)
	left.anchor_top=.33
	left.anchor_bottom=.33
	left.offset_left=7
	left.offset_top=0
	left.offset_right=97
	left.offset_bottom=225
	left.add_child(_side_button(_t("التأهيل","Train"),"readiness",preload("res://assets/castle/icons/missions.png")))
	left.add_child(_side_button(_t("المهارات","Skills"),"skills",preload("res://assets/castle/icons/profile.png")))
	var right:=VBoxContainer.new()
	right.name="HeroRightActions"
	right.add_theme_constant_override("separation",13)
	stage_holder.add_child(right)
	right.set_anchors_and_offsets_preset(Control.PRESET_CENTER_RIGHT)
	right.anchor_top=.33
	right.anchor_bottom=.33
	right.offset_left=-97
	right.offset_top=0
	right.offset_right=-7
	right.offset_bottom=225
	right.add_child(_side_button(_t("القصة","Story"),"story",preload("res://assets/castle/icons/events.png")))
	right.add_child(_side_button(_t("التجهيز","Gear"),"gear",preload("res://assets/castle/icons/bag.png")))
	var prev:=SH.button("",_choose_slot.bind(slot-1),32)
	prev.icon=SH.LEFT
	prev.expand_icon=true
	prev.icon_alignment=HORIZONTAL_ALIGNMENT_CENTER
	prev.name="HeroPrevious"
	prev.tooltip_text=_t("الرفيق السابق","Previous companion")
	prev.disabled=slot==0
	stage_holder.add_child(prev)
	prev.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT)
	prev.offset_left=13
	prev.offset_top=-70
	prev.offset_right=77
	prev.offset_bottom=-12
	var next:=SH.button("",_choose_slot.bind(slot+1),32)
	next.icon=SH.RIGHT
	next.expand_icon=true
	next.icon_alignment=HORIZONTAL_ALIGNMENT_CENTER
	next.name="HeroNext"
	next.tooltip_text=_t("الرفيق التالي","Next companion")
	next.disabled=slot==ASSETS.HERO_PATHS.size()-1
	stage_holder.add_child(next)
	next.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT)
	next.offset_left=-77
	next.offset_top=-70
	next.offset_right=-13
	next.offset_bottom=-12
	if detail!="":_render_detail_overlay(stage_holder)

func _render_detail_overlay(holder:Control)->void:
	var shade:=ColorRect.new()
	shade.color=Color(.02,.015,.012,.79)
	shade.mouse_filter=Control.MOUSE_FILTER_STOP
	holder.add_child(shade)
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var dialog:=PanelContainer.new()
	dialog.name="HeroDetailsOverlay"
	dialog.add_theme_stylebox_override("panel",SH.panel(15))
	holder.add_child(dialog)
	dialog.anchor_left=.08
	dialog.anchor_right=.92
	dialog.anchor_top=.14
	dialog.anchor_bottom=.86
	var column:=VBoxContainer.new()
	column.add_theme_constant_override("separation",7)
	dialog.add_child(column)
	var title_text:=""
	var msg:=""
	match detail:
		"help":
			title_text=_t("دليل الرفاق","Companion guide")
			msg=_t("تتقدم عبر المهام والتأهيل المجاني. يؤكد السيرفر كل خطوة. تجربة السيطرة على القصر محلية ومؤقتة دون تغيير بيانات الخادم أو إتلاف القصر.","Progress through missions and free readiness. Every step is server-confirmed. Palace capture practice is local and temporary, with no damage to the palace or server changes.") if slot==0 else _t("صورة متحركة ثابتة الاتجاه. فتح الأبطال للتجربة محليًا دون دفع أو امتلاك دائم.","Animated fixed-direction portrait. Local practice unlock only; no payment or permanent ownership.")
		"readiness":
			title_text=_t("التأهيل","Readiness")
			msg=_t("الدرجة المؤكدة: %d / 3","Confirmed readiness: %d / 3")%int(snapshot.get("level",0)) if slot==0 and not snapshot.is_empty() else _t("التأهيل غير متاح لهذا الرفيق.","Readiness is unavailable for this companion.")
			if slot==0 and not snapshot.is_empty():
				msg+="\n"+_t("الانضمام: إنهاء الفصل الأول، وبلوغ القلعة المستوى %d.","Recruitment: complete Chapter One and reach castle level %d.")%int(snapshot.minimumHome)
				msg+="\n"+_t("تأهيل لمهام القوافل المستقبلية؛ بلا قتال أو مسير. التأهيل مجاني، ويؤكد السيرفر كل درجة.","Future caravan readiness; no combat or travel. Readiness is free and every level is server-confirmed.")
		"story":
			title_text=_t("القصة","Story")
			msg=_t("تفتح الشخصية من القصة والمهام الخاصة بها.","This companion unlocks through their own story and missions.") if slot==0 else _t("هذه معاينة فقط. نظام الشظايا والامتلاك غير متاح بعد.","Preview only. Shards and ownership are not available yet.")
		"skills","gear":
			title_text=_t("المهارات","Skills") if detail=="skills" else _t("التجهيز","Gear")
			msg=_t("ستتاح بعد اكتمال النظام الخاص بالرفاق.","Available when the companion system is complete.")
	column.add_child(ROYAL.label(title_text,25,GOLD))
	var scroll:=ScrollContainer.new()
	scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED
	scroll.size_flags_vertical=Control.SIZE_EXPAND_FILL
	column.add_child(scroll)
	var label:=ROYAL.label(msg,21,LIGHT)
	label.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	if detail=="gear" and slot==0 and snapshot.has("shards"):
		var content:=VBoxContainer.new()
		content.size_flags_horizontal=Control.SIZE_EXPAND_FILL
		scroll.add_child(content)
		content.add_child(label)
		_render_shards(content)
	else:
		scroll.add_child(label)
	if detail=="help" and slot==0:
		column.add_child(SH.button(_t("تحديث الحالة","Refresh state"),_refresh,18))
	if detail=="help" and is_instance_valid(preview):
		column.add_child(ROYAL.label(_t("معاينة متحركة ثابتة، بلا تدوير. فتح التجربة لا يغير الملكية.","Animated fixed portrait, no rotation. Practice does not change ownership."),17,ROYAL.MUTED))
	column.add_child(SH.button(_t("إغلاق التفاصيل","Close details"),_show_detail.bind(detail),18))

func _render_shards(column:VBoxContainer)->void:
	var wallet:Dictionary=snapshot.shards
	column.add_child(ROYAL.label(_t("الشظايا المؤكدة: %d","Confirmed shards: %d")%int(wallet.balance),17,GOLD))
	var waiting:=requesting or not pending.is_empty()
	for reward in wallet.availableRewards:
		var claim:=SH.button(_t("تحصيل %d شظية","Claim %d shards")%int(reward.amount),_shard_action.bind("claim_shard_reward",reward.key),17)
		claim.disabled=waiting
		column.add_child(claim)
	if int(wallet.upgradeCost)>0:
		var upgrade:=SH.button(_t("ترقية • %d شظية","Upgrade • %d shards")%int(wallet.upgradeCost),_shard_action.bind("upgrade_with_shards"),17)
		upgrade.disabled=waiting or int(wallet.balance)<int(wallet.upgradeCost)
		column.add_child(upgrade)
	if not status.is_empty():
		column.add_child(ROYAL.label(status,16,LIGHT))
		column.add_child(SH.button(_t("إعادة المحاولة","Retry"),_retry,17))


func _render()->void:
	if not is_instance_valid(body):return
	timer.stop()
	time_label=null
	finish_button=null
	_empty_node(body)
	_render_roster()
	_render_stage()
	_render_trial_actions()
	close_button.disabled=false # A network read must never trap the player inside this modal.
	if slot!=0:
		_put(_t("متاح للتجربة مؤقتًا","Temporarily unlocked for practice") if trial_claimed else _t("معاينة البطل فقط","Hero preview only"),25,GOLD)
		_put(_t("الامتلاك الدائم والشظايا غير متاحين بعد.","Permanent ownership and shards are not available yet."))
		return
	if requesting and (request_action!="open" or snapshot.is_empty()):
		var message:=_t("جاري استرجاع حالة الرفيق…","Retrieving companion state…")
		match request_action:
			"recruit":message=_t("جاري تأكيد انضمام الرفيق…","Confirming recruitment…")
			"start_training":message=_t("جاري بدء التأهيل…","Starting readiness training…")
			"finish_training":message=_t("جاري تأكيد اكتمال التأهيل…","Confirming readiness…")
			"claim_shard_reward":message=_t("جاري تأكيد المكافأة…","Confirming reward…")
			"upgrade_with_shards":message=_t("جاري تأكيد ترقية البطل…","Confirming hero upgrade…")
		_put(message,21,GOLD)
		return
	if not status.is_empty():
		_put(status)
		_btn(_t("إعادة المحاولة","Retry"),_retry)
		_btn(_t("تحديث الحالة","Refresh"),_refresh)
		return
	if not pending.is_empty():
		_put(_t("بانتظار تأكيد المحاولة السابقة.","Waiting to confirm the previous attempt."),21,GOLD)
		_btn(_t("إعادة المحاولة","Retry"),_retry)
		return
	if snapshot.is_empty():
		_put(_t("حالة الرفيق غير متاحة حاليًا.","The companion is currently unavailable."))
		_btn(_t("تحديث","Refresh"),_refresh)
		return
	# Approved compact footer: one confirmed status rail (progress / refresh)
	# and one level / primary readiness / gear action row. Help retains the
	# complete explanation; the actual receipt and deadlines never change.
	var level:=int(snapshot.level)
	# Ordinary ready state mirrors the approved single footer row; retain
	# the full status/countdown when redemption is pending or blocked.
	if level>0 and snapshot.training==null:
		if level<int(snapshot.maxLevel):
			var minutes:=int(snapshot.trainingDurationMs)/60000
			var action:=_primary(_t("التأهيل\n%d دقيقة • مجانًا","Train\n%d min • Free")%minutes,_action.bind("start_training"),level)
			action.tooltip_text=_t("بدء التأهيل المجاني","Start free readiness")
			action.disabled=requesting
		else:
			var action:=_primary(_t("اكتمل التأهيل","Readiness complete"),func():pass,level)
			action.disabled=true
		return
	var rail:=HBoxContainer.new()
	rail.name="HeroCompactReadinessStatus"
	rail.add_theme_constant_override("separation",6)
	body.add_child(rail)
	var info:=VBoxContainer.new()
	info.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	info.add_theme_constant_override("separation",2)
	rail.add_child(info)
	var info_label:=ROYAL.label("",16,ROYAL.MUTED)
	info.add_child(info_label)
	var refresh:=SH.button(_t("تحديث الحالة","Refresh"),_refresh,17)
	refresh.custom_minimum_size=Vector2(112,52)
	refresh.size_flags_horizontal=Control.SIZE_SHRINK_END
	rail.add_child(refresh)
	if level==0:
		info_label.text=_t("الانضمام: الفصل الأول • القلعة مستوى %d","Recruit: Chapter One • Castle level %d")%int(snapshot.minimumHome)
		info.add_child(ROYAL.label(_t("الفصل: %s • القلعة: %d","Chapter: %s • Castle: %d")%[(_t("مكتمل","Complete") if snapshot.chapterComplete else _t("غير مكتمل","Incomplete")),int(snapshot.homeTier)],17))
		var b:=_primary(_t("استقبال الرفيق مجانًا","Welcome companion for free"),_action.bind("recruit"),level)
		b.disabled=not snapshot.recruitAvailable or requesting
	else:
		var progress:=ProgressBar.new()
		progress.max_value=3
		progress.value=level
		progress.show_percentage=false
		progress.custom_minimum_size.y=7
		progress.add_theme_stylebox_override("background",ROYAL.frame(Color("#141018"),0))
		progress.add_theme_stylebox_override("fill",ROYAL.frame(Color("#ae8037"),0,GOLD))
		info.add_child(progress)
		if snapshot.training!=null:
			time_label=info_label
			finish_button=_primary(_t("تأكيد اكتمال التأهيل","Confirm readiness"),_action.bind("finish_training"),level)
			_update_countdown()
			if _estimate_remaining()>0:timer.start()
		elif level<int(snapshot.maxLevel):
			var minutes:=int(snapshot.trainingDurationMs)/60000
			info_label.text=_t("التأهيل التالي: %d دقيقة • مجانًا","Next readiness: %d min • Free")%minutes
			_primary(_t("بدء التأهيل المجاني","Start free readiness"),_action.bind("start_training"),level)
		else:
			info_label.text=_t("اكتمل التأهيل الأساسي","Basic readiness complete")
			var completed:=_primary(_t("اكتمل التأهيل","Readiness complete"),func():pass,level)
			completed.disabled=true
