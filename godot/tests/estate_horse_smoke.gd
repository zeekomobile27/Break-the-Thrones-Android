extends SceneTree
## Isolated genuine imported horse regression: no procedural fallback, no network.
func _initialize()->void:
	call_deferred("_run")
func _run()->void:
	var adapter=load("res://scripts/strategy/estate_horse.gd").new()
	root.add_child(adapter)
	adapter.setup()
	await process_frame
	assert(adapter.skeleton.get_bone_count()==32)
	assert(adapter.player.get_animation_list().size()>=2)
	var tris:=0
	for m in adapter.model.find_children("*","MeshInstance3D",true,false):
		assert(m.skin!=null)
		for i in m.mesh.get_surface_count():
			var a:Array=m.mesh.surface_get_arrays(i)
			tris+=a[Mesh.ARRAY_INDEX].size()/3
	assert(tris>30000 and tris<48000)
	var leg:int=adapter.skeleton.find_bone("Front_Upper_L")
	assert(leg>=0)
	adapter.set_motion(true,.81)
	adapter.player.advance(.25)
	adapter.skeleton.force_update_all_bone_transforms()
	var pose_a:Transform3D=adapter.skeleton.get_bone_global_pose(leg)
	var lead_a:Vector3=adapter.lead_point()
	adapter.player.advance(.27)
	adapter.skeleton.force_update_all_bone_transforms()
	var pose_b:Transform3D=adapter.skeleton.get_bone_global_pose(leg)
	var lead_b:Vector3=adapter.lead_point()
	assert(not pose_a.is_equal_approx(pose_b),"Walk must animate actual skin bones")
	assert(lead_a.is_finite() and lead_b.is_finite() and lead_a.z>.9 and lead_b.z>.9 and lead_a.y>1.0 and lead_b.y>1.0)
	adapter.set_motion(false)
	adapter.player.advance(.3)
	assert(adapter.player.current_animation==adapter.idle_clip)
	print("PASS genuine imported skin and authored idle/walk: ",tris," triangles, ",adapter.skeleton.get_bone_count()," bones, animated lead ",lead_a," -> ",lead_b)
	adapter.free()
	quit()
