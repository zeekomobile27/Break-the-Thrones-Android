extends Node
## Explicit LOCAL theatrical rehearsal. No server ownership, damage, resource,
## reward, battle, or receipt mutation. All paths measured against imported art.
const MARCH=preload("res://scripts/strategy/practice_march.gd")
const ACTOR_PATH="res://scripts/strategy/hero_trial_actor.gd"
const ROUTES_PATH="res://art/world/palace_practice_routes.json"
const STAGE_PATH="res://art/world/palace_practice_staging.json"
const ROAD_PATH="res://art/world/palace_practice_road_mask.png"
const SPACING:=2.20
const RUN_SPEED:=2.40
const MARCH_BOOST:=1.25
const MARCH_BOOST_50:=1.50
const BOOST_ACCELERATION:=2.40
const CAPTURE_REVIEW_SECONDS:=1.6
const CAPTURE_DURATION:=6.0
const EXIT_CLEARANCE_Z:=MARCH.HOME_INTERIOR_Z
var host:Node3D
var active:=false
var phase:="idle"
var claimed:=false
var follow:=true
var seat:=-1
var tier:=-1
var actors:Array[Node3D]=[]
var actor_tracks:Array[Dictionary]=[]
var original_terrain:Array[Dictionary]=[]
var ground_profile:Array=[]
var sampler_enabled:Array[bool]=[false,false,false,false]
var gate_prepare_seconds:=0.0
var raw_data:Dictionary={}
var stage_data:Dictionary={}
var progress:=0.0
var total_distance:=0.0
var last_ui:=0.0
var current_speed:=RUN_SPEED
var blocked_seconds:=0.0
var capture_seconds:=0.0
var capture_review_seconds:=0.0
var return_delays:Array[float]=[]
var return_turn_seconds:=0.0
var return_gate_framed:=false
var boost_percent:=0
var boost_enabled:bool:
	get:return boost_percent!=0
var capture_banner:Node3D
var generation:=0
var reentering:=false
var ui_layer:CanvasLayer
var ui:PanelContainer
var headline:Label
var detail:Label
var follow_button:Button
var retry_button:Button
var boost_button:Button
var boost_50_button:Button
var cancel_button:Button
var return_button:Button
var bar:ProgressBar
var _loading_viewport:Viewport
var _loading_previous_disabled:=false
var _loading_cover:ColorRect

func setup(world:Node3D)->void:
	host=world
	set_process(false)

func _t(ar:String,en:String)->String:
	return ar if is_instance_valid(host) and host.language=="ar" else en

func _valid_session()->bool:
	return is_instance_valid(host) and host.world_ready and is_instance_valid(host.session) and host.session.verified and host.own_seat>=0 and host.own_seat<host.lots.size() and int(host.snapshot.get("ownSeat",-1))==host.own_seat and host.lots[host.own_seat].get("owned",false)==true

func begin()->void:
	if active:return
	if not claimed or not _valid_session() or host.request_busy:
		host._status_message(_t("افتح الأبطال للتجربة أولاً.","Unlock heroes for practice first."))
		return
	seat=host.own_seat
	tier=int(host.lots[seat].tier)
	if tier<1:
		host._status_message(_t("تحتاج قلعة مبنية قبل هذا التدريب.","A built castle is needed for practice."))
		return
	# The large temporary lion-base preview fills the interior departure
	# corridor. Do not clip heroes through that ornamental solid model.
	if host.local_lion_test_seat==seat:
		host._status_message(_t("أعد المظهر العادي للقلعة لتجربة عبور البوابة؛ مسار زينة الأسد قيد التجهيز.","Use the standard castle for gate practice; the lion route is not ready."))
		return
	var routes_value:Variant=JSON.parse_string(FileAccess.get_file_as_string(ROUTES_PATH))
	var stages_value:Variant=JSON.parse_string(FileAccess.get_file_as_string(STAGE_PATH))
	if not routes_value is Dictionary or not stages_value is Dictionary or not ResourceLoader.exists(ACTOR_PATH):
		host._status_message(_t("ملفات التدريب غير مكتملة.","Practice resources are unavailable."))
		return
	raw_data=routes_value
	stage_data=stages_value
	_prepare_ground_profiles()
	if raw_data.get("schema")!=1 or raw_data.get("routes",[]).size()!=100 or raw_data.get("runAllowed",[]).size()!=100 or stage_data.get("schema")!=1:
		host._status_message(_t("تعذر التحقق من مسار التدريب.","The practice route could not be verified."))
		return
	# A restart from the village must not unnecessarily load the estate.
	if host.private_view:
		if not is_instance_valid(host.private_court):return
		if is_instance_valid(host.private_court.hero_panel):host.private_court.hero_panel.close()
		host.private_court.reset_input()
	host._clear_outdoor_selection()
	generation+=1
	var token:=generation
	active=true
	phase="loading"
	follow=true
	boost_percent=0
	capture_seconds=0.0
	capture_review_seconds=0.0
	return_delays.clear()
	_make_ui()
	_begin_render_pause()
	_update_ui(true)
	var factory:Script=load(ACTOR_PATH)
	if factory==null:
		_abort(_t("تعذر تحميل حركة الأبطال.","Hero movement could not load."))
		return
	# The owner requested a scene cut, not a long indoor march. Build/show
	# the real exterior first; the actual run starts inside the courtyard
	# and crosses the physical arch. Never load it again on the return.
	if host.private_view:host._show_village()
	if host.private_view or not is_instance_valid(host.root_geometry):
		_abort(_t("تعذر فتح القرية.","The village could not open."))
		return
	for slot in 4:
		await get_tree().process_frame
		if not active or token!=generation:return
		if not _valid_session() or host.own_seat!=seat:
			cancel(false)
			return
		var actor:Node3D=factory.new()
		host.root_geometry.add_child(actor)
		actor.name="LocalPracticeHero_%d"%slot
		actor.hide()
		actors.append(actor)
		if not actor.configure(slot,true,false,true):
			_abort(_t("فشل تحميل أحد مجسمات الأبطال.","A hero model could not load."))
			return
		actor.set_motion("idle",0.0)
	_enter_village()
	_finish_render_pause()
	if active:set_process(true)

# During the brief asset/clip preparation draw only the real localized HUD,
# not the entire village and its shadow cascades underneath a loading card.
func _begin_render_pause()->void:
	if is_instance_valid(_loading_viewport):return
	_loading_viewport=get_viewport()
	_loading_previous_disabled=_loading_viewport.disable_3d
	_loading_cover=ColorRect.new()
	_loading_cover.color=Color("#21170f")
	_loading_cover.mouse_filter=Control.MOUSE_FILTER_IGNORE
	ui_layer.add_child(_loading_cover)
	ui_layer.move_child(_loading_cover,0)
	_loading_cover.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_loading_viewport.disable_3d=true

func _finish_render_pause()->void:
	if is_instance_valid(_loading_viewport):_loading_viewport.disable_3d=_loading_previous_disabled
	_loading_viewport=null
	if is_instance_valid(_loading_cover):_loading_cover.free()
	_loading_cover=null

func _make_ui()->void:
	if is_instance_valid(ui_layer):ui_layer.queue_free()
	ui_layer=CanvasLayer.new()
	ui_layer.name="LocalPalacePracticeCanvas"
	ui_layer.layer=31
	add_child(ui_layer)
	var holder:=Control.new()
	holder.mouse_filter=Control.MOUSE_FILTER_IGNORE
	ui_layer.add_child(holder)
	holder.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	ui=PanelContainer.new()
	ui.mouse_filter=Control.MOUSE_FILTER_STOP
	holder.add_child(ui)
	ui.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	ui.offset_left=12
	ui.offset_right=-12
	ui.offset_top=136
	ui.offset_bottom=270
	var skin:=StyleBoxFlat.new()
	skin.bg_color=Color("#261b13")
	skin.border_color=Color("#ca9e5a")
	skin.set_border_width_all(2)
	skin.set_corner_radius_all(8)
	skin.set_content_margin_all(7)
	ui.add_theme_stylebox_override("panel",skin)
	var box:=VBoxContainer.new()
	box.add_theme_constant_override("separation",4)
	ui.add_child(box)
	headline=Label.new()
	headline.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	headline.add_theme_font_size_override("font_size",19)
	headline.add_theme_color_override("font_color",Color("#f5db9b"))
	box.add_child(headline)
	detail=Label.new()
	detail.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	detail.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	detail.add_theme_font_size_override("font_size",16)
	box.add_child(detail)
	bar=ProgressBar.new()
	bar.show_percentage=false
	bar.custom_minimum_size=Vector2(0,9)
	bar.max_value=100
	box.add_child(bar)
	var row:=HBoxContainer.new()
	box.add_child(row)
	follow_button=_button(row,"",_toggle_follow)
	boost_button=_button(row,"",func():_select_boost(25))
	boost_50_button=_button(row,"",func():_select_boost(50))
	boost_button.tooltip_text=_t("تسريع المسيرة 25% • اضغط مرة أخرى للإلغاء","March speed +25% • tap again to cancel")
	boost_50_button.tooltip_text=_t("تسريع المسيرة 50% • اضغط مرة أخرى للإلغاء","March speed +50% • tap again to cancel")
	boost_button.accessibility_name=boost_button.tooltip_text
	boost_50_button.accessibility_name=boost_50_button.tooltip_text
	retry_button=_button(row,_t("إعادة","Restart"),_restart_requested)
	cancel_button=_button(row,_t("إلغاء","Cancel"),_cancel_requested)
	return_button=_button(row,_t("العودة","Return"),_return_requested)
	return_button.hide()

func _button(row:HBoxContainer,label:String,cb:Callable)->Button:
	var b:=Button.new()
	b.text=label
	b.custom_minimum_size=Vector2(0,46)
	b.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	b.pressed.connect(cb)
	row.add_child(b)
	return b

func _toggle_follow()->void:
	follow=not follow
	_update_ui(true)
func _select_boost(percent:int)->void:
	if not active or phase not in ["gate_prepare","march","formation","returning"] or percent not in [25,50]:return
	boost_percent=0 if boost_percent==percent else percent
	_update_ui(true)

func _restart_requested()->void:
	call_deferred("_restart")
func _restart()->void:
	cancel(false)
	if _valid_session():begin()
func _cancel_requested()->void:
	call_deferred("cancel",false)
func _return_requested()->void:
	if phase=="captured":call_deferred("_begin_return")

func _update_ui(force:=false)->void:
	if not is_instance_valid(headline):return
	if not force and last_ui<.20:return
	last_ui=0
	headline.text=_t("تدريب السيطرة على القصر • محلي ومجاني","Palace capture practice • Local and free")
	match phase:
		"gate_prepare":detail.text=_t("عبور البوابة الحقيقية…","Passing the real gate…")
		"loading":detail.text=_t("تحميل الأبطال الأربعة…","Preparing four heroes…")
		"march","formation","returning":
			var remain:=maxf(0.0,total_distance-progress)
			var narrow:=minf(remain,25.0)
			if phase=="returning":narrow=minf(remain,maxf(0.0,25.0-progress)+1.0)
			var estimate:=MARCH.estimate(remain,RUN_SPEED,boost_percent,current_speed,BOOST_ACCELERATION,narrow)
			var heading:=_t("العودة إلى القلعة","Returning home") if phase=="returning" else (_t("الاصطفاف أمام القصر","Forming the palace line") if phase=="formation" else _t("الطريق إلى بوابة القصر","Road to palace gate"))
			detail.text=heading+"  %.0fm  •  ≈ %s  •  %.1f m/s"%[remain,MARCH.eta(estimate),current_speed]
			if blocked_seconds>0.0:detail.text+=_t(" • الممر مشغول"," • Path occupied")
		"capturing":detail.text=_t("تأمين مدخل القصر • دون إتلاف المبنى","Securing the palace entrance • Building intact")
		"captured":detail.text=_t("تمت السيطرة التجريبية • القصر سليم • عودة تلقائية","Practice capture complete • Palace intact • Returning automatically")
		_:detail.text=""
	follow_button.text=_t("متابعة ✓","Follow ✓") if follow else _t("متابعة ✗","Follow ✗")
	boost_button.text=_t("+25% ✓","+25% ✓") if boost_percent==25 else _t("+25%","+25%")
	boost_50_button.text=_t("+50% ✓","+50% ✓") if boost_percent==50 else _t("+50%","+50%")
	boost_button.disabled=phase not in ["gate_prepare","march","formation","returning"]
	boost_button.visible=phase not in ["capturing","captured"]
	boost_50_button.disabled=boost_button.disabled
	boost_50_button.visible=boost_button.visible
	retry_button.disabled=phase=="loading"
	bar.value=0 if phase=="loading" else (100.0 if phase=="captured" else (90.0+10.0*capture_seconds/CAPTURE_DURATION if phase=="capturing" else clampf(progress/maxf(total_distance,.01)*(100.0 if phase=="returning" else 90.0),0,100)))
	return_button.visible=phase=="captured"
	cancel_button.visible=phase not in ["capturing","captured"]

func _build_track(raw:Array,modes:Array,densify:bool)->Dictionary:
	if raw.size()<2:return {}
	var pts:=PackedVector3Array()
	var states:Array[String]=[]
	for i in raw.size():
		var q:Variant=raw[i]
		if not q is Array or (q.size()!=2 and q.size()!=3):return {}
		var p:Vector3
		if q.size()==3:p=Vector3(float(q[0]),float(q[1]),float(q[2]))
		else:p=Vector3(float(q[0]),_road_height(float(q[0]),float(q[1])),float(q[1]))
		if not p.is_finite():return {}
		if pts.is_empty():
			pts.append(p)
			continue
		var prev:=pts[-1]
		var horizontal:=Vector2(p.x-prev.x,p.z-prev.z).length()
		if horizontal<.00001:continue
		var count:=maxi(1,ceili(horizontal/.35)) if densify else 1
		var run_allowed:=i-1<modes.size() and bool(modes[i-1])
		for k in range(1,count+1):
			var at:=prev.lerp(p,float(k)/float(count))
			if densify:at.y=_road_height(at.x,at.z)
			pts.append(at)
			# The narrow segments and corners retain a measured safety speed,
			# but now use the same running gait, never the old walk cycle.
			var corner:=horizontal*float(k)/count<.75 or horizontal*(1.0-float(k-1)/count)<.75
			states.append("run" if run_allowed and not corner else "controlled_run")
	var distance:=PackedFloat32Array([0.0])
	for i in range(1,pts.size()):
		distance.append(distance[-1]+Vector2(pts[i].x-pts[i-1].x,pts[i].z-pts[i-1].z).length())
	return {"pts":pts,"states":states,"dist":distance,"length":distance[-1]}

func _road_height(x:float,z:float)->float:
	if x>=-14.85 and x<=14.85 and z>=-35.0 and z<=25.0:return .032
	if x>=-9.7 and x<=9.7 and z>=26.0 and z<=51.5:return .019
	return -.035

func _concat(a:Dictionary,b:Dictionary)->Dictionary:
	var x:PackedVector3Array=a.pts.duplicate()
	var states:Array[String]=[]
	for s in a.states:states.append(s)
	var add:PackedVector3Array=b.pts
	for j in add.size():
		if x[-1].distance_to(add[j])<.025:continue
		x.append(add[j])
		states.append(str(b.states[maxi(0,j-1)]))
	var d:=PackedFloat32Array([0.0])
	for i in range(1,x.size()):
		d.append(d[-1]+Vector2(x[i].x-x[i-1].x,x[i].z-x[i-1].z).length())
	return {"pts":x,"states":states,"dist":d,"length":d[-1]}

func _sample_point(track:Dictionary,amount:float)->Vector3:
	var pts:PackedVector3Array=track.pts
	var dist:PackedFloat32Array=track.dist
	var s:=clampf(amount,0.0,float(track.length))
	var lo:=0
	var hi:=dist.size()-1
	while hi-lo>1:
		var m:int=(lo+hi)/2
		if dist[m]<=s:lo=m
		else:hi=m
	return pts[lo].lerp(pts[hi],clampf((s-dist[lo])/maxf(.00001,dist[hi]-dist[lo]),0.0,1.0))

func _sample(track:Dictionary,amount:float)->Dictionary:
	var pts:PackedVector3Array=track.pts
	var dist:PackedFloat32Array=track.dist
	var s:=clampf(amount,0.0,float(track.length))
	var lo:=0
	var hi:=dist.size()-1
	while hi-lo>1:
		var m:int=(lo+hi)/2
		if dist[m]<=s:lo=m
		else:hi=m
	var t:=clampf((s-dist[lo])/maxf(.00001,dist[hi]-dist[lo]),0.0,1.0)
	var p:=pts[lo].lerp(pts[hi],t)
	# Look toward the outgoing tangent across a corner instead of snapping
	# the torso to each .35m subsegment. The proven centreline is unchanged.
	var axis:=_sample_point(track,s+.60)-_sample_point(track,s-.30)
	if Vector2(axis.x,axis.z).length_squared()<.00001:axis=pts[hi]-pts[lo]
	return {"point":p,"heading":atan2(axis.x,axis.z),"mode":str(track.states[lo]),"finished":amount>=float(track.length)-.001}

func _activate_road_overlay()->bool:
	var road:Texture2D=load(ROAD_PATH) as Texture2D
	if road==null or road.get_size()!=Vector2(1024,1024):return false
	for child in host.root_geometry.get_children():
		if not child.scene_file_path.ends_with("referenceterrain.glb"):continue
		for n in child.find_children("*","MeshInstance3D",true,false):
			if not n.material_override is ShaderMaterial:continue
			var original:ShaderMaterial=n.material_override
			if original.get_shader_parameter("exact_public_road")==null:continue
			var m:ShaderMaterial=original.duplicate()
			m.set_shader_parameter("exact_public_road",road)
			original_terrain.append({"node":weakref(n),"material":original})
			n.material_override=m
	return not original_terrain.is_empty()

func _restore_road()->void:
	for item in original_terrain:
		var n:Variant=item.node.get_ref()
		if is_instance_valid(n):n.material_override=item.material
	original_terrain.clear()

func _enter_village()->void:
	if not active or not _valid_session() or host.own_seat!=seat:
		cancel(false)
		return
	var origin:Vector3=host.lots[seat].position
	var gate_raw:Array=stage_data.get("lowGate",[]) if tier==1 else stage_data.get("highGate",[])
	var gate_points:Array=[]
	for z in [MARCH.home_interior_z(tier),3.1]:
		gate_points.append([origin.x,MARCH.home_support(z,tier),origin.z+z])
	for v in gate_raw:
		gate_points.append([float(v[0])+origin.x,float(v[1]),float(v[2])+origin.z])
	var gate:=_build_track(gate_points,[],false)
	var route:=_build_track(raw_data.routes[seat],raw_data.runAllowed[seat],true)
	if gate.is_empty() or route.is_empty():
		_abort(_t("تعذر التحقق من خروج البوابة.","Gate exit could not be verified."))
		return
	for i in gate.states.size():gate.states[i]="controlled_run"
	actor_tracks.clear()
	for i in 4:
		var stage:=_build_track(stage_data.palace[i],[],false)
		if stage.is_empty():
			_abort(_t("تعذر التحقق من ساحة القصر.","Palace courtyard was not verified."))
			return
		var t:=_concat(_concat(gate,route),stage)
		actor_tracks.append(t)
	for a in actors:a.hide()
	if host.private_view or not _activate_road_overlay():
		_abort(_t("تعذر تحميل مسار التدريب المرئي.","Practice path rendering is unavailable."))
		return
	for i in 4:
		var a:=actors[i]
		a.position=gate.pts[0]
		a.rotation.y=0
		a.set_motion("run",RUN_SPEED)
		a.hide()
		if sampler_enabled[i]:
			a.set_ground_sampler(Callable())
			sampler_enabled[i]=false
	phase="gate_prepare"
	gate_prepare_seconds=.23
	current_speed=RUN_SPEED
	progress=0
	total_distance=0
	for i in 4:total_distance=maxf(total_distance,float(actor_tracks[i].length)+i*SPACING)
	_update_camera(true)
	_update_ui(true)

func _prepare_ground_profiles()->void:
	ground_profile.clear()
	var sequences:Array=[]
	for seq in stage_data.get("palace",[]):sequences.append(seq)
	for i in sequences.size():
		var key_y:Dictionary={}
		for row in sequences[i]:
			var z:=float(row[2])
			if z>=.9 and z<=4.6:
				key_y[roundi(z*20.0)]=float(row[1])
		ground_profile.append(key_y)

func _ground_support(foot:Vector3,slot:int)->float:
	# Exact previously measured z/tread samples; constant-time nearby bin
	# lookup, no live per-triangle queries. Original step geometry is unchanged.
	var index:=-1
	if phase in ["march","formation","returning"] and absf(foot.x)<2.9 and foot.z>=.9 and foot.z<=4.6:
		index=slot
	if index<0 or index>=ground_profile.size():return NAN
	var profile:Dictionary=ground_profile[index]
	var key:=roundi(foot.z*20.0)
	for offset in [0,-1,1,-2,2,-3,3]:
		if profile.has(key+offset):return float(profile[key+offset])
	return NAN

func _set_sampler(slot:int,point:Vector3)->void:
	var needed:bool=phase in ["march","formation","returning"] and absf(point.x)<2.9 and point.z>=.85 and point.z<=4.7
	if needed==sampler_enabled[slot]:return
	sampler_enabled[slot]=needed
	actors[slot].set_ground_sampler(Callable(self,"_ground_support").bind(slot) if needed else Callable())

func _moving_obstacle_near(future_progress:float)->bool:
	var movers:Array[Node3D]=[]
	for record in host.residents:
		if is_instance_valid(record.node):movers.append(record.node)
	for i in 4:
		var d:=_actor_distance(i,future_progress)
		if d<0 or (phase=="returning" and d>=float(actor_tracks[i].length)):continue
		var point:Vector3=_sample(actor_tracks[i],d).point
		for n in movers:
			var q:=n.global_position
			if absf(q.y-point.y)>1.2:continue
			var required:=2.10 if n.name=="EstateLeadHorse" else 1.35
			if Vector2(q.x-point.x,q.z-point.z).length()<required:return true
	return false

# Capture is a local hold-the-entrance demonstration, not an attack on
# architecture. The only victory decoration is a disposable cloth standard.
func _raise_capture_banner()->void:
	if is_instance_valid(capture_banner):return
	capture_banner=Node3D.new()
	capture_banner.name="LocalPalaceCaptureStandard"
	host.root_geometry.add_child(capture_banner)
	capture_banner.position=Vector3(0,.90,2.25)
	var gold:=StandardMaterial3D.new()
	gold.albedo_color=Color("#b68a46")
	gold.roughness=.46
	var pole:=MeshInstance3D.new()
	var stem:=CylinderMesh.new()
	stem.top_radius=.035
	stem.bottom_radius=.045
	stem.height=2.8
	stem.radial_segments=12
	stem.material=gold
	pole.mesh=stem
	pole.position.y=1.40
	pole.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	capture_banner.add_child(pole)
	var finial:=MeshInstance3D.new()
	var tip:=SphereMesh.new()
	tip.radius=.095
	tip.height=.19
	tip.radial_segments=12
	tip.rings=6
	tip.material=gold
	finial.mesh=tip
	finial.position.y=2.82
	finial.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	capture_banner.add_child(finial)
	var cloth:=MeshInstance3D.new()
	var material:=StandardMaterial3D.new()
	material.albedo_color=Color("#28675b")
	material.roughness=.91
	material.cull_mode=BaseMaterial3D.CULL_DISABLED
	var flag:=QuadMesh.new()
	flag.size=Vector2(.88,1.08)
	flag.material=material
	cloth.mesh=flag
	cloth.position=Vector3(.46,2.03,0)
	cloth.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	capture_banner.add_child(cloth)

func _process(delta:float)->void:
	if not active:return
	if not _valid_session() or host.own_seat!=seat or int(host.lots[seat].tier)!=tier:
		cancel(false)
		return
	last_ui+=delta
	if phase=="gate_prepare":
		gate_prepare_seconds-=delta
		if gate_prepare_seconds<=0.0:
			phase="march"
			actors[0].show()
		_update_ui()
		return
	if phase=="capturing":
		capture_seconds=minf(CAPTURE_DURATION,capture_seconds+minf(delta,.10))
		if capture_seconds>=CAPTURE_DURATION-.0001:
			phase="captured"
			capture_review_seconds=0.0
			_raise_capture_banner()
			_update_ui(true)
		_update_camera(false)
		_update_ui()
		return
	if phase=="captured":
		capture_review_seconds+=minf(delta,.10)
		if capture_review_seconds>=CAPTURE_REVIEW_SECONDS:_begin_return()
		_update_camera(false)
		_update_ui()
		return
	if phase not in ["march","formation","returning"]:return
	if actors.size()!=4 or actor_tracks.size()!=4:
		_abort(_t("التدريب غير مكتمل.","Incomplete rehearsal."))
		return
	_tick_motion(minf(delta,.10))
	_update_camera(false)
	_update_ui()

func _actor_distance(i:int,amount:float)->float:
	return amount-(return_delays[i] if phase=="returning" else float(i)*SPACING)

func _begin_return()->void:
	var reversed:=MARCH.reverse_tracks(actor_tracks,SPACING,total_distance)
	actor_tracks=reversed.tracks
	return_delays=reversed.delays
	total_distance=reversed.total
	progress=0.0
	current_speed=RUN_SPEED
	blocked_seconds=0.0
	phase="returning"
	return_turn_seconds=.30
	return_gate_framed=false
	_update_ui(true)

func _boost_clearance()->float:
	if boost_percent==0:return 4.0
	var clearance:=4.0
	for i in 4:
		var d:=_actor_distance(i,progress)
		if d<0:continue
		var track:Dictionary=actor_tracks[i]
		if d>=float(track.length)-.005:continue
		# Narrow palace portal and its actual courtyard (not artificial
		# route subdivision points). Taper only on approach to this zone.
		for k in range(0,10):
			var p:Vector3=_sample_point(track,d+float(k)*.4)
			if absf(p.x)<8.0 and p.z<17.0 and p.z>0.0:
				clearance=minf(clearance,float(k)*.4)
				break
		if phase=="returning":clearance=minf(clearance,maxf(0.0,float(track.length)-d-.4))
	return clearance

func _tick_motion(delta:float)->void:
	var returning:=phase=="returning"
	if returning and return_turn_seconds>0.0:
		return_turn_seconds=maxf(0.0,return_turn_seconds-delta)
		for i in actors.size():
			var target:float=_sample(actor_tracks[i],0.0).heading
			actors[i].rotation.y=lerp_angle(actors[i].rotation.y,target,1.0-exp(-delta*16.0)) if return_turn_seconds>0.0 else target
		return
	var desired_speed:=MARCH.boost_speed(RUN_SPEED,boost_percent,_boost_clearance())
	if not returning:
		var lead:=_sample(actor_tracks[0],progress)
		var q:Vector3=lead.point
		if absf(q.x)<4.0 and q.z<16.9 and q.z>0.0:phase="formation"
	current_speed=move_toward(current_speed,desired_speed,delta*BOOST_ACCELERATION)
	var speed:=current_speed
	if _moving_obstacle_near(minf(total_distance,progress+speed*delta)):
		blocked_seconds+=delta
		for a in actors:
			if a.visible:a.set_motion("idle",0.0)
		if blocked_seconds>8.0:
			_abort(_t("الممر مشغول مؤقتًا؛ أعد التدريب بعد خلو الطريق.","The route is temporarily occupied; restart when it clears."))
		return
	blocked_seconds=0.0
	progress=minf(progress+speed*delta,total_distance)
	for i in 4:
		var d:=_actor_distance(i,progress)
		var a:=actors[i]
		if d<0:
			if not returning:a.hide()
			continue
		var q:=_sample(actor_tracks[i],d)
		a.position=q.point
		if returning and q.finished:
			a.set_motion("idle",0.0)
			a.hide()
			_set_sampler(i,q.point)
			continue
		a.show()
		_set_sampler(i,q.point)
		var target_heading:float=PI if q.finished else q.heading
		a.rotation.y=lerp_angle(a.rotation.y,target_heading,1.0-exp(-delta*16.0))
		a.set_motion("idle" if q.finished else "run",0.0 if q.finished else speed)
	if progress>=total_distance-.0001:
		if returning:
			# All four have traversed the real gate. Keep village/camera open.
			cancel(false)
			return
		phase="capturing"
		capture_seconds=0.0
		for i in 4:
			var a:=actors[i]
			if sampler_enabled[i]:
				a.set_ground_sampler(Callable())
				sampler_enabled[i]=false
			a.rotation.y=PI
			a.set_motion("idle",0.0)
		_update_ui(true)

func _update_camera(now:bool)->void:
	if not follow or actors.is_empty():return
	var position:Vector3=actors[0].global_position
	if phase=="returning":
		var leader:=-INF
		for i in actors.size():
			var d:=_actor_distance(i,progress)
			if actors[i].visible and d>leader:leader=d;position=actors[i].global_position
		# Once the first runner reaches the portal, frame the actual gate
		# until the last hero has entered. No camera jump to the next actor.
		var own:Vector3=host.lots[seat].position
		if absf(position.x-own.x)<.5 and position.z>=own.z+MARCH.HOME_INTERIOR_Z-.05 and position.z<=own.z+MARCH.HOME_OUTER_Z+.4:return_gate_framed=true
		if return_gate_framed:position=own+Vector3(0,0,4.21)
	if phase in ["capturing","captured"]:
		position=Vector3(0,.9,1.9)
	if host.private_view:return
	host._stop_camera_motion()
	host.desired_focus=Vector3(position.x,0.0,position.z)
	host.desired_distance=24.0 if phase not in ["capturing","captured"] else 17.0
	host._clamp_focus()
	if now:host._sync_camera(1.0)

func _abort(message:String)->void:
	cancel(false)
	if is_instance_valid(host):host._status_message(message)

func cancel(return_castle:=true)->void:
	if not active:return
	generation+=1
	active=false
	phase="idle"
	set_process(false)
	_finish_render_pause()
	for a in actors:
		if is_instance_valid(a):
			if a.has_method("set_ground_sampler"):a.set_ground_sampler(Callable())
			a.free()
	actors.clear()
	actor_tracks.clear()
	return_delays.clear()
	if is_instance_valid(capture_banner):capture_banner.free()
	capture_banner=null
	capture_seconds=0.0
	boost_percent=0
	sampler_enabled=[false,false,false,false]
	blocked_seconds=0.0
	_restore_road()
	if is_instance_valid(ui_layer):
		ui_layer.queue_free()
	ui_layer=null
	ui=null
	headline=null
	raw_data={}
	stage_data={}
	if return_castle and _valid_session():host._focus_own()

func _exit_tree()->void:
	if is_instance_valid(capture_banner):
		capture_banner.queue_free()
	_finish_render_pause()
	_restore_road()
