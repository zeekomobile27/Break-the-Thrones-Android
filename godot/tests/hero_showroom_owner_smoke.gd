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
const MODEL=preload("res://scripts/strategy/hero_model_preview.gd")
var folder:=""
var review_height:=1600
func _wait_model(panel:Control)->void:
	var end:=Time.get_ticks_msec()+20000
	while Time.get_ticks_msec()<end:
		if is_instance_valid(panel.preview) and panel.preview.ready_for_display:return
		await create_timer(.07).timeout
	assert(false,"Mounted 3D preview failed to load actual asset")
func _snap(file:String)->void:
	if folder.is_empty() or DisplayServer.get_name()=="headless":return
	for i in 3:
		await process_frame
		await RenderingServer.frame_post_draw
	var pic:=root.get_texture().get_image()
	assert(pic.get_size()==Vector2i(720,review_height))
	assert(pic.save_png(folder.path_join(file))==OK)
func _run()->void:
	assert(ResourceLoader.exists(MODEL.MODEL))
	folder=OS.get_environment("LOTV_VISUAL_REVIEW_DIR")
	if not folder.is_empty():DirAccess.make_dir_recursive_absolute(folder)
	var requested_height:=OS.get_environment("LOTV_VISUAL_VIEWPORT_HEIGHT")
	if requested_height=="1280":review_height=1280
	root.size=Vector2i(720,review_height)
	var fake:=FakeSession.new()
	fake.home=2
	fake.chapter=true
	fake.level=1
	fake.progress=1
	root.add_child(fake)
	var panel:=PANEL.new()
	root.add_child(panel)
	assert(not is_instance_valid(panel.preview))
	panel.open_for(fake,"ar")
	assert(root.disable_3d,"opaque hero did not pause covered 3D world rendering")
	await _wait_model(panel)
	var view:Control=panel.preview
	print("SHOWROOM native view=",view.size," stage=",panel.hero_stage_holder.size," camera aspect=",float(view.size.x)/view.size.y)
	assert(view.on_foot and view.preview_player.is_playing() and view.supports_walk())
	assert(str(view.loop_clip).contains("HeroIdle"))
	var bones:Array[Node]=view.preview_instance.find_children("*","Skeleton3D",true,false)
	assert(bones.size()==1 and bones[0].get_bone_count()==67)
	var sk:Skeleton3D=bones[0]
	var head:=sk.find_bone("head")
	var q:=sk.get_bone_pose_rotation(head)
	var cape:=sk.find_bone("cape_lower")
	assert(cape>=0 and sk.find_bone("cape_mid")>=0 and sk.find_bone("finger2-2.L")>=0)
	var cape_q:=sk.get_bone_pose_rotation(cape)
	await create_timer(.4).timeout
	assert(not cape_q.is_equal_approx(sk.get_bone_pose_rotation(cape)),"actual wind cape joint did not move")
	assert(not q.is_equal_approx(sk.get_bone_pose_rotation(head)),"actual idle joint did not move")
	var vp:SubViewport=view.viewport
	assert(vp.own_world_3d and vp.get_world_3d()!=root.get_world_3d())
	assert(is_instance_valid(view.showroom) and view.showroom.find_children("*","MeshInstance3D",true,false).size()==13)
	assert(view.showroom.has_node("CurvedDistantOpening"))
	assert(panel.hero_stage_holder.has_node("HeroOrnateStageBorder"))
	assert(panel.body.has_node("HeroReadinessAndGearFooter"))
	assert(panel.hero_stage_holder.get_node("HeroCentralPreview").size.x>=panel.hero_stage_holder.size.x-1)
	var camera:Camera3D=view.display_camera
	assert(is_instance_valid(view.model_facing) and absf(absf(view.model_facing.rotation.y)-PI)<.001,"Original model needs the verified 180-degree correct front")
	var head_on:Vector3=view.model_facing.global_basis*MODEL.ASSETS.hero_authored_front(MODEL.MODEL)
	var towards_camera:Vector3=camera.global_position-view.model_facing.global_position
	towards_camera.y=0
	assert(head_on.normalized().dot(towards_camera.normalized())>.90,"Default pose not front-facing")
	var before:=camera.transform
	view._rotate_display(.35)
	assert(absf(view.showroom.rotation.y-view.display_yaw)<.001)
	assert(not camera.transform.is_equal_approx(before) and camera.get_world_3d()!=root.get_world_3d())
	view._rotate_display(-.35)
	await _snap("owner-hero-idle-ar.png")
	panel.help_button.pressed.emit()
	await _settle()
	assert(panel.hero_stage_holder.has_node("HeroDetailsOverlay") and is_instance_valid(panel.preview_motion_button))
	assert(panel.preview_motion_button.visible)
	panel.preview_motion_button.pressed.emit()
	await _settle()
	assert(not panel.hero_stage_holder.has_node("HeroDetailsOverlay") and panel.preview==view)
	assert(str(view.loop_clip).contains("HeroWalk"))
	var wrist:=sk.find_bone("wrist.L")
	q=sk.get_bone_pose_rotation(wrist)
	await create_timer(.35).timeout
	assert(not q.is_equal_approx(sk.get_bone_pose_rotation(wrist)),"actual walk joint did not move")
	await _snap("owner-hero-walk-ar.png")
	panel.help_button.pressed.emit()
	await _settle()
	assert(is_instance_valid(panel.preview_motion_button) and panel.preview_motion_button.visible)
	panel.preview_motion_button.pressed.emit()
	await _settle()
	assert(not panel.hero_stage_holder.has_node("HeroDetailsOverlay") and str(view.loop_clip).contains("HeroIdle"))
	panel._render()
	await _settle()
	assert(panel.preview==view and view.viewport==vp,"receipt redraw recreated preview")
	panel._choose_slot(1)
	await _settle()
	assert(not is_instance_valid(view) and not is_instance_valid(vp))
	assert(not is_instance_valid(panel.preview) or panel.preview.model_path==PANEL.ASSETS.hero_path(1))
	panel.open_for(fake,"en")
	await _wait_model(panel)
	await _snap("owner-hero-idle-en.png")
	panel.close()
	await _settle()
	assert(not root.disable_3d,"closing hero failed to restore world rendering")
	assert(not is_instance_valid(panel.preview) and fake.last_req.is_empty() and panel.snapshot.level==1 and panel.snapshot.lockedCompanions==2)
	panel.open_for(fake,"ar")
	await _settle()
	panel.close()
	await _settle()
	var loader:Node=root.get_node_or_null("CompanionPreviewLoader")
	assert(is_instance_valid(loader))
	var deadline:=Time.get_ticks_msec()+15000
	while loader.loading and Time.get_ticks_msec()<deadline:await create_timer(.05).timeout
	assert(not loader.loading and loader.waiting.is_empty() and not loader.is_processing())
	panel.queue_free()
	fake.queue_free()
	loader.queue_free()
	await _settle()
	await create_timer(.25).timeout
	print("PASS approved showroom + single owner 3D hero; true 67-joint idle and walk, isolated orbit, locked slots and no receipt changes")
	quit()
