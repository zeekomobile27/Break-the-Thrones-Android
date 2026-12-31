extends SceneTree
## Review-only forest grove on actual outside terrain. No live unlocks,
## animals, harvesting, route through reserves, or server writes.
const CYPRESS_FILES:Array[String]=["res://art/world/forest_cypress_review/cypress_near.glb","res://art/world/forest_cypress_review/cypress_mid.glb","res://art/world/forest_cypress_review/cypress_far.glb","res://art/world/forest_cypress_review/cypress_overview.glb"]
var scene:Node3D
var frame_metrics:Dictionary={}
const TIERS:Array[int]=[1,2,5,10]
class OfflineSession extends VillageSession:
	var attempted_network:=0
	func _ready()->void:pass
	func _process(_delta:float)->void:pass
	func restore(_strategy_first:bool=false)->void:
		attempted_network+=1
	func strategy_request(_action:Dictionary)->void:
		attempted_network+=1
	func _post(_url:String,_body:String,_headers_value:PackedStringArray)->Dictionary:
		attempted_network+=1
		return {"ok":false,"error":"ROUTE_REVIEW_NETWORK_BLOCKED"}

func _receipt()->Dictionary:
	var plots:Array=[]
	var prices:Array=[]
	for i in 100:
		var expanded:=true
		plots.append({"seat":i,"name":"ROUTE_FIXTURE_%03d"%i,"homeTier":TIERS[i%4],
			"farmTier":1+i%3 if expanded else 0,"expanded":expanded})
	var cost:={"gold":10,"wood":20,"stone":30,"marble":0}
	for i in 10:prices.append(cost.duplicate())
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001",
		"villageName":{"ar":"LOCAL ROUTE REVIEW","en":"LOCAL ROUTE REVIEW"},
		"revision":1,"memberCount":100,"ownSeat":44,"ownRevision":1,
		"resources":{"gold":500,"wood":400,"stone":400,"marble":80},
		"catalog":{"home":prices,"farm":[cost,cost,cost],"expand":cost},
		"plots":plots,"receipt":null}




func _initialize()->void:call_deferred("_run")
func _run()->void:
	_review_import_uids("res://art/world/forest_cypress_review")
	root.size=Vector2i(720,1600)
	scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	var session:=OfflineSession.new()
	scene.add_child(session)
	session.verified=true
	scene.session=session
	scene.boot_snapshot=_receipt()
	root.add_child(scene)
	await process_frame
	scene._show_village()
	await process_frame
	assert(scene.world_ready and scene.snapshot.memberCount==100 and session.attempted_network==0)
	scene.render_quality_mode="high"
	scene._apply_mobile_render_budget(true)
	var points:Variant=JSON.parse_string(FileAccess.get_file_as_string(OS.get_environment("LOTV_FOREST_LAYOUT")))
	assert(points.review_only)
	var by_species:Dictionary={0:[],2:[],3:[]}
	var positions:Array[Vector3]=[]
	for record in points.candidate_locations:
		var p:=Vector3(record.x,record.y,record.z)
		assert(absf(p.x)>=10.0 and p.z>=127.5)
		for lot in scene.lots:assert(absf(lot.position.x-p.x)>=7.8 or absf(lot.position.z-p.z)>=7.3)
		for reserve in scene.relocation_plots:assert(absf(reserve.x-p.x)>=7.8 or absf(reserve.z-p.z)>=7.3)
		for other in positions:assert(Vector2(other.x-p.x,other.z-p.z).length()>=3.519)
		positions.append(p)
		by_species[int(record.kind)].append(Transform3D(Basis(Vector3.UP,record.yaw).scaled(Vector3.ONE*float(record.scale)),p))
	var shrubs:Array[Transform3D]=[]
	var shrub_positions:Array[Vector3]=[]
	for record in points.understory:
		var p:=Vector3(record.x,record.y,record.z)
		assert(absf(p.x)>=10.0 and p.z>=127.5)
		for lot in scene.lots:assert(absf(lot.position.x-p.x)>=7.8 or absf(lot.position.z-p.z)>=7.3)
		for reserve in scene.relocation_plots:assert(absf(reserve.x-p.x)>=7.8 or absf(reserve.z-p.z)>=7.3)
		for other in positions:assert(Vector2(other.x-p.x,other.z-p.z).length()>=1.699)
		for other in shrub_positions:assert(Vector2(other.x-p.x,other.z-p.z).length()>=3.199)
		shrub_positions.append(p)
		shrubs.append(Transform3D(Basis(Vector3.UP,record.yaw).scaled(Vector3.ONE*float(record.scale)),p))
	# Cross-check each root against actual Godot imported terrain triangles;
	# source GLB samples are not accepted merely because they say grounded.
	var terrain:Node3D
	for child in scene.root_geometry.get_children():
		if child.scene_file_path.ends_with("referenceterrain.glb"):terrain=child;break
	assert(is_instance_valid(terrain))
	var tris:Array[PackedVector3Array]=[]
	for mesh_node in terrain.find_children("*","MeshInstance3D",true,false):
		var faces:PackedVector3Array=mesh_node.mesh.get_faces()
		for i in range(0,faces.size(),3):
			var a:Vector3=mesh_node.global_transform*faces[i]
			var b:Vector3=mesh_node.global_transform*faces[i+1]
			var c:Vector3=mesh_node.global_transform*faces[i+2]
			if minf(a.z,minf(b.z,c.z))>159 or maxf(a.z,maxf(b.z,c.z))<127:continue
			if minf(a.x,minf(b.x,c.x))>66 or maxf(a.x,maxf(b.x,c.x))< -66:continue
			tris.append(PackedVector3Array([a,b,c]))
	var max_ground_error:=0.0
	for p in positions+shrub_positions:
		var best_y:float=-INF
		for tri in tris:
			var hit:Variant=Geometry3D.segment_intersects_triangle(Vector3(p.x,p.y+2,p.z),Vector3(p.x,p.y-2,p.z),tri[0],tri[1],tri[2])
			if hit is Vector3:best_y=maxf(best_y,hit.y)
		assert(best_y>-INF and absf(best_y-p.y)<.025)
		max_ground_error=maxf(max_ground_error,absf(best_y-p.y))
	var village_focus:Vector3=scene.focus
	var village_distance:float=scene.distance
	await _sample_render_metrics("village_before")
	var folder:=OS.get_environment("LOTV_VISUAL_REVIEW_DIR")
	scene.focus=Vector3(0,0,137)
	scene.desired_focus=scene.focus
	scene.distance=65
	scene.desired_distance=65
	scene._sync_camera(1.0)
	scene.process_mode=Node.PROCESS_MODE_DISABLED
	await _photo(folder,"forest-01-original.png")
	await _sample_render_metrics("forest_before")
	var grove:=Node3D.new()
	grove.name="ForestHabitatReviewOnly"
	scene.root_geometry.add_child(grove)
	for kind:int in by_species:
		var arr:Array[Transform3D]=[]
		arr.assign(by_species[kind])
		if kind==2:_cypress_batch(grove,arr)
		else:scene._orchard_batch(grove,kind,arr,true)
	var groups:=grove.get_child_count()
	# Same existing scan-derived shrub, no new texture/mesh per plant.
	# Partition by world cells, near only, so dense foliage is never one
	# valley-wide draw band. Existing shadows unchanged.
	var small_cells:Dictionary={}
	for transform in shrubs:
		var key:=Vector2i(floori(transform.origin.x/16.),floori(transform.origin.z/16.))
		if not small_cells.has(key):small_cells[key]=[]
		small_cells[key].append(transform)
	for key in small_cells:
		var cell:=Node3D.new()
		var center:=Vector3((key.x+.5)*16.,0,(key.y+.5)*16.)
		cell.position=center
		grove.add_child(cell)
		var local:Array[Transform3D]=[]
		for transform in small_cells[key]:
			local.append(Transform3D(transform.basis,transform.origin-center))
		scene._orchard_import_batch(cell,scene.REFERENCE_SHRUB,local,1.0,true,.70,0.0,42.0)
	await process_frame
	var batches:=0
	var meshes:Dictionary={}
	var authored_triangles:=0
	var instance_total:=0
	for n in grove.find_children("*","MultiMeshInstance3D",true,false):
		var mm:MultiMesh=n.multimesh
		assert(mm!=null and mm.mesh!=null)
		batches+=1
		instance_total+=mm.instance_count
		meshes[mm.mesh.get_instance_id()]=true
		var triangles:=0
		for surface in mm.mesh.get_surface_count():
			var indices:PackedInt32Array=mm.mesh.surface_get_arrays(surface)[Mesh.ARRAY_INDEX]
			var verts:PackedVector3Array=mm.mesh.surface_get_arrays(surface)[Mesh.ARRAY_VERTEX]
			triangles+=indices.size()/3 if not indices.is_empty() else verts.size()/3
		authored_triangles+=triangles*mm.instance_count
	var summary={"review_only":true,"trees":positions.size(),"shrubs":shrubs.size(),"max_ground_error":max_ground_error,"species":groups,"new_cypress_instances":by_species[2].size(),"draw_batches_all_lods":batches,"shared_mesh_resources":meshes.size(),"instance_slots_all_lods":instance_total,"raw_authored_triangles_all_lods":authored_triangles,"network_requests":session.attempted_network,"note":"Not simultaneous visible geometry or device FPS; existing LOD/cell culling retained."}
	print("FOREST_REVIEW ",JSON.stringify(summary))
	await _photo(folder,"forest-02-groves.png")
	await _sample_render_metrics("forest_after")
	scene.focus=Vector3(-34,0,136)
	scene.desired_focus=scene.focus
	scene.distance=22
	scene.desired_distance=22
	scene._sync_camera(1.0)
	await _photo(folder,"forest-03-west-detail.png")
	scene.focus=Vector3(30,0,136)
	scene.desired_focus=scene.focus
	scene._sync_camera(1.0)
	await _photo(folder,"forest-04-east-detail.png")
	await _sample_render_metrics("forest_detail")
	scene.focus=village_focus
	scene.desired_focus=village_focus
	scene.distance=village_distance
	scene.desired_distance=village_distance
	scene._sync_camera(1.)
	await _sample_render_metrics("village_after")
	summary["mobile_renderer_counters"]=frame_metrics
	var output:=OS.get_environment("LOTV_FOREST_REPORT")
	if not output.is_empty():FileAccess.open(output,FileAccess.WRITE).store_string(JSON.stringify(summary,"  "))
	assert(session.attempted_network==0)
	print("PASS actual terrain grounded forest habitat geometry, shared LOD, all sites preserved")
	quit()


func _cypress_batch(grove:Node3D,placements:Array[Transform3D])->void:
	var species:=Node3D.new()
	species.name="CompactCypressNewForestReview"
	grove.add_child(species)
	var cells:Dictionary={}
	for placement in placements:
		var key:=Vector2i(floori(placement.origin.x/16.),floori(placement.origin.z/16.))
		if not cells.has(key):cells[key]=[]
		cells[key].append(placement)
	var thresholds:Array[float]=[0.,25.,42.,60.,0.]
	for key:Vector2i in cells:
		var cell:=Node3D.new()
		var center:=Vector3((key.x+.5)*16.,0,(key.y+.5)*16.)
		cell.position=center
		species.add_child(cell)
		var local:Array[Transform3D]=[]
		for transform in cells[key]:
			local.append(Transform3D(transform.basis,transform.origin-center))
		for index in CYPRESS_FILES.size():
			assert(ResourceLoader.exists(CYPRESS_FILES[index]))
			var packed:PackedScene=load(CYPRESS_FILES[index])
			scene._orchard_import_batch(cell,packed,local,1.0,true,.6,thresholds[index],thresholds[index+1])

func _photo(folder:String,name:String)->void:
	assert(is_equal_approx(scene.yaw,scene.VILLAGE_YAW) and is_equal_approx(scene.pitch,scene.VILLAGE_PITCH))
	if folder.is_empty() or DisplayServer.get_name()=="headless":return
	DirAccess.make_dir_recursive_absolute(folder)
	for i in 3:await process_frame
	await RenderingServer.frame_post_draw
	assert(root.get_texture().get_image().save_png(folder.path_join(name))==OK)


func _sample_render_metrics(label:String)->void:
	if DisplayServer.get_name()=="headless":return
	var rows:Array[Dictionary]=[]
	for i in 5:await process_frame
	for i in 3:
		await RenderingServer.frame_post_draw
		rows.append({"objects":RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_OBJECTS_IN_FRAME),"primitives":RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME),"draw_calls":RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME)})
		await process_frame
	frame_metrics[label]=rows

# External audit packs add only new review assets to exact exported data.
# Register their generated import UIDs, leaving original resources intact.
func _review_import_uids(directory:String,prefix:String="")->void:
	var dir:=DirAccess.open(directory)
	assert(dir!=null)
	for child in dir.get_directories():
		if child!=".godot" and prefix.is_empty():_review_import_uids(directory.path_join(child))
	for file in dir.get_files():
		if not file.ends_with(".import") or not file.begins_with(prefix):continue
		var cfg:=ConfigFile.new()
		assert(cfg.load(directory.path_join(file))==OK)
		var uid:String=cfg.get_value("remap","uid","")
		if uid.is_empty():continue
		var number:=ResourceUID.text_to_id(uid)
		var path:=directory.path_join(file.trim_suffix(".import"))
		if not ResourceUID.has_id(number):ResourceUID.add_id(number,path)
		else:assert(ResourceUID.get_id_path(number)==path)
