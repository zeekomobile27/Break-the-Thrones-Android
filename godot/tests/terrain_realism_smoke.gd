extends SceneTree
func _initialize() -> void:
	call_deferred("_run")
func _height_at(terrain:Node,x:float,z:float)->float:
	# Independent actual-triangle lookup; no reuse of camera's conservative
	# height cache. Confirms the panned camera is above the imported mesh.
	for node in terrain.find_children("*","MeshInstance3D",true,false):
		for surf in node.mesh.get_surface_count():
			var arrays:Array=node.mesh.surface_get_arrays(surf)
			var vertices:PackedVector3Array=arrays[Mesh.ARRAY_VERTEX]
			var inds:PackedInt32Array=arrays[Mesh.ARRAY_INDEX]
			for i in range(0,inds.size(),3):
				var a:Vector3=node.to_global(vertices[inds[i]])
				var b:Vector3=node.to_global(vertices[inds[i+1]])
				var c:Vector3=node.to_global(vertices[inds[i+2]])
				if minf(a.x,minf(b.x,c.x))>x or maxf(a.x,maxf(b.x,c.x))<x or minf(a.z,minf(b.z,c.z))>z or maxf(a.z,maxf(b.z,c.z))<z:continue
				var hit:Variant=Geometry3D.ray_intersects_triangle(Vector3(x,1000,z),Vector3.DOWN,a,b,c)
				if hit!=null:return hit.y
	return -9999.
func _run() -> void:
	var scene=load("res://scenes/strategy/village.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	var t:Node=scene.root_geometry.get_child(0)
	var tris:int=0
	var heights:Vector2=Vector2(999,-999)
	var flat:int=0
	var mountain_shadow:bool=false
	var valley_shadow:bool=false
	var minimum_ao:float=1.0
	var minimum_direct:float=1.0
	var steepest:float=1.0
	# Independent control points from the pinned real SRTM source samples.
	# They must be actual imported geometry, not a backdrop or a rounded hill.
	var measured:Array[Vector3]=[
		Vector3(-196.04895,43.21,-320.52448),
		Vector3(177.37762,21.2,-320.52448),
		Vector3(351.64336,86.3,177.37762),
		Vector3(-345.41958,64.445,115.13986),
		Vector3(-843.32168,36.39,-693.95105),
		Vector3(619.26573,50.03,743.74126),
		Vector3(818.42657,114.2,843.32168)]
	var control_hits:Array[bool]=[false,false,false,false,false,false,false]
	var extent_x:float=0.0
	var extent_z:float=0.0
	for node in t.find_children("*","MeshInstance3D",true,false):
		assert(node.material_override.get_shader_parameter("rock_normal_tex")!=null)
		assert(node.material_override.get_shader_parameter("fractured_rock_tex")!=null)
		assert(node.material_override.get_shader_parameter("fractured_rock_normal_tex")!=null)
		if String(node.name).contains("TerrainMountainRelief"):
			mountain_shadow=true
			# Stable measured visibility replaces the near-cascade mountain
			# casting that darkened whole village parcels as the camera moved.
			assert(node.cast_shadow==GeometryInstance3D.SHADOW_CASTING_SETTING_OFF)
		else:
			valley_shadow=true
			assert(node.cast_shadow==GeometryInstance3D.SHADOW_CASTING_SETTING_OFF)
		assert(node.material_override.get_shader_parameter("earth_normal_tex")!=null)
		assert(node.material_override.get_shader_parameter("grass_normal_tex")!=null)
		var rock_texture:Texture2D=node.material_override.get_shader_parameter("rock_tex")
		assert(rock_texture.resource_path.contains("ef6c74732c61974c5df7f0f7185e7d6a97308198bf10aec7a0e95e953a617d9e"))
		assert(not node.material_override.shader.code.contains("sin(beds"))
		for surf in node.mesh.get_surface_count():
			var arrays:Array=node.mesh.surface_get_arrays(surf)
			var verts:PackedVector3Array=arrays[Mesh.ARRAY_VERTEX]
			var inds:PackedInt32Array=arrays[Mesh.ARRAY_INDEX]
			var normals:PackedVector3Array=arrays[Mesh.ARRAY_NORMAL]
			var visibility:PackedColorArray=arrays[Mesh.ARRAY_COLOR]
			assert(visibility.size()==verts.size())
			for col in visibility:
				minimum_ao=minf(minimum_ao,col.r)
				minimum_direct=minf(minimum_direct,col.g)
			for normal in normals:steepest=minf(steepest,normal.y)
			tris+=inds.size()/3
			for vi in verts.size():
				var v:Vector3=verts[vi]
				heights.x=minf(heights.x,v.y)
				extent_x=maxf(extent_x,absf(v.x))
				extent_z=maxf(extent_z,absf(v.z))
				heights.y=maxf(heights.y,v.y)
				for i in measured.size():
					# Godot quantizes imported mesh positions over its 1686m
					# extent; allowance is 5 cm (<0.003% world scale).
					if v.distance_to(measured[i])<.05:control_hits[i]=true
				if absf(v.x)<=128.0 and absf(v.z)<=121.0:
					assert(absf(v.y+.035)<0.0001)
					assert(visibility[vi].r>.999 and visibility[vi].g>.999)
					flat+=1
	assert(flat>500)
	# Boundary corners of the outermost newly expanded reserve footprint
	# actually meet the flat imported terrain, not hovering above a slope.
	for p in [Vector2(-125.2,-68.5),Vector2(125.2,68.5),Vector2(-81.7,-120.5),Vector2(81.7,120.5)]:
		assert(absf(_height_at(t,p.x,p.y)+.035)<.002)
	assert(is_equal_approx(heights.y,222.7))
	assert(extent_x>840.0 and extent_z>840.0 and scene.camera.far>=1550.)
	assert(mountain_shadow and valley_shadow)
	# Stable ambient terrain occlusion replaces old direct-sun shadows.
	var fill:DirectionalLight3D=scene.find_children("*","DirectionalLight3D",true,false)[0]
	assert(fill.name=="OvercastSkyFill" and not fill.shadow_enabled)
	assert(scene.royal_palace.find_children("*","MeshInstance3D",true,false).any(func(n:Node)->bool:return n.cast_shadow==GeometryInstance3D.SHADOW_CASTING_SETTING_ON))
	assert(minimum_ao<.65 and minimum_direct<.76)
	assert(control_hits.all(func(hit:bool)->bool:return hit))
	assert(steepest>.10 and steepest<.60)
	assert(tris>90000 and tris<100000)
	# At every requested extreme pan and both real zoom endpoints, verify
	# actual imported terrain clearance and that lower-frame rays cannot
	# pass the enlarged land edge into sky before reaching the ground plane.
	var boundary_clearance:float=INF
	for zoom in [scene.ZOOM_MIN,scene.ZOOM_MAX]:
		for x in [-130.,130.]:
			for z in [-128.,128.]:
				scene.focus=Vector3(x,0,z)
				scene.desired_focus=scene.focus
				scene.distance=zoom
				scene.desired_distance=zoom
				scene._sync_camera(1)
				var cam:Vector3=scene.camera.global_position
				var ground:float=_height_at(t,cam.x,cam.z)
				assert(ground>-100.)
				boundary_clearance=minf(boundary_clearance,cam.y-ground)
				var rect:Rect2=root.get_visible_rect()
				for u in [.02,.5,.98]:
					for v in [.55,.76,.98]:
						var p:Vector2=rect.position+rect.size*Vector2(u,v)
						var origin:Vector3=scene.camera.project_ray_origin(p)
						var ray:Vector3=scene.camera.project_ray_normal(p)
						var travel:float=(-.035-origin.y)/ray.y
						var hit:=origin+ray*travel
						assert(travel>0 and travel<scene.camera.far and absf(hit.x)<830. and absf(hit.z)<830.)
	assert(boundary_clearance>1.5)
	print("PASS actual mesh camera clearance at both endpoint zooms and all boundary pans: ",boundary_clearance,"m; lower rays hit continuous terrain well before edge")
	print("PASS shared measured SRTM 3D terrain with all seven measured inner/horizon control points, scanned terrain normal maps, natural weathered stone, exact flat core ",flat," vertices, ",tris," triangles; elevation ",heights," steepest normal ",steepest,", horizon visibility ",minimum_ao,"/",minimum_direct,", extent ",Vector2(extent_x,extent_z))
	quit()
