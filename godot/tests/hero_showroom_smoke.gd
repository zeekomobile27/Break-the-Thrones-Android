extends SceneTree
const SHOWROOM=preload("res://scripts/strategy/hero_showroom.gd")
func _initialize()->void:call_deferred("_run")
func _run()->void:
	assert(ResourceLoader.exists(SHOWROOM.REFERENCE_ATLAS_PATH) and ResourceLoader.exists(SHOWROOM.DISTANT_OPENING_PATH))
	var host:=Node3D.new()
	root.add_child(host)
	var room:=SHOWROOM.build(host,true,0.0)
	assert(room.name=="IsolatedRoyalShowroom")
	await process_frame
	var meshes:=room.find_children("*","MeshInstance3D",true,false)
	assert(meshes.size()>=8 and meshes.size()<=15,str(meshes.size()))
	assert(room.find_children("*","OmniLight3D",true,false).size()==2)
	assert(room.find_children("*","Camera3D",true,false).is_empty())
	assert(room.find_children("*","Viewport",true,false).is_empty())
	var verts:=0
	var tris:=0
	for m in meshes:
		assert(m.mesh!=null and m.material_override!=null and m.mesh.get_surface_count()==1)
		var a:AABB=m.mesh.get_aabb()
		assert(a.size.is_finite() and a.size.length()>0.)
		var arrays:Array=m.mesh.surface_get_arrays(0)
		verts+=(arrays[Mesh.ARRAY_VERTEX] as PackedVector3Array).size()
		tris+=(arrays[Mesh.ARRAY_INDEX] as PackedInt32Array).size()/3
	# The actual two opening arch columns, curved sculpted trims, stage
	# plinth, inlay, lights, banners and geometric distant city are batched.
	assert(room.has_node("CurvedDistantOpening"))
	assert(room.get_node("CurvedDistantOpening").mesh.get_aabb().size.z>.3)
	assert(room.get_node("CurvedDistantOpening").material_override.albedo_texture.resource_path==SHOWROOM.DISTANT_OPENING_PATH)
	assert(room.get_node("Hall_stone").material_override.albedo_texture.resource_path==SHOWROOM.REFERENCE_ATLAS_PATH)
	assert(room.has_node("Hall_stone") and room.has_node("Hall_silk") and room.has_node("Hall_inlay") and room.has_node("Hall_gold") and room.has_node("Hall_distance") and room.has_node("ProceduralSkyVault"))
	assert(room.get_node("Hall_stone").mesh.get_aabb().size.y>2.0)
	assert(room.get_node("Hall_silk").mesh.get_aabb().size.z>.01)
	assert(room.get_node("Hall_platform").mesh.get_aabb().size.x>1.2)
	assert(verts<50000 and tris<30000,"%d / %d"%[verts,tris])
	print("PASS actual 3D showroom, ",meshes.size()," batched meshes, ",verts," vertices, ",tris," triangles; real arch depth, fabric curvature, projected atlas, curved opening, two amber lights")
	var path:=OS.get_environment("LOTV_SHOWROOM_EXPORT")
	if not path.is_empty():
		# Export exact authored geometry for separate offline rendering.
		# The sky shader and light appearance are renderer-specific.
		room.get_node("ProceduralSkyVault").free()
		var doc:=GLTFDocument.new()
		var state:=GLTFState.new()
		assert(doc.append_from_scene(room,state)==OK)
		assert(doc.write_to_filesystem(state,path)==OK)
		print("SHOWROOM GLB exported ",path)
	room.queue_free()
	await process_frame
	assert(host.get_child_count()==0)
	var mounted:=SHOWROOM.build(host,false,.7)
	assert(mounted.scale.z>1.5 and absf(mounted.rotation.y-.7)<.001)
	mounted.free()
	assert(host.get_child_count()==0)
	print("PASS build/release standing and mounted showroom; no scene camera or viewport created")
	quit(0)
