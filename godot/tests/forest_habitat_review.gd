extends SceneTree
## Review-only forest grove on actual outside terrain. No live unlocks,
## animals, harvesting, route through reserves, or server writes.
var scene:Node3D
func _initialize()->void:call_deferred("_run")
func _run()->void:
	root.size=Vector2i(720,1600)
	scene=load("res://scenes/strategy/village.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	var points:Variant=JSON.parse_string(FileAccess.get_file_as_string(OS.get_environment("LOTV_FOREST_LAYOUT")))
	assert(points.review_only)
	var by_species:Dictionary={0:[],2:[],3:[]}
	var positions:Array[Vector3]=[]
	for record in points.candidate_locations:
		var p:=Vector3(record.x,record.y,record.z)
		assert(absf(p.x)>=10.0 and p.z>=127.5)
		for lot in scene.lots:assert(absf(lot.position.x-p.x)>=7.8 or absf(lot.position.z-p.z)>=7.3)
		for reserve in scene.relocation_plots:assert(absf(reserve.x-p.x)>=7.8 or absf(reserve.z-p.z)>=7.3)
		for other in positions:assert(Vector2(other.x-p.x,other.z-p.z).length()>=5.199)
		positions.append(p)
		by_species[int(record.kind)].append(Transform3D(Basis(Vector3.UP,record.yaw).scaled(Vector3.ONE*float(record.scale)),p))
	# Cross-check each root against actual Godot imported terrain triangles;
	# source GLB samples are not accepted merely because they say grounded.
	var terrain:Node3D
	for child in scene.root_geometry.get_children():
		if child.scene_file_path.ends_with("referenceterrain.glb"):terrain=child;break
	assert(is_instance_valid(terrain))
	var tris:Array[PackedVector3Array]=[]
	for mesh_node in terrain.find_children("*","MeshInstance3D",true,false):
		var faces:PackedVector3Array=mesh_node.mesh.get_faces()
		for i in range(0,faces.size(),3):
			var a:Vector3=mesh_node.global_transform*faces[i]
			var b:Vector3=mesh_node.global_transform*faces[i+1]
			var c:Vector3=mesh_node.global_transform*faces[i+2]
			if minf(a.z,minf(b.z,c.z))>159 or maxf(a.z,maxf(b.z,c.z))<127:continue
			if minf(a.x,minf(b.x,c.x))>66 or maxf(a.x,maxf(b.x,c.x))< -66:continue
			tris.append(PackedVector3Array([a,b,c]))
	var max_ground_error:=0.0
	for p in positions:
		var best_y:float=-INF
		for tri in tris:
			var hit:Variant=Geometry3D.segment_intersects_triangle(Vector3(p.x,p.y+2,p.z),Vector3(p.x,p.y-2,p.z),tri[0],tri[1],tri[2])
			if hit is Vector3:best_y=maxf(best_y,hit.y)
		assert(best_y>-INF and absf(best_y-p.y)<.025)
		max_ground_error=maxf(max_ground_error,absf(best_y-p.y))
	var folder:=OS.get_environment("LOTV_VISUAL_REVIEW_DIR")
	scene.focus=Vector3(0,0,137)
	scene.desired_focus=scene.focus
	scene.distance=65
	scene.desired_distance=65
	scene._sync_camera(1.0)
	scene.process_mode=Node.PROCESS_MODE_DISABLED
	await _photo(folder,"forest-01-original.png")
	var grove:=Node3D.new()
	grove.name="ForestHabitatReviewOnly"
	scene.root_geometry.add_child(grove)
	for kind:int in by_species:
		var arr:Array[Transform3D]=[]
		arr.assign(by_species[kind])
		scene._orchard_batch(grove,kind,arr,true)
	await process_frame
	var groups:=grove.get_child_count()
	var batches:=0
	var meshes:Dictionary={}
	var authored_triangles:=0
	var instance_total:=0
	for n in grove.find_children("*","MultiMeshInstance3D",true,false):
		var mm:MultiMesh=n.multimesh
		assert(mm!=null and mm.mesh!=null)
		batches+=1
		instance_total+=mm.instance_count
		meshes[mm.mesh.get_instance_id()]=true
		var triangles:=0
		for surface in mm.mesh.get_surface_count():
			var indices:PackedInt32Array=mm.mesh.surface_get_arrays(surface)[Mesh.ARRAY_INDEX]
			var verts:PackedVector3Array=mm.mesh.surface_get_arrays(surface)[Mesh.ARRAY_VERTEX]
			triangles+=indices.size()/3 if not indices.is_empty() else verts.size()/3
		authored_triangles+=triangles*mm.instance_count
	var summary={"review_only":true,"trees":positions.size(),"max_ground_error":max_ground_error,"species":groups,"draw_batches_all_lods":batches,"shared_mesh_resources":meshes.size(),"instance_slots_all_lods":instance_total,"raw_authored_triangles_all_lods":authored_triangles,"note":"Not simultaneous visible geometry or device FPS; existing LOD/cell culling retained."}
	print("FOREST_REVIEW ",JSON.stringify(summary))
	var output:=OS.get_environment("LOTV_FOREST_REPORT")
	if not output.is_empty():FileAccess.open(output,FileAccess.WRITE).store_string(JSON.stringify(summary,"  "))
	await _photo(folder,"forest-02-groves.png")
	scene.focus=Vector3(-38,0,137)
	scene.desired_focus=scene.focus
	scene.distance=22
	scene.desired_distance=22
	scene._sync_camera(1.0)
	await _photo(folder,"forest-03-west-detail.png")
	scene.focus=Vector3(31,0,139)
	scene.desired_focus=scene.focus
	scene._sync_camera(1.0)
	await _photo(folder,"forest-04-east-detail.png")
	print("PASS actual terrain grounded forest habitat geometry, shared LOD, all sites preserved")
	quit()


func _photo(folder:String,name:String)->void:
	assert(is_equal_approx(scene.yaw,scene.VILLAGE_YAW) and is_equal_approx(scene.pitch,scene.VILLAGE_PITCH))
	if folder.is_empty() or DisplayServer.get_name()=="headless":return
	DirAccess.make_dir_recursive_absolute(folder)
	for i in 3:await process_frame
	await RenderingServer.frame_post_draw
	assert(root.get_texture().get_image().save_png(folder.path_join(name))==OK)
