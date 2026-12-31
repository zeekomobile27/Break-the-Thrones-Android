extends SceneTree
## Actual production village, synthetic receipt-only occupancy. No live
## networking, assets added, movement actors or authority/service changes.
const Grid=preload("res://tests/village_route_grid.gd")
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

var scene:Node3D
var obstacles:Array[Rect2]=[]
var source_points:Array[Vector2]=[]
var gate_farms:Dictionary={}
var target_points:Array[Vector2]=[]
var targets:Array[String]=[]
var checked_terrain_triangles:=0
var geometry_rects:=0

func _initialize()->void:call_deferred("_run")

func _receipt()->Dictionary:
	var plots:Array=[]
	var prices:Array=[]
	for i in 100:
		var expanded:=i%3==0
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

func _xz(p:Vector3)->Vector2:return Vector2(p.x,p.z)

func _rectangle(box:AABB)->Rect2:
	return Rect2(_xz(box.position),_xz(box.size))

func _bounds_mesh(node:Node3D,mesh:Mesh,instance:Transform3D=Transform3D.IDENTITY)->AABB:
	return (node.global_transform*instance)*mesh.get_aabb()

func _obstacle(box:AABB)->void:
	# Conservative horizontal projection of real visible low/body-height
	# model geometry, including overhanging architecture if combined in one
	# mesh. Pure ground paving barely above y=0 is not a solid obstacle.
	if box.end.y<=.08 or box.position.y>2.35:return
	var rect:=_rectangle(box)
	if rect.size.x<=0.001 or rect.size.y<=0.001:return
	obstacles.append(rect)
	geometry_rects+=1

func _collect(node:Node)->void:
	if node is MeshInstance3D and node.mesh!=null:
		if node.visible:_obstacle(_bounds_mesh(node,node.mesh))
	elif node is MultiMeshInstance3D and node.multimesh!=null and node.visible:
		var mm:MultiMesh=node.multimesh
		if mm.mesh!=null:
			for i in mm.instance_count:_obstacle(_bounds_mesh(node,mm.mesh,mm.get_instance_transform(i)))
	for child in node.get_children():_collect(child)

func _terrain_flat_review(node:Node)->void:
	if node is MeshInstance3D and node.mesh!=null:
		var triangles:PackedVector3Array=node.mesh.get_faces()
		for i in range(0,triangles.size(),3):
			var a:Vector3=node.global_transform*triangles[i]
			var b:Vector3=node.global_transform*triangles[i+1]
			var c:Vector3=node.global_transform*triangles[i+2]
			if minf(a.x,minf(b.x,c.x))>94.8 or maxf(a.x,maxf(b.x,c.x))< -94.8:continue
			if minf(a.z,minf(b.z,c.z))>88.8 or maxf(a.z,maxf(b.z,c.z))< -88.8:continue
			assert(absf(a.y+.035)<.01 and absf(b.y+.035)<.01 and absf(c.y+.035)<.01,"Survey is not flat terrain")
			checked_terrain_triangles+=1
	for child in node.get_children():_terrain_flat_review(child)

func _survey()->void:
	# Every real player holding and every future relocation site is closed
	# to transit, independent of tier. No path through empty/vacant land.
	for i in scene.lots.size():
		var lot:Dictionary=scene.lots[i]
		assert(is_instance_valid(lot.residence) and lot.tier>0)
		var pos:Vector2=_xz(lot.holder.global_position)
		obstacles.append(Rect2(pos-Vector2(6.2,5.5),Vector2(12.4,11.0)))
		var frontage:=pos+Vector2(0,7.0)
		source_points.append(frontage)
		if lot.expanded:
			var soil:MeshInstance3D=lot.visual.get_node("ReceiptFarmStrip/FarmStripSoil")
			var farm:=_rectangle(_bounds_mesh(soil,soil.mesh))
			obstacles.append(farm)
			# This is an actual strip across the gate centerline, not a
			# false navigation start. Explicitly retain the blockage.
			assert(farm.has_point(pos+Vector2(0,5.42)))
			assert(farm.end.y>pos.y+5.5 and farm.position.x<pos.x and farm.end.x>pos.x)
			gate_farms[i]=Vector2(farm.position.y-pos.y,farm.end.y-pos.y)
	for pos in scene.relocation_plots:
		obstacles.append(Rect2(_xz(pos)-Vector2(6.2,5.5),Vector2(12.4,11.0)))
	assert(source_points.size()==100 and scene.relocation_plots.size()==80)
	assert(scene.npc_homes.size()==20 and gate_farms.size()==34)

	# Mark exact obstacles from production GLBs/MultiMesh placements;
	# skip only specifically known walkable floor, ambient grass and
	# nonstatic actors. No physics bodies exist for these art-only meshes.
	var terrain_count:=0
	var market_count:=0
	var palace_count:=0
	for child in scene.root_geometry.get_children():
		if child.scene_file_path.ends_with("referenceterrain.glb"):
			terrain_count+=1
			_terrain_flat_review(child)
			continue
		if child.name in ["RoyalMarblePublicPlaza","FutureRelocationVacantSites","SharedLowCostValleyGroundcover"]:continue
		if child==scene.selection:continue
		var actor:=false
		for resident in scene.residents:
			if resident.node==child:actor=true;break
		if actor or child in scene.birds:continue
		if child.name=="VillageHistoricalSouq":
			for stall in child.get_children():
				if stall.name.begins_with("Souq_"):
					_collect(stall)
					market_count+=1
			continue
		if child==scene.royal_palace:
			# Its full approved palace landmark rectangle also protects
			# enclosed garden/water, regardless of lower surface materials.
			obstacles.append(_rectangle(child.global_transform*AABB(Vector3(-13.05,-.06,-14.85),Vector3(26.1,17.8,29.7))))
			palace_count+=1
		_collect(child)
	assert(terrain_count==1 and checked_terrain_triangles>0 and market_count==6 and palace_count==1)
	assert(geometry_rects>100)
	targets.append("market approach")
	target_points.append(Vector2(0,27.0))
	for i in scene.npc_homes.size():
		var home:Node3D=scene.npc_homes[i]
		# Exact actual rendered home bounds (including garden attachments).
		# Arrival is exterior +Z, not a teleport through a residence.
		var box: AABB=home.global_transform*scene._model_local_bounds(home)
		targets.append("resident_%02d"%(i+1))
		target_points.append(Vector2(home.global_position.x,box.end.z+.9))
	assert(target_points.size()==21)
	print("ROUTE_GEOMETRY renders=",geometry_rects," obstacles=",obstacles.size(),
		" flat_terrain_triangles=",checked_terrain_triangles," gate_farms=",gate_farms.size(),
		" farm_relative_z_range=",gate_farms[0])

func _turns(points:PackedVector2Array)->Array:
	var result:Array=[]
	if points.is_empty():return result
	result.append(_xz_text(points[0]))
	var prev:=Vector2.ZERO
	for i in range(1,points.size()):
		var d:=points[i]-points[i-1]
		if i>1 and d!=prev:result.append(_xz_text(points[i-1]))
		prev=d
	result.append(_xz_text(points[-1]))
	return result

func _xz_text(p:Vector2)->Array:return [p.x,p.y]

func _route_audit(radius:float)->void:
	var grid:=Grid.new()
	grid.configure(obstacles,radius)
	var source_ids:=PackedInt32Array()
	for p in source_points:source_ids.append(grid.point_id(p))
	var market_routes:=0
	var resident_routes:=0
	var clear_sources:=0
	var gate_blocked_routes:=0
	var sample:Dictionary={}
	for id in source_ids:
		if grid.open_id(id):clear_sources+=1
	for i in target_points.size():
		var goal:int=grid.point_id(target_points[i])
		var tree:PackedInt32Array=grid.tree(goal)
		var reached:=0
		var gate_clear:=0
		for seat in source_ids.size():
			var path:PackedVector2Array=grid.path(source_ids[seat],goal,tree)
			if path.is_empty():continue
			# Path checks all cardinal adjacency and each real inflated
			# obstacle cell. No diagonal corners, no off-lane fallback.
			assert(path[0].distance_to(source_points[seat])<=Grid.STEP)
			assert(path[-1].distance_to(target_points[i])<=Grid.STEP)
			reached+=1
			if gate_farms.has(seat):gate_blocked_routes+=1
			else:gate_clear+=1
			if sample.is_empty() and radius==Grid.WALK_RADIUS and not gate_farms.has(seat):
				sample={"seat":seat,"destination":targets[i],"metres":(path.size()-1)*Grid.STEP,
					"exterior_stage_only":true,"turns":_turns(path)}
		if i==0:market_routes=reached
		else:resident_routes+=reached
		print("ROUTE_ENDPOINT radius=",radius," target=",targets[i]," point=",_xz_text(target_points[i]),
			" lane=",grid.lane(target_points[i])," clear=",grid.open_id(goal),
			" exterior_routes=",reached," excluding_farm_gate=",gate_clear)
	print("ROUTE_SUMMARY ",JSON.stringify({"radius":radius,"clear_sources":clear_sources,
		"market_exterior_routes":market_routes,"resident_exterior_routes":resident_routes,
		"candidate_pairs":2100,"farm_gate_blocked_even_with_exterior_route":gate_blocked_routes,
		"sample":sample}))

func _run()->void:
	root.size=Vector2i(720,1600)
	await process_frame
	scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	var session:=OfflineSession.new()
	scene.add_child(session)
	session.verified=true
	scene.session=session
	scene.boot_snapshot=_receipt()
	root.add_child(scene)
	await process_frame
	assert(scene.world_ready and scene.snapshot.memberCount==100)
	scene._show_village()
	await process_frame
	assert(session.attempted_network==0)
	assert(scene.root_geometry.global_transform.is_equal_approx(Transform3D.IDENTITY))
	_survey()
	_route_audit(Grid.WALK_RADIUS)
	_route_audit(Grid.MOUNT_REVIEW_RADIUS)
	assert(session.attempted_network==0)
	print("PASS review-only actual geometry lane survey; no mounted traversal, gate traversal, movement or network enabled.")
	quit()
