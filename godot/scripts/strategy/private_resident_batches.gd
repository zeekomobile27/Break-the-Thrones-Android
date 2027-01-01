extends RefCounted
const RESIDENT_FORMAT:=34359745559
const MAX_MERGED_LODS:=8
var meshes:Dictionary={}
var offline_prepared:Dictionary={}
var offline_cache_hits:=0
var merged_group_count:=0

func install(actor:Node3D)->void:
	if actor.model_path!="res://art/character/reference_resident.glb":return
	var nodes:Array[MeshInstance3D]=actor._meshes.duplicate()
	if nodes.is_empty():return
	for clip in actor._animation.get_animation_list():
		var anim:Animation=actor._animation.get_animation(clip)
		for i in anim.get_track_count():
			if not str(anim.track_get_path(i)).contains("Skeleton3D:"):return
	var groups:Dictionary={}
	var hidden:Array[MeshInstance3D]=[]
	var replace:Array[MeshInstance3D]=[]
	var skin:Skin=nodes[0].skin
	var parent:Node=nodes[0].get_parent()
	var skeleton_path:NodePath=nodes[0].skeleton
	for node in nodes:
		var label:=String(node.name)
		if not node.visible and label.begins_with("Outfit0"):
			if node.get_child_count()!=0:return
			hidden.append(node)
			continue
		if not node.visible or label.begins_with("Anatomical_beard") or label.begins_with("Exposed_face") or node.get_blend_shape_count()>0:continue
		if node.get_child_count()!=0 or node.skin==null or node.skin!=skin or node.get_parent()!=parent or node.skeleton!=skeleton_path:return
		if not node.transform.is_equal_approx(Transform3D.IDENTITY) or node.material_override!=null or node.material_overlay!=null or node.visibility_range_begin!=0.0 or node.visibility_range_end!=0.0 or node.custom_aabb!=AABB():return
		if not node.mesh is ArrayMesh or node.transparency!=0.0:return
		if node.cast_shadow!=nodes[0].cast_shadow or node.layers!=nodes[0].layers or node.gi_mode!=nodes[0].gi_mode or node.lod_bias!=nodes[0].lod_bias:return
		for s in node.mesh.get_surface_count():
			if node.get_surface_override_material(s)!=null or node.mesh.surface_get_format(s)!=RESIDENT_FORMAT:return
			var mat:Material=node.get_active_material(s)
			if mat==null:return
			var key:="%d"%mat.get_instance_id()
			if not groups.has(key):groups[key]=[]
			groups[key].append({"node":node,"surface":s})
	# Replace only nodes that participate in a repeated material group.
	for group in groups.values():
		if group.size()<2:continue
		for part in group:
			if part.node not in replace:replace.append(part.node)
	if replace.is_empty() or hidden.is_empty():return
	# Never remove a node that the live facial-animation loop references.
	for blink in actor._blink_targets:
		if blink.mesh in hidden or blink.mesh in replace:return
	var prepared:Array[Dictionary]=[]
	var old_surfaces:=0
	var new_surfaces:=0
	for node in nodes:
		if node.visible:old_surfaces+=node.mesh.get_surface_count()
		if node.visible and node not in replace:new_surfaces+=node.mesh.get_surface_count()
	for group in groups.values():
		if group[0].node not in replace:continue
		var first:MeshInstance3D=group[0].node
		var material:Material=first.get_active_material(group[0].surface)
		var mesh_key:=""
		var names:Array=[]
		for part in group:
			mesh_key+="%s:%d;"%[String(part.node.name),part.surface]
			names.append([String(part.node.name),part.surface])
		var mesh:ArrayMesh=meshes.get(mesh_key)
		if mesh==null and offline_prepared.has(mesh_key):
			mesh=offline_prepared[mesh_key] as ArrayMesh
			if mesh!=null:
				var expected_vertices:=0
				var expected_indices:=0
				for part in group:
					expected_vertices+=part.node.mesh.surface_get_array_len(part.surface)
					expected_indices+=part.node.mesh.surface_get_array_index_len(part.surface)
				if mesh.get_surface_count()!=1 or mesh.surface_get_array_len(0)!=expected_vertices or mesh.surface_get_array_index_len(0)!=expected_indices:
					mesh=null
			if mesh!=null:
				meshes[mesh_key]=mesh
				offline_cache_hits+=1
		if mesh==null:
			# Never reconstruct skinned GPU buffers on the handset render
			# thread. A missing or mismatched generated asset falls back to
			# the original unmerged actor, preserving all art.
			if OS.has_feature("android"):return
			var merged:=_merge(group,material)
			if merged.is_empty():return
			mesh=ArrayMesh.new()
			mesh.set("_surfaces",[merged])
			if mesh.get_surface_count()!=1 or mesh.surface_get_array_len(0)!=merged.vertex_count or mesh.surface_get_array_index_len(0)!=merged.index_count:return
			mesh.resource_name="PrivateResident_"+material.resource_name
			meshes[mesh_key]=mesh
			merged_group_count+=1
		prepared.append({"mesh":mesh,"names":names,"first":first})
		new_surfaces+=1
	if new_surfaces>=old_surfaces:return
	var retained:Array[MeshInstance3D]=[]
	for node in nodes:
		if node in hidden or node in replace:continue
		retained.append(node)
	for item in prepared:
		var source:MeshInstance3D=item.first
		var batch:=MeshInstance3D.new()
		batch.name="PrivateWardrobe_%02d"%retained.size()
		batch.mesh=item.mesh
		batch.skin=source.skin
		batch.skeleton=source.skeleton
		batch.cast_shadow=source.cast_shadow
		batch.layers=source.layers
		batch.gi_mode=source.gi_mode
		batch.lod_bias=source.lod_bias
		batch.set_meta("private_wardrobe_sources",item.names)
		parent.add_child(batch)
		retained.append(batch)
	actor._meshes=retained
	for node in hidden+replace:
		actor._base_materials.erase(node)
		node.free()
	for node in retained:
		if not actor._base_materials.has(node):actor._base_materials[node]=[node.get_active_material(0)]
	actor.set_meta("private_wardrobe_batch",Vector3i(old_surfaces,new_surfaces,hidden.size()))

func _supported(s:Dictionary)->bool:
	return s.format==RESIDENT_FORMAT and s.primitive==Mesh.PRIMITIVE_TRIANGLES and s.uv_scale==Vector4.ZERO and s.vertex_count>0 and s.index_count>0 and s.vertex_data.size()==s.vertex_count*20 and s.attribute_data.size()==s.vertex_count*8 and s.skin_data.size()==s.vertex_count*16 and s.has("bone_aabbs")

func _indices(data:PackedByteArray,stride:int,offset:int,count:int=-1)->PackedInt32Array:
	var n:int=data.size()/stride if count<0 else count
	var out:=PackedInt32Array()
	out.resize(n)
	for i in n:out[i]=(data.decode_u16(i*stride) if stride==2 else data.decode_u32(i*stride))+offset
	return out

func _pack(indices:PackedInt32Array,stride:int)->PackedByteArray:
	if stride==4:return indices.to_byte_array()
	var packed:=PackedByteArray()
	packed.resize(indices.size()*2)
	for i in indices.size():packed.encode_u16(i*2,indices[i])
	return packed

func _merge(group:Array,material:Material)->Dictionary:
	var positions:=PackedByteArray()
	var normals_tangents:=PackedByteArray()
	var attrs:=PackedByteArray()
	var weights:=PackedByteArray()
	var indices:=PackedInt32Array()
	var bones:Array=[]
	var bounds:=AABB()
	var nv:=0
	var sources:Array[Dictionary]=[]
	var thresholds:Array[float]=[]
	for part in group:
		var raw_surfaces:Array=part.node.mesh.get("_surfaces")
		if int(part.surface)>=raw_surfaces.size():return {}
		var raw:Dictionary=raw_surfaces[part.surface]
		if not _supported(raw):return {}
		var count:int=raw.vertex_count
		var pos_bytes:int=count*12
		positions.append_array(raw.vertex_data.slice(0,pos_bytes))
		normals_tangents.append_array(raw.vertex_data.slice(pos_bytes))
		attrs.append_array(raw.attribute_data)
		weights.append_array(raw.skin_data)
		bounds=raw.aabb if nv==0 else bounds.merge(raw.aabb)
		var stride:=2 if count<65536 else 4
		var source_idx:=_indices(raw.index_data,stride,nv,raw.index_count)
		indices.append_array(source_idx)
		var lod_entries:Array=raw.get("lods",[])
		var levels:Array[Dictionary]=[]
		for i in range(0,lod_entries.size(),2):
			var threshold:float=lod_entries[i]
			levels.append({"at":threshold,"indices":_indices(lod_entries[i+1],stride,nv)})
			if threshold not in thresholds:thresholds.append(threshold)
		levels.sort_custom(func(a,b):return a.at<b.at)
		sources.append({"full":source_idx,"levels":levels})
		for i in raw.bone_aabbs.size():
			var b:AABB=raw.bone_aabbs[i]
			while bones.size()<=i:bones.append(AABB(Vector3.ZERO,Vector3(-1,-1,-1)))
			if b.size.x<0.0:continue
			bones[i]=b if bones[i].size.x<0.0 else bones[i].merge(b)
		nv+=count
	thresholds.sort()
	var use_keys:Array[float]=[]
	if thresholds.size()<=MAX_MERGED_LODS:use_keys=thresholds
	else:
		for i in MAX_MERGED_LODS:
			use_keys.append(thresholds[roundi(float(i)*(thresholds.size()-1)/(MAX_MERGED_LODS-1))])
	var out_stride:=2 if nv<65536 else 4
	var lods:Array=[]
	var previous:=indices
	for threshold in use_keys:
		var selected:=PackedInt32Array()
		for source in sources:
			var use:PackedInt32Array=source.full
			for level in source.levels:
				if level.at>threshold:break
				use=level.indices
			selected.append_array(use)
		if selected==previous:continue
		previous=selected
		lods.append(threshold)
		lods.append(_pack(selected,out_stride))
	positions.append_array(normals_tangents)
	return {"format":RESIDENT_FORMAT,"primitive":Mesh.PRIMITIVE_TRIANGLES,"vertex_data":positions,
		"vertex_count":nv,"attribute_data":attrs,"skin_data":weights,"aabb":bounds,"uv_scale":Vector4.ZERO,
		"index_data":_pack(indices,out_stride),"index_count":indices.size(),"lods":lods,"bone_aabbs":bones,
		"material":material,"name":material.resource_name}
