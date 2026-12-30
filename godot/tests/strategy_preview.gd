extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var scene = load("res://scenes/strategy/village.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	assert(scene != null and scene.get_script() != null)
	assert(scene.lots.size()==100)
	assert(scene.npc_homes.size()==20)
	assert(scene.relocation_plots.size()==80)
	assert(scene.lots.size()+scene.npc_homes.size()+scene.relocation_plots.size()==200)
	var reserve_landmarks:=0
	for landmark in scene.landmarks:
		if landmark.kind=="relocation":reserve_landmarks+=1
	assert(reserve_landmarks==80)
	var markers:MultiMeshInstance3D=scene.root_geometry.get_node("FutureRelocationVacantSites/SharedVacantRelocationBoundaryStones")
	assert(markers.multimesh.instance_count==640)
	# Every previous authoritative seat and both axes of its footprint
	# are unchanged. New neutral reserves cannot overlap any player/NPC.
	for i in scene.lots.size():
		var row:int=i/10
		var col:int=i%10
		var expected:=Vector3((float(col)-4.5)*13.5+(-14.75 if col<5 else 14.75),0,(float(row)-4.5)*14.0)
		assert(scene.lots[i].id==i+1 and scene.lots[i].position==expected)
	for i in scene.relocation_plots.size():
		var p:Vector3=scene.relocation_plots[i]
		assert(p.y==0 and absf(p.x)+6.2<=128.0 and absf(p.z)+5.5<=121.0)
		for lot in scene.lots:
			var at:Vector3=lot.position
			assert(absf(at.x-p.x)>=12.4 or absf(at.z-p.z)>=11.0)
		for home in scene.npc_homes:
			var at:Vector3=home.position
			assert(absf(at.x-p.x)>10.5 or absf(at.z-p.z)>10.0)
		for j in range(i+1,scene.relocation_plots.size()):
			var at:Vector3=scene.relocation_plots[j]
			assert(absf(at.x-p.x)>=12.4 or absf(at.z-p.z)>=11.0)
	# Reserve homes never exist in the authoritative lots array.
	assert(scene.lots.size()==scene.LOT_COUNT and scene.RELOCATION_COUNT==80)
	print("PASS 200 sites: 100 unchanged authoritative plots, 20 NPC homes, 80 separate empty read-only reserves, no parcel overlaps, 640 shared stone markers")

	for lot in scene.lots:
		assert(lot.tier==0)
	for i in scene.npc_homes.size():
		for j in range(i+1,scene.npc_homes.size()):
			assert(scene.npc_homes[i].position.distance_to(scene.npc_homes[j].position)>11)
		for lot in scene.lots:
			var a: Vector3 = scene.npc_homes[i].position
			var b: Vector3 = lot.position
			assert(absf(a.x-b.x)>9.5 or absf(a.z-b.z)>9.0)
	# The royal compound is genuinely imported 3D and occupies public space;
	# every parcel remains at least one full plot half-width outside its walls.
	assert(scene.royal_palace != null and scene.royal_palace.position.is_equal_approx(Vector3.ZERO))
	var palace_box:AABB=scene._model_local_bounds(scene.royal_palace)
	assert(palace_box.size.x>=25 and palace_box.size.y>=17 and palace_box.size.z>=29)
	for plot in scene.lots:
		var plot_pos:Vector3=plot.position
		assert(absf(plot_pos.x)>=palace_box.size.x*.5+6.2 or absf(plot_pos.z)>=palace_box.size.z*.5+5.5)
	for i in scene.lots.size():
		for j in range(i+1,scene.lots.size()):
			var a:Vector3=scene.lots[i].position
			var b:Vector3=scene.lots[j].position
			assert(absf(a.x-b.x)>=12.4 or absf(a.z-b.z)>=11)
	var markets:=0
	for landmark in scene.landmarks:
		if landmark.kind=="market":markets+=1
	assert(markets==6)
	var waters:Node3D=scene.root_geometry.get_node("RoyalWaterGardens")
	for label in ["PalaceRillWest","PalaceRillEast","RipplingFountainBasin","MovingRoyalFountainJets"]:
		var surface:MeshInstance3D=waters.get_node(label)
		assert(surface.mesh.get_surface_count()==1)
		assert(surface.material_override is ShaderMaterial and "TIME" in surface.material_override.shader.code)
		# Every active water surface stays inside the palace court.
		var water_box:=surface.get_aabb()
		assert(water_box.position.x>-11.0 and water_box.end.x<11.0)
		assert(water_box.position.z>0.0 and water_box.end.z<13.0)
	var spray:CPUParticles3D=waters.get_node("FountainSpray")
	assert(spray.emitting and spray.amount<=72 and spray.initial_velocity_max>0 and spray.gravity.y<0)
	assert(not waters.has_node("FlowingPalaceRiver"))
	assert(not waters.has_node("RoyalRiverStoneBanks"))
	assert(waters.get_child_count()==5) # no outside banks or bridge geometry
	print("PASS animated royal courtyard: twin rills and fountain retained; exterior canal, banks and bridges absent")
	print("PASS central 3D royal compound and full market; all 100 plots and 20 NPC houses retain clearance, 80 non-overlapping future sites")
	assert(scene.HOME_LEVELS.size()==5)
	assert(scene.HOME_LEVELS[0].resource_path != scene.HOME_LEVELS[1].resource_path)
	assert(scene.HOME_LEVELS[1].resource_path != scene.HOME_LEVELS[2].resource_path)
	# Shared plot coordinate plan remains exactly the one approved by the owner.
	assert(scene.lots[0].position == Vector3(-75.5,0,-63))
	assert(scene.lots[99].position == Vector3(75.5,0,63))
	assert(scene.wall_material.albedo_texture != null)
	assert(scene.floor_material.albedo_texture != null)
	assert(scene.floor_material.albedo_texture.get_image().has_mipmaps())
	assert(scene.wall_material.albedo_texture.get_image().has_mipmaps())
	print("PASS actual imported stone and ground images contain mip levels")
	print("Shared wall texture: ", scene.wall_material.albedo_texture.resource_path)
	print("Shared earth texture: ", scene.floor_material.albedo_texture.resource_path)
	var names := {}
	for plot in scene.lots:
		assert(not names.has(plot.id))
		names[plot.id]=true
	scene._select(54)
	var before: int = scene.lots[54].tier
	scene.lots[54].tier=mini(before+1,3)
	scene._build_plot(54)
	assert(scene.lots[54].visual.get_child_count()>0)
	scene._zoom(100.0)
	assert(scene.desired_distance==scene.ZOOM_MAX)
	scene._zoom(0.001)
	assert(scene.desired_distance==scene.ZOOM_MIN)
	# Simulate an entire mobile gesture, including twist, zoom and elevation.
	scene.desired_distance=60.0
	scene.fingers={0:Vector2(220,400),1:Vector2(420,400)}
	scene._reset_gesture()
	scene.fingers[0]=Vector2(170,400)
	scene.fingers[1]=Vector2(470,400)
	scene._update_gesture()
	assert(scene.desired_distance<60.0)
	var old_yaw:float=scene.yaw
	scene.fingers[0]=Vector2(195,325)
	scene.fingers[1]=Vector2(445,475)
	scene._update_gesture()
	assert(is_equal_approx(old_yaw,scene.yaw))
	var old_pitch:float=scene.pitch
	scene.fingers[0]+=Vector2(0,75)
	scene.fingers[1]+=Vector2(0,75)
	scene._update_gesture()
	assert(is_equal_approx(scene.pitch,old_pitch))
	scene.fingers.clear()
	scene._reset_gesture()
	assert(not scene.gesture_active)
	scene._sync_camera(1.0)
	assert(scene.camera.position.y>=1.15)
	var terrain:Node=scene.root_geometry.get_child(0)
	var found_material:ShaderMaterial=null
	for node in terrain.find_children("*","MeshInstance3D",true,false):
		assert(node.material_override is ShaderMaterial)
		if found_material==null:
			found_material=node.material_override
		assert(node.material_override==found_material)
	assert(found_material!=null and found_material.resource_name=="ContinuousValleyTerrain")
	assert(found_material.get_shader_parameter("earth_tex")!=null)
	assert(found_material.get_shader_parameter("grass_tex")!=null)
	assert(found_material.get_shader_parameter("rock_tex")!=null)
	print("PASS terrain shares continuous world-space blended earth, grass and cliff material")
	assert(scene.root_geometry.has_node("SharedLowCostValleyGroundcover"))
	var grass:MultiMeshInstance3D=scene.root_geometry.get_node("SharedLowCostValleyGroundcover")
	assert(grass.multimesh.instance_count>100 and grass.multimesh.instance_count<=480)
	print("PASS fixed camera angle, pinch and pan, bounded zoom and shared 3D groundcover")
	print("PASS 100 empty player plots, 20 scattered separate system homes, 80 reserve plots, five independent home levels, real vegetation, bounded camera")
	quit()

