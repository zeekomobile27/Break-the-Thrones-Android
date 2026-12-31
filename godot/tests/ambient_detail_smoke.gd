extends SceneTree
## Real imported resident, not a fixture mesh or a procedural replacement.
func _initialize()->void:
	call_deferred("_run")

func _run()->void:
	var actor:=ValleyAvatarVisual.new()
	var source:PackedScene=load(ValleyAvatarVisual.MODEL)
	assert(source!=null)
	var original:Node3D=source.instantiate()
	root.add_child(actor)
	assert(actor.load_character({"face":"face01","clothing":"robe02"}))
	actor.enable_ambient_culling()
	await process_frame
	var original_fibers:MeshInstance3D=null
	for node in original.find_children("*","MeshInstance3D",true,false):
		if String(node.name).begins_with("Anatomical_beard_hair_fibers"):
			assert(original_fibers==null)
			original_fibers=node
	assert(original_fibers!=null)
	var tagged:=0
	var fiber_triangles:=0
	var visible_outfits:=0
	for node in actor._meshes:
		if node.has_meta("strategy_beard_fibers"):
			tagged+=1
			assert(String(node.name).begins_with("Anatomical_beard_hair_fibers"))
			assert(node.mesh==original_fibers.mesh and node.skin!=null and original_fibers.skin!=null)
			assert(node.skin.get_bind_count()==original_fibers.skin.get_bind_count())
			for bind in node.skin.get_bind_count():
				assert(node.skin.get_bind_bone(bind)==original_fibers.skin.get_bind_bone(bind))
				assert(node.skin.get_bind_pose(bind).is_equal_approx(original_fibers.skin.get_bind_pose(bind)))
			assert(node.get_active_material(0)==original_fibers.get_active_material(0))
			assert(node.visible and node.visibility_range_begin==0.0)
			assert(node.visibility_range_end==12.0 and node.visibility_range_end_margin==1.5)
			var arrays:Array=node.mesh.surface_get_arrays(0)
			var original_arrays:Array=original_fibers.mesh.surface_get_arrays(0)
			assert(arrays[Mesh.ARRAY_INDEX].size()==original_arrays[Mesh.ARRAY_INDEX].size())
			fiber_triangles=int(arrays[Mesh.ARRAY_INDEX].size()/3.0)
			assert(fiber_triangles>0)
		else:
			assert(node.visibility_range_begin==0.0 and node.visibility_range_end==0.0)
		var name_lower:=String(node.name).to_lower()
		if name_lower.begins_with("outfit0"):
			assert(node.visible==name_lower.begins_with("outfit02_"))
			if node.visible:visible_outfits+=1
	assert(tagged==1 and visible_outfits==14)
	var skeleton:Skeleton3D=actor.find_children("*","Skeleton3D",true,false)[0]
	assert(skeleton.get_bone_count()==163)
	actor.set_motion(0.9)
	assert(actor._animation.current_animation==actor._walk)
	original.free()
	actor.free()
	print("PASS only exact imported ambient beard fiber mesh has a 12m range; ",fiber_triangles," actual imported triangles, same mesh, material, skin, 163 bones and wardrobe; walking unchanged")
	quit(0)
