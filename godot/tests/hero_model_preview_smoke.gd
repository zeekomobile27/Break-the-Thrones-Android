extends "res://tests/hero_panel_smoke.gd"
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
	assert(not is_instance_valid(panel.preview) and not is_instance_valid(vp),"locked slot retained GPU viewport")
	await _snap("hero-mounted-locked-ar.png")
	panel.open_for(fake,"en")
	await _wait_model(panel)
	await _snap("hero-mounted-en.png")
	var vp2:SubViewport=panel.preview.viewport
	panel.close()
	await _settle()
	assert(not is_instance_valid(panel.preview) and not is_instance_valid(vp2))
	assert(not panel.visible and panel.snapshot.level==1 and fake.last_req.is_empty())
	print("PASS on-demand actual mounted 3D hero; two articulated skeletons and idle motion, no viewport on locked slot/close; no server mutation")
	quit()
