extends SceneTree
func _initialize() -> void:
	call_deferred("_run")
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
		Vector3(-196.04895,36.793,-320.52448),
		Vector3(177.37762,18.049,-320.52448),
		Vector3(351.64336,73.489,177.37762),
		Vector3(-345.41958,54.877,115.13986)]
	var control_hits:Array[bool]=[false,false,false,false]
	for node in t.find_children("*","MeshInstance3D",true,false):
		assert(node.material_override.get_shader_parameter("rock_normal_tex")!=null)
		assert(node.material_override.get_shader_parameter("fractured_rock_tex")!=null)
		assert(node.material_override.get_shader_parameter("fractured_rock_normal_tex")!=null)
		if String(node.name).contains("TerrainMountainRelief"):
			mountain_shadow=true
			assert(node.cast_shadow==GeometryInstance3D.SHADOW_CASTING_SETTING_ON)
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
				heights.y=maxf(heights.y,v.y)
				for i in measured.size():
					# Godot quantizes imported mesh positions over its 890m
					# extent; allowance is 2.5 cm (<0.003% world scale).
					if v.distance_to(measured[i])<.025:control_hits[i]=true
				if absf(v.x)<=95.0 and absf(v.z)<=93.0:
					assert(absf(v.y+.035)<0.0001)
					assert(visibility[vi].r>.999 and visibility[vi].g>.999)
					flat+=1
	assert(flat>500)
	assert(is_equal_approx(heights.y,164.569))
	assert(mountain_shadow and valley_shadow)
	assert(minimum_ao<.65 and minimum_direct<.76)
	assert(control_hits.all(func(hit:bool)->bool:return hit))
	assert(steepest>.10 and steepest<.60)
	assert(tris>75000 and tris<95000)
	print("PASS shared measured SRTM 3D terrain with all four control points, scanned terrain normal maps, natural weathered stone, exact flat core ",flat," vertices, ",tris," triangles; elevation ",heights," steepest normal ",steepest,", horizon visibility ",minimum_ao,"/",minimum_direct)
	quit()
