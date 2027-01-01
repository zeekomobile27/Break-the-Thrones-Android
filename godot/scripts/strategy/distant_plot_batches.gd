extends Node3D
## Distant architecture render submission; source-only enable review.
##
## Same generated geometry, mesh resource, material, per-plot transform,
## light/shadow flags and receipt-owned scene nodes. Small spatial batches
## are an alternative draw submission for whole-village overview, never for
## close/intermediate views. No server/read/write/selection state here.
## Caller MUST invalidate before freeing/replacing any plot visual; village
## _build_plot does this. Originals become visible immediately on invalidation.
const ACTIVATE_DISTANCE:=160.0
const DEACTIVATE_DISTANCE:=144.0
var host:Node3D
var dirty:=true
var active:=false
var batches:Array[Dictionary]=[]
var last_rebuild_usec:=0
var raw_surface_submissions_saved:=0
var sources_batched:=0

func configure(village:Node3D)->void:
	name="DistantArchitectureReview"
	host=village

func _eligible(source:MeshInstance3D)->bool:
	if source.mesh==null or not source.visible or not source.is_visible_in_tree() or source.skin!=null:return false
	if source.material_override!=null or source.material_overlay!=null or source.transparency!=0.0:return false
	if source.visibility_range_begin!=0.0 or source.visibility_range_end!=0.0:return false
	if source.custom_aabb!=AABB():return false
	for surface in source.mesh.get_surface_count():
		if source.get_surface_override_material(surface)!=null:return false
	return true

func _rebuild()->void:
	assert(not active and dirty)
	var start:=Time.get_ticks_usec()
	var buckets:Dictionary={}
	var inverse:=global_transform.affine_inverse()
	for i in host.lots.size():
		var lot:Dictionary=host.lots[i]
		if not is_instance_valid(lot.residence):continue
		# Two adjacent rows/columns, and never across the broad palace
		# avenue separating the two halves of the occupied plot grid.
		var row:int=i/10
		var col:int=i%10
		var side:int=0 if col<5 else 1
		var col_in_side:int=col%5
		var cell:=Vector3i(side,col_in_side/2,row/2)
		for architectural_root in lot.residence.get_children():
			if not architectural_root.has_meta("distant_architecture_kind"):continue
			var sources:Array[Node]=architectural_root.find_children("*","MeshInstance3D",true,false)
			if architectural_root is MeshInstance3D:sources.push_front(architectural_root)
			for item in sources:
				var source:MeshInstance3D=item
				if not _eligible(source):continue
				var key:="%s:%s:%s:%d:%d:%d:%.6f:%.6f:%s"%[str(cell),architectural_root.get_meta("distant_architecture_kind"),source.mesh.get_instance_id(),source.cast_shadow,source.layers,source.gi_mode,source.lod_bias,source.extra_cull_margin,source.ignore_occlusion_culling]
				if not buckets.has(key):buckets[key]={"cell":cell,"sources":[],"transforms":[]}
				buckets[key].sources.append(source)
				buckets[key].transforms.append(inverse*source.global_transform)
	raw_surface_submissions_saved=0
	sources_batched=0
	for key in buckets:
		var bucket:Dictionary=buckets[key]
		if bucket.sources.size()<2:continue
		var source:MeshInstance3D=bucket.sources[0]
		# Center of the actual authored transforms, not a valley-wide box.
		var center:=Vector3.ZERO
		for matrix in bucket.transforms:center+=matrix.origin
		center/=float(bucket.sources.size())
		var mm:=MultiMesh.new()
		mm.transform_format=MultiMesh.TRANSFORM_3D
		mm.mesh=source.mesh
		mm.instance_count=bucket.sources.size()
		var batch:=MultiMeshInstance3D.new()
		batch.name="OverviewExactArchitecture_%03d"%get_child_count()
		batch.multimesh=mm
		batch.position=center
		batch.cast_shadow=source.cast_shadow
		batch.layers=source.layers
		batch.gi_mode=source.gi_mode
		batch.lod_bias=source.lod_bias
		batch.extra_cull_margin=source.extra_cull_margin
		batch.ignore_occlusion_culling=source.ignore_occlusion_culling
		batch.hide()
		var local:Array[Transform3D]=[]
		for j in mm.instance_count:
			var matrix:Transform3D=bucket.transforms[j]
			matrix.origin-=center
			local.append(matrix)
			mm.set_instance_transform(j,matrix)
		add_child(batch)
		batches.append({"node":batch,"sources":bucket.sources,"transforms":local,"cell":bucket.cell})
		sources_batched+=mm.instance_count
		raw_surface_submissions_saved+=(mm.instance_count-1)*source.mesh.get_surface_count()
	dirty=false
	last_rebuild_usec=Time.get_ticks_usec()-start

func activate()->void:
	if active or dirty or batches.is_empty():return
	# Defensive all-source validation before any visibility mutation.
	for item in batches:
		for source in item.sources:
			if not is_instance_valid(source) or not _eligible(source):
				invalidate()
				return
	for item in batches:
		for source in item.sources:source.hide()
		item.node.show()
	active=true

func deactivate()->void:
	if not active:return
	for item in batches:
		if is_instance_valid(item.node):item.node.hide()
		for source in item.sources:
			if is_instance_valid(source):source.show()
	active=false

func invalidate()->void:
	# Called before an authoritative source is freed: there is no frame in
	# which old batched geometry can survive a changed receipt.
	deactivate()
	for item in batches:
		if is_instance_valid(item.node):item.node.free()
	batches.clear()
	dirty=true
	raw_surface_submissions_saved=0
	sources_batched=0

func update_mode()->void:
	if not is_instance_valid(host) or not is_instance_valid(host.camera) or not host.camera.current:
		deactivate()
		return
	# Only the actual settled/transitioning camera distance, never an
	# unvalidated requested zoom. Preserve exact original near draw nodes.
	var distance_m:float=host.distance
	# On mobile, switch earlier to the same immutable mesh resources in
	# small 2x2 cells. Keep close view's individual imported LOD intact.
	var activate_at:float=64.0 if host.mobile_runtime_budget else ACTIVATE_DISTANCE
	var deactivate_at:float=56.0 if host.mobile_runtime_budget else DEACTIVATE_DISTANCE
	if active and distance_m<deactivate_at:
		deactivate()
	if not active and distance_m>=activate_at:
		if dirty:_rebuild()
		activate()

func _process(_delta:float)->void:
	update_mode()

func _exit_tree()->void:
	deactivate()
