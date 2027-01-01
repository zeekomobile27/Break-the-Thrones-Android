extends Node3D
## Exact GPU instances of shared, immutable world meshes within spatial cells.
## Source nodes remain for logical picking/route inspection; only rendering is
## replaced. Never collect changing player plots, skeletons, or override art.
const CELL:=16.0
const UPDATE_DISTANCE:=.16
# A conservative 2m margin covers the approved shadow-map bias/filter,
# the maximum deferred camera movement and bounds quantization.
const VIEW_GUARD:=2.0
var private_view_culling:=false
var private_batches:Array[Dictionary]=[]
var private_shadow_nodes:Array[Dictionary]=[]
var last_basis:=Basis.IDENTITY
var last_view_size:=Vector2.ZERO
var last_fov:=-1.0
var last_shadow_direction:=Vector3.ZERO
var receiver_floor:=-5.0
var sun:DirectionalLight3D
var culled_private_instances:=0
var culled_private_shadow_nodes:=0
# A/B proof only, no UI or quality mode.
var review_disable_private_culling:=false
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

static func install(scope:Node3D,private_culling:bool=false)->Node3D:
	var renderer:=new()
	renderer.name="FixedSectorInstances"
	renderer.private_view_culling=private_culling
	# Scene input and camera easing use default priority. Run this packing
	# pass later in the same process frame, before rendering the camera,
	# without changing the locked camera transform or navigation code.
	if private_culling:renderer.process_priority=100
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
		add_child(batch)
		var ranged:=source.visibility_range_begin>0.0 or source.visibility_range_end>0.0
		batches.append({"node":batch,"sources":bucket.sources,"transforms":transforms,"centers":centers,"bounds":world_bounds,"casts":source.cast_shadow!=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF,"begin":source.visibility_range_begin,"end":source.visibility_range_end,"begin_margin":source.visibility_range_begin_margin,"end_margin":source.visibility_range_end_margin,"ranged":ranged,"active":[]})
		draw_instances_saved+=mm.instance_count-1
		surface_submissions_saved+=(mm.instance_count-1)*source.mesh.get_surface_count()
	set_meta("draw_instances_saved",draw_instances_saved)
	set_meta("surface_submissions_saved",surface_submissions_saved)
	if private_view_culling:_collect_private(scope)
	sync_camera(true)

# A directional shadow can reach any receiver along rays of the sun
# between the actual object and the lowest receiver in this estate. The
# swept world-space box is deliberately overconservative. It retains
# offscreen casters whenever their shadow could appear in the viewport.
static func shadow_envelope(box:AABB,direction:Vector3,floor_y:float)->AABB:
	if direction.y>=-.001:return box.grow(100000.0)
	var reach:=maxf(0.0,(box.end.y-floor_y)/-direction.y)
	return box.merge(AABB(box.position+direction*reach,box.size))

static func intersects_planes(box:AABB,planes:Array[Plane])->bool:
	for plane in planes:
		if plane.distance_to(box.get_support(-plane.normal))>VIEW_GUARD:return false
	return true

static func may_contribute(box:AABB,casts:bool,planes:Array[Plane],direction:Vector3,floor_y:float)->bool:
	if intersects_planes(box,planes):return true
	return casts and intersects_planes(shadow_envelope(box,direction,floor_y),planes)

func _collect_private(scope:Node3D)->void:
	# Existing static shrub and orchard batches retain their exact imported
	# materials, relative transforms and native engine LOD range. Only pack
	# fewer copies when BOTH their geometry AND shadow cannot be on screen.
	# Exclude every skinned actor, animated effect, keep/crop receipt root
	# and future mutable source from the private shadow registry.
	var body:=scope.get_parent()
	while body!=null and sun==null:
		for child in body.get_children():
			if child is DirectionalLight3D:
				sun=child
				break
		body=body.get_parent()
	for candidate in scope.find_children("*","MeshInstance3D",true,false):
		var n:=candidate as MeshInstance3D
		if n.mesh==null:continue
		# Include all real terrain receiver heights (and leave 2m slack) so
		# even low mountain bowls cannot receive an omitted static shadow.
		receiver_floor=minf(receiver_floor,(n.global_transform*n.mesh.get_aabb()).position.y-2.0)
		if not n.visible or n.skin!=null or n.cast_shadow==GeometryInstance3D.SHADOW_CASTING_SETTING_OFF:continue
		var p:Node=n
		var immutable:=false
		while p!=scope and p!=null:
			if p.has_meta("fixed_tree_candidate") or p.has_meta("fixed_house_candidate") or p.has_meta("static_decor") or String(p.name) in ["HistoricalEstateCountryside","ImmutableTerracedEstateArchitecture","CentralOliveTree","GnarledOliveTrunk","CascadingBougainvilleaGarden"]:
				immutable=true
				break
			p=p.get_parent()
		if not immutable:continue
		private_shadow_nodes.append({"node":n,"box":n.global_transform*n.mesh.get_aabb(),"cast":n.cast_shadow})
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
		if batch.multimesh.custom_aabb==AABB():batch.multimesh.custom_aabb=cell_bounds
		private_batches.append({"node":batch,"transforms":placements,"bounds":bounds,
			"casts":batch.cast_shadow!=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF,"active":[]})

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
	var camera:=explicit_camera if is_instance_valid(explicit_camera) else get_viewport().get_camera_3d()
	if not is_instance_valid(camera):return
	var eye:=camera.global_position
	var basis:=camera.global_basis
	var view_size:=get_viewport().get_visible_rect().size
	var direction:Vector3=-sun.global_basis.z.normalized() if is_instance_valid(sun) else Vector3.ZERO
	var view_changed:=not basis.is_equal_approx(last_basis) or view_size!=last_view_size or not is_equal_approx(camera.fov,last_fov) or not direction.is_equal_approx(last_shadow_direction)
	if not force and not view_changed and camera==last_camera and last_position.distance_squared_to(eye)<UPDATE_DISTANCE*UPDATE_DISTANCE:return
	last_camera=camera
	last_position=eye
	last_basis=basis
	last_view_size=view_size
	last_fov=camera.fov
	last_shadow_direction=direction
	# No shadow omission if the scene's fixed sun is not available.
	var trim:=private_view_culling and not review_disable_private_culling and direction.y<-.001
	var planes:Array[Plane]=[]
	if trim:planes=camera.get_frustum()
	culled_private_instances=0
	culled_private_shadow_nodes=0
	for row in batches:
		if not row.ranged and not private_view_culling:continue
		var ranged:Array[int]=[]
		var selected:Array[int]=[]
		# LOD hysteresis depends on distance alone, never on the culling
		# state. Returning from outside the screen can't pick a wrong LOD.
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
				ranged.append(i)
				if not trim or may_contribute(row.bounds[i],row.casts,planes,direction,receiver_floor):selected.append(i)
		row.range_initialized=true
		row.range_active=ranged
		culled_private_instances+=ranged.size()-selected.size()
		_pack_visible(row,selected)
	if private_view_culling:
		for row in private_batches:
			var selected:Array[int]=[]
			for i in row.bounds.size():
				if not trim or may_contribute(row.bounds[i],row.casts,planes,direction,receiver_floor):selected.append(i)
			culled_private_instances+=row.bounds.size()-selected.size()
			_pack_visible(row,selected)
		for row in private_shadow_nodes:
			var n:MeshInstance3D=row.node
			if not is_instance_valid(n):continue
			var shadow_needed:=not trim or may_contribute(row.box,true,planes,direction,receiver_floor)
			var mode:int=row.cast if shadow_needed else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			if n.cast_shadow!=mode:n.cast_shadow=mode
			if not shadow_needed:culled_private_shadow_nodes+=1

func _process(_delta:float)->void:
	if is_visible_in_tree():sync_camera()
