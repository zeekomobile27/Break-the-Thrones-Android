extends "res://tests/occupied_village_stress.gd"
## CPU-only test, real production scene and synthetic offline receipts.
## Only two test subclasses wrap existing methods. Fixed logical delta;
## never interpret elapsed method timings as rendered frames or phone FPS.
const ProfiledLive=preload("res://tests/profiled_live_scene_review.gd")
const DT:=1.0/60.0
var direct_samples:Dictionary={}
var actors:Array[Node3D]=[]

func _record(key:String,elapsed:int)->void:
	if not direct_samples.has(key):direct_samples[key]=[]
	direct_samples[key].append(elapsed)

func _input_profile(event:InputEvent)->void:
	var start:=Time.get_ticks_usec()
	root.push_input(event,true)
	_record("input_dispatch",Time.get_ticks_usec()-start)

func _touch(index:int,at:Vector2,pressed:bool)->void:
	var event:=InputEventScreenTouch.new()
	event.index=index
	event.position=at
	event.pressed=pressed
	_input_profile(event)

func _drag(index:int,from:Vector2,to:Vector2)->void:
	var event:=InputEventScreenDrag.new()
	event.index=index
	event.position=to
	event.relative=to-from
	_input_profile(event)

func _disable_auto_process()->void:
	scene.set_process(false)
	scene.private_court.set_process(false)
	scene.private_court.estate.set_process(false)
	if is_instance_valid(scene.distant_architecture_review):scene.distant_architecture_review.set_process(false)
	for node in scene.find_children("*","Node3D",true,false):
		if node is ValleyAvatarVisual:
			actors.append(node)
			node.set_process(false)
	var horse:Node3D=scene.private_court.estate.horse_root
	if is_instance_valid(horse):
		actors.append(horse)
		horse.set_process(false)

func _step()->void:
	var start:=Time.get_ticks_usec()
	scene._process(DT)
	var fixed:Control=scene.private_court
	if scene.private_view:
		fixed._process(DT)
		var estate_start:=Time.get_ticks_usec()
		fixed.estate._process(DT)
		_record("private_estate_life_process",Time.get_ticks_usec()-estate_start)
	if is_instance_valid(scene.distant_architecture_review):
		var r:Node3D=scene.distant_architecture_review
		r.set_process(false)
		var lod_start:=Time.get_ticks_usec()
		r.update_mode()
		_record("distant_policy_update",Time.get_ticks_usec()-lod_start)
	var actor_start:=Time.get_ticks_usec()
	for actor in actors:
		if actor.can_process() and actor.is_visible_in_tree():
			actor._process(DT)
	_record("ambient_script_callbacks",Time.get_ticks_usec()-actor_start)
	_record("manual_script_step_total",Time.get_ticks_usec()-start)
	# Real CanvasItem queued draw callbacks can execute between these
	# process events even headless. If unavailable, report zero samples.
	await process_frame

func _summary(samples:Dictionary)->Dictionary:
	var result:Dictionary={}
	for key in samples:
		var sorted:Array=samples[key].duplicate()
		sorted.sort()
		if sorted.is_empty():continue
		var total:=0
		for value in sorted:total+=int(value)
		var n:=sorted.size()
		result[key]={"calls":n,"total_us":total,"p50_us":sorted[(n-1)/2],"p95_us":sorted[ceili(.95*n)-1],"max_us":sorted[-1]}
	return result

func _begin_stage()->void:
	direct_samples.clear()
	scene.cpu_samples.clear()
	scene.private_court.cpu_samples.clear()
	scene.profile_enabled=true
	scene.private_court.profile_enabled=true

func _end_stage(label:String)->void:
	scene.profile_enabled=false
	scene.private_court.profile_enabled=false
	print("CPU_ROUTE ",label," ",JSON.stringify({"direct":_summary(direct_samples),
		"live":_summary(scene.cpu_samples),"private":_summary(scene.private_court.cpu_samples)}))

func _idle(label:String,count:int)->void:
	_begin_stage()
	for i in count:await _step()
	_end_stage(label)

func _pan(label:String)->void:
	var center:Vector2=root.get_visible_rect().get_center()
	var before:Vector2=scene.private_court.target if scene.private_view else Vector2(scene.desired_focus.x,scene.desired_focus.z)
	var point:=center
	_begin_stage()
	_touch(0,point,true)
	for i in 12:
		var next:=point+Vector2(15,-9)
		_drag(0,point,next)
		point=next
		await _step()
	_touch(0,point,false)
	await _step()
	var after:Vector2=scene.private_court.target if scene.private_view else Vector2(scene.desired_focus.x,scene.desired_focus.z)
	assert(before.distance_to(after)>.01,"Actual drag did not move camera target")
	_end_stage(label)

func _pinch(label:String)->void:
	var center:Vector2=root.get_visible_rect().get_center()
	var a:=center+Vector2(-70,0)
	var b:=center+Vector2(70,0)
	var before:float=scene.private_court.estate_camera.size if scene.private_view else scene.desired_distance
	_begin_stage()
	_touch(0,a,true)
	_touch(1,b,true)
	for i in 12:
		var next_a:=a-Vector2(4,0)
		var next_b:=b+Vector2(4,0)
		_drag(0,a,next_a)
		_drag(1,b,next_b)
		a=next_a
		b=next_b
		await _step()
	_touch(0,a,false)
	_touch(1,b,false)
	await _step()
	var after:float=scene.private_court.estate_camera.size if scene.private_view else scene.desired_distance
	assert(after<before,"Actual two-pointer gesture did not zoom in")
	_end_stage(label)

func _run()->void:
	assert(DisplayServer.get_name()=="headless","This CPU audit intentionally does not claim renderer/GPU results")
	root.size=Vector2i(720,1600)
	await process_frame
	scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	scene.set_script(ProfiledLive)
	session=OfflineStressSession.new()
	scene.add_child(session)
	session.verified=true
	scene.session=session
	scene.boot_snapshot=_receipt(false)
	root.add_child(scene)
	await process_frame
	assert(scene.private_view and scene.world_ready)
	scene._strategy_ready(_receipt(true))
	assert(scene.snapshot.memberCount==100 and scene.private_view)
	await process_frame
	_disable_auto_process()
	assert(actors.size()>4)
	var fixed:Control=scene.private_court
	fixed._stop_motion()
	fixed._sync_estate_camera(1.0)
	for i in 10:await _step()
	var private_basis:Basis=fixed.estate_camera.global_basis
	await _idle("private-idle",30)
	await _pan("private-pan")
	await _idle("private-glide-settle",60)
	await _pinch("private-pinch")
	await _idle("private-pinch-settle",30)
	assert(fixed.estate_camera.global_basis.is_equal_approx(private_basis))
	scene._show_village()
	scene.desired_focus=scene.lots[44].position
	scene.desired_distance=24.0
	scene._sync_camera(1.0)
	var outdoor_basis:Basis=scene.camera.global_basis
	for i in 10:await _step()
	await _idle("outside-owner-idle",30)
	await _pan("outside-owner-pan")
	await _idle("outside-owner-glide-settle",60)
	await _pinch("outside-owner-pinch")
	await _idle("outside-owner-pinch-settle",30)
	scene._stop_camera_motion()
	scene.desired_focus=Vector3.ZERO
	scene.desired_distance=scene.ZOOM_MAX
	scene._sync_camera(1.0)
	for i in 10:await _step()
	assert(is_instance_valid(scene.distant_architecture_review) and scene.distant_architecture_review.active)
	await _idle("outside-overview-idle",30)
	await _pan("outside-overview-pan")
	await _idle("outside-overview-glide-settle",60)
	assert(scene.camera.global_basis.is_equal_approx(outdoor_basis))
	assert(session.attempted_network==0 and session.requests.is_empty())
	print("PASS CPU_ROUTE actual touch/pinch/idle private + occupied100 exterior, approved fixed bases, native frustum/GPU unavailable in headless, no backend traffic")
	quit(0)
