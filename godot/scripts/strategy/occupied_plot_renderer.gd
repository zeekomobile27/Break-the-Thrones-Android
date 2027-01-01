extends Node3D
## Mobile occupied villages retain exact logical plot trees, source meshes,
## materials, textures, UVs and imported 1-pixel LOD. Shared GPU draw buffers
## submit only the actual camera-visible rigid sources, for every zoom.
const CAMERA_RECHECK:=.15
const FRUSTUM_PAD:=CAMERA_RECHECK+.025
var host:Node3D
var dirty:=true
var groups:Dictionary={}
var rows:Array[Dictionary]=[]
var holders:Array[Dictionary]=[]
var last_camera:Camera3D
var last_pose:=Transform3D.IDENTITY
var last_size:=Vector2.ZERO
var upload_count:=0
var update_count:=0
var source_count:=0
var source_instances:=0
var current_draw_groups:=0
var current_visible_instances:=0
var current_original_draws:=0
var current_batched_draws:=0
var current_visible_plots:=0
var current_original_triangles:=0
var current_batched_triangles:=0
var current_buffer_capacity:=0
var current_distant_architecture_count:=0
var current_max_distant_error:=1.0
var last_rebuild_usec:=0
var legacy_review:=false
var active:=false
var merged_patch:MeshInstance3D
var patch_sources:Array[MeshInstance3D]=[]
var patch_tool:SurfaceTool
var patch_count:=0

func configure(village:Node3D)->void:
	name="OccupiedPlotRenderStream"
	host=village

func _material_mesh(source:GeometryInstance3D)->Mesh:
	if source is MeshInstance3D:return source.mesh
	if source is MultiMeshInstance3D and source.multimesh!=null:return source.multimesh.mesh
	return null

func _eligible(source:GeometryInstance3D,mesh:Mesh)->bool:
	if mesh==null or not source.visible or source.material_override!=null or source.material_overlay!=null:return false
	if source.transparency!=0.0 or source.custom_aabb!=AABB():return false
	if source.visibility_range_fade_mode!=GeometryInstance3D.VISIBILITY_RANGE_FADE_DISABLED:return false
	if source is MeshInstance3D:
		if source.skin!=null or source.get_blend_shape_count()>0:return false
		for i in mesh.get_surface_count():
			if source.get_surface_override_material(i)!=null:return false
	elif source is MultiMeshInstance3D:
		var m:MultiMesh=source.multimesh
		if m.use_colors or m.use_custom_data or m.transform_format!=MultiMesh.TRANSFORM_3D:return false
		if not source.has_meta("authored_placements") and not source.has_meta("vacant_marker_transforms"):return false
	else:return false
	return true

func _merge(a:AABB,b:AABB)->AABB:
	return b if a.size==Vector3.ZERO else a.merge(b)

func _native_lod_description(mesh:Mesh)->Dictionary:
	var thresholds:Array[float]=[]
	var surfaces:Array[Dictionary]=[]
	for i in mesh.get_surface_count():
		var original:int=0
		if mesh is ArrayMesh:
			original=mesh.surface_get_array_index_len(i) if mesh.surface_get_array_index_len(i)>0 else mesh.surface_get_array_len(i)
		else:
			var arrays:=mesh.surface_get_arrays(i)
			var index:PackedInt32Array=arrays[Mesh.ARRAY_INDEX] if arrays[Mesh.ARRAY_INDEX]!=null else PackedInt32Array()
			original=index.size() if not index.is_empty() else (arrays[Mesh.ARRAY_VERTEX] as PackedVector3Array).size()
		var data:=RenderingServer.mesh_get_surface(mesh.get_rid(),i)
		var index_stride:=int(float(data.get("index_data",PackedByteArray()).size())/float(maxi(1,int(data.get("index_count",0)))))
		var levels:Array[Dictionary]=[]
		if index_stride in [2,4]:
			for level in data.get("lods",[]):
				var edge:float=level.edge_length
				if edge<=0.0:continue
				if edge not in thresholds:thresholds.append(edge)
				levels.append({"edge":edge,"triangles":int(level.index_data.size()/index_stride/3)})
		surfaces.append({"original":int(original/3),"levels":levels})
	thresholds.sort()
	return {"thresholds":thresholds,"surfaces":surfaces}

func _collect_ground_patch(source:GeometryInstance3D,inverse:Transform3D)->bool:
	# These tiny 16-triangle meadow bases differ only in outline; merge the
	# exact world vertices and UVs into one surface, never flatten castles.
	if not source is MeshInstance3D or source.mesh==null:return false
	var mesh:Mesh=source.mesh
	if not mesh is ArrayMesh or mesh.get_surface_count()!=1 or mesh.surface_get_material(0)!=host.grass_material:return false
	if source.visibility_range_begin!=0.0 or source.visibility_range_end!=0.0 or source.cast_shadow!=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF:return false
	if mesh.surface_get_array_len(0)>64:return false
	if patch_tool==null:
		patch_tool=SurfaceTool.new()
		patch_tool.begin(Mesh.PRIMITIVE_TRIANGLES)
		patch_tool.set_material(host.grass_material)
	patch_tool.append_from(mesh,0,inverse*source.global_transform)
	patch_sources.append(source)
	source.hide()
	patch_count+=1
	return true

func _include(source:GeometryInstance3D,plot_row:Dictionary,inverse:Transform3D)->void:
	var mesh:=_material_mesh(source)
	if not _eligible(source,mesh):return
	if _collect_ground_patch(source,inverse):return
	var authored:Array=[]
	if source is MultiMeshInstance3D:
		authored=source.get_meta("authored_placements",source.get_meta("vacant_marker_transforms",[]))
		if authored.size()!=source.multimesh.instance_count:return
	else:authored=[Transform3D.IDENTITY]
	var transforms:Array[Transform3D]=[]
	var bounds:=AABB()
	for item:Transform3D in authored:
		var transform:=source.global_transform*item
		transforms.append(inverse*transform)
		bounds=_merge(bounds,transform*mesh.get_aabb())
	if transforms.is_empty():return
	var key:="%s:%d:%d:%d:%.6f:%.6f:%s"%[mesh.get_instance_id(),source.cast_shadow,source.layers,source.gi_mode,source.lod_bias,source.extra_cull_margin,source.ignore_occlusion_culling]
	if not groups.has(key):
		groups[key]={"mesh":mesh,"shadow":source.cast_shadow,"layers":source.layers,"gi":source.gi_mode,
			"lod_bias":source.lod_bias,"extra":source.extra_cull_margin,"ignore":source.ignore_occlusion_culling,
			"capacity":0,"nodes":{},"selected":{},"signature":{},"lod_data":_native_lod_description(mesh)}
	var group:Dictionary=groups[key]
	group.capacity+=transforms.size()
	var scale_abs:=source.global_transform.basis.get_scale().abs()
	var source_scale:=maxf(scale_abs.x,maxf(scale_abs.y,scale_abs.z))
	var architecture:=false
	var ancestor:Node=source
	while ancestor!=null and ancestor!=plot_row.holder:
		if ancestor.has_meta("distant_architecture_kind"):
			architecture=true
			break
		ancestor=ancestor.get_parent()
	var row:Dictionary={"source":source,"mesh":mesh,"key":key,"transforms":transforms,
		"bounds":bounds,"center":bounds.get_center(),"architecture":architecture,"effective_scale":maxf(.001,source_scale*source.lod_bias),
		"begin":source.visibility_range_begin,"end":source.visibility_range_end,
		"begin_margin":source.visibility_range_begin_margin,"end_margin":source.visibility_range_end_margin,
		"range_initialized":false,"range_active":true,"extra":source.extra_cull_margin,"plot":plot_row.index,"index":rows.size()}
	rows.append(row)
	plot_row.rows.append(row)
	plot_row.bounds=_merge(plot_row.bounds,bounds)
	source.hide()
	source_count+=1
	source_instances+=transforms.size()

func _collect_plot(index:int,inverse:Transform3D)->void:
	var lot:Dictionary=host.lots[index]
	if not is_instance_valid(lot.visual):return
	var plot_row:Dictionary={"index":index,"holder":lot.holder,"bounds":AABB(),"rows":[]}
	# Never fold an animated lion into the fixed render stream.
	if bool(lot.get("lion_preview_active",false)):
		plot_row["preserve_holder"]=true
		for part in lot.residence.get_children():
			if part.has_meta("distant_architecture_kind"):
				for candidate in part.find_children("*","GeometryInstance3D",true,false):_include(candidate,plot_row,inverse)
				if part is GeometryInstance3D:_include(part,plot_row,inverse)
	else:
		for candidate in lot.visual.find_children("*","GeometryInstance3D",true,false):
			_include(candidate,plot_row,inverse)
			if candidate is MeshInstance3D and candidate.mesh!=null:
				plot_row.bounds=_merge(plot_row.bounds,candidate.global_transform*candidate.mesh.get_aabb())
	if plot_row.bounds.size==Vector3.ZERO:plot_row["preserve_holder"]=true
	holders.append(plot_row)

func invalidate()->void:
	if dirty:return
	for row in rows:
		if is_instance_valid(row.source):row.source.show()
	for source in patch_sources:
		if is_instance_valid(source):source.show()
	patch_sources.clear()
	patch_count=0
	patch_tool=null
	if is_instance_valid(merged_patch):merged_patch.free()
	merged_patch=null
	for record in holders:
		if is_instance_valid(record.holder):record.holder.show()
	for group in groups.values():
		for node in group.nodes.values():
			if is_instance_valid(node):node.free()
	rows.clear()
	holders.clear()
	groups.clear()
	dirty=true
	active=false
	source_count=0
	source_instances=0
	current_buffer_capacity=0
	last_camera=null

func _rebuild()->void:
	if not dirty:return
	var start:=Time.get_ticks_usec()
	var inverse:=global_transform.affine_inverse()
	for i in host.lots.size():_collect_plot(i,inverse)
	if patch_tool!=null:
		merged_patch=MeshInstance3D.new()
		merged_patch.name="ExactMergedParcelGroundPatches"
		merged_patch.mesh=patch_tool.commit()
		merged_patch.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(merged_patch)
		patch_tool=null
	dirty=false
	active=true
	last_camera=null
	last_rebuild_usec=Time.get_ticks_usec()-start

func _inside_frustum(box:AABB,planes:Array[Plane],extra:float=0.0)->bool:
	var mid:=box.get_center()
	var half:=box.size*.5
	var padding:=FRUSTUM_PAD+maxf(0.0,extra)
	for plane in planes:
		var n:=plane.normal
		var radius:=absf(n.x)*half.x+absf(n.y)*half.y+absf(n.z)*half.z+padding
		if plane.distance_to(mid)>radius:return false
	return true

func _distance_to_bounds(eye:Vector3,box:AABB)->float:
	return eye.distance_to(Vector3(clampf(eye.x,box.position.x,box.end.x),clampf(eye.y,box.position.y,box.end.y),clampf(eye.z,box.position.z,box.end.z)))

func _band(thresholds:Array[float],pixel_error:float)->int:
	var low:=0
	var high:=thresholds.size()
	while low<high:
		var mid:int=(low+high)/2
		if thresholds[mid]<=pixel_error:low=mid+1
		else:high=mid
	return low

func _triangles(group:Dictionary,pixel_error:float)->int:
	var count:=0
	for surface in group.lod_data.surfaces:
		var n:int=surface.original
		for level in surface.levels:
			if level.edge>pixel_error:break
			n=level.triangles
		count+=n
	return count

func _distance_detail_factor(row:Dictionary,eye:Vector3,pixel_scale:float)->float:
	# High-quality game camera and close assets are untouched. For only
	# the tiny *distant* architecture, route existing imported geometric
	# levels to the appropriate screen footprint. The original materials,
	# textures, model stage and UVs remain original. Never change the
	# game's high-quality profile or globally select a low mode.
	if not row.architecture:return 1.0
	var distance_m:=_distance_to_bounds(eye,row.bounds)
	if distance_m<40.0:return 1.0
	var span:Vector3=row.bounds.size
	var maximum:=maxf(span.x,maxf(span.y,span.z))
	var projected_pixels:=maximum/maxf(.001,distance_m*pixel_scale)
	if projected_pixels>=100.0:return 1.0
	if projected_pixels>=40.0:
		return lerpf(1.0,3.0,1.0-smoothstep(40.0,100.0,projected_pixels))
	return lerpf(3.0,4.0,1.0-smoothstep(24.0,40.0,projected_pixels))

func _range_active(row:Dictionary,eye:Vector3)->bool:
	var depth:=eye.distance_to(row.center)
	var begin:float=row.begin
	var end:float=row.end
	if row.range_initialized:
		begin+=(-float(row.begin_margin) if row.range_active else float(row.begin_margin))
		end+=(float(row.end_margin) if row.range_active else -float(row.end_margin))
	var visible:bool=(float(row.begin)==0.0 or depth>=begin) and (float(row.end)==0.0 or depth<end)
	row.range_active=visible
	row.range_initialized=true
	return visible

func _batch_node(group:Dictionary,band:int,capacity:int)->MultiMeshInstance3D:
	if group.nodes.has(band):
		var existing:MultiMeshInstance3D=group.nodes[band]
		if existing.multimesh.instance_count<capacity:
			current_buffer_capacity+=capacity-existing.multimesh.instance_count
			existing.multimesh.instance_count=capacity
		return existing
	var mm:=MultiMesh.new()
	mm.transform_format=MultiMesh.TRANSFORM_3D
	mm.mesh=group.mesh
	mm.instance_count=capacity
	mm.visible_instance_count=0
	var node:=MultiMeshInstance3D.new()
	node.name="PlotInstances_%03d"%get_child_count()
	node.multimesh=mm
	node.cast_shadow=group.shadow
	node.layers=group.layers
	node.gi_mode=group.gi
	node.lod_bias=group.lod_bias
	node.extra_cull_margin=group.extra
	node.ignore_occlusion_culling=group.ignore
	node.hide()
	add_child(node)
	group.nodes[band]=node
	current_buffer_capacity+=capacity
	return node

func _write_transform(buffer:PackedFloat32Array,start:int,t:Transform3D)->void:
	buffer[start]=t.basis.x.x;buffer[start+1]=t.basis.y.x;buffer[start+2]=t.basis.z.x;buffer[start+3]=t.origin.x
	buffer[start+4]=t.basis.x.y;buffer[start+5]=t.basis.y.y;buffer[start+6]=t.basis.z.y;buffer[start+7]=t.origin.y
	buffer[start+8]=t.basis.x.z;buffer[start+9]=t.basis.y.z;buffer[start+10]=t.basis.z.z;buffer[start+11]=t.origin.z

func _submit(group:Dictionary,band:int,visible:Array)->void:
	var signature:Array[int]=[]
	for row in visible:signature.append(row.index)
	if group.signature.has(band) and group.signature[band]==signature:return
	group.signature[band]=signature
	if visible.is_empty():
		if group.nodes.has(band):
			var hidden:MultiMeshInstance3D=group.nodes[band]
			hidden.multimesh.visible_instance_count=0
			hidden.hide()
		return
	var active_count:=0
	for row in visible:active_count+=row.transforms.size()
	var capacity:=1
	while capacity<active_count:capacity*=2
	var node:=_batch_node(group,band,capacity)
	var mm:=node.multimesh
	var buffer:=PackedFloat32Array()
	buffer.resize(mm.instance_count*12)
	var ordinal:=0
	var bounds:=AABB()
	for row in visible:
		for t:Transform3D in row.transforms:
			_write_transform(buffer,ordinal*12,t)
			bounds=_merge(bounds,t*group.mesh.get_aabb())
			ordinal+=1
	mm.custom_aabb=bounds.grow(.005)
	mm.buffer=buffer
	mm.visible_instance_count=ordinal
	node.show()
	node.set_meta("active_count",ordinal)
	upload_count+=1

func _update_exact_lod(group:Dictionary,band:int,visible:Array,eye:Vector3,pixel_scale:float)->void:
	if visible.is_empty():return
	var node:MultiMeshInstance3D=group.nodes[band]
	var minimum:=INF
	var instances:=0
	for row in visible:
		minimum=minf(minimum,row.effective_distance)
		instances+=row.transforms.size()
	# GLES3 normally chooses a LOD for the group by its *entire* AABB.
	# All members here have the same imported per-surface LOD signature.
	# Normalize the group's bias to its actual nearest member (including
	# the original scale & bias). Thus a broad AABB cannot force near
	# detail on every castle; original pixel quality is retained.
	var world_box:=node.global_transform*node.multimesh.custom_aabb
	var group_distance:=_distance_to_bounds(eye,world_box.grow(float(group.extra)))
	var bias:float=1.0
	if not group.lod_data.thresholds.is_empty():
		bias=maxf(.001,group_distance/maxf(.001,minimum)) if minimum>.001 and group_distance>.001 else 128.0
		bias=minf(128.0,bias*1.00001)
		if not is_equal_approx(node.lod_bias,bias):node.lod_bias=bias
	var actual_error:=group_distance/maxf(.001,bias)*pixel_scale
	current_batched_triangles+=_triangles(group,actual_error)*instances

func sync_camera(force:bool=false)->void:
	if legacy_review or not is_instance_valid(host) or not is_instance_valid(host.camera) or not host.camera.current or not host.root_geometry.visible:return
	if dirty:_rebuild()
	var camera:Camera3D=host.camera
	var pose:=camera.global_transform
	var size:=host.get_viewport().get_visible_rect().size
	if not force and camera==last_camera and last_size==size and last_pose.origin.distance_squared_to(pose.origin)<CAMERA_RECHECK*CAMERA_RECHECK and last_pose.basis.is_equal_approx(pose.basis):return
	last_camera=camera
	last_pose=pose
	last_size=size
	update_count+=1
	var planes:=camera.get_frustum()
	var eye:=pose.origin
	current_visible_instances=0
	current_original_draws=0
	current_batched_draws=0
	current_draw_groups=0
	current_visible_plots=0
	current_original_triangles=0
	current_batched_triangles=0
	current_distant_architecture_count=0
	current_max_distant_error=1.0
	var pixel_scale:=2.0*tan(deg_to_rad(camera.fov)*.5)*host.get_viewport().mesh_lod_threshold/maxf(1.0,size.x)
	for group in groups.values():group.selected={}
	for holder in holders:
		var visible:bool=bool(holder.get("preserve_holder",false)) or _inside_frustum(holder.bounds,planes)
		holder.holder.visible=visible
		if not visible:continue
		current_visible_plots+=1
		for row in holder.rows:
			if not _inside_frustum(row.bounds,planes,row.extra) or not _range_active(row,eye):continue
			var group:Dictionary=groups[row.key]
			var effective:=_distance_to_bounds(eye,row.bounds.grow(float(row.extra)))/float(row.effective_scale)
			var base_error:=effective*pixel_scale
			var factor:=_distance_detail_factor(row,eye,pixel_scale)
			row.detail_factor=factor
			if factor>1.001:
				current_distant_architecture_count+=1
				current_max_distant_error=maxf(current_max_distant_error,factor)
			row.effective_distance=effective*factor
			var error:=base_error*factor
			var band:=_band(group.lod_data.thresholds,error)
			current_original_triangles+=_triangles(group,base_error)*row.transforms.size()
			if not group.selected.has(band):group.selected[band]=[]
			group.selected[band].append(row)
			current_original_draws+=row.mesh.get_surface_count()
			current_visible_instances+=row.transforms.size()
	for group in groups.values():
		var bands:Dictionary={}
		for band in group.nodes:bands[band]=true
		for band in group.selected:bands[band]=true
		for band in bands:
			var chosen:Array=group.selected.get(band,[])
			_submit(group,band,chosen)
			if not chosen.is_empty():
				current_draw_groups+=1
				current_batched_draws+=group.mesh.get_surface_count()
				_update_exact_lod(group,band,chosen,eye,pixel_scale)
	if patch_count>0:
		current_batched_draws+=1
		current_batched_triangles+=patch_count*16
		for source in patch_sources:
			var box:=source.global_transform*source.mesh.get_aabb()
			if _inside_frustum(box,planes):
				current_original_draws+=1
				current_original_triangles+=16

func deactivate()->void:
	invalidate()

func _process(_delta:float)->void:
	if is_visible_in_tree():sync_camera()
