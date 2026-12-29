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
	for node in t.find_children("*","MeshInstance3D",true,false):
		assert(node.material_override.get_shader_parameter("rock_normal_tex")!=null)
		for surf in node.mesh.get_surface_count():
			var arrays:Array=node.mesh.surface_get_arrays(surf)
			var verts:PackedVector3Array=arrays[Mesh.ARRAY_VERTEX]
			var inds:PackedInt32Array=arrays[Mesh.ARRAY_INDEX]
			tris+=inds.size()/3
			for v:Vector3 in verts:
				heights.x=minf(heights.x,v.y)
				heights.y=maxf(heights.y,v.y)
				if absf(v.x)<=95.0 and absf(v.z)<=93.0:
					assert(absf(v.y+.035)<0.0001)
					flat+=1
	assert(flat>500)
	assert(heights.y>90.0)
	assert(tris>80000 and tris<100000)
	print("PASS shared 3D terrain, scanned normal texture, exact flat core ",flat," vertices, ",tris," triangles; elevation ",heights)
	quit()
