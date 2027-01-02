extends Node3D
## Mobile occupied villages retain exact logical plot trees, source meshes,
## materials, textures, UVs and imported 1-pixel LOD. Shared GPU draw buffers
## use per-source native LOD near the ground and immutable spatial batches
## at map scale. Godot culls the overview sectors as the camera moves.
const MOBILE_CACHE=preload("res://scripts/strategy/mobile_render_cache.gd")
const CAMERA_RECHECK:=.36
const FRUSTUM_PAD:=CAMERA_RECHECK+.025
const OVERVIEW_ENTER:=185.0
const OVERVIEW_EXIT:=167.0
const OVERVIEW_CELL:=80.0
const OVERVIEW_COALESCE_RECHECK:=.75
# Extra immutable transform memory only; meshes and textures are reused.
const OVERVIEW_LOCAL_BUFFER_BUDGET:=128*1024
const OVERVIEW_LOCAL_PLAN_LIMIT:=48
# Camera focus is grounded and its approved fixed pitch is .56 radians.
# At the exit threshold, even the lowest camera is above these ranges.
const OVERVIEW_MIN_EYE_Y:=88.0
var host:Node3D
var dirty:=true
var groups:Dictionary={}
var render_groups:Array[Dictionary]=[]
var render_holders:Array[Dictionary]=[]
var rows:Array[Dictionary]=[]
var holders:Array[Dictionary]=[]
# NPC stock architecture uses the same native stream, separately from the
# authoritative player holder list. Keep its logical visibility available to
# local rehearsal, route planning and overlays. Only the camera layer mask
# of the untouched original is disabled while its exact instance is drawn.
var npc_holders:Array[Dictionary]=[]
var npc_stock_count:=0
var npc_visible_stock_count:=0
var npc_original_stock_draws:=0
var npc_batched_stock_draws:=0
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
var prepared_lod_hits:=0
var prepared_lod_misses:=0
var merged_patch:MeshInstance3D
var patch_sources:Array[MeshInstance3D]=[]
var patch_bounds:Array[AABB]=[]
var patch_tool:SurfaceTool
var patch_count:=0
var overview_enabled:=true
var overview_active:=false
var overview_buckets:Dictionary={}
var overview_native_rows:Array[Dictionary]=[]
var overview_native_stock:Array[Dictionary]=[]
var overview_aggregates:Array[Dictionary]=[]
# The map-wide group may cross a portrait edge; exact local groups can
# still coalesce without uploads. Keep children resident once built.
var overview_local_aggregates:Array[Dictionary]=[]
var overview_local_merge_enabled:=true
var overview_local_buffer_bytes:=0
var overview_last_pose:=Transform3D.IDENTITY
var overview_last_size:=Vector2.ZERO
var overview_last_fov:=0.0
var overview_writes:=0
var last_fov:=0.0

func configure(village:Node3D)->void:
	name="OccupiedPlotRenderStream"
	host=village

func _material_mesh(source:GeometryInstance3D)->Mesh:
	if source is MeshInstance3D:return source.mesh
	if source is MultiMeshInstance3D and source.multimesh!=null:return source.multimesh.mesh
	return null

func _eligible(source:GeometryInstance3D,mesh:Mesh,allow_hidden:bool=false)->bool:
	if mesh==null or (not source.visible and not allow_hidden) or source.material_override!=null or source.material_overlay!=null:return false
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
	var key:=MOBILE_CACHE.key(mesh)
	if key.is_empty():
		# Runtime-generated vegetation/markers have no imported LOD streams.
		return MOBILE_CACHE.plain_description(mesh)
	if host.mobile_render_cache!=null:
		var prepared:Dictionary=host.mobile_render_cache.lookup(mesh)
		if not prepared.is_empty():
			prepared_lod_hits+=1
			return prepared
	prepared_lod_misses+=1
	if not OS.has_feature("android"):
		return MOBILE_CACHE.describe_for_build(mesh)
	# Defensive unknown asset fallback. Let Godot perform ordinary native
	# LOD rather than synchronously reading mobile GPU buffers or crashing.
	return MOBILE_CACHE.plain_description(mesh)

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
	patch_bounds.append(source.global_transform*mesh.get_aabb())
	source.hide()
	patch_count+=1
	return true

func _include(source:GeometryInstance3D,plot_row:Dictionary,inverse:Transform3D,npc_stock:bool=false)->void:
	var mesh:=_material_mesh(source)
	if not _eligible(source,mesh,npc_stock):return
	if not npc_stock and _collect_ground_patch(source,inverse):return
	var authored:Array=[]
	if source is MultiMeshInstance3D:
		authored=source.get_meta("authored_placements",source.get_meta("vacant_marker_transforms",[]))
		if authored.size()!=source.multimesh.instance_count:return
	else:authored=[Transform3D.IDENTITY]
	var transforms:Array[Transform3D]=[]
	var bounds:=AABB()
	var local_bounds:=AABB()
	var packed:=PackedFloat32Array()
	packed.resize(authored.size()*12)
	var mesh_bounds:=mesh.get_aabb()
	for item:Transform3D in authored:
		var transform:=source.global_transform*item
		var local:=inverse*transform
		_write_transform(packed,transforms.size()*12,local)
		transforms.append(local)
		bounds=_merge(bounds,transform*mesh_bounds)
		local_bounds=_merge(local_bounds,local*mesh_bounds)
	if transforms.is_empty():return
	var key:="%s:%d:%d:%d:%.6f:%.6f:%s:%s"%[mesh.get_instance_id(),source.cast_shadow,source.layers,source.gi_mode,source.lod_bias,source.extra_cull_margin,source.ignore_occlusion_culling,npc_stock]
	if not groups.has(key):
		groups[key]={"mesh":mesh,"shadow":source.cast_shadow,"layers":source.layers,"gi":source.gi_mode,
			"lod_bias":source.lod_bias,"extra":source.extra_cull_margin,"ignore":source.ignore_occlusion_culling,
			"nodes":{},"selected":{},"signature":{},"lod_data":_native_lod_description(mesh),"npc_stock":npc_stock,
			"index":render_groups.size(),"bands":[]}
		render_groups.append(groups[key])
	var group:Dictionary=groups[key]
	if not group.has("triangle_bands"):
		# At a fixed imported threshold the entire surface-level triangle
		# signature is constant. Precompute every sum exactly once.
		var totals:=PackedInt32Array()
		totals.append(_triangles_uncached(group,0.0))
		for edge in group.lod_data.thresholds:totals.append(_triangles_uncached(group,edge))
		group.triangle_bands=totals
		group.surface_count=mesh.get_surface_count()
		for i in totals.size():
			var members:Array=[]
			group.bands.append({"rows":members,"instances":0,"nearest":INF,"bounds":AABB()})
			group.selected[i]=members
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
		"group_index":group.index,"bounds":bounds,"center":bounds.get_center(),"half":bounds.size*.5,"local_bounds":local_bounds,"packed":packed,"count":transforms.size(),"architecture":architecture,"effective_scale":maxf(.001,source_scale*source.lod_bias),
		"begin":source.visibility_range_begin,"end":source.visibility_range_end,
		"begin_margin":source.visibility_range_begin_margin,"end_margin":source.visibility_range_end_margin,
		"range_initialized":false,"range_active":true,"extra":source.extra_cull_margin,"plot":plot_row.index,"index":rows.size(),
		"distance_bounds":bounds.grow(source.extra_cull_margin),"max_span":maxf(bounds.size.x,maxf(bounds.size.y,bounds.size.z)),
		"ranged":source.visibility_range_begin>0.0 or source.visibility_range_end>0.0,"npc_stock":npc_stock,"source_layers":source.layers}
	rows.append(row)
	plot_row.rows.append(row)
	plot_row.bounds=_merge(plot_row.bounds,bounds)
	if npc_stock:
		# Do not change source.visible: house practice must still be able to
		# verify, hide and restore precisely this original stock mesh. Its
		# ordinary visibility signal updates the exact batch immediately.
		source.set_meta("npc_stock_render_visibility",source.visible)
		source.layers=0
		var callback:=_npc_visibility_changed.bind(source)
		row.npc_callback=callback
		source.visibility_changed.connect(callback)
		npc_stock_count+=1
	else:source.hide()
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
	plot_row.center=plot_row.bounds.get_center()
	plot_row.half=plot_row.bounds.size*.5
	holders.append(plot_row)

func _collect_npc_stock(inverse:Transform3D)->void:
	for index in host.npc_homes.size():
		var home:Node3D=host.npc_homes[index]
		if not is_instance_valid(home):continue
		var stock:=home.find_child("ReferenceHome1",true,false) as MeshInstance3D
		if not is_instance_valid(stock):continue
		var record:Dictionary={"index":index,"holder":home,"bounds":AABB(),"rows":[],"npc_stock":true}
		_include(stock,record,inverse,true)
		if record.rows.is_empty():continue
		record.center=record.bounds.get_center()
		record.half=record.bounds.size*.5
		npc_holders.append(record)

func _npc_visibility_changed(source:MeshInstance3D)->void:
	if dirty or not is_instance_valid(source) or not source.has_meta("npc_stock_render_visibility"):return
	# A scene's ancestor may hide/show. Only an actual stock flag change
	# suppresses/reinserts its one camera instance, not a whole neighborhood.
	if source.visible==bool(source.get_meta("npc_stock_render_visibility")):return
	source.set_meta("npc_stock_render_visibility",source.visible)
	# The near stream and overview buffers can both be resident. A
	# rehearsal's stock visibility change must reach the overview buffer
	# even when that buffer is currently hidden behind the near stream.
	for row in rows:
		if row.source!=source:continue
		if row.has("overview_key"):_write_overview_bucket(overview_buckets[row.overview_key])
		break
	if overview_active:
		_update_overview_npc_counts()
	else:
		sync_camera(true)

func invalidate()->void:
	if dirty:return
	for row in rows:
		if not is_instance_valid(row.source):continue
		if row.npc_stock:
			var stock:MeshInstance3D=row.source
			if stock.visibility_changed.is_connected(row.npc_callback):stock.visibility_changed.disconnect(row.npc_callback)
			stock.remove_meta("npc_stock_render_visibility")
			stock.layers=int(row.source_layers)
			# A running rehearsal owns source.visible; never reveal its real
			# house early when a receipt rebuilds the render-only stream.
		else:row.source.show()
	for source in patch_sources:
		if is_instance_valid(source):source.show()
	patch_sources.clear()
	patch_bounds.clear()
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
	npc_holders.clear()
	npc_stock_count=0
	npc_visible_stock_count=0
	npc_original_stock_draws=0
	npc_batched_stock_draws=0
	groups.clear()
	render_groups.clear()
	render_holders.clear()
	for bucket in overview_buckets.values():
		bucket.node.free()
	overview_buckets.clear()
	for plan in overview_aggregates:
		plan.aggregate.node.free()
	overview_aggregates.clear()
	for plan in overview_local_aggregates:
		plan.aggregate.node.free()
	overview_local_aggregates.clear()
	overview_local_buffer_bytes=0
	overview_last_size=Vector2.ZERO
	overview_native_rows.clear()
	overview_native_stock.clear()
	overview_active=false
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
	_collect_npc_stock(inverse)
	render_holders.assign(holders+npc_holders)
	if overview_enabled:_prepare_overview()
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

# Far enough to cover a large part of the valley, a camera can spend an
# entire drag in the same view tier. Keep GPU buffers resident per world
# sector and let the native renderer perform each drag's frustum test.
func _prepare_overview()->void:
	for row in rows:
		var vertical_distance:float=OVERVIEW_MIN_EYE_Y-row.center.y
		if row.end>0.0 and vertical_distance>row.end+row.end_margin:
			continue
		if row.end>0.0 or (row.begin>0.0 and vertical_distance<row.begin+row.begin_margin):
			if row.npc_stock:overview_native_stock.append(row)
			else:overview_native_rows.append(row)
			continue
		var cell:=Vector2i(floori(row.center.x/OVERVIEW_CELL),floori(row.center.z/OVERVIEW_CELL))
		var key:="%s:%s"%[row.key,str(cell)]
		if not overview_buckets.has(key):
			overview_buckets[key]={"rows":[],"count":0,"scale":0.0,"architecture":true,"node":null,"cell":cell}
		var bucket:Dictionary=overview_buckets[key]
		bucket.rows.append(row)
		bucket.count+=int(row.count)
		bucket.scale=maxf(bucket.scale,row.effective_scale)
		bucket.architecture=bucket.architecture and (row.architecture or row.npc_stock)
		if row.npc_stock:row.overview_key=key
	var mergeable:Dictionary={}
	for bucket in overview_buckets.values():
		var key:String=bucket.rows[0].key
		var group:Dictionary=groups[key]
		_make_overview_batch(bucket,group)
		bucket.grouped=false
		if bucket.npc_stock:continue
		if not mergeable.has(key):mergeable[key]=[]
		mergeable[key].append(bucket)
	for key in mergeable:
		var sectors:Array=mergeable[key]
		if sectors.size()<2:continue
		var group:Dictionary=groups[key]
		# If the catalog could not describe an imported mesh, retain its
		# ordinary native sector LOD on the baseline path.
		if group.lod_data.thresholds.is_empty() and not MOBILE_CACHE.key(group.mesh).is_empty():continue
		var parent:=_make_aggregate_plan(sectors,group)
		overview_aggregates.append(parent)
		if not overview_local_merge_enabled or sectors.size()<3:continue
		var clusters:Dictionary={}
		for sector in sectors:
			var cell:Vector2i=sector.cell
			var block:=Vector2i(floori(float(cell.x)*.5),floori(float(cell.y)*.5))
			if not clusters.has(block):clusters[block]=[]
			clusters[block].append(sector)
		for cluster in clusters.values():
			# A singleton already draws once. Do not duplicate the full parent.
			if cluster.size()<2 or cluster.size()==sectors.size():continue
			var bytes:=0
			for sector in cluster:bytes+=int(sector.count)*12*4
			if overview_local_buffer_bytes+bytes>OVERVIEW_LOCAL_BUFFER_BUDGET or overview_local_aggregates.size()>=OVERVIEW_LOCAL_PLAN_LIMIT:continue
			overview_local_buffer_bytes+=bytes
			var child:=_make_aggregate_plan(cluster,group)
			parent.children.append(child)
			overview_local_aggregates.append(child)
			for sector in cluster:sector.local_plan=true

func _make_aggregate_plan(sectors:Array,group:Dictionary)->Dictionary:
	var aggregate:Dictionary={"rows":[],"count":0,"scale":0.0,"architecture":false}
	for sector in sectors:
		aggregate.rows.append_array(sector.rows)
		aggregate.count+=int(sector.count)
		aggregate.scale=maxf(aggregate.scale,float(sector.scale))
	_make_overview_batch(aggregate,group)
	return {"aggregate":aggregate,"sectors":sectors,
		"thresholds":group.lod_data.thresholds,"active":false,"children":[]}

func _make_overview_batch(bucket:Dictionary,group:Dictionary)->void:
	var mm:=MultiMesh.new()
	mm.transform_format=MultiMesh.TRANSFORM_3D
	mm.mesh=group.mesh
	mm.instance_count=bucket.count
	var node:=MultiMeshInstance3D.new()
	node.name="OverviewSector"
	node.multimesh=mm
	node.cast_shadow=group.shadow
	node.layers=group.layers
	node.gi_mode=group.gi
	node.extra_cull_margin=group.extra
	node.ignore_occlusion_culling=group.ignore
	node.lod_bias=maxf(.001,float(bucket.scale)/(3.75 if bucket.architecture else 1.0))
	node.hide()
	add_child(node)
	bucket.node=node
	bucket.npc_stock=group.npc_stock
	_write_overview_bucket(bucket)
	bucket.world_bounds=(global_transform*mm.custom_aabb).grow(float(group.extra))

func _overview_fully_inside(box:AABB,planes:Array[Plane])->bool:
	var center:=box.get_center()
	var half:=box.size*.5
	for plane in planes:
		var radius:=plane.normal.abs().dot(half)
		if plane.distance_to(center)+radius>-OVERVIEW_COALESCE_RECHECK:return false
	return true

func _sync_overview_aggregates(camera:Camera3D)->void:
	var pose:=camera.global_transform
	var size:=get_viewport().get_visible_rect().size
	if size==overview_last_size and camera.fov==overview_last_fov and pose.basis.is_equal_approx(overview_last_pose.basis) and pose.origin.distance_squared_to(overview_last_pose.origin)<OVERVIEW_COALESCE_RECHECK*OVERVIEW_COALESCE_RECHECK:return
	overview_last_pose=pose
	overview_last_size=size
	overview_last_fov=camera.fov
	var planes:=camera.get_frustum()
	var pixel_scale:=2.0*tan(deg_to_rad(camera.fov)*.5)*get_viewport().mesh_lod_threshold/maxf(1.0,size.x)
	for plan in overview_aggregates:
		var combine:=_can_combine_overview(plan,planes,pose.origin,pixel_scale)
		if combine:
			if plan.active:continue
			_set_overview_plan_active(plan,true)
			for child in plan.children:_set_overview_plan_active(child,false)
			for sector in plan.sectors:_set_sector_grouped(sector,true)
		else:
			_set_overview_plan_active(plan,false)
			for child in plan.children:
				var local_combine:=_can_combine_overview(child,planes,pose.origin,pixel_scale)
				_set_overview_plan_active(child,local_combine)
				for sector in child.sectors:_set_sector_grouped(sector,local_combine)
			for sector in plan.sectors:
				if not sector.get("local_plan",false):_set_sector_grouped(sector,false)

func _can_combine_overview(plan:Dictionary,planes:Array[Plane],eye:Vector3,pixel_scale:float)->bool:
	var aggregate:Dictionary=plan.aggregate
	if not _overview_fully_inside(aggregate.world_bounds,planes):return false
	if not plan.thresholds.is_empty():
		var nearest:=INF
		var farthest:=0.0
		for sector in plan.sectors:
			var old_bias:float=sector.node.lod_bias
			var distance:=_distance_to_bounds(eye,sector.world_bounds)
			nearest=minf(nearest,maxf(.001,distance-OVERVIEW_COALESCE_RECHECK)/old_bias)
			farthest=maxf(farthest,(distance+OVERVIEW_COALESCE_RECHECK)/old_bias)
		# Reuse the original exact-band proof, with the same 0.75m guard.
		if _band(plan.thresholds,nearest*pixel_scale)!=_band(plan.thresholds,farthest*pixel_scale):return false
		var native_distance:=_distance_to_bounds(eye,aggregate.world_bounds)
		var bias:=maxf(.001,native_distance/maxf(.001,(nearest+farthest)*.5))
		if not is_equal_approx(aggregate.node.lod_bias,bias):aggregate.node.lod_bias=bias
	return true

func _set_overview_plan_active(plan:Dictionary,value:bool)->void:
	if value==bool(plan.active):return
	plan.active=value
	plan.aggregate.node.visible=value

func _set_sector_grouped(sector:Dictionary,value:bool)->void:
	if value==bool(sector.grouped):return
	sector.grouped=value
	sector.node.visible=not value

func _write_overview_bucket(bucket:Dictionary)->void:
	var mm:MultiMesh=bucket.node.multimesh
	var buffer:=PackedFloat32Array()
	var bounds:=AABB()
	var active_count:=0
	for row in bucket.rows:
		if row.npc_stock and not row.source.visible:continue
		buffer.append_array(row.packed)
		bounds=_merge(bounds,row.local_bounds)
		active_count+=int(row.count)
	buffer.resize(mm.instance_count*12)
	mm.custom_aabb=bounds.grow(.005)
	mm.buffer=buffer
	mm.visible_instance_count=active_count
	bucket.active_count=active_count
	bucket.node.visible=overview_active and active_count>0
	overview_writes+=1

func _update_overview_npc_counts()->void:
	npc_visible_stock_count=0
	npc_original_stock_draws=0
	npc_batched_stock_draws=0
	for bucket in overview_buckets.values():
		if not bucket.npc_stock or bucket.active_count==0:continue
		var surface_count:int=bucket.node.multimesh.mesh.get_surface_count()
		npc_visible_stock_count+=int(bucket.active_count)
		npc_original_stock_draws+=int(bucket.active_count)*surface_count
		npc_batched_stock_draws+=surface_count

func _set_overview(value:bool)->void:
	overview_active=value
	overview_last_size=Vector2.ZERO
	for plan in overview_aggregates:
		plan.active=false
		plan.aggregate.node.hide()
	for plan in overview_local_aggregates:
		plan.active=false
		plan.aggregate.node.hide()
	for bucket in overview_buckets.values():
		bucket.grouped=false
		bucket.node.visible=value and bucket.active_count>0
	for row in overview_native_rows:
		row.source.visible=value
	for row in overview_native_stock:
		# Native range selection owns this exceptional stock mesh. Keep
		# the original logical visibility under the rehearsal's control.
		row.source.layers=int(row.source_layers) if value else 0
	if value:
		for holder in holders:
			holder.holder.show()
		for group in groups.values():
			for node in group.nodes.values():node.hide()
		_update_overview_npc_counts()
	else:
		# Close buffers remain allocated. The next precise sync restores
		# batches whose membership survived the transition unchanged.
		last_camera=null

func _inside_frustum(box:AABB,planes:Array[Plane],extra:float=0.0)->bool:
	var mid:=box.get_center()
	var half:=box.size*.5
	var padding:=FRUSTUM_PAD+maxf(0.0,extra)
	for plane in planes:
		var n:=plane.normal
		var radius:=absf(n.x)*half.x+absf(n.y)*half.y+absf(n.z)*half.z+padding
		if plane.distance_to(mid)>radius:return false
	return true

func _inside_cached(mid:Vector3,half:Vector3,planes:Array[Plane],absolute:Array[Vector3],extra:float=0.0)->bool:
	var padding:=FRUSTUM_PAD+maxf(0.0,extra)
	for i in planes.size():
		var v:=absolute[i]
		var radius:=v.x*half.x+v.y*half.y+v.z*half.z+padding
		if planes[i].distance_to(mid)>radius:return false
	return true

# The conservative plot holder encloses every row. A plane which fully
# contains the holder cannot reject any of its children. Retain all uncertain
# planes, including padding/margin crossings, and still test those per row.
# This changes neither visibility nor the imported mesh/LOD selected below.
func _holder_frustum_mask(mid:Vector3,half:Vector3,planes:Array[Plane],absolute:Array[Vector3],preserve:bool=false)->int:
	var mask:=0
	for i in planes.size():
		var v:=absolute[i]
		var radius:=v.x*half.x+v.y*half.y+v.z*half.z
		var signed_distance:=planes[i].distance_to(mid)
		if not preserve and signed_distance>radius+FRUSTUM_PAD:return -1
		# Leave the existing padding as a guard band for float rounding and
		# the padded engine frustum used by the original per-row test.
		if signed_distance+radius>-FRUSTUM_PAD:mask|=1<<i
	return mask

func _inside_uncertain_planes(mid:Vector3,half:Vector3,planes:Array[Plane],absolute:Array[Vector3],mask:int,extra:float)->bool:
	var padding:=FRUSTUM_PAD+maxf(0.0,extra)
	var i:=0
	while mask!=0:
		if mask&1:
			var v:=absolute[i]
			var radius:=v.x*half.x+v.y*half.y+v.z*half.z+padding
			if planes[i].distance_to(mid)>radius:return false
		mask>>=1
		i+=1
	return true

func _distance_to_bounds(eye:Vector3,box:AABB)->float:
	return eye.distance_to(Vector3(clampf(eye.x,box.position.x,box.end.x),clampf(eye.y,box.position.y,box.end.y),clampf(eye.z,box.position.z,box.end.z)))

func _band(thresholds:Array,pixel_error:float)->int:
	var low:=0
	var high:=thresholds.size()
	while low<high:
		var mid:int=(low+high)/2
		if thresholds[mid]<=pixel_error:low=mid+1
		else:high=mid
	return low

func _triangles_uncached(group:Dictionary,pixel_error:float)->int:
	var count:=0
	for surface in group.lod_data.surfaces:
		var n:int=surface.original
		for level in surface.levels:
			if level.edge>pixel_error:break
			n=level.triangles
		count+=n
	return count

func _triangles(group:Dictionary,pixel_error:float)->int:
	return group.triangle_bands[_band(group.lod_data.thresholds,pixel_error)]

func _distance_detail_factor(row:Dictionary,eye:Vector3,pixel_scale:float,known_distance:float=-1.0)->float:
	# High-quality game camera and close assets are untouched. For only
	# the tiny *distant* architecture, route existing imported geometric
	# levels to the appropriate screen footprint. The original materials,
	# textures, model stage and UVs remain original. Never change the
	# game's high-quality profile or globally select a low mode.
	if not row.architecture:return 1.0
	var distance_m:=known_distance if known_distance>=0.0 else _distance_to_bounds(eye,row.bounds)
	if distance_m<40.0:return 1.0
	var maximum:float=row.max_span
	var projected_pixels:=maximum/maxf(.001,distance_m*pixel_scale)
	if projected_pixels>=100.0:return 1.0
	if projected_pixels>=40.0:
		return lerpf(1.0,3.0,1.0-smoothstep(40.0,100.0,projected_pixels))
	return lerpf(3.0,4.0,1.0-smoothstep(24.0,40.0,projected_pixels))

func _range_active(row:Dictionary,eye:Vector3)->bool:
	if not row.ranged:return true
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

func _submit(group:Dictionary,band:int,selection:Dictionary)->void:
	var visible:Array=selection.rows
	if group.signature.has(band):
		var previous:Array=group.signature[band]
		if previous.size()==visible.size():
			var same:=true
			for i in previous.size():
				if previous[i]!=visible[i].index:
					same=false
					break
			if same:
				if not visible.is_empty() and not group.nodes[band].visible:group.nodes[band].show()
				return
	var signature:Array[int]=[]
	for row in visible:signature.append(row.index)
	group.signature[band]=signature
	if visible.is_empty():
		if group.nodes.has(band):
			var hidden:MultiMeshInstance3D=group.nodes[band]
			hidden.multimesh.visible_instance_count=0
			hidden.hide()
		return
	var active_count:int=selection.instances
	var capacity:=1
	while capacity<active_count:capacity*=2
	var node:=_batch_node(group,band,capacity)
	var mm:=node.multimesh
	var buffer:=PackedFloat32Array()
	var bounds:=AABB()
	# Exact rows are immutable until receipt rebuild. Native packed-array
	# concatenation avoids 12 GDScript writes per transform on every pan.
	for row in visible:
		buffer.append_array(row.packed)
		bounds=_merge(bounds,row.local_bounds)
	buffer.resize(mm.instance_count*12)
	mm.custom_aabb=bounds.grow(.005)
	selection.bounds=(node.global_transform*mm.custom_aabb).grow(float(group.extra))
	mm.buffer=buffer
	mm.visible_instance_count=active_count
	node.show()
	node.set_meta("active_count",active_count)
	upload_count+=1

func _update_exact_lod(group:Dictionary,band:int,selection:Dictionary,eye:Vector3,pixel_scale:float)->void:
	var node:MultiMeshInstance3D=group.nodes[band]
	var minimum:float=selection.nearest
	var instances:int=selection.instances
	# GLES3 normally chooses a LOD for the group by its *entire* AABB.
	# All members here have the same imported per-surface LOD signature.
	# Normalize the group's bias to its actual nearest member (including
	# the original scale & bias). Thus a broad AABB cannot force near
	# detail on every castle; original pixel quality is retained.
	var group_distance:=_distance_to_bounds(eye,selection.bounds)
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
	var threshold:=OVERVIEW_EXIT if overview_active else OVERVIEW_ENTER
	var use_overview:bool=overview_enabled and host.distance>=threshold and camera.global_position.y>=OVERVIEW_MIN_EYE_Y
	if use_overview!=overview_active:_set_overview(use_overview)
	if overview_active:
		_sync_overview_aggregates(camera)
		return
	var pose:=camera.global_transform
	var size:=host.get_viewport().get_visible_rect().size
	if not force and camera==last_camera and last_size==size and last_fov==camera.fov and last_pose.origin.distance_squared_to(pose.origin)<CAMERA_RECHECK*CAMERA_RECHECK and last_pose.basis.is_equal_approx(pose.basis):return
	last_camera=camera
	last_pose=pose
	last_size=size
	last_fov=camera.fov
	update_count+=1
	var planes:=camera.get_frustum()
	var absolute:Array[Vector3]=[]
	for plane in planes:absolute.append(plane.normal.abs())
	var eye:=pose.origin
	current_visible_instances=0
	current_original_draws=0
	current_batched_draws=0
	current_draw_groups=0
	current_visible_plots=0
	npc_visible_stock_count=0
	npc_original_stock_draws=0
	npc_batched_stock_draws=0
	current_original_triangles=0
	current_batched_triangles=0
	current_distant_architecture_count=0
	current_max_distant_error=1.0
	var pixel_scale:=2.0*tan(deg_to_rad(camera.fov)*.5)*host.get_viewport().mesh_lod_threshold/maxf(1.0,size.x)
	for group in render_groups:
		for selection in group.bands:
			selection.rows.clear()
			selection.instances=0
			selection.nearest=INF
	for holder in render_holders:
		var npc_stock:bool=bool(holder.get("npc_stock",false))
		var plane_mask:=_holder_frustum_mask(holder.center,holder.half,planes,absolute,bool(holder.get("preserve_holder",false)))
		var visible:=plane_mask>=0
		if not npc_stock and holder.holder.visible!=visible:holder.holder.visible=visible
		if not visible:continue
		if not npc_stock:current_visible_plots+=1
		for row in holder.rows:
			if npc_stock and not row.source.visible:continue
			if (plane_mask!=0 and not _inside_uncertain_planes(row.center,row.half,planes,absolute,plane_mask,row.extra)) or not _range_active(row,eye):continue
			var group:Dictionary=render_groups[row.group_index]
			var raw_distance:=_distance_to_bounds(eye,row.distance_bounds)
			var effective:=raw_distance/float(row.effective_scale)
			var base_error:=effective*pixel_scale
			var factor:=_distance_detail_factor(row,eye,pixel_scale,raw_distance if float(row.extra)==0.0 else -1.0)
			row.detail_factor=factor
			if factor>1.001:
				current_distant_architecture_count+=1
				current_max_distant_error=maxf(current_max_distant_error,factor)
			var distance_with_detail:=effective*factor
			var base_band:=_band(group.lod_data.thresholds,base_error)
			var band:=_band(group.lod_data.thresholds,base_error*factor) if factor!=1.0 else base_band
			var count:int=row.count
			current_original_triangles+=int(group.triangle_bands[base_band])*count
			var selection:Dictionary=group.bands[band]
			selection.rows.append(row)
			selection.instances+=count
			selection.nearest=minf(selection.nearest,distance_with_detail)
			current_original_draws+=int(group.surface_count)
			current_visible_instances+=count
			if npc_stock:
				npc_visible_stock_count+=1
				npc_original_stock_draws+=int(group.surface_count)
	for group in render_groups:
		for band in group.bands.size():
			var selection:Dictionary=group.bands[band]
			if selection.instances==0 and not group.nodes.has(band):continue
			_submit(group,band,selection)
			if selection.instances>0:
				current_draw_groups+=1
				current_batched_draws+=int(group.surface_count)
				if group.npc_stock:npc_batched_stock_draws+=int(group.surface_count)
				_update_exact_lod(group,band,selection,eye,pixel_scale)
	if patch_count>0:
		current_batched_draws+=1
		current_batched_triangles+=patch_count*16
		for box in patch_bounds:
			if _inside_frustum(box,planes):
				current_original_draws+=1
				current_original_triangles+=16

func deactivate()->void:
	invalidate()

func _process(_delta:float)->void:
	if is_visible_in_tree():sync_camera()
