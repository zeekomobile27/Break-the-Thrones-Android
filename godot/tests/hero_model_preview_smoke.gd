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
func _wait_model(panel:Control)->void:
	var end:=Time.get_ticks_msec()+12000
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
	assert(pic.get_size()==Vector2i(720,1600))
	assert(pic.save_png(folder.path_join(file))==OK)
func _run()->void:
	assert(ResourceLoader.exists(MODEL.MODEL))
	folder=OS.get_environment("LOTV_VISUAL_REVIEW_DIR")
	if not folder.is_empty():DirAccess.make_dir_recursive_absolute(folder)
	root.size=Vector2i(720,1600)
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
	await _wait_model(panel)
	var instance:Control=panel.preview
	var vp:SubViewport=instance.viewport
	assert(vp.own_world_3d and vp.get_world_3d()!=root.get_world_3d() and vp.render_target_update_mode==SubViewport.UPDATE_WHEN_VISIBLE)
	var skeletons:Array[Node]=instance.preview_instance.find_children("*","Skeleton3D",true,false)
	var sizes:Array=[]
	var horse:Skeleton3D
	for s in skeletons:
		sizes.append(s.get_bone_count())
		if s.get_bone_count() in [32,196] and s.find_bone("Head")>=0:horse=s
	sizes.sort()
	assert(sizes in [[32,163],[196]] and is_instance_valid(horse),"actual mounted bone hierarchy")
	var head:=horse.find_bone("Head")
	assert(head>=0)
	var q:=horse.get_bone_pose_rotation(head)
	await create_timer(.55).timeout
	assert(not q.is_equal_approx(horse.get_bone_pose_rotation(head)),"genuine horse idle not animated")
	assert(instance.preview_player.is_playing())
	var tinted:=0
	for node in instance.preview_instance.find_children("*","MeshInstance3D",true,false):
		var mesh:=node as MeshInstance3D
		if not str(mesh.name).contains("Bay_Horse"):continue
		for i in mesh.mesh.get_surface_count():
			var original:=mesh.mesh.surface_get_material(i) as StandardMaterial3D
			if original==null or original.resource_name not in ["Coat","Hair"]:continue
			var local:=mesh.get_surface_override_material(i) as StandardMaterial3D
			assert(local!=null and local!=original and local.albedo_texture==original.albedo_texture and local.albedo_color!=original.albedo_color)
			tinted+=1
	assert(tinted==2)
	await _snap("hero-mounted-ar.png")
	panel._render()
	await _settle()
	assert(panel.preview==instance and instance.viewport==vp,"receipt redraw reallocated 3D viewport")
	panel._choose_slot(1)
	await _settle()
	assert(not is_instance_valid(instance) and not is_instance_valid(vp),"previous slot retained GPU viewport")
	assert(not is_instance_valid(panel.preview) or panel.preview.model_path==PANEL.ASSETS.hero_path(1))
	await _snap("hero-mounted-locked-ar.png")
	panel.open_for(fake,"en")
	await _wait_model(panel)
	await _snap("hero-mounted-en.png")
	var vp2:SubViewport=panel.preview.viewport
	panel.close()
	await _settle()
	assert(not is_instance_valid(panel.preview) and not is_instance_valid(vp2))
	assert(not panel.visible and panel.snapshot.level==1 and fake.last_req.is_empty())
	# Open/close even before the async model request can complete.
	panel.open_for(fake,"ar")
	await _settle()
	panel.close()
	await _settle()
	var deadline:=Time.get_ticks_msec()+15000
	var loader:Node=root.get_node_or_null("CompanionPreviewLoader")
	assert(is_instance_valid(loader))
	while loader.loading and Time.get_ticks_msec()<deadline:
		await create_timer(.05).timeout
	assert(not loader.loading and loader.waiting.is_empty() and not loader.is_processing())
	assert(not is_instance_valid(panel.preview))
	panel.queue_free()
	fake.queue_free()
	loader.queue_free()
	await _settle()
	# Allow deferred RenderingServer cleanup before SceneTree teardown.
	await create_timer(.25).timeout
	print("PASS on-demand actual mounted 3D hero; two articulated skeletons and idle motion, no viewport on locked slot/close; no server mutation")
	quit()
