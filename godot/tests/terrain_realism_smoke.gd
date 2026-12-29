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
	var steepest:float=1.0
	for node in t.find_children("*","MeshInstance3D",true,false):
		assert(node.material_override.get_shader_parameter("rock_normal_tex")!=null)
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
			for normal in normals:steepest=minf(steepest,normal.y)
			tris+=inds.size()/3
			for v:Vector3 in verts:
				heights.x=minf(heights.x,v.y)
				heights.y=maxf(heights.y,v.y)
				if absf(v.x)<=95.0 and absf(v.z)<=93.0:
					assert(absf(v.y+.035)<0.0001)
					flat+=1
	assert(flat>500)
	assert(heights.y>50.0 and heights.y<85.0)
	assert(steepest>.27)
	assert(tris>80000 and tris<100000)
	print("PASS shared 3D terrain, scanned terrain normal maps, natural weathered stone, exact flat core ",flat," vertices, ",tris," triangles; elevation ",heights," steepest normal ",steepest)
	quit()
