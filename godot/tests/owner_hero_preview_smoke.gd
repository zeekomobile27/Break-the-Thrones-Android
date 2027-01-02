extends SceneTree
const PANEL=preload("res://scripts/strategy/hero_panel.gd")
const START=1800000000000
class FakeSession extends Node:
	var progress:=0
	var level:=0
	var home:=1
	var chapter:=false
	var training:Variant=null
	var now:=START
	var last_req:Dictionary={}
	var fail_once:=false
	func hero_request(req:Dictionary)->Dictionary:
		await get_tree().process_frame
		var receipt:Variant=null
		if req.action!="open":
			last_req=req.duplicate()
			if fail_once:
				fail_once=false
				return {"ok":false,"error":"NETWORK_ERROR"}
			assert(req.expectedRevision==progress)
			match req.action:
				"recruit":assert(home>=2 and chapter);level=1
				"start_training":training={"startedAtMs":now,"readyAtMs":now+PANEL.DURATIONS[level],"targetLevel":level+1}
				"finish_training":assert(now>=training.readyAtMs);level=training.targetLevel;training=null
			progress+=1
			receipt={"requestId":req.requestId,"action":req.action,"replayed":false}
		var active:Variant=null
		if training!=null:active={ "startedAtMs":training.startedAtMs,"readyAtMs":training.readyAtMs,"targetLevel":training.targetLevel,"ready":now>=training.readyAtMs,"remainingMs":maxi(0,training.readyAtMs-now)}
		return {"ok":true,"hero":{"schemaVersion":1,"hero":"road-companion","revision":progress,"serverTimeMs":now,"homeTier":home,"minimumHome":2,"chapterComplete":chapter,"recruitAvailable":level==0 and home>=2 and chapter,"level":level,"maxLevel":3,"lockedCompanions":2,"training":active,"trainingDurationMs":PANEL.DURATIONS.get(level,0) if training==null else 0,"receipt":receipt}}

func _initialize()->void:call_deferred("_run")
func _settle()->void:
	for i in 4:await process_frame
const A=preload("res://scripts/strategy/overnight_assets.gd")
const IMAGE=preload("res://scripts/strategy/hero_living_portrait.gd")
func _wait_portrait(panel:Control)->void:
	var end:=Time.get_ticks_msec()+20000
	while Time.get_ticks_msec()<end:
		if is_instance_valid(panel.preview) and panel.preview.ready_for_display and is_instance_valid(panel.preview.hall_camera):return
		await create_timer(.05).timeout
	assert(false,"Actual portrait or approved hall unavailable")
func _run()->void:
	root.size=Vector2i(720,1280 if OS.get_environment("LOTV_VISUAL_VIEWPORT_HEIGHT")=="1280" else 1600)
	var fake:=FakeSession.new()
	fake.home=2
	fake.chapter=true
	fake.level=1
	fake.progress=1
	root.add_child(fake)
	var panel:=PANEL.new()
	root.add_child(panel)
	assert(not is_instance_valid(panel.preview))
	var first_started:=Time.get_ticks_usec()
	panel.open_for(fake,"ar")
	var first_open_us:=Time.get_ticks_usec()-first_started
	assert(panel.visible and root.disable_3d and panel.preview.hall==null and not panel.close_button.disabled,"The modal must appear before any cold hall build or server receipt")
	await _wait_portrait(panel)
	await _settle()
	var view:Control=panel.preview
	var hall:Node3D=view.hall
	var camera:Camera3D=view.hall_camera
	var camera_transform:=camera.transform
	var old_size:Vector2i=view.hall_viewport.size
	var capture_count:int=view.hall_capture_count
	assert(root.disable_3d and view.hall_viewport.own_world_3d and view.hall_viewport.get_world_3d()!=root.get_world_3d())
	assert(view.hall_viewport.render_target_update_mode in [SubViewport.UPDATE_DISABLED,SubViewport.UPDATE_ONCE])
	assert(root.get_node_or_null("CompanionPreviewLoader")==null)
	var previous_texture:Texture2D
	for i in 4:
		panel._choose_slot(i)
		await _wait_portrait(panel)
		await _settle()
		assert(panel.preview==view and view.hall==hall and view.hall_capture_count==capture_count)
		assert(view.hall_viewport.size==old_size and camera.transform==camera_transform)
		assert(view.slot==i and view.selected_texture!=null and view.selected_texture!=previous_texture)
		assert(view.selected_texture.get_size()==(Vector2(1278,1230) if i==0 else Vector2(1024,1536)))
		assert(view.portrait_material.get_shader_parameter("hero_slot")==i)
		assert(view.find_children("*","Skeleton3D",true,false).is_empty())
		assert(view.find_children("*","AnimationPlayer",true,false).is_empty())
		assert(view.find_children("*","MeshInstance3D",true,false).size()==13)
		assert(not view.has_method("_rotate_display") and not view.has_method("toggle_walk"))
		assert(view.portrait.mouse_filter==Control.MOUSE_FILTER_IGNORE)
		assert(Rect2(Vector2.ZERO,view.size).encloses(Rect2(view.portrait.position,view.portrait.size)))
		# Retain original art aspect/overscan while grounding each posture.
		var source:Rect2=view.portrait_source_rect
		var anchor:Vector2=source.position+source.size*IMAGE.BODY_ANCHORS[i]
		assert(absf(source.size.x/source.size.y-float(view.selected_texture.get_width())/float(view.selected_texture.get_height()))<.001)
		assert(absf(anchor.y-view.podium_anchor.y)<1.0)
		assert(absf(anchor.x-view.podium_anchor.x)<view.size.x*.09)
		assert(view.contact_shadows.contacts.size()==IMAGE.FOOT_CONTACTS[i].size())
		for j in view.contact_shadows.contacts.size():
			assert(view.contact_shadows.contacts[j].is_equal_approx(source.position+source.size*IMAGE.FOOT_CONTACTS[i][j]))
		if i==3:
			assert(source.size.x>=minf(view.size.x*.77,(view.podium_anchor.y-48.0)/(IMAGE.BODY_ANCHORS[3].y+IMAGE.PORTRAIT_PAD)*2.0/3.0)-1.0 and anchor.x>=view.size.x*.43,"Sun knight body must move toward podium centre, not centre its broad cape")
		print("PORTRAIT_ANCHOR slot=",i," source=",source," anchor=",anchor," stage=",view.size," podium=",view.podium_anchor)
		previous_texture=view.selected_texture
	var before:Dictionary=panel.snapshot.duplicate(true)
	var received:Array=[]
	panel.palace_trial_requested.connect(func():received.append(true))
	panel._request_palace_trial()
	assert(received.is_empty())
	panel.trial_unlock_button.pressed.emit()
	await _settle()
	assert(panel.trial_claimed and panel.trial_unlock_button.disabled and not panel.trial_attack_button.disabled)
	assert(panel.collection.text.contains("4") and panel.snapshot==before and fake.last_req.is_empty())
	panel.trial_attack_button.pressed.emit()
	assert(received.size()==1)
	panel._choose_slot(0)
	await _wait_portrait(panel)
	await _settle()
	var phase:float=view.motion_time
	await create_timer(.25).timeout
	assert(view.motion_time>phase)
	panel.help_button.pressed.emit()
	await _settle()
	assert(panel.hero_stage_holder.has_node("HeroDetailsOverlay") and not view.is_processing())
	phase=view.motion_time
	await create_timer(.2).timeout
	assert(view.motion_time==phase)
	panel._show_detail("help")
	await _settle()
	assert(view.is_processing() and not panel.hero_stage_holder.has_node("HeroDetailsOverlay"))
	panel.close()
	await _settle()
	assert(not root.disable_3d and not is_instance_valid(view) and not is_instance_valid(hall) and not is_instance_valid(panel.preview))
	assert(panel.snapshot==before and fake.last_req.is_empty())
	assert(panel.hall_mesh_cache.has("scene"))
	var cached_scene:PackedScene=panel.hall_mesh_cache.scene
	var reopen_started:=Time.get_ticks_usec()
	panel.open_for(fake,"ar")
	var reopen_open_us:=Time.get_ticks_usec()-reopen_started
	await _wait_portrait(panel)
	await _settle()
	assert(panel.preview.hall!=null and panel.hall_mesh_cache.scene==cached_scene)
	print("HALL_RESPONSIVE_OPEN cold_ui_us=",first_open_us," repeat_ui_us=",reopen_open_us," exact_scene_reused=true")
	# Rapid close during a fresh texture request must never leave the world
	# disabled or deliver a portrait to the closed modal.
	panel._choose_slot(1)
	panel.close()
	assert(not root.disable_3d and not panel.visible)
	for i in 10:await process_frame
	panel.clear_session()
	assert(panel.hall_mesh_cache.is_empty())
	assert(not panel.trial_claimed)
	panel.queue_free()
	fake.queue_free()
	previous_texture=null
	await _settle()
	# Independent 3D source contract. These real gameplay GLBs are still
	# skinned and articulated; NOT instantiated by the roster above.
	for i in 4:
		var packed:PackedScene=load(A.HERO_PATHS[i])
		assert(packed!=null)
		var actor:Node3D=packed.instantiate()
		root.add_child(actor)
		var rigs:=actor.find_children("*","Skeleton3D",true,false)
		assert(rigs.size()>=1)
		var sk:Skeleton3D=rigs[0]
		assert(sk.get_bone_count()==67 if i==0 else sk.get_bone_count()>=12)
		if i==0:
			assert(sk.find_bone("head")>=0 and sk.find_bone("wrist.L")>=0 and sk.find_bone("cape_lower")>=0 and sk.find_bone("finger2-2.L")>=0)
		var skinned_count:=0
		for mesh in actor.find_children("*","MeshInstance3D",true,false):
			if mesh.skin!=null:skinned_count+=1
		assert(skinned_count>0)
		var animator:AnimationPlayer
		for child in actor.find_children("*","AnimationPlayer",true,false):
			if child.has_animation("HeroIdle") and child.has_animation("HeroWalk"):animator=child;break
		assert(animator!=null)
		for clip in ["HeroIdle","HeroWalk"]:
			var anim:=animator.get_animation(clip)
			assert(anim.length>.15 and anim.get_track_count()>2)
			animator.play(clip)
			animator.seek(.02,true)
			var pose:Array[Transform3D]=[]
			for bone in sk.get_bone_count():pose.append(sk.get_bone_pose(bone))
			animator.seek(minf(anim.length*.43,.42),true)
			var changed:=0
			for bone in sk.get_bone_count():
				if not pose[bone].is_equal_approx(sk.get_bone_pose(bone)):changed+=1
			assert(changed>=2,"Actual authored gameplay animation is not articulated")
		if i==2:
			var a:Node3D=actor.find_child("SwordFXStart",true,false)
			var b:Node3D=actor.find_child("SwordFXEnd",true,false)
			assert(a!=null and b!=null and a.global_position.distance_to(b.global_position)>.01)
		actor.queue_free()
		await _settle()
	await create_timer(.25).timeout
	print("PASS exact four living portraits, static hall, no 3D hero or rotation in UI, local-only practice, original articulated gameplay rigs preserved")
	quit()
