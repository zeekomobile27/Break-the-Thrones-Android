extends Node3D
## Exact GPU instances of shared, immutable world meshes within spatial cells.
## Source nodes remain for logical picking/route inspection; only rendering is
## replaced. Never collect changing player plots, skeletons, or override art.
const CELL:=16.0
const UPDATE_DISTANCE:=.16
# Private mobile scenery is an immutable GPU resident sector set. Engine
# frustum/visibility-range/mesh LOD culls these bounded cells without GDScript
# allocating fresh arrays or rewriting MultiMesh buffers while the camera pans.
# Range-based copies use smaller cells to keep the existing high-detail mesh
# selection local; non-ranged copies retain the original 16m spatial budget.
const PRIVATE_RANGE_CELL:=12.0
var private_view_culling:=false
var private_batches:Array[Dictionary]=[]
var static_buffer_count:=0
var static_instance_count:=0
var batches:Array[Dictionary]=[]
var last_camera:Camera3D
var last_position:=Vector3.INF
var ranged_ceiling:=-INF
var overview_ranges_settled:=false
var draw_instances_saved:=0
var surface_submissions_saved:=0

static func is_mutable_plot(node:Node,scope:Node)->bool:
	var p:=node
	while p!=null and p!=scope:
		if String(p.name).begins_with("Plot_"):return true
		p=p.get_parent()
	return false

static func install(scope:Node3D,private_culling:bool=false)->Node3D:
	var renderer:=new()
	renderer.name="FixedSectorInstances"
	renderer.private_view_culling=private_culling
	# Private cells never process camera movement. The actual native renderer
	# evaluates their conservative AABBs and distance ranges automatically.
	scope.add_child(renderer)
	renderer._collect(scope)
	return renderer

func _collect(scope:Node3D)->void:
	var buckets:Dictionary={}
	var inverse:=scope.global_transform.affine_inverse()
	for candidate in scope.find_children("*","Node3D",true,false):
		if not (candidate.has_meta("fixed_tree_candidate") or candidate.has_meta("fixed_house_candidate") or String(candidate.name).begins_with("SystemResidentHome_")):continue
		if is_mutable_plot(candidate,scope):continue
		# Exterior rehearsal can independently ruin/restore an NPC house.
		# Nested tree candidates still participate, but the target house
		# architecture must never share its visibility with another home.
		if not private_view_culling and String(candidate.name).begins_with("SystemResidentHome_"):continue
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
			var ranged:=source.visibility_range_begin>0.0 or source.visibility_range_end>0.0
			var cell_size:=PRIVATE_RANGE_CELL if private_view_culling and ranged else CELL
			var cell:=Vector2i(floori(local.origin.x/cell_size),floori(local.origin.z/cell_size))
			var key:="%d:%d:%d:%d:%d:%d:%.4f:%.3f:%.3f:%.3f:%.3f:%.3f:%s"%[source.mesh.get_instance_id(),cell.x,cell.y,source.cast_shadow,source.layers,source.gi_mode,source.lod_bias,source.visibility_range_begin,source.visibility_range_end,source.visibility_range_begin_margin,source.visibility_range_end_margin,source.extra_cull_margin,source.ignore_occlusion_culling]
			if not buckets.has(key):buckets[key]={"center":Vector3((cell.x+.5)*cell_size,0,(cell.y+.5)*cell_size),"sources":[],"transforms":[],"candidates":[]}
			buckets[key].sources.append(source)
			buckets[key].transforms.append(local)
			buckets[key].candidates.append(candidate.get_instance_id())
	var shared_range_bounds:Dictionary={}
	var shared_range_nodes:Dictionary={}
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
		if private_view_culling:
			batch.visibility_range_begin=source.visibility_range_begin
			batch.visibility_range_end=source.visibility_range_end
			batch.visibility_range_begin_margin=source.visibility_range_begin_margin
			batch.visibility_range_end_margin=source.visibility_range_end_margin
		var centers:Array[Vector3]=[]
		var world_bounds:Array[AABB]=[]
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
			world_bounds.append(bucket.sources[i].global_transform*source.mesh.get_aabb())
			bucket.sources[i].set_meta("sector_instance_source",true)
			bucket.sources[i].hide()
		# Godot can cull this cell using the conservative bounds of every
		# possible active transform. Repacking never invalidates the AABB.
		mm.custom_aabb=bounds
		# Full immutable buffer; Godot never sees a changed instance layout
		# during private navigation. Existing engine frustum/range/LOD culls
		# the conservative cell, not freshly packed instance data.
		if private_view_culling:mm.visible_instance_count=mm.instance_count
		add_child(batch)
		var ranged:=source.visibility_range_begin>0.0 or source.visibility_range_end>0.0
		if ranged and not private_view_culling:
			var max_range:=maxf(source.visibility_range_begin+source.visibility_range_begin_margin,source.visibility_range_end+source.visibility_range_end_margin)
			for center in centers:
				ranged_ceiling=maxf(ranged_ceiling,center.y+max_range)
		batches.append({"node":batch,"sources":bucket.sources,"transforms":transforms,"centers":centers,"bounds":world_bounds,"casts":source.cast_shadow!=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF,"begin":source.visibility_range_begin,"end":source.visibility_range_end,"begin_margin":source.visibility_range_begin_margin,"end_margin":source.visibility_range_end_margin,"ranged":ranged,"active":[]})
		if private_view_culling and ranged:
			# All near/medium/overview components belonging to precisely the
			# same tree copies share the same range AABB. Prevent the crown
			# of one LOD and trunk of another switching at different depths.
			var ids:Array=bucket.candidates.duplicate()
			ids.sort()
			var range_key:=str(ids)
			if shared_range_bounds.has(range_key):
				shared_range_bounds[range_key]=shared_range_bounds[range_key].merge(bounds)
			else:
				shared_range_bounds[range_key]=bounds
				shared_range_nodes[range_key]=[]
			shared_range_nodes[range_key].append(batch)
		draw_instances_saved+=mm.instance_count-1
		surface_submissions_saved+=(mm.instance_count-1)*source.mesh.get_surface_count()
	set_meta("draw_instances_saved",draw_instances_saved)
	set_meta("surface_submissions_saved",surface_submissions_saved)
	if private_view_culling:
		for key in shared_range_nodes:
			for batch in shared_range_nodes[key]:
				batch.multimesh.custom_aabb=shared_range_bounds[key]
		_collect_private_static(scope)
		set_process(false)
	else:
		sync_camera(true)

# One-time audit/explicit bounds for the already-authored orchard and decor
# clusters. Do not read or write their transforms again during camera motion.
func _collect_private_static(scope:Node3D)->void:
	static_buffer_count=batches.size()
	var shared_olive_bounds:Dictionary={}
	var shared_olive_nodes:Dictionary={}
	for row in batches:static_instance_count+=row.node.multimesh.instance_count
	for node in scope.find_children("*","MultiMeshInstance3D",true,false):
		var batch:=node as MultiMeshInstance3D
		var placements:Array=[]
		if batch.has_meta("static_decor_batch"):
			placements=batch.get_meta("identical_transforms")
		elif batch.has_meta("authored_placements"):
			placements=batch.get_meta("authored_placements")
		else:continue
		if batch.multimesh==null or batch.multimesh.mesh==null or placements.size()!=batch.multimesh.instance_count:continue
		var bounds:Array[AABB]=[]
		var cell_bounds:=AABB()
		for transform:Transform3D in placements:
			var local_box:=transform*batch.multimesh.mesh.get_aabb()
			bounds.append(batch.global_transform*local_box)
			cell_bounds=local_box if bounds.size()==1 else cell_bounds.merge(local_box)
		batch.multimesh.custom_aabb=cell_bounds
		batch.multimesh.visible_instance_count=batch.multimesh.instance_count
		if batch.has_meta("olive_detail"):
			var key:int=batch.get_parent().get_instance_id()
			if shared_olive_bounds.has(key):
				shared_olive_bounds[key]=shared_olive_bounds[key].merge(cell_bounds)
			else:
				shared_olive_bounds[key]=cell_bounds
				shared_olive_nodes[key]=[]
			shared_olive_nodes[key].append(batch)
		private_batches.append({"node":batch,"transforms":placements,"bounds":bounds})
		static_buffer_count+=1
		static_instance_count+=placements.size()
	for key in shared_olive_nodes:
		for batch in shared_olive_nodes[key]:
			batch.multimesh.custom_aabb=shared_olive_bounds[key]
	set_meta("immutable_sector_buffers",static_buffer_count)
	set_meta("immutable_sector_instances",static_instance_count)

func _pack_visible(row:Dictionary,selected:Array[int],force:bool=false)->void:
	if not force and row.get("initialized",false) and selected==row.active:return
	row.initialized=true
	row.active=selected
	var mm:MultiMesh=row.node.multimesh
	for i in selected.size():mm.set_instance_transform(i,row.transforms[selected[i]])
	mm.visible_instance_count=selected.size()
	# Preserve authored order independently for audit/inspection and retain
	# the conservative full cell AABB; Godot's own culling still applies.
	row.node.set_meta("visible_source_indices",selected.duplicate())

func sync_camera(force:bool=false,explicit_camera:Camera3D=null)->void:
	# No private camera callback, even if legacy callers request a sync.
	if private_view_culling:return
	var camera:=explicit_camera if is_instance_valid(explicit_camera) else get_viewport().get_camera_3d()
	if not is_instance_valid(camera):return
	var eye:=camera.global_position
	var above_ranges:=eye.y>ranged_ceiling
	if not force and camera==last_camera:
		# Above every range sphere, horizontal pan cannot change any
		# decoration's range membership. Native frustum culling continues.
		if above_ranges and overview_ranges_settled:return
		if above_ranges==overview_ranges_settled and last_position.distance_squared_to(eye)<UPDATE_DISTANCE*UPDATE_DISTANCE:return
	last_camera=camera
	last_position=eye
	overview_ranges_settled=above_ranges
	for row in batches:
		if not row.ranged:continue
		var selected:Array[int]=[]
		var previous:Array=row.get("range_active",[])
		for i in row.centers.size():
			var depth:float=eye.distance_to(row.centers[i])
			var known:bool=row.get("range_initialized",false)
			var already:bool=i in previous
			var begin:float=row.begin
			var end:float=row.end
			if known:
				begin+=(-float(row.begin_margin) if already else float(row.begin_margin))
				end+=(float(row.end_margin) if already else -float(row.end_margin))
			if (float(row.begin)==0.0 or depth>=begin) and (float(row.end)==0.0 or depth<end):
				selected.append(i)
		row.range_initialized=true
		row.range_active=selected
		_pack_visible(row,selected)

func _process(_delta:float)->void:
	if not private_view_culling and is_visible_in_tree():sync_camera()
