extends SceneTree
## Offline geometry-only review on the actual shipped procedural generators.
## Same ordered triangle corners and attributes, never a visual substitute.
const VILLAGE=preload("res://scripts/strategy/village.gd")
const BIRD=preload("res://scripts/strategy/village_bird.gd")
var source_vertices:=0
var indexed_vertices:=0
var corners_total:=0
var checked_meshes:=0

func _initialize()->void:
	call_deferred("_run")

func _generate(village:Node3D,legacy:bool)->Dictionary:
	village.legacy_unindexed_repeated_mesh_review=legacy
	village.orchard_tree_meshes.clear()
	village.frontage_plants_mesh=null
	village.climbing_blossom_mesh=null
	village.farm_leaf_meshes.clear()
	BIRD.legacy_unindexed_mesh_review=legacy
	var rows:Dictionary={}
	for kind in range(8):rows["orchard_"+str(kind)]=village._orchard_tree_mesh(kind)
	rows.frontage=village._frontage_plant_mesh()
	rows.climber=village._wall_climber_mesh()
	for tier in [1,2,3]:rows["farm_"+str(tier)]=village._farm_leaf_mesh(tier)
	rows.body=BIRD._build_body()
	for side in [-1.0,1.0]:
		rows["bird_inner_"+str(side)]=BIRD._build_inner(side)
		rows["bird_outer_"+str(side)]=BIRD._build_outer(side)
	return rows

func _compare(key:String,original:ArrayMesh,optimized:ArrayMesh)->void:
	assert(original.get_surface_count()==optimized.get_surface_count() and original.get_surface_count()==1)
	assert(original.get_aabb().is_equal_approx(optimized.get_aabb()))
	assert(original.surface_get_primitive_type(0)==optimized.surface_get_primitive_type(0))
	var before:Array=original.surface_get_arrays(0)
	var after:Array=optimized.surface_get_arrays(0)
	var count:int=before[Mesh.ARRAY_VERTEX].size()
	var reduced:int=after[Mesh.ARRAY_VERTEX].size()
	assert(before[Mesh.ARRAY_INDEX]==null or before[Mesh.ARRAY_INDEX].size()==0)
	var indices:PackedInt32Array=after[Mesh.ARRAY_INDEX]
	assert(indices.size()==count and count%3==0 and reduced<=count)
	# These genuine static/procedural buffers contain per-corner positions,
	# normals, colors, and sometimes UVs. All other arrays must remain empty.
	for slot in range(Mesh.ARRAY_MAX):
		if slot==Mesh.ARRAY_INDEX:continue
		var old:Variant=before[slot]
		var fresh:Variant=after[slot]
		if old==null:
			assert(fresh==null)
			continue
		if old.size()==0:
			assert(fresh.size()==0)
			continue
		if slot==Mesh.ARRAY_TANGENT:
			assert(old.size()==count*4 and fresh.size()==reduced*4)
			for corner in count:
				for component in 4:
					assert(old[corner*4+component]==fresh[indices[corner]*4+component],"%s changed tangent corner %d component %d"%[key,corner,component])
			continue
		assert(slot in [Mesh.ARRAY_VERTEX,Mesh.ARRAY_NORMAL,Mesh.ARRAY_COLOR,Mesh.ARRAY_TEX_UV,Mesh.ARRAY_TEX_UV2],"%s unknown slot=%d old_len=%d new_len=%d old_type=%s new_type=%s"%[key,slot,old.size(),fresh.size(),type_string(typeof(old)),type_string(typeof(fresh))])
		assert(old.size()==count and fresh.size()==reduced)
		for corner in count:
			assert(old[corner]==fresh[indices[corner]],"%s changed triangle corner %d attribute %d"%[key,corner,slot])
	var old_mat:StandardMaterial3D=original.surface_get_material(0)
	var new_mat:StandardMaterial3D=optimized.surface_get_material(0)
	assert((old_mat==null)==(new_mat==null))
	if old_mat!=null:
		assert(old_mat.albedo_color==new_mat.albedo_color and old_mat.roughness==new_mat.roughness and old_mat.cull_mode==new_mat.cull_mode and old_mat.vertex_color_use_as_albedo==new_mat.vertex_color_use_as_albedo)
	source_vertices+=count
	indexed_vertices+=reduced
	corners_total+=indices.size()
	checked_meshes+=1
	print("MESH_INDEX ",key," vertices ",count," -> ",reduced," triangles=",count/3)

func _run()->void:
	# Never enter the village tree or trigger a live receipt/session.
	var village:Node3D=VILLAGE.new()
	var start:=Time.get_ticks_usec()
	var original:=_generate(village,true)
	var original_usec:=Time.get_ticks_usec()-start
	start=Time.get_ticks_usec()
	var optimized:=_generate(village,false)
	var indexed_usec:=Time.get_ticks_usec()-start
	for key in original:_compare(key,original[key],optimized[key])
	assert(checked_meshes==18 and indexed_vertices<source_vertices)
	assert(corners_total==source_vertices)
	print("PASS ordered triangle-corner attributes exact, meshes=",checked_meshes," source_vertices=",source_vertices," indexed_vertices=",indexed_vertices," triangles=",corners_total/3)
	print("CPU_GENERATION_ONCE_US original=",original_usec," indexed=",indexed_usec," (not frame timing)")
	village.free()
	quit(0)
