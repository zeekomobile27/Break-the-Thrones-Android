extends SceneTree
## Test-only authoritative shaped receipts; no calls to production services.
class FixtureSession extends VillageSession:
	var wire_calls:Array[Dictionary]=[]
	func _load_config()->bool:return false
	func restore(_strategy_first:bool=false)->void:status_changed.emit("LOGIN_REQUIRED")
	func strategy_request(action:Dictionary)->void:wire_calls.append(action.duplicate(true))
	func _post(_url:String,_body:String,_headers:PackedStringArray)->Dictionary:
		assert(false,"Private castle visual fixture must never contact a service")
		return {"ok":false,"error":"FIXTURE_ONLY"}
func _initialize()->void:
	call_deferred("_run")

func _receipt(tier:int,farm:int,expanded:bool,production:Dictionary={})->Dictionary:
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"Test Castle","homeTier":tier,"farmTier":farm,"expanded":expanded}
	var price:={"gold":10,"wood":10,"stone":10,"marble":0}
	var r:Dictionary={"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":tier,"memberCount":1,"ownSeat":44,"ownRevision":tier,"resources":{"gold":500,"wood":400,"stone":400,"marble":80},"plots":plots,"catalog":{"home":[price,price,price,price,price],"farm":[price,price,price],"expand":price}}
	if not production.is_empty():
		r.production=production.duplicate(true)
		r.production.sites.farm.unitsPerMinute=5+farm
		r.serverTimeMs=1700000000000
		r.resources.wheat=0
		r.catalog.production=_production_catalog()
	return r

func _production_catalog()->Dictionary:
	return {"hireGold":30,"maxWorkers":5,"sites":{"farm":{"resource":"wheat","capacity":100,"unitsPerMinute":5},"marble":{"resource":"marble","capacity":30,"unitsPerMinute":1},"mine":{"resource":"gold","capacity":60,"unitsPerMinute":2},"wood":{"resource":"wood","capacity":120,"unitsPerMinute":4},"stone":{"resource":"stone","capacity":90,"unitsPerMinute":3}}}

func _production(assigned:Array,active:Array,full:String="")->Dictionary:
	var catalog:Dictionary=_production_catalog()
	var sites:Dictionary={}
	for site in catalog.sites:
		var def:Dictionary=catalog.sites[site]
		var running:bool=site in active and site in assigned
		sites[site]={"resource":def.resource,"workers":1 if site in assigned else 0,"active":running,"stock":def.capacity if site==full else 0,"capacity":def.capacity,"unitsPerMinute":def.unitsPerMinute,"unlocked":true,"nextTickAtMs":1700000060000 if running and site!=full else null}
	return {"hiredWorkers":5,"availableWorkers":5-assigned.size(),"sites":sites}

func _touch(index:int,pos:Vector2,pressed:bool)->void:
	var t:=InputEventScreenTouch.new()
	t.index=index
	t.position=pos
	t.pressed=pressed
	root.push_input(t,true)

func _drag(index:int,pos:Vector2,relative:Vector2)->void:
	var d:=InputEventScreenDrag.new()
	d.index=index
	d.position=pos
	d.relative=relative
	root.push_input(d,true)

func _verify_arc_layout(fixed:Control)->void:
	var arc:Control=fixed.arc
	assert(arc.is_open() and arc.layout_boxes.size()==arc._actions.size())
	var expected:Rect2=fixed.ARC.project_aabb(fixed.estate_camera,fixed.estate.regions[fixed.arc_site])
	assert(arc.target_rect.is_equal_approx(expected))
	for i in arc.layout_boxes.size():
		var box:Rect2=arc.layout_boxes[i]
		assert(fixed.play_rect.encloses(box),"Arc action clipped outside playable region")
		for exclusion in arc.exclusions:assert(not exclusion.intersects(box))
		for j in i:assert(not box.intersects(arc.layout_boxes[j]))

func _open_region(scene:Node3D,key:String)->void:
	var fixed:Control=scene.private_court
	fixed._close_modal()
	fixed.focus_region(key)
	var pt:Vector2=fixed._point(fixed.CENTERS[key])
	assert(fixed.play_rect.has_point(pt))
	_touch(0,pt,true)
	_touch(0,pt,false)
	assert(scene.private_selection==key and fixed.arc.is_open() and not fixed.modal.visible)
	_verify_arc_layout(fixed)

func _choose_arc(fixed:Control,action:String)->void:
	for i in fixed.arc._actions.size():
		if fixed.arc._actions[i].id==action:
			var center:Vector2=fixed.arc.layout_boxes[i].get_center()
			_touch(0,center,true)
			_touch(0,center,false)
			return
	assert(false,"Context action missing: "+action)

func _tap_region(scene:Node3D,key:String)->void:
	_open_region(scene,key)
	_choose_arc(scene.private_court,"details")
	assert(scene.private_selection==key and scene.private_court.modal.visible and not scene.private_court.arc.is_open())

func _verify_static_decor(scope:Node3D)->void:
	var verified:=0
	for node in scope.find_children("*","MultiMeshInstance3D",true,false):
		if not node.has_meta("static_decor_batch"):continue
		var batch:MultiMeshInstance3D=node
		var sources:Array=batch.get_meta("identical_source_nodes")
		var transforms:Array=batch.get_meta("identical_transforms")
		assert(sources.size()==batch.multimesh.instance_count and transforms.size()==sources.size())
		assert(batch.is_visible_in_tree())
		for i in sources.size():
			var source:MeshInstance3D=sources[i]
			assert(not source.visible and source.has_meta("static_decor_source"))
			assert(source.mesh==batch.multimesh.mesh and source.cast_shadow==batch.cast_shadow)
			assert((batch.global_transform*transforms[i]).is_equal_approx(source.global_transform))
			assert(source.layers==batch.layers and source.gi_mode==batch.gi_mode)
			if DisplayServer.get_name()!="headless":assert(batch.multimesh.get_instance_transform(i).is_equal_approx(transforms[i]))
		verified+=sources.size()
	assert(verified>0,"Expected genuinely shared decorative instances")
	print("PASS exact static decor transforms: ",verified)

func _verify_life(estate:Node3D)->void:
	var roles:Dictionary={}
	for r in estate.court_residents:roles[r.role]=r
	assert(roles.size()==2 and roles.has("walk") and roles.has("orchard"))
	var farmer:Dictionary=estate.production_workers.farm
	assert(farmer.work_enabled)
	var sk:Skeleton3D=farmer.skeleton
	farmer.clock=.20
	estate._work_pose(farmer)
	var wrist:=sk.find_bone("wrist.R")
	var high:=sk.get_bone_global_pose(wrist).origin
	farmer.clock=2.3
	estate._work_pose(farmer)
	var low:=sk.get_bone_global_pose(wrist).origin
	# Real articulated hands reach down into the adjacent crop row and
	# the actual skeletal feet retain their idle ground anchor.
	assert(high.y-low.y>.26 and low.y<.48)
	for side in ["L","R"]:
		assert(sk.get_bone_global_pose(sk.find_bone("foot."+side)).origin.distance_to(farmer.feet[side].origin)<.025)
	var walker:Dictionary=roles.walk
	var begin:Vector3=walker.node.position
	var moved:=false
	for i in 60:
		estate._process(.25)
		var p:Vector3=walker.node.position
		if p.distance_to(begin)>.5:moved=true
		var flat:=Vector2(p.x,p.z)
		assert(flat.distance_to(Vector2(8.2,4.6))>2.25)
		assert(flat.distance_to(Vector2(-4.15,9.25))>1.2)
		assert(flat.distance_to(Vector2(0,3.25))>2.20)
		assert(absf(p.x+3.55)<.02 and p.z>=-1.06 and p.z<=5.61)
		assert(p.distance_to(roles.orchard.node.position)>1.0)
		for site in estate.production_workers:assert(p.distance_to(estate.production_workers[site].node.position)>1.0)
	assert(moved)
	print("PASS private estate worker planting with anchored skeletal feet, actual hand reach and collision-clear pedestrian route")

# Identical clock, actor, imported rig and IK algorithm. Read all global
# transforms only after each final flush; compare both full-pose paths.
func _review_pose_at(estate:Node3D,row:Dictionary,at:float,legacy:bool)->void:
	estate.legacy_full_pose_refresh_review=legacy
	row.record.clock=at
	if row.seated:estate._seated_pose(row.record)
	else:estate._work_pose(row.record)

func _pose_benchmark(estate:Node3D,rows:Array[Dictionary],legacy:bool)->int:
	var start:=Time.get_ticks_usec()
	for sample in 24:
		for row in rows:
			_review_pose_at(estate,row,float(sample)*.17,legacy)
	return Time.get_ticks_usec()-start

func _verify_pose_refresh_review(estate:Node3D)->void:
	var rows:Array[Dictionary]=[]
	for worker in estate.production_workers.values():rows.append({"record":worker,"seated":false})
	for worker in estate.court_residents:
		if worker.role!="walk":rows.append({"record":worker,"seated":false})
	for seat in estate.seated_residents:rows.append({"record":seat,"seated":true})
	assert(rows.size()==8)
	var compared:=0
	var max_position_delta:=0.0
	var max_basis_delta:=0.0
	for row in rows:
		var sk:Skeleton3D=row.record.skeleton
		assert(sk.get_bone_count()>100)
		for sample in [0.0,.15,.5,1.8,2.3,3.5,4.9,5.49]:
			_review_pose_at(estate,row,sample,true)
			var expected:Array[Transform3D]=[]
			for bone in sk.get_bone_count():expected.append(sk.get_bone_global_pose(bone))
			_review_pose_at(estate,row,sample,false)
			for bone in sk.get_bone_count():
				var actual:=sk.get_bone_global_pose(bone)
				max_position_delta=maxf(max_position_delta,actual.origin.distance_to(expected[bone].origin))
				for axis in 3:
					max_basis_delta=maxf(max_basis_delta,actual.basis[axis].distance_to(expected[bone].basis[axis]))
				assert(actual.origin.distance_to(expected[bone].origin)<.0001,"Pose position changed")
				for axis in 3:
					assert(actual.basis[axis].distance_to(expected[bone].basis[axis])<.0001,"Pose basis changed")
				compared+=1
	# Warm both paths, then alternate ordering so the test never treats
	# a single cold sample as evidence or requires an arbitrary speedup.
	_pose_benchmark(estate,rows,true)
	_pose_benchmark(estate,rows,false)
	var legacy_times:Array[int]=[]
	var lazy_times:Array[int]=[]
	for pair in 3:
		if pair%2==0:
			legacy_times.append(_pose_benchmark(estate,rows,true))
			lazy_times.append(_pose_benchmark(estate,rows,false))
		else:
			lazy_times.append(_pose_benchmark(estate,rows,false))
			legacy_times.append(_pose_benchmark(estate,rows,true))
	estate.legacy_full_pose_refresh_review=false
	legacy_times.sort()
	lazy_times.sort()
	print("PASS same all-bone global pose A/B: compared=",compared," max_position_delta=",max_position_delta," max_basis_delta=",max_basis_delta)
	print("CPU_MICROBENCH 192 same poses per sample: legacy_us=",legacy_times," lazy_us=",lazy_times," medians=",legacy_times[1],"/",lazy_times[1])

func _path_baseline(estate:Node3D,distance:float)->Vector3:
	# Unmodified 245 O(n) path table lookup for functional equivalence and a
	# local CPU microbenchmark (not a handset frame time).
	var total:float=estate.horse_distances[-1]
	var d:=fposmod(distance,total)
	for i in range(1,estate.horse_distances.size()):
		if estate.horse_distances[i]>=d:
			return estate.horse_path[i-1].lerp(estate.horse_path[i],(d-estate.horse_distances[i-1])/maxf(.001,estate.horse_distances[i]-estate.horse_distances[i-1]))
	return estate.horse_path[0]

func _verify_perf_life(estate:Node3D)->void:
	var total:float=estate.horse_distances[-1]
	for i in 1025:
		var d:float=(float(i)-512.0)*total/257.0
		assert(estate._horse_path_at(d).distance_to(_path_baseline(estate,d))<.00001)
	var checksum:=0.0
	var start:=Time.get_ticks_usec()
	for i in 6000:checksum+=_path_baseline(estate,float(i)*.17).x
	var legacy_usec:=Time.get_ticks_usec()-start
	start=Time.get_ticks_usec()
	var opt_checksum:=0.0
	for i in 6000:opt_checksum+=estate._horse_path_at(float(i)*.17).x
	var optimized_usec:=Time.get_ticks_usec()-start
	assert(absf(checksum-opt_checksum)<.001)
	var handler:Node3D=estate.horse_handler
	assert(estate.horse_handler_wrist>=0 and is_instance_valid(estate.horse_handler_skeleton))
	handler._animation_process_mode=handler._animation.callback_mode_process
	var previous:int=handler._animation.callback_mode_process
	handler._set_ambient_relevance(false)
	assert(handler._animation.callback_mode_process==AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_MANUAL)
	handler._set_ambient_relevance(true)
	assert(handler._animation.callback_mode_process==previous)
	print("CPU_MICROBENCH horse path 6000 identical interpolations: legacy_us=",legacy_usec," optimized_us=",optimized_usec)

func _floor_elevations(architecture:Node3D,points:Array[Vector2])->Array[float]:
	# Read the imported court's actual triangle surfaces, not metadata,
	# procedural heights alone or a misleading flat proxy collider.
	var levels:Array[float]=[]
	for point in points: levels.append(-100.0)
	for node in architecture.find_children("*","MeshInstance3D",true,false):
		var mesh_node:MeshInstance3D=node
		var faces:=mesh_node.mesh.get_faces()
		for i in range(0,faces.size(),3):
			var a:=mesh_node.to_global(faces[i])
			var b:=mesh_node.to_global(faces[i+1])
			var c:=mesh_node.to_global(faces[i+2])
			if absf((b-a).cross(c-a).y)<.00001:continue
			# Cheap XZ screen rejects most of the detailed masonry before
			# calculating exact intersection with each surveyed point.
			var lo_x:=minf(a.x,minf(b.x,c.x))
			var hi_x:=maxf(a.x,maxf(b.x,c.x))
			var lo_z:=minf(a.z,minf(b.z,c.z))
			var hi_z:=maxf(a.z,maxf(b.z,c.z))
			for n in points.size():
				var q:=points[n]
				if q.x<lo_x or q.x>hi_x or q.y<lo_z or q.y>hi_z:continue
				var h:Variant=Geometry3D.ray_intersects_triangle(Vector3(q.x,30,q.y),Vector3.DOWN,a,b,c)
				if h!=null:levels[n]=maxf(levels[n],h.y)
	return levels

func _verify_terraces(estate:Node3D)->Node3D:
	var court:Node3D=estate.get_node("ImmutableTerracedEstateArchitecture")
	var points:Array[Vector2]=[Vector2(-3.6,-11.8),Vector2(.1,10.6),Vector2(-31.5,7.2),Vector2(19.85,-6.2),Vector2(16.1,-19.0),Vector2(-3.6,-1.26),Vector2(-3.6,-3.82),Vector2(-3.6,-6.25)]
	var levels:=_floor_elevations(court,points)
	assert(absf(levels[0]-estate.KEEP_LEVEL)<.20,"Actual top castle base is missing")
	assert(absf(levels[1]-estate.COURT_LEVEL)<.22,"Actual central terrace is missing")
	assert(absf(levels[2]-estate.WORK_LEVEL)<.22 and absf(levels[3]-estate.WORK_LEVEL)<.22,"Actual work terraces are missing")
	assert(absf(levels[4]-estate.MINE_LEVEL)<.22,"Actual mine terrace is missing")
	assert(levels[5]<levels[6] and levels[6]<levels[7] and levels[7]>estate.KEEP_LEVEL-.45,"Central staircase must ascend over actual distinct stone treads")
	# The widened continuous court must have accessible pavement at the
	# newly exposed edges, not just larger bounding boxes. Roof profiles
	# distinguish the marble hall, open quarry and gabled timber barn.
	var expansion_points:Array[Vector2]=[Vector2(0,18.85),Vector2(-14.4,18.6),Vector2(14.4,18.6),Vector2(27.5,-12.4),Vector2(28.5,6.7),Vector2(27.5,21.0),Vector2(30.1,21.0),Vector2(27.5,-8.8),Vector2(28.5,8.5),Vector2(27.5,24.1)]
	var expansion:=_floor_elevations(court,expansion_points)
	for i in 3:assert(absf(expansion[i]-estate.COURT_LEVEL)<.22,"Widened open terrace must be physical stone floor")
	assert(expansion[3]>estate.WORK_LEVEL+2.95,"Marble finishing hall has a real raised roof")
	assert(expansion[4]<estate.WORK_LEVEL+.25,"Quarry center must be open-air")
	assert(expansion[5]>estate.WORK_LEVEL+3.05 and expansion[5]-expansion[6]>.55,"Timber barn must have an actual sloping gable")
	for i in range(7,10):assert(absf(expansion[i]-estate.WORK_LEVEL)<.25,"Production worker's new standing area must remain unobstructed")
	for first in ["farm","mine","marble","stone","wood"]:
		for last in ["farm","mine","marble","stone","wood"]:
			if first!=last:assert(not estate.regions[first].intersects(estate.regions[last]))
	var workfeet:Array[Vector2]=[]
	for site in ["farm","mine","marble","stone","wood"]:
		var at:Vector3=estate.PRODUCTION_WORKPLACES[site].at
		workfeet.append(Vector2(at.x,at.z))
	var workground:=_floor_elevations(court,workfeet)
	for i in workground.size():
		var at:Vector3=estate.PRODUCTION_WORKPLACES[["farm","mine","marble","stone","wood"][i]].at
		assert(absf(workground[i]-at.y)<.25,"Worker must be grounded at relocated site")
	print("PASS distinct new separate farmland and quarry terraces and synchronized working locations ",workground)
	print("PASS unchanged 31.4m x 38.4m actual central terrace; distinct raised marble roof, open quarry, gabled timber roof and clear working lanes ",expansion)
	assert(is_equal_approx(estate.keep_root.position.y,estate.KEEP_LEVEL) and is_equal_approx(estate.crop_root.position.y,estate.WORK_LEVEL))
	assert(is_equal_approx(estate.regions.mine.position.y,estate.MINE_LEVEL) and is_equal_approx(estate.regions.fountain.position.y,estate.COURT_LEVEL))
	for site in ["farm","marble","wood","stone"]:
		assert(is_equal_approx(estate.regions[site].position.y,estate.WORK_LEVEL))
		assert(estate.PRODUCTION_WORKPLACES[site].at.y>=estate.WORK_LEVEL and estate.PRODUCTION_WORKPLACES[site].at.y<estate.WORK_LEVEL+.25)
	assert(is_equal_approx(estate.get_node("PrivateFountain").position.y,estate.COURT_LEVEL))
	assert(estate.get_node("CentralOliveTree").position.y>estate.COURT_LEVEL)
	assert(estate.horse_root.position.y>=estate.COURT_LEVEL)
	print("PASS imported geometric terrace elevations ",levels,", ascending grand stair, correct workers/farm/fountain/horse datum")
	return court

func _run()->void:
	root.size=Vector2i(720,1600)
	await process_frame
	var scene:Node3D=load("res://scenes/strategy/live_village.tscn").instantiate()
	var carried:=FixtureSession.new()
	scene.session=carried
	scene.add_child(carried)
	root.add_child(scene)
	await process_frame
	assert(not scene.world_ready and not scene.private_view and not is_instance_valid(scene.private_court) and scene.session==carried)
	assert(not ResourceLoader.has_cached("res://art/world/referenceestatekeep5.glb"),"Unowned interior tier must not be preloaded")
	scene._strategy_ready(_receipt(0,0,false))
	await process_frame
	var fixed:Control=scene.private_court
	assert(scene.private_view and fixed.is_visible_in_tree() and not scene.root_geometry.is_visible_in_tree() and not scene.village_hud.visible)
	assert(scene.root_geometry.process_mode==Node.PROCESS_MODE_DISABLED,"hidden village animations must be suspended")
	assert(scene.own_seat==44 and scene.lots[44].tier==0)
	assert(fixed.loaded_tier==0 and fixed.loaded_farm==0 and not fixed.loaded_expanded)
	assert(fixed.resources=={"gold":500,"wood":400,"stone":400,"marble":80})
	assert(scene.lots[44].residence.get_child_count()>0 and scene.home_bounds_by_tier.has(0))
	assert(not fixed.estate.has_node("FlowingRiver") and not fixed.estate.has_node("NaturalPrivateRiverBanks"))
	assert(fixed.estate.has_node("PrivateFountain") and fixed.estate.get_node("PrivateFountain").has_node("RipplingFountainBasin"))
	assert(fixed.estate.has_node("HistoricalEstateCountryside"))
	assert(fixed.estate.has_node("CentralOliveTree") and fixed.estate.has_node("PrivateTerrainEdgeApron"))
	var estate_terrain_verified:=false
	for node in fixed.estate.find_children("*","MeshInstance3D",true,false):
		if node.material_override is ShaderMaterial and node.material_override.resource_name=="ContinuousValleyTerrain":
			assert(node.material_override.get_shader_parameter("private_estate")==true)
			estate_terrain_verified=true
	assert(estate_terrain_verified)
	print("PASS private landscape material excludes village parcel connector grid")
	var permanent_architecture:=_verify_terraces(fixed.estate)
	var permanent_id:=permanent_architecture.get_instance_id()
	var permanent_transform:Transform3D=permanent_architecture.global_transform
	assert(fixed.estate.has_node("EstateLeadHorse") and fixed.estate.has_node("EstateHorseHandler"))
	assert(fixed.estate.lead_rope.visible and fixed.estate.horse_root.find_children("*","MeshInstance3D",true,false).size()>0)
	var countryside:Node3D=fixed.estate.get_node("HistoricalEstateCountryside")
	assert(countryside.find_children("RoadsideStoneHouse_*","Node3D",true,false).size()>=8)
	var groves:=countryside.get_node("DistantCultivatedGroves")
	var groups:=groves.get_children()
	assert(groups.size()==4)
	var grove_total:=0
	for group in groups:
		var tree_placements:Array=group.get_meta("authored_tree_placements")
		var species:int=group.get_meta("species_kind")
		assert(tree_placements.size()==(12 if species==2 else 24))
		grove_total+=tree_placements.size()
		for t:Transform3D in tree_placements:
			assert(Vector2(t.origin.x,t.origin.z).length()>27.0)
		var cells:=group.get_children()
		assert(cells.size()>1,"whole-valley MultiMesh must be spatially split")
		var counted:=0
		for cell in cells:
			var points:Array=cell.get_meta("authored_tree_placements")
			var local_points:Array=cell.get_meta("local_tree_placements")
			assert(points.size()==local_points.size())
			for n in points.size():
				assert((cell.transform*local_points[n]).is_equal_approx(points[n]))
				assert(absf(local_points[n].origin.x)<=scene.ORCHARD_CELL_SIZE*.5 and absf(local_points[n].origin.z)<=scene.ORCHARD_CELL_SIZE*.5)
			counted+=points.size()
			var batches:=cell.find_children("*","MultiMeshInstance3D",true,false)
			assert(not batches.is_empty())
			var near_triangles:=0
			var far_triangles:=0
			var medium_triangles:=0
			for batch in batches:
				assert(batch.multimesh.instance_count==points.size() and batch.multimesh.mesh!=null)
				if species in [1,2]:
					assert(batch.multimesh.mesh.surface_get_array_len(0)<15000)
				assert(batch.cast_shadow==GeometryInstance3D.SHADOW_CASTING_SETTING_ON)
				if species==0:
					var mesh:Mesh=batch.multimesh.mesh
					var triangles:=0
					for surf in mesh.get_surface_count():
						var arrays:=mesh.surface_get_arrays(surf)
						var indices:Variant=arrays[Mesh.ARRAY_INDEX]
						triangles+=int((indices.size() if indices!=null and indices.size()>0 else arrays[Mesh.ARRAY_VERTEX].size())/3)
					if batch.visibility_range_begin==0.0:near_triangles+=triangles
					elif batch.visibility_range_end>0.0:medium_triangles+=triangles
					else:far_triangles+=triangles
				for i in batch.multimesh.instance_count:
					var t:Transform3D=batch.get_meta("authored_placements")[i]
					if DisplayServer.get_name()!="headless":
						assert(batch.multimesh.get_instance_transform(i).is_equal_approx(t))
			if species==0:
				assert(near_triangles>50000 and medium_triangles>0 and medium_triangles<=22000 and far_triangles>0 and far_triangles<=10200)
				print("Actual olive triangle budget, near/medium/far: ",near_triangles,"/",medium_triangles,"/",far_triangles)
		assert(counted==tree_placements.size(),"cell culling lost an authored tree")

	assert(grove_total==84)
	var meadows:=countryside.find_children("NaturalEstateMeadow_*","MultiMeshInstance3D",true,false)
	assert(meadows.size()==12)
	for meadow in meadows:assert(meadow.multimesh.instance_count==96)
	print("PASS four separate orchard species and 84 shared distant real trees")
	print("PASS private river/bank/bridge removed; fountain and actual stone roadside settlement preserved")
	assert(fixed.estate.visible and fixed.estate_camera.current and fixed.estate_camera.projection==Camera3D.PROJECTION_PERSPECTIVE)
	assert(fixed.estate.find_children("*","MeshInstance3D",true,false).size()>50)
	assert(fixed.estate.court_residents.size()==2 and fixed.estate.seated_residents.size()==2)
	assert(not fixed.production_enabled and fixed.estate.production_workers.is_empty())
	assert(fixed.estate.has_node("GnarledOliveTrunk") and fixed.estate.has_node("ForecourtStoneWell"))
	for key in ["marble","stone","wood"]:assert(fixed.estate.regions.has(key))
	# True animated four-legged horse and its leader remain safely on the
	# east courtyard lane; no fake flat image or teleport.
	_verify_perf_life(fixed.estate)
	# Off-camera animation suspension must not pause the continuous path
	# or leave stale lead geometry when these real actors re-enter view.
	var progress_before:float=fixed.estate.horse_progress
	fixed.estate.horse_root._set_ambient_relevance(false)
	fixed.estate.horse_handler._set_ambient_relevance(false)
	fixed.estate._update_horse_life(.20)
	assert(fixed.estate.horse_progress>progress_before and not fixed.estate.lead_rope.visible)
	fixed.estate.horse_root._set_ambient_relevance(true)
	fixed.estate.horse_handler._set_ambient_relevance(true)
	fixed.estate._update_horse_life(.20)
	assert(fixed.estate.lead_rope.visible and fixed.estate.lead_rope.position.is_finite())
	var horse_start:Vector3=fixed.estate.horse_root.position
	for i in range(40):
		fixed.estate._update_horse_life(.20)
		var h:Vector3=fixed.estate.horse_root.position
		var handler:Vector3=fixed.estate.horse_handler.position
		assert(h.x>2.8 and h.x<5.2 and h.z>5.45 and h.z<10.95)
		assert(h.distance_to(handler)>1.02 and h.distance_to(handler)<3.2)
	assert(horse_start.distance_to(fixed.estate.horse_root.position)>.35)
	# Even the furthest visible ground rays land on the 420m private apron.
	var old_target:Vector2=fixed.target
	var old_zoom:float=fixed.estate_camera.size
	fixed.estate_camera.size=fixed.ZOOM_MAX
	for x in [-fixed.PAN_LIMIT.x,fixed.PAN_LIMIT.x]:
		for z in [-fixed.PAN_LIMIT.y,fixed.PAN_LIMIT.y]:
			fixed.target=Vector2(x,z)
			fixed._sync_estate_camera()
			for p in [fixed.play_rect.position,Vector2(fixed.play_rect.end.x,fixed.play_rect.position.y),fixed.play_rect.end,Vector2(fixed.play_rect.position.x,fixed.play_rect.end.y)]:
				var ground:Vector3=fixed._ground_at(p)
				assert(absf(ground.x)<205 and absf(ground.z)<205)
	fixed.target=old_target
	fixed.estate_camera.size=old_zoom
	fixed._sync_estate_camera()
	print("PASS real horse/handler life and private terrain apron covers all bounded camera views")
	# Identical exterior basis/FOV/width projection and the same shared
	# world environment (including front-right sunlight and shadows).
	var fixed_basis:Basis=fixed.estate_camera.global_basis
	assert(fixed_basis.is_equal_approx(scene.camera.global_basis))
	assert(is_equal_approx(fixed.estate_camera.fov,scene.camera.fov))
	assert(fixed.estate_camera.keep_aspect==scene.camera.keep_aspect)
	assert(fixed.estate_camera.get_world_3d()==scene.camera.get_world_3d())
	var start_position:Vector3=fixed.estate_camera.global_position
	# Profile editing adds one real top-bar control; retain all fourteen original controls.
	assert(fixed.buttons.size()==15 and fixed.buttons.has_all(["profile","settings","heroes","tasks","village","market","bag","keep","farm","orchard","mine","palace","refresh","mail","events"]) and fixed.atlas.size()>=18)
	assert(fixed.buttons.profile.size.x>0 and fixed.buttons.profile.size.y>0)
	var before_pan:Vector2=fixed.pan
	var before_heading:float=scene.yaw
	var before_pitch:float=scene.pitch
	var button_pos:Vector2=fixed.buttons.village.position
	var center:Vector2=fixed.play_rect.get_center()
	_touch(0,center,true)
	_drag(0,center+Vector2(-45,-70),Vector2(-45,-70))
	_touch(0,center+Vector2(-45,-70),false)
	assert(fixed.pan.x<before_pan.x and fixed.pan.y<before_pan.y)
	# The displayed transform interpolates toward the gesture target once
	# per render frame, rather than following each raw finger immediately.
	var desired_position:Vector3=fixed._desired_pose().origin
	fixed._sync_estate_camera(.35)
	assert(fixed.estate_camera.global_position.distance_to(start_position)>0.1)
	assert(not fixed.estate_camera.global_position.is_equal_approx(desired_position))
	fixed._stop_motion()
	fixed._sync_estate_camera(1.0)
	assert(fixed_basis.is_equal_approx(fixed.estate_camera.global_basis))
	assert(fixed.buttons.village.position==button_pos)
	assert(scene.yaw==before_heading and scene.pitch==before_pitch and scene.fingers.is_empty())
	assert(scene.private_selection=="")
	var after_pan:Vector2=fixed.pan
	_touch(0,center,true)
	_drag(0,center+Vector2(30,35),Vector2(30,35))
	_touch(0,center+Vector2(30,35),false)
	assert(fixed.pan.x>after_pan.x and fixed.pan.y>after_pan.y)
	fixed._stop_motion()
	fixed._sync_estate_camera(1.0)
	# Symmetric two-finger pinch changes zoom, never yaw/tilt or selection.
	var zoom_before:float=fixed.estate_camera.size
	var anchor_before:Vector3=fixed._ground_at(center)
	_touch(0,center+Vector2(-50,0),true)
	_touch(1,center+Vector2(50,0),true)
	_drag(0,center+Vector2(-90,0),Vector2(-40,0))
	_drag(1,center+Vector2(90,0),Vector2(40,0))
	_touch(1,center+Vector2(90,0),false)
	_touch(0,center+Vector2(-90,0),false)
	assert(fixed.estate_camera.size<zoom_before and fixed_basis.is_equal_approx(fixed.estate_camera.global_basis))
	assert(fixed._ground_at(center).distance_to(anchor_before)<.05)
	assert(not fixed.pan_gliding)
	fixed._sync_estate_camera(1.0)
	assert(fixed.estate_camera.unproject_position(anchor_before).distance_to(center)<.15)
	assert(scene.yaw==before_heading and scene.pitch==before_pitch and scene.private_selection=="")
	assert(fixed.buttons.village.position==button_pos)
	fixed._zoom_at(.01,center)
	assert(is_equal_approx(fixed.estate_camera.size,fixed.ZOOM_MIN))
	fixed._zoom_at(100.0,center)
	assert(is_equal_approx(fixed.estate_camera.size,fixed.ZOOM_MAX))
	fixed.estate_camera.size=zoom_before
	fixed._sync_estate_camera()
	for button in scene.find_children("*","Button",true,false):
		assert(button.text not in ["↶","↷","+","−","↑","↓","العليا","Top","تحريك ✓","Pan ✓","دوران ✓","Orbit ✓"])
	# 285 offers construction only under a verified session. Exercise
	# both guards with the same real arc and the same injected receipt.
	assert(not carried.verified)
	_open_region(scene,"keep")
	_choose_arc(fixed,"upgrade")
	assert(fixed.arc.is_open() and not fixed.modal.visible and carried.wire_calls.is_empty())
	fixed._close_modal()
	carried.verified=true
	scene._update_info()
	_open_region(scene,"keep")
	_choose_arc(fixed,"upgrade")
	assert(fixed.modal.visible and fixed.modal_buttons.upgrade.visible and not fixed.modal_buttons.upgrade.disabled)
	assert(carried.wire_calls.is_empty())
	print("PASS verified construction UI accessible; unverified construction guard closed; zero wire calls")
	assert(scene.pending_action.is_empty() and scene.lots[44].tier==0)
	# A press outside the arc closes it and clears the selection, leaving
	# camera and account unchanged.
	_open_region(scene,"keep")
	var old_view:Vector3=fixed.estate_camera.position
	_touch(0,Vector2(5,5),true)
	_touch(0,Vector2(5,5),false)
	assert(not fixed.arc.is_open() and not fixed.modal.visible and scene.private_selection=="")
	assert(fixed.estate_camera.position.is_equal_approx(old_view))
	_open_region(scene,"farm")
	_choose_arc(fixed,"farm")
	assert(fixed.arc.is_open() and not fixed.modal.visible) # disabled until server prerequisites
	_choose_arc(fixed,"details")
	assert(fixed.modal_buttons.farm.visible and fixed.modal_buttons.farm.disabled)
	_tap_region(scene,"mine")
	assert(not fixed.modal_buttons.upgrade.visible and not fixed.modal_buttons.expand.visible and not fixed.modal_buttons.farm.visible)
	var emitted:= {"site":"","market":false}
	fixed.production_requested.connect(func(site:String)->void:emitted.site=site)
	fixed.market_requested.connect(func()->void:emitted.market=true)
	_open_region(scene,"mine")
	_choose_arc(fixed,"produce")
	assert(emitted.site=="" and fixed.arc.is_open() and scene.pending_action.is_empty())
	_touch(0,Vector2(5,5),true)
	_touch(0,Vector2(5,5),false)
	assert(not fixed.arc.is_open())
	fixed._hud_pressed("market")
	assert(emitted.market)
	# The production-integrated market shortcut returns to the outdoor
	# market location; re-enter private before the next context test.
	if not scene.private_view:scene._focus_own()
	if scene.has_method("_production_overlay_open") and scene._production_overlay_open():scene.production_coordinator.close()
	fixed._close_modal()
	# Side shortcut launches the same real projected contextual overlay.
	fixed.target=Vector2(-fixed.PAN_LIMIT.x,fixed.PAN_LIMIT.y)
	fixed._sync_estate_camera()
	fixed._hud_pressed("keep")
	assert(fixed.arc.is_open() and fixed.arc_site=="keep")
	_verify_arc_layout(fixed)
	_touch(0,Vector2(5,5),true)
	_touch(0,Vector2(5,5),false)
	assert(not fixed.arc.is_open())
	print("PASS private contextual arc, real AABB spotlight, safe labels, disabled actions, dismissal and signals")
	scene._request_action("upgrade")
	assert(scene.pending_action.is_empty() and scene.lots[44].tier==0)
	# Receipt changes only, 3D exterior building remains real tier geometry.
	scene._strategy_ready(_receipt(1,0,false))
	assert(fixed.loaded_tier==1 and fixed.estate.keep_root.get_child_count()==1)
	var outside:Node3D=scene.lots[44].residence
	var close_keep:Node3D=fixed.estate.keep_root.get_child(0)
	var distant_keep:Node3D=outside.get_node("ReceiptCastleAppearance")
	assert(close_keep.scene_file_path.ends_with("referencehome1.glb"))
	assert(distant_keep.scene_file_path==close_keep.scene_file_path)
	assert(distant_keep.rotation.y==close_keep.rotation.y)
	assert(is_equal_approx(absf(distant_keep.rotation.y),PI))
	assert(distant_keep.scale.is_equal_approx(Vector3.ONE*.90))
	var starter_height:float=fixed.estate.keep_box.size.y
	var starter_map_height:float=scene.home_bounds_by_tier[1].size.y
	print("PASS level 1 uses the actual system resident house asset in both scenes")
	# The next receipt adds the approved ground storey, both views retaining
	# actual aligned reference stone carving and heraldic embroidery.
	scene._strategy_ready(_receipt(2,0,false))
	close_keep=fixed.estate.keep_root.get_child(0)
	distant_keep=scene.lots[44].residence.get_node("ReceiptCastleAppearance")
	assert(close_keep.scene_file_path.ends_with("referenceestatekeep1.glb"))
	assert(distant_keep.scene_file_path.ends_with("referenceprivatekeep1.glb"))
	assert(fixed.estate.keep_box.size.y>starter_height+.1)
	assert(scene.home_bounds_by_tier[2].size.y>starter_map_height+.1)
	var ground_height:float=fixed.estate.keep_box.size.y
	var ground_map_height:float=scene.home_bounds_by_tier[2].size.y
	var near_relief:StandardMaterial3D=scene._lookup_material(close_keep,"carvedstone")
	var map_relief:StandardMaterial3D=scene._lookup_material(distant_keep,"carvedstone")
	var near_gold:StandardMaterial3D=scene._lookup_material(close_keep,"embroideredgold")
	var map_gold:StandardMaterial3D=scene._lookup_material(distant_keep,"embroideredgold")
	assert(near_relief!=null and map_relief!=null and near_gold!=null and map_gold!=null)
	assert(near_relief.normal_texture==map_relief.normal_texture and near_relief.roughness_texture==map_relief.roughness_texture)
	assert(near_gold.normal_texture==map_gold.normal_texture and near_gold.roughness_texture==map_gold.roughness_texture)
	print("PASS coordinated inner and exterior stone-carving and embroidered standards share PBR maps")
	assert(distant_keep.scale.is_equal_approx(Vector3.ONE*.62))
	# Monotonic synthetic receipt sequence. Actual server remains capped at 5.
	var ground_id:int=close_keep.get_instance_id()
	var map_ground_id:int=distant_keep.get_instance_id()
	scene._strategy_ready(_receipt(4,0,false))
	assert(fixed.estate.keep_root.get_child(0).get_instance_id()==ground_id)
	assert(scene.lots[44].residence.get_node("ReceiptCastleAppearance").scene_file_path.ends_with("referenceprivatekeep1.glb"))
	assert(scene.lots[44].residence.get_node("ReceiptCastleAppearance").get_instance_id()==map_ground_id)
	assert(is_equal_approx(fixed.estate.keep_box.size.y,ground_height))
	assert(is_equal_approx(scene.home_bounds_by_tier[4].size.y,ground_map_height))
	assert(fixed.estate.production_workers.is_empty())
	# A supported server receipt enables the production window before any
	# assignments. No worker is created merely from the castle/farm tier.
	scene._strategy_ready(_receipt(4,0,false,_production([],[])))
	assert(fixed.production_enabled and fixed.estate.production_workers.is_empty())
	_open_region(scene,"mine")
	_choose_arc(fixed,"produce")
	assert(emitted.site=="mine" and not fixed.arc.is_open())
	if scene.has_method("_production_overlay_open") and scene._production_overlay_open():
		var before_overlay:Vector3=fixed.estate_camera.position
		var center_overlay:Vector2=fixed.play_rect.get_center()
		_touch(0,center_overlay,true)
		_drag(0,center_overlay+Vector2(65,90),Vector2(65,90))
		_touch(0,center_overlay+Vector2(65,90),false)
		assert(fixed.estate_camera.position.is_equal_approx(before_overlay))
		scene.production_coordinator.close()
	fixed._close_modal()

	var first_width:float=scene.home_bounds_by_tier[4].size.x
	scene._strategy_ready(_receipt(5,3,true,_production(["farm","marble","mine","wood","stone"],["farm","marble","mine","wood","stone"])))
	assert(scene.private_view and scene.session==carried and fixed.loaded_tier==5)
	assert(scene.lots[44].residence.get_node("ReceiptCastleAppearance").scene_file_path.ends_with("referenceprivatekeep2.glb"))
	assert(is_equal_approx(scene.home_bounds_by_tier[5].size.x,first_width))
	assert(fixed.estate.keep_box.size.y>ground_height+.1)
	assert(scene.home_bounds_by_tier[5].size.y>ground_map_height+.1)
	assert(fixed.loaded_farm==3 and fixed.loaded_expanded)
	assert(fixed.estate.loaded_tier==5 and fixed.estate.crop_root.get_child_count()>0)
	assert(is_instance_valid(permanent_architecture) and permanent_architecture.get_instance_id()==permanent_id)
	assert(permanent_architecture.global_transform.is_equal_approx(permanent_transform))
	assert(fixed.estate.get_node("ImmutableTerracedEstateArchitecture")==permanent_architecture)
	print("PASS fixed surrounding buildings/terraced castle base preserved across tier 0 to tier 5")
	assert(fixed.estate.production_workers.size()==5)
	_verify_pose_refresh_review(fixed.estate)
	var shared_meshes:Array[Mesh]=[]
	for site in fixed.estate.production_workers:
		var worker:Dictionary=fixed.estate.production_workers[site]
		assert(worker.work_enabled and worker.node.position.is_equal_approx(fixed.estate.PRODUCTION_WORKPLACES[site].at))
		assert(worker.node.name=="ProductionWorker_"+site)
		# Distinct Skeleton3D instances, shared imported immutable mesh asset.
		var instances:Array=worker.node.find_children("*","MeshInstance3D",true,false)
		assert(not instances.is_empty())
		shared_meshes.append(instances[0].mesh)
		var skeleton:Skeleton3D=worker.skeleton
		worker.clock=.15
		fixed.estate._work_pose(worker)
		var first_hand:Vector3=skeleton.get_bone_global_pose(skeleton.find_bone("wrist.R")).origin
		worker.clock=1.8
		fixed.estate._work_pose(worker)
		var other_hand:Vector3=skeleton.get_bone_global_pose(skeleton.find_bone("wrist.R")).origin
		assert(first_hand.distance_to(other_hand)>.018,"No genuine work motion on "+site)
	for mesh in shared_meshes:assert(mesh==shared_meshes[0])
	_verify_static_decor(fixed.estate)
	_verify_life(fixed.estate)
	var old_stone:Node3D=fixed.estate.production_workers.stone.node
	var old_marble:Node3D=fixed.estate.production_workers.marble.node
	scene._strategy_ready(_receipt(5,3,true,_production(["farm","marble","mine","wood"],["farm","mine","wood"],"wood")))
	assert(not fixed.estate.production_workers.has("stone") and not is_instance_valid(old_stone))
	assert(fixed.estate.production_workers.marble.node==old_marble and not fixed.estate.production_workers.marble.work_enabled)
	assert(not fixed.estate.production_workers.wood.work_enabled) # active but full
	assert(fixed.estate.production_workers.farm.work_enabled and fixed.estate.production_workers.mine.work_enabled)
	scene._strategy_ready(_receipt(5,3,true,_production(["farm","marble","mine","wood"],["farm","marble","mine","wood"])))
	assert(fixed.estate.production_workers.marble.node==old_marble and fixed.estate.production_workers.marble.work_enabled)
	assert(fixed.estate.production_workers.wood.work_enabled)
	print("PASS authenticated assigned workers only, actual five site work motions, shared meshes, stopped/full idle, unassignment frees worker")

	for seat in fixed.estate.seated_residents:
		var sk:Skeleton3D=seat.skeleton
		seat.clock=.5
		fixed.estate._seated_pose(seat)
		var first:Vector3=sk.get_bone_global_pose(sk.find_bone("wrist.R")).origin
		seat.clock=3.5
		fixed.estate._seated_pose(seat)
		var next:Vector3=sk.get_bone_global_pose(sk.find_bone("wrist.R")).origin
		assert(first.distance_to(next)>.025)
		assert(sk.get_bone_global_pose(sk.find_bone("root")).origin.y<.65)
	print("PASS two genuinely articulated seated residents under olive tree")

	assert(fixed.estate.keep_root.get_child(0).scene_file_path.ends_with("referenceestatekeep2.glb"))
	assert(scene.lots[44].residence.get_child(1).scene_file_path.ends_with("referenceprivatekeep2.glb"))
	assert(fixed.estate.keep_root.get_child(0).scene_file_path!=scene.lots[44].residence.get_child(1).scene_file_path)
	var outer_bounds:AABB=scene.home_bounds_by_tier[5]
	assert(outer_bounds.size.x<12.4 and outer_bounds.size.z<11.0)
	# Project the high independent platform and lower plaza through the same
	# external camera basis; all remain on the correct physical datum.
	var saved_target:Vector2=fixed.target
	var saved_zoom:float=fixed.estate_camera.size
	fixed.target=fixed.DEFAULT_TARGET
	fixed.estate_camera.size=fixed.DEFAULT_ZOOM
	fixed._sync_estate_camera()
	var keep_bounds:AABB=fixed.estate.keep_box
	var top:Vector2=fixed._point(Vector3(-3.6,keep_bounds.end.y,-12.9))
	var portal:Vector2=fixed._point(Vector3(-3.6,fixed.estate.KEEP_LEVEL+1.6,-9.3))
	var olive:Vector2=fixed._point(Vector3(0,fixed.estate.COURT_LEVEL+2.4,3.25))
	assert(top.y<portal.y and olive.y>portal.y)
	fixed.target=saved_target
	fixed.estate_camera.size=saved_zoom
	fixed._sync_estate_camera()
	print("PASS upper keep and lower occupied plaza projection through the unified camera")
	print("PASS private residence uses distinct close-view mesh, matching exterior model tiers fit the unchanged parcel")
	_tap_region(scene,"farm")
	assert(fixed.modal_buttons.farm.visible and fixed.modal_buttons.farm.disabled)
	_tap_region(scene,"marble")
	assert(not fixed.modal_buttons.upgrade.visible and not fixed.modal_buttons.farm.visible)
	_tap_region(scene,"farm")
	scene._strategy_ready(_receipt(5,3,true))
	assert(not fixed.production_enabled and fixed.estate.production_workers.is_empty())
	_tap_region(scene,"farm")
	scene.language="en"
	scene._update_info()
	assert(fixed.language=="en" and "Farms" in fixed.modal_detail.text)
	# The first Hero readiness panel supersedes the old locked placeholder.
	# This visual-only fixture deliberately has no authenticated token; it
	# must not advance a hero or call production. Full authenticated fixture
	# routing and server receipts are exercised in hero_live_smoke.
	carried.verified=false
	scene._update_info()
	assert(not carried.verified)
	fixed._hud_pressed("heroes")
	assert(is_instance_valid(fixed.hero_panel) and fixed.hero_panel.visible and not fixed.modal.visible)
	assert(fixed.hero_panel.snapshot.is_empty())
	scene._show_village()
	assert(not fixed.hero_panel.visible and fixed.hero_panel.session==null)
	assert(not scene.private_view and scene.root_geometry.is_visible_in_tree() and not fixed.is_visible_in_tree() and scene.village_hud.visible)
	assert(scene.root_geometry.process_mode==Node.PROCESS_MODE_INHERIT and fixed.estate.process_mode==Node.PROCESS_MODE_DISABLED)
	assert(scene.session==carried and scene.camera.current and not fixed.estate.visible)
	assert(scene.lots.size()==100 and scene.npc_homes.size()==20 and is_instance_valid(scene.royal_palace))
	scene._focus_own()
	assert(scene.private_view and scene.session==carried and fixed.loaded_tier==5)
	_open_region(scene,"gate")
	_choose_arc(fixed,"village")
	assert(not scene.private_view and scene.session==carried)
	# Future economy fixture only: a legitimate catalog contains the matching
	# price rows. A level outside the current 5-row catalog must be rejected.
	var invalid_future:=_receipt(9,3,true)
	assert(not scene._valid_snapshot(invalid_future))
	var previous_height:float=fixed.estate.keep_box.size.y
	for tier in [9,10,12]:
		var future:=_receipt(tier,3,true)
		for n in range(12-5):future.catalog.home.append(future.catalog.home[0].duplicate())
		assert(scene._valid_snapshot(future))
		scene._strategy_ready(future)
		assert(scene.lots[44].tier==tier and fixed.loaded_tier==tier)
		var expected:="2.glb" if tier==9 else "5.glb"
		var near_node:Node3D=fixed.estate.keep_root.get_child(0)
		var map_node:Node3D=scene.lots[44].residence.get_node("ReceiptCastleAppearance")
		assert(near_node.scene_file_path.ends_with("referenceestatekeep"+expected))
		assert(map_node.scene_file_path.ends_with("referenceprivatekeep"+expected))
		assert(near_node.get_meta("appearance_stage")==map_node.get_meta("appearance_stage"))
		assert(near_node.get_meta("appearance_skin")==scene.CASTLE_APPEARANCE.FREE_SKIN)
		assert(permanent_architecture.get_instance_id()==permanent_id)
		assert(permanent_architecture.global_transform.is_equal_approx(permanent_transform))
		if tier==9:assert(is_equal_approx(fixed.estate.keep_box.size.y,previous_height))
		elif tier==10:assert(fixed.estate.keep_box.size.y>previous_height)
	assert(scene.CASTLE_APPEARANCE.scene_path(1,false,"unknown")=="res://art/world/referencehome1.glb")
	print("PASS actual receipt-driven stages 1,2,4,5,9,10,12, immutable courtyard and default skin fallback")
	assert(carried.wire_calls.is_empty())
	scene._signed_out()
	assert(not scene.world_ready and not scene.private_view and not fixed.is_visible_in_tree())
	print("PASS fixed-perspective authenticated 3D castle, drag on both axes, anchored pinch zoom, no rotate, fixed illustrated HUD, authoritative receipts and same-session return to 3D village")
	quit()
