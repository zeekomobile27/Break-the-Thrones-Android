extends Node3D
## Exact GPU instances of shared, immutable world meshes within spatial cells.
## Source nodes remain for logical picking/route inspection; only rendering is
## replaced. Never collect changing player plots, skeletons, or override art.
const CELL:=16.0
const UPDATE_DISTANCE:=.16
var batches:Array[Dictionary]=[]
var last_camera:Camera3D
var last_position:=Vector3.INF
var draw_instances_saved:=0
var surface_submissions_saved:=0

static func is_mutable_plot(node:Node,scope:Node)->bool:
	var p:=node
	while p!=null and p!=scope:
		if String(p.name).begins_with("Plot_"):return true
		p=p.get_parent()
	return false

static func install(scope:Node3D)->Node3D:
	var renderer:=new()
	renderer.name="FixedSectorInstances"
	scope.add_child(renderer)
	renderer._collect(scope)
	return renderer

func _collect(scope:Node3D)->void:
	var buckets:Dictionary={}
	var inverse:=scope.global_transform.affine_inverse()
	for candidate in scope.find_children("*","Node3D",true,false):
		if not (candidate.has_meta("fixed_tree_candidate") or candidate.has_meta("fixed_house_candidate") or String(candidate.name).begins_with("SystemResidentHome_")):continue
		if is_mutable_plot(candidate,scope):continue
		# Nested tree geometry in an NPC yard is handled by its own candidate.
		var meshes:=candidate.find_children("*","MeshInstance3D",true,false)
		if candidate is MeshInstance3D:meshes.push_front(candidate)
		for node in meshes:
			var source:=node as MeshInstance3D
			if source.has_meta("fixed_instance_seen") or not source.visible or source.mesh==null or source.skin!=null or source.material_override!=null or source.material_overlay!=null:continue
			if source.get_blend_shape_count()>0 or source.custom_aabb!=AABB() or source.transparency!=0.0:continue
			# NPC candidate includes its decor descendants. Exclude mutable or
			# custom child meshes; imported immutable house itself is one mesh.
			if not candidate.has_meta("fixed_tree_candidate"):
				var parent:Node=source
				var nested:=false
				while parent!=null and parent!=candidate:
					if parent.has_meta("fixed_tree_candidate") or parent.has_meta("static_decor"):nested=true;break
					parent=parent.get_parent()
				if nested:continue
			var overridden:=false
			for i in source.mesh.get_surface_count():
				if source.get_surface_override_material(i)!=null:overridden=true;break
			if overridden or source.visibility_range_fade_mode!=GeometryInstance3D.VISIBILITY_RANGE_FADE_DISABLED:continue
			source.set_meta("fixed_instance_seen",true)
			var local:=inverse*source.global_transform
			var cell:=Vector2i(floori(local.origin.x/CELL),floori(local.origin.z/CELL))
			var key:="%d:%d:%d:%d:%d:%d:%.4f:%.3f:%.3f:%.3f:%.3f:%.3f:%s"%[source.mesh.get_instance_id(),cell.x,cell.y,source.cast_shadow,source.layers,source.gi_mode,source.lod_bias,source.visibility_range_begin,source.visibility_range_end,source.visibility_range_begin_margin,source.visibility_range_end_margin,source.extra_cull_margin,source.ignore_occlusion_culling]
			if not buckets.has(key):buckets[key]={"center":Vector3((cell.x+.5)*CELL,0,(cell.y+.5)*CELL),"sources":[],"transforms":[]}
			buckets[key].sources.append(source)
			buckets[key].transforms.append(local)
	for key in buckets:
		var bucket:Dictionary=buckets[key]
		if bucket.sources.size()<2:continue
		var source:MeshInstance3D=bucket.sources[0]
		var mm:=MultiMesh.new()
		mm.transform_format=MultiMesh.TRANSFORM_3D
		mm.mesh=source.mesh
		mm.instance_count=bucket.sources.size()
		var batch:=MultiMeshInstance3D.new()
		batch.name="Cell_%03d"%batches.size()
		batch.multimesh=mm
		batch.position=bucket.center
		batch.cast_shadow=source.cast_shadow
		batch.layers=source.layers
		batch.gi_mode=source.gi_mode
		batch.lod_bias=source.lod_bias
		batch.extra_cull_margin=source.extra_cull_margin
		batch.ignore_occlusion_culling=source.ignore_occlusion_culling
		var centers:Array[Vector3]=[]
		var transforms:Array[Transform3D]=[]
		var bounds:=AABB()
		for i in mm.instance_count:
			var t:Transform3D=bucket.transforms[i]
			t.origin-=Vector3(bucket.center)
			transforms.append(t)
			mm.set_instance_transform(i,t)
			var box:=t*source.mesh.get_aabb()
			bounds=box if i==0 else bounds.merge(box)
			centers.append(bucket.sources[i].global_transform*source.mesh.get_aabb().get_center())
			bucket.sources[i].set_meta("sector_instance_source",true)
			bucket.sources[i].hide()
		# Godot can cull this cell using the conservative bounds of every
		# possible active transform. Repacking never invalidates the AABB.
		mm.custom_aabb=bounds
		add_child(batch)
		var ranged:=source.visibility_range_begin>0.0 or source.visibility_range_end>0.0
		batches.append({"node":batch,"sources":bucket.sources,"transforms":transforms,"centers":centers,"begin":source.visibility_range_begin,"end":source.visibility_range_end,"begin_margin":source.visibility_range_begin_margin,"end_margin":source.visibility_range_end_margin,"ranged":ranged,"active":[]})
		draw_instances_saved+=mm.instance_count-1
		surface_submissions_saved+=(mm.instance_count-1)*source.mesh.get_surface_count()
	set_meta("draw_instances_saved",draw_instances_saved)
	set_meta("surface_submissions_saved",surface_submissions_saved)
	sync_camera(true)

func sync_camera(force:bool=false)->void:
	var camera:=get_viewport().get_camera_3d()
	if not is_instance_valid(camera):return
	var eye:=camera.global_position
	if not force and camera==last_camera and last_position.distance_squared_to(eye)<UPDATE_DISTANCE*UPDATE_DISTANCE:return
	last_camera=camera
	last_position=eye
	for row in batches:
		if not row.ranged:continue
		var selected:Array[int]=[]
		var previous:Array=row.active
		for i in row.centers.size():
			var depth:float=eye.distance_to(row.centers[i])
			var known:bool=not previous.is_empty() or row.get("initialized",false)
			var already:bool=i in previous
			var begin:float=row.begin
			var end:float=row.end
			if known:
				begin+=(-float(row.begin_margin) if already else float(row.begin_margin))
				end+=(float(row.end_margin) if already else -float(row.end_margin))
			if (float(row.begin)==0.0 or depth>=begin) and (float(row.end)==0.0 or depth<end):selected.append(i)
		if row.get("initialized",false) and selected==previous:continue
		row.initialized=true
		row.active=selected
		var mm:MultiMesh=row.node.multimesh
		for i in selected.size():mm.set_instance_transform(i,row.transforms[selected[i]])
		mm.visible_instance_count=selected.size()

func _process(_delta:float)->void:
	if is_visible_in_tree():sync_camera()
