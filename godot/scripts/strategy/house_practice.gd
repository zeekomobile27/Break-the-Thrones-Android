extends Node
## Free, temporary simulated player-castle practice on 20 training sites.
## The real NPC houses are never damaged; a separate presentation copy is
## used in the rehearsal. No live player parcel, account or reward changes.
const MODEL_LOADER=preload("res://scripts/strategy/practice_model_loader.gd")
const PLANNER=preload("res://scripts/strategy/house_practice_route.gd")
const ACTOR_PATH="res://scripts/strategy/hero_trial_actor.gd"
const MARCH=preload("res://scripts/strategy/practice_march.gd")
const DAMAGE_FACTORY=preload("res://scripts/strategy/practice_building_damage.gd")
const FONT=preload("res://assets/ui/LOTV-UI.ttf")
const SPACING:=2.20
const RUN_SPEED:=2.40
const MARCH_BOOST:=1.25
const MARCH_BOOST_50:=1.50
const BOOST_ACCELERATION:=2.40
const FIRE_REVIEW_SECONDS:=1.4
var host:Node3D
var active:=false
var phase:="idle"
var target_index:=-1
var seat:=-1
var tier:=-1
var receipt_revision:=-1
var account_id:=""
var village_id:=""
var actors:Array[Node3D]=[]
var tracks:Array[Dictionary]=[]
var plan:Dictionary={}
var progress:=0.0
var current_speed:=RUN_SPEED
var total_distance:=0.0
var strike_seconds:=0.0
var volley_started:=false
var fire_review_seconds:=0.0
var return_delays:Array[float]=[]
var return_turn_seconds:=0.0
var return_gate_framed:=false
var outbound_approach_length:=0.0
var march_spacing:=SPACING
var blocked_seconds:=0.0
var generation:=0
var follow:=true
var boost_percent:=0
var boost_enabled:bool:
	get:return boost_percent!=0
var fake_castle:Node3D
var npc_architecture:MeshInstance3D
var npc_was_visible:=true
var fire_fx:Node3D
var damage_fx:Node3D
var layer:CanvasLayer
var headline:Label
var detail:Label
var bar:ProgressBar
var follow_button:Button
var boost_button:Button
var boost_50_button:Button
var restart_button:Button
var cancel_button:Button
var _ui_time:=0.0
var _road_restore:Array[Dictionary]=[]
var route_texture:ImageTexture
var route_workers:Array[Thread]=[]
var model_loader:Node
var route_cache:Dictionary={}
var route_prefetch_key:Array=[]
var route_prefetch_worker:Thread
var warm_viewport:SubViewport
var warm_camera_mask:=0
var warm_previous_render_loop:=true

func setup(world:Node3D)->void:
	host=world
	name="LocalResidentHousePractice"
	set_process(false)

func _t(ar:String,en:String)->String:
	return ar if host.language=="ar" else en

func _valid()->bool:
	return is_instance_valid(host) and host.world_ready and host.exterior_ready and not host.private_view and is_instance_valid(host.session) and host.session.verified and host.own_seat>=0 and host.own_seat<host.lots.size() and host.lots[host.own_seat].get("owned",false)==true

func _same_session()->bool:
	return _valid() and seat==host.own_seat and tier==int(host.lots[seat].tier) and account_id==str(host.session.get("_uid")) and village_id==str(host.snapshot.get("villageId","")) and receipt_revision==int(host.snapshot.get("revision",-1))

func _target_exists(index:int)->bool:
	return index>=0 and index<host.npc_homes.size() and is_instance_valid(host.npc_homes[index]) and str(host.npc_homes[index].name).begins_with("SystemResidentHome_")

# Begin deterministic work on the selected frontal training card, before
# the player presses march. Only one speculative route worker at a time.
func prefetch_route(index:int)->void:
	if active or not _valid() or not _target_exists(index) or is_instance_valid(route_prefetch_worker):return
	var chosen_seat:int=host.own_seat
	var key:=[host.root_geometry.get_instance_id(),chosen_seat,int(host.lots[chosen_seat].tier),index,int(host.snapshot.get("revision",-1))]
	if route_cache.get("key",[])==key:return
	var planner:=PLANNER.new()
	var data:=planner.capture(host)
	var base:=load("res://art/world/palace_practice_road_mask.png") as Texture2D
	var image:=base.get_image() if base!=null else null
	var worker:=Thread.new()
	if worker.start(planner.prepare_request.bind(data,chosen_seat,index,image))!=OK:return
	route_prefetch_key=key
	route_prefetch_worker=worker
	route_workers.append(worker)
	while worker.is_alive():await get_tree().process_frame
	var result:Dictionary=worker.wait_to_finish()
	route_workers.erase(worker)
	if route_prefetch_worker==worker:
		route_prefetch_worker=null
		route_prefetch_key=[]
	if is_instance_valid(host) and is_instance_valid(host.root_geometry) and host.root_geometry.get_instance_id()==key[0]:
		route_cache={"key":key,"value":result}

func begin(index:int)->void:
	if active or not _valid() or host.request_busy or not _target_exists(index):return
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
	target_index=index
	receipt_revision=int(host.snapshot.get("revision",-1))
	account_id=str(host.session.get("_uid"))
	village_id=str(host.snapshot.get("villageId",""))
	active=true
	generation+=1
	var token:=generation
	phase="loading"
	follow=true
	boost_percent=0
	host._clear_outdoor_selection()
	host._stop_camera_motion()
	_make_ui()
	_update_ui(true)
	model_loader=MODEL_LOADER.obtain(self)
	model_loader.begin_use()
	# Switch the camera straight to the real exterior gate. No interior run.
	var origin:Vector3=host.lots[seat].position
	host.desired_focus=origin+Vector3(0,0,5.4)
	host.desired_distance=22.0
	host._clamp_focus()
	host._sync_camera(1.0)
	await get_tree().process_frame
	if not active or token!=generation:return
	if not _same_session():cancel();return
	var stage_started:=Time.get_ticks_msec()
	var planner:=PLANNER.new()
	var cache_key:=[host.root_geometry.get_instance_id(),seat,tier,index,receipt_revision]
	var prepared:Dictionary={}
	while is_instance_valid(route_prefetch_worker) and route_prefetch_key==cache_key:
		await get_tree().process_frame
		if not active or token!=generation:return
		if not _same_session():cancel();return
	if route_cache.get("key",[])==cache_key:
		prepared=route_cache.value
	else:
		var route_payload:=planner.capture(host)
		var road_base:=load("res://art/world/palace_practice_road_mask.png") as Texture2D
		var road_image:=road_base.get_image() if road_base!=null else null
		var worker:=Thread.new()
		# The camera and cancel UI remain live while geometry math runs.
		var result:=worker.start(planner.prepare_request.bind(route_payload,seat,index,road_image))
		if result==OK:
			route_workers.append(worker)
			while worker.is_alive():await get_tree().process_frame
			prepared=worker.wait_to_finish()
			route_workers.erase(worker)
		else:
			# Thread creation failure is unusual; use the same safe path.
			prepared=planner.prepare_request(route_payload,seat,index,road_image)
		if not active or token!=generation:return
		if not _same_session():cancel();return
		route_cache={"key":cache_key,"value":prepared}
	plan=prepared.get("plan",{})
	if DisplayServer.get_name()=="headless":print("HOUSE_STAGE route_ms=",Time.get_ticks_msec()-stage_started)
	stage_started=Time.get_ticks_msec()
	if plan.is_empty():
		_abort(_t("الممر غير آمن للتدريب الآن. جرّب منزلاً آخر.","No clear practice path is available. Try another house."))
		return
	if not _prepare_simulated_castle(index):
		_abort(_t("تعذر تجهيز نموذج قلعة اللاعب الافتراضية.","The simulated player castle could not be prepared."))
		return
	if DisplayServer.get_name()=="headless":print("HOUSE_STAGE damage_ms=",Time.get_ticks_msec()-stage_started)
	stage_started=Time.get_ticks_msec()
	tracks.clear()
	return_delays.clear()
	strike_seconds=0.0
	volley_started=false
	fire_review_seconds=0.0
	march_spacing=float(plan.get("spacing",SPACING))
	outbound_approach_length=INF
	total_distance=0.0
	for i in 4:
		var track:=_track(plan.tracks[i])
		tracks.append(track)
		outbound_approach_length=minf(outbound_approach_length,float(track.length))
		total_distance=maxf(total_distance,float(track.length)+float(i)*march_spacing)
	_apply_road_overlay(prepared.get("road"))
	if DisplayServer.get_name()=="headless":print("HOUSE_STAGE overlay_ms=",Time.get_ticks_msec()-stage_started)
	stage_started=Time.get_ticks_msec()
	var factory:=load(ACTOR_PATH) as Script
	if factory==null:
		_abort(_t("ملفات حركة الأبطال غير متاحة.","Hero movement resources are unavailable."))
		return
	for i in 4:
		await get_tree().process_frame
		if not active or token!=generation:return
		if not _same_session():cancel();return
		while not model_loader.available(i):
			await get_tree().process_frame
			if not active or token!=generation:return
			if not _same_session():cancel();return
		var prepared_model:PackedScene=model_loader.take(i)
		if prepared_model==null:
			_abort(_t("تعذر تحميل أحد الأبطال.","A practice hero could not load."))
			return
		var hero:Node3D=factory.new()
		host.root_geometry.add_child(hero)
		hero.name="LocalHousePracticeHero_%d"%i
		actors.append(hero)
		hero.hide()
		if not hero.configure(i,true,false,true,true,false,prepared_model):
			_abort(_t("فشل تحميل أحد الأبطال.","A practice hero could not load."))
			return
		hero.set_motion("idle",0.0)
		hero.position=_sample(tracks[i],0.0).point
		hero.rotation.y=_sample(tracks[i],0.0).heading
		_update_ui(true)
		if DisplayServer.get_name()=="headless":print("HOUSE_STAGE actor=",i," ms=",Time.get_ticks_msec()-stage_started," baked=",hero.used_prebuilt_clips)
		stage_started=Time.get_ticks_msec()
	# Warm only the prepared damage objects in a tiny offscreen viewport.
	# Keep the primary map/camera/controls visible continuously.
	if DisplayServer.get_name()!="headless":
		var center:Vector2=plan.face
		var warm_mask:=1<<19
		warm_camera_mask=host.camera.cull_mask
		host.camera.cull_mask=warm_camera_mask & ~warm_mask
		warm_viewport=SubViewport.new()
		warm_viewport.name="LocalDamageMaterialWarmup"
		warm_viewport.size=Vector2i(160,160)
		warm_viewport.world_3d=get_viewport().world_3d
		warm_viewport.msaa_3d=get_viewport().msaa_3d
		warm_viewport.render_target_update_mode=SubViewport.UPDATE_ALWAYS
		add_child(warm_viewport)
		var warm_camera:=Camera3D.new()
		warm_camera.cull_mask=warm_mask
		warm_camera.fov=host.camera.fov
		warm_viewport.add_child(warm_camera)
		warm_camera.global_transform=host._camera_pose(Vector3(center.x,0,center.y),20.0,host.VILLAGE_YAW,host.VILLAGE_PITCH)
		warm_camera.make_current()
		fake_castle.show()
		damage_fx.begin_render_warmup(warm_mask)
		warm_previous_render_loop=RenderingServer.render_loop_enabled
		RenderingServer.render_loop_enabled=true
		for warm_frame in 2:
			await get_tree().process_frame
			await RenderingServer.frame_post_draw
			if not active or token!=generation:return
			if not _same_session():cancel();return
		_finish_warmup()
		damage_fx.end_render_warmup()
		fake_castle.hide()
	if is_instance_valid(model_loader):model_loader.release()
	model_loader=null
	progress=0.0
	current_speed=RUN_SPEED
	phase="march"
	_finish_warmup()
	actors[0].show()
	_update_camera(true)
	_update_ui(true)
	set_process(true)

# Use the same shared mesh at the training location, but a distinct visual
# node. The original resident house does not receive the fracture shader,
# damage state or destruction effect; only a disposable player-castle facsimile.
func _prepare_simulated_castle(index:int)->bool:
	npc_architecture=host.npc_homes[index].find_child("ReferenceHome1",true,false) as MeshInstance3D
	if not is_instance_valid(npc_architecture) or not npc_architecture.visible or npc_architecture.mesh==null:return false
	npc_was_visible=npc_architecture.visible
	fake_castle=Node3D.new()
	fake_castle.name="LocalSimulatedPlayerCastle"
	fake_castle.set_meta("local_simulated_player_castle",true)
	host.root_geometry.add_child(fake_castle)
	fake_castle.hide()
	var copy:=MeshInstance3D.new()
	copy.name="ReferenceHome1"
	copy.mesh=npc_architecture.mesh
	copy.material_override=npc_architecture.material_override
	copy.material_overlay=npc_architecture.material_overlay
	copy.cast_shadow=npc_architecture.cast_shadow
	copy.extra_cull_margin=npc_architecture.extra_cull_margin
	copy.visibility_range_begin=npc_architecture.visibility_range_begin
	copy.visibility_range_end=npc_architecture.visibility_range_end
	copy.visibility_range_begin_margin=npc_architecture.visibility_range_begin_margin
	copy.visibility_range_end_margin=npc_architecture.visibility_range_end_margin
	copy.visibility_range_fade_mode=npc_architecture.visibility_range_fade_mode
	fake_castle.add_child(copy)
	copy.global_transform=npc_architecture.global_transform
	for i in copy.mesh.get_surface_count():
		var override:=npc_architecture.get_surface_override_material(i)
		if override!=null:copy.set_surface_override_material(i,override)
	damage_fx=DAMAGE_FACTORY.new()
	host.root_geometry.add_child(damage_fx)
	return damage_fx.prepare(fake_castle)

func _reveal_simulated_castle()->void:
	if not is_instance_valid(fake_castle) or not is_instance_valid(npc_architecture):return
	npc_architecture.hide()
	fake_castle.show()

func _restore_simulated_castle(immediate:=true)->void:
	if is_instance_valid(npc_architecture):npc_architecture.visible=npc_was_visible
	npc_architecture=null
	if is_instance_valid(fake_castle):
		if immediate:fake_castle.free()
		else:fake_castle.queue_free()
	fake_castle=null

func _height(p:Vector2)->float:
	# Own courtyard and gate before the surveyed road; identical on return.
	if seat>=0 and seat<host.lots.size():
		var own:Vector3=host.lots[seat].position
		var local_z:=p.y-own.z
		if absf(p.x-own.x)<.01 and local_z>=MARCH.HOME_INTERIOR_Z-.01 and local_z<=MARCH.HOME_OUTER_Z+.01:
			return MARCH.home_support(local_z,tier)
	# Inside the actual yard support both feet on the raised paving, not
	# the valley survey .035m beneath the surface.
	if plan.has("home_transform"):
		var xf:Transform3D=plan.home_transform
		var local:=xf.affine_inverse()*Vector3(p.x,0,p.y)
		if absf(local.x)<2.7 and local.z> -3.6 and local.z<-.80:
			return (xf*Vector3(0,.05,0)).y
	if p.x>=-14.85 and p.x<=14.85 and p.y>=-35.0 and p.y<=25.0:return .032
	if p.x>=-9.7 and p.x<=9.7 and p.y>=26.0 and p.y<=51.5:return .019
	return -.035

func _track(path:PackedVector2Array)->Dictionary:
	var pts:=PackedVector3Array()
	var dist:=PackedFloat32Array([0.0])
	for point in path:pts.append(Vector3(point.x,_height(point),point.y))
	for i in range(1,pts.size()):
		dist.append(dist[-1]+Vector2(pts[i].x-pts[i-1].x,pts[i].z-pts[i-1].z).length())
	return {"pts":pts,"dist":dist,"length":dist[-1]}

func _point_at(track:Dictionary,d:float)->Vector3:
	var pts:PackedVector3Array=track.pts
	var dist:PackedFloat32Array=track.dist
	var s:=clampf(d,0.0,float(track.length))
	var lo:=0
	var hi:=dist.size()-1
	while hi-lo>1:
		var middle:int=(hi+lo)/2
		if dist[middle]<=s:lo=middle
		else:hi=middle
	return pts[lo].lerp(pts[hi],clampf((s-dist[lo])/maxf(.00001,dist[hi]-dist[lo]),0.0,1.0))

func _sample(track:Dictionary,d:float)->Dictionary:
	var point:=_point_at(track,d)
	var across:=_point_at(track,d+.34)-_point_at(track,d-.22)
	return {"point":point,"heading":atan2(across.x,across.z),"finished":d>=float(track.length)-.005}

func _process(delta:float)->void:
	if not active:return
	if not _same_session() or not _target_exists(target_index):
		cancel()
		return
	_tick(minf(delta,.1))

func _actor_distance(i:int,amount:float)->float:
	return amount-(return_delays[i] if phase=="returning" else float(i)*march_spacing)

func _boost_clearance()->float:
	if boost_percent==0:return 4.0
	var clearance:=4.0
	for i in 4:
		var d:=_actor_distance(i,progress)
		if d<0:continue
		var length:=float(tracks[i].length)
		if d>=length-.005:continue
		if phase=="returning":
			# Reverse the yard/entrance and approach along the exact same
			# path; run at the selected full boost when outside the yard.
			var outside_distance:=3.0
			if d<outside_distance+1.0:clearance=minf(clearance,maxf(0.0,d-outside_distance))
			clearance=minf(clearance,maxf(0.0,length-d-.40))
		else:
			clearance=minf(clearance,maxf(0.0,length-d-1.0))
	return clearance

func _begin_return()->void:
	var reversed:=MARCH.reverse_tracks(tracks,march_spacing,total_distance)
	tracks=reversed.tracks
	return_delays=reversed.delays
	total_distance=reversed.total
	progress=0.0
	current_speed=RUN_SPEED
	blocked_seconds=0.0
	phase="returning"
	return_turn_seconds=.30
	return_gate_framed=false
	_update_ui(true)

func _tick(delta:float)->void:
	_ui_time+=delta
	if phase in ["march","returning"]:
		var returning:=phase=="returning"
		if returning and return_turn_seconds>0.0:
			return_turn_seconds=maxf(0.0,return_turn_seconds-delta)
			for i in actors.size():
				var target:float=_sample(tracks[i],0.0).heading
				actors[i].rotation.y=lerp_angle(actors[i].rotation.y,target,1.0-exp(-delta*16.0)) if return_turn_seconds>0.0 else target
			_update_camera(false)
			_update_ui()
			return
		var desired_speed:=MARCH.boost_speed(RUN_SPEED,boost_percent,_boost_clearance())
		current_speed=move_toward(current_speed,desired_speed,delta*BOOST_ACCELERATION)
		var speed:=current_speed
		if _blocked(progress+speed*delta):
			blocked_seconds+=delta
			for h in actors:
				if h.visible and h.active_motion=="run":h.set_motion("idle",0.0)
			if blocked_seconds>7.0:_abort(_t("الممر مزدحم؛ أعد التدريب بعد خلو الطريق.","Lane is occupied; restart when clear."))
			return
		blocked_seconds=0.0
		progress=minf(total_distance,progress+speed*delta)
		for i in 4:
			var d:=_actor_distance(i,progress)
			var actor:=actors[i]
			if d<0:continue
			var m:=_sample(tracks[i],d)
			actor.position=m.point
			if returning and m.finished:
				actor.set_motion("idle",0.0)
				actor.hide()
				continue
			actor.show()
			var heading:float=m.heading
			if not returning:
				var remaining:=maxf(0.0,float(tracks[i].length)-d)
				heading=lerp_angle(heading,float(plan.headings[i]),1.0-smoothstep(.08,.90,remaining))
			actor.rotation.y=lerp_angle(actor.rotation.y,heading,1.0-exp(-delta*16.0))
			if not returning and m.finished:
				if actor.active_motion not in ["equip","strike"]:
					if not volley_started:
						volley_started=true
						_reveal_simulated_castle()
						damage_fx.start_strike()
					actor.set_archery_target(plan.roofs[i])
					actor.set_motion("equip",1.0)
			else:
				actor.set_motion("run",speed)
		if progress>=total_distance-.001:
			if returning:
				# The party has crossed the arch into the exterior courtyard.
				# Release the rehearsal, but never auto-open the private estate.
				cancel()
				return
			phase="strike"
			strike_seconds=0.0
			_update_ui(true)
	elif phase=="strike":
		strike_seconds+=delta
		var impacts:=0
		for i in actors.size():
			var hero:=actors[i]
			var heading:float=plan.headings[i]
			var turn:=angle_difference(hero.rotation.y,heading)
			hero.rotation.y=heading if absf(turn)<.002 else lerp_angle(hero.rotation.y,heading,1.0-exp(-delta*16.0))
			impacts+=hero.archery.impact_count
		damage_fx.set_strike_progress(float(impacts)/12.0)
		# Never stow or idle while the target is still standing. The last
		# visual roof impact triggers the prepared collapse on this frame.
		if impacts>=12 and actors.all(func(a):return a.archery.impact_count>0):
			if not damage_fx.destroy():
				_abort(_t("تعذر عرض الدمار التجريبي.","Unable to display the local destruction effect."))
				return
			fire_fx=damage_fx.fire_fx
			phase="burning"
			fire_review_seconds=0.0
			for hero in actors:hero.set_motion("stow",1.0)
			_update_ui(true)
	elif phase=="burning":
		fire_review_seconds+=delta
		if fire_review_seconds>=FIRE_REVIEW_SECONDS and actors.all(func(a):return a.active_motion=="idle"):_begin_return()
	_update_camera(false)
	_update_ui()

func _blocked(future:float)->bool:
	for i in 4:
		var d:=_actor_distance(i,future)
		if d<0 or (phase=="returning" and d>=float(tracks[i].length)):continue
		var p:Vector3=_point_at(tracks[i],d)
		for record in host.residents:
			if not is_instance_valid(record.node):continue
			var q:Vector3=record.node.global_position
			if absf(p.y-q.y)<1.0 and Vector2(p.x-q.x,p.z-q.z).length_squared()<1.35*1.35:return true
	return false

func _update_camera(now:bool)->void:
	if not follow or actors.is_empty():return
	var p:Vector3=actors[0].global_position
	if phase=="returning":
		var leader:=-INF
		for i in actors.size():
			var d:=_actor_distance(i,progress)
			if actors[i].visible and d>leader:leader=d;p=actors[i].global_position
		# Once the first runner reaches the portal, frame the actual gate
		# until the last hero has entered. No camera jump to the next actor.
		var own:Vector3=host.lots[seat].position
		if absf(p.x-own.x)<.5 and p.z>=own.z+MARCH.HOME_INTERIOR_Z-.05 and p.z<=own.z+MARCH.HOME_OUTER_Z+.4:return_gate_framed=true
		if return_gate_framed:p=own+Vector3(0,0,4.21)
	if phase in ["strike","burning"]:
		# Frame the complete frontal road lineup without rotating the camera.
		# Camera yaw/pitch are the approved fixed village values.
		var face:Vector2=plan.face
		var row_center:Vector2=Vector2.ZERO
		for p_end:Vector2 in plan.ends:row_center+=p_end*.25
		var focus:=face.lerp(row_center,.38)
		p=Vector3(focus.x,0.0,focus.y)
	host._stop_camera_motion()
	host.desired_focus=Vector3(p.x,0.0,p.z)
	host.desired_distance=22.0 if phase in ["march","returning"] else 20.0
	host._clamp_focus()
	if now:host._sync_camera(1.0)

func _apply_road_overlay(image:Image)->void:
	if image==null or image.is_empty():return
	route_texture=ImageTexture.create_from_image(image)
	for child in host.root_geometry.get_children():
		if not child.scene_file_path.ends_with("referenceterrain.glb"):continue
		for n in child.find_children("*","MeshInstance3D",true,false):
			if not n.material_override is ShaderMaterial:continue
			var original:ShaderMaterial=n.material_override
			if original.get_shader_parameter("exact_public_road")==null:continue
			var mat:ShaderMaterial=original.duplicate()
			mat.set_shader_parameter("exact_public_road",route_texture)
			_road_restore.append({"node":weakref(n),"material":original})
			n.material_override=mat

func _restore_road()->void:
	for row in _road_restore:
		var node:Variant=row.node.get_ref()
		if is_instance_valid(node):node.material_override=row.material
	_road_restore.clear()
	route_texture=null

func _button(row:HBoxContainer,label:String,cb:Callable)->Button:
	var b:=Button.new()
	b.text=label
	b.custom_minimum_size=Vector2(0,43)
	b.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	b.add_theme_font_override("font",FONT)
	b.pressed.connect(cb)
	row.add_child(b)
	return b

func _finish_warmup()->void:
	if not is_instance_valid(warm_viewport):return
	RenderingServer.render_loop_enabled=warm_previous_render_loop
	if is_instance_valid(host) and is_instance_valid(host.camera):host.camera.cull_mask=warm_camera_mask
	warm_viewport.free()
	warm_viewport=null

func _make_ui()->void:
	layer=CanvasLayer.new();layer.name="LocalHousePracticeCanvas";layer.layer=31
	add_child(layer)
	var holder:=Control.new();holder.mouse_filter=Control.MOUSE_FILTER_IGNORE
	layer.add_child(holder);holder.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	var panel:=PanelContainer.new();panel.mouse_filter=Control.MOUSE_FILTER_STOP
	holder.add_child(panel);panel.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	panel.offset_left=12;panel.offset_right=-12;panel.offset_top=137;panel.offset_bottom=276
	var style:=StyleBoxFlat.new()
	style.bg_color=Color("#261b13");style.border_color=Color("#ca9e5a")
	style.set_border_width_all(2);style.set_corner_radius_all(8);style.set_content_margin_all(7)
	panel.add_theme_stylebox_override("panel",style)
	var box:=VBoxContainer.new();box.add_theme_constant_override("separation",4);panel.add_child(box)
	headline=Label.new();headline.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	headline.add_theme_font_override("font",FONT);headline.add_theme_font_size_override("font_size",19)
	headline.add_theme_color_override("font_color",Color("#f5db9b"));box.add_child(headline)
	detail=Label.new();detail.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	detail.add_theme_font_override("font",FONT);detail.add_theme_font_size_override("font_size",16)
	detail.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART;box.add_child(detail)
	bar=ProgressBar.new();bar.show_percentage=false;bar.custom_minimum_size=Vector2(0,9);box.add_child(bar)
	var row:=HBoxContainer.new();box.add_child(row)
	follow_button=_button(row,"",func():follow=not follow;_update_ui(true))
	boost_button=_button(row,"",func():_select_boost(25))
	boost_50_button=_button(row,"",func():_select_boost(50))
	boost_button.tooltip_text=_t("تسريع المسيرة 25% • اضغط مرة أخرى للإلغاء","March speed +25% • tap again to cancel")
	boost_50_button.tooltip_text=_t("تسريع المسيرة 50% • اضغط مرة أخرى للإلغاء","March speed +50% • tap again to cancel")
	boost_button.accessibility_name=boost_button.tooltip_text
	boost_50_button.accessibility_name=boost_50_button.tooltip_text
	restart_button=_button(row,"",func():call_deferred("_restart"))
	cancel_button=_button(row,"",func():call_deferred("cancel"))

func _select_boost(percent:int)->void:
	if not active or phase not in ["march","returning"] or percent not in [25,50]:return
	boost_percent=0 if boost_percent==percent else percent
	_update_ui(true)

func _update_ui(force:bool=false)->void:
	if not is_instance_valid(headline) or (not force and _ui_time<.2):return
	_ui_time=0
	headline.text=_t("قلعة لاعب افتراضية • تدريب محلي مجاني %02d","Simulated player castle • Free local practice %02d")%(target_index+1)
	match phase:
		"loading":detail.text=_t("المسيرة إلى قلعة التدريب","March to the training castle")
		"march","returning":
			var remain:=maxf(0.0,total_distance-progress)
			var narrow:=maxf(0.0,total_distance-outbound_approach_length)
			if phase=="returning":narrow=maxf(0.0,narrow-progress)+1.0
			var estimate:=MARCH.estimate(remain,RUN_SPEED,boost_percent,current_speed,BOOST_ACCELERATION,narrow)
			detail.text=(_t("العودة إلى القلعة","Returning home") if phase=="returning" else _t("ركض إلى قلعة التدريب","Running to training castle"))+"  %.0fm  •  ≈ %s  •  %.1f m/s"%[remain,MARCH.eta(estimate),current_speed]
			if blocked_seconds>0.0:detail.text+=_t(" • الممر مشغول"," • Path occupied")
		"strike":detail.text=_t("رمي السهام على نموذج القلعة • لا أضرار فعلية","Archery practice at model castle • No real damage")
		"burning":detail.text=_t("اشتعل النموذج • العودة تلقائيًا بعد لحظات","Model ignited • Returning automatically")
	bar.value=25.0*actors.size() if phase=="loading" else (100.0 if phase=="burning" else (90.0+10.0*minf(float(actors.reduce(func(sum,a):return sum+a.archery.impact_count,0))/12.0,1.0) if phase=="strike" else (100.0 if phase=="returning" else 90.0)*progress/maxf(total_distance,.01)))
	follow_button.text=_t("متابعة ✓","Follow ✓") if follow else _t("متابعة ✗","Follow ✗")
	restart_button.text=_t("إعادة","Restart")
	restart_button.disabled=phase=="loading"
	follow_button.disabled=phase=="loading"
	boost_button.text=_t("+25% ✓","+25% ✓") if boost_percent==25 else _t("+25%","+25%")
	boost_50_button.text=_t("+50% ✓","+50% ✓") if boost_percent==50 else _t("+50%","+50%")
	boost_button.disabled=phase not in ["march","returning"]
	boost_button.visible=phase in ["loading","march","returning"]
	boost_50_button.disabled=boost_button.disabled
	boost_50_button.visible=boost_button.visible
	cancel_button.text=_t("إنهاء","Finish") if phase=="burning" else _t("إلغاء","Cancel")

func _restart()->void:
	var index:=target_index
	cancel()
	begin(index)

func _abort(message:String)->void:
	cancel()
	if is_instance_valid(host):host._status_message(message)

func cancel()->void:
	if not active:return
	active=false;generation+=1;phase="idle";set_process(false)
	if is_instance_valid(model_loader):model_loader.release()
	model_loader=null
	_finish_warmup()
	for hero in actors:
		if is_instance_valid(hero):hero.free()
	actors.clear();tracks.clear();return_delays.clear();plan={}
	if is_instance_valid(damage_fx):damage_fx.free()
	damage_fx=null
	_restore_simulated_castle()
	boost_percent=0
	fire_fx=null
	_restore_road()
	if is_instance_valid(layer):
		layer.hide()
		layer.queue_free()
	layer=null;headline=null;detail=null
	progress=0;total_distance=0;blocked_seconds=0;target_index=-1

func _exit_tree()->void:
	if is_instance_valid(model_loader):model_loader.release()
	model_loader=null
	for worker in route_workers:
		if worker.is_started():worker.wait_to_finish()
	route_workers.clear()
	if is_instance_valid(damage_fx):
		damage_fx.restore()
		damage_fx.queue_free()
	_restore_simulated_castle(false)
	_finish_warmup()
	_restore_road()
