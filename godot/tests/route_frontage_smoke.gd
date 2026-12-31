extends SceneTree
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
func _initialize()->void:call_deferred("_run")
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
	scene._show_village()
	await process_frame
	assert(scene.world_ready and scene.snapshot.memberCount==100 and session.attempted_network==0)
	var level_one:=0
	var later:=0
	var total_crop_count:=0
	for i in scene.lots.size():
		var lot:Dictionary=scene.lots[i]
		var col:int=i%10
		var row:int=i/10
		var expected:=Vector3((float(col)-4.5)*13.5+(-14.75 if col<5 else 14.75),0,(float(row)-4.5)*14.0)
		assert(lot.holder.global_position.is_equal_approx(expected))
		var walls:Node3D
		for child in lot.residence.get_children():
			if child.get_meta("distant_architecture_kind","")=="walls":walls=child;break
		assert(is_instance_valid(walls) and walls.transform.is_equal_approx(Transform3D(Basis.IDENTITY.scaled(Vector3(1.11,1,1)),Vector3.ZERO)))
		if lot.tier==1:
			assert(walls.scene_file_path.ends_with("referencecastlewalls.glb"))
			level_one+=1
		else:
			assert(walls.scene_file_path.ends_with("referencemountedcastlewalls.glb"))
			later+=1
		assert(lot.expanded)
		var crop:MultiMeshInstance3D=lot.visual.get_node("ReceiptFarmStrip/FarmStripCrops")
		assert(crop.multimesh.instance_count==22+int(lot.farmTier)*10)
		assert(not lot.residence.get_node("SharedCastleFrontageMeadow").visible)
		total_crop_count+=crop.multimesh.instance_count
	assert(level_one==25 and later==75 and scene.relocation_plots.size()==80 and scene.npc_homes.size()==20)
	var reserve_expected:Array[Vector3]=[]
	for side in [-1,1]:
		for x in [105.,119.]:
			for row in 10:reserve_expected.append(Vector3(side*x,0,(float(row)-4.5)*14.0))
	for side in [-1,1]:
		for z in [101.,115.]:
			for col in 10:reserve_expected.append(Vector3((float(col)-4.5)*13.5+(-14.75 if col<5 else 14.75),0,side*z))
	assert(scene.relocation_plots==reserve_expected)
	for i in scene.npc_homes.size():
		var node:Node3D=scene.npc_homes[i]
		if i<8:
			var edge:float=-1.0 if i<4 else 1.0
			var z:float=[-49.,-21.,21.,49.][i%4]
			assert(node.position.is_equal_approx(Vector3(edge*87.,0,z)))
		elif i==17:assert(node.position.is_equal_approx(Vector3(5.1,0,-49.0)))
	var terrain:Node3D
	for child in scene.root_geometry.get_children():
		if child.scene_file_path.ends_with("referenceterrain.glb"):terrain=child;break
	assert(is_instance_valid(terrain))
	for mesh_node in terrain.find_children("*","MeshInstance3D",true,false):
		var material:ShaderMaterial=mesh_node.material_override
		assert(material!=null and not material.get_shader_parameter("private_estate"))
		var road:Texture2D=material.get_shader_parameter("exact_public_road")
		assert(road!=null and road.get_size()==Vector2(1024,1024))
	assert(is_equal_approx(scene.yaw,scene.VILLAGE_YAW) and is_equal_approx(scene.pitch,scene.VILLAGE_PITCH))
	assert(session.attempted_network==0)
	print("FRONTAGE_PROOF level1=",level_one," mounted_gate_tiers=",later," crops=",total_crop_count)
	print("PASS route-ready visual frontage: actual 100 plots, 80 reserves and 20 resident sites, exact crop counts, reviewed gate variants and real terrain road material, no server request")
	quit()
