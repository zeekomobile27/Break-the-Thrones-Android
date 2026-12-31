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

func _replace_frontage_visuals()->void:
	for seat in scene.lots.size():
		var lot:Dictionary=scene.lots[seat]
		if not lot.expanded:continue
		var old:Node=lot.visual.get_node("ReceiptFarmStrip")
		# The crop count remains the same authoritative appearance tier.
		var crop:MultiMeshInstance3D=old.get_node("FarmStripCrops")
		var number:int=crop.multimesh.instance_count
		var leaves:Mesh=crop.multimesh.mesh
		assert(number==22+int(lot.farmTier)*10)
		old.free()
		# The original stone planters remain; fill them with the same mesh
		# instead of stacking ornamental plants and crops.
		var meadow:Node=lot.residence.get_node_or_null("SharedCastleFrontageMeadow")
		if meadow!=null:meadow.free()
		var batch:=MultiMeshInstance3D.new()
		batch.name="CandidateFrontageCrops"
		var mm:=MultiMesh.new()
		mm.transform_format=MultiMesh.TRANSFORM_3D
		mm.mesh=leaves
		mm.instance_count=number
		var columns:=ceili(number/4.0)
		for i in number:
			var side:float=-1.0 if i%2==0 else 1.0
			var index:int=i/2
			var col:int=index/2
			var row:int=index%2
			var x:float=side*lerpf(2.05,4.64,float(col)/maxi(1,columns-1))
			var z:float=4.90+float(row)*.26
			mm.set_instance_transform(i,Transform3D(Basis(Vector3.UP,float(i)*.77),Vector3(x,.14,z)))
		batch.multimesh=mm
		lot.visual.add_child(batch)
		assert(batch.multimesh.instance_count==number)

## Actual Godot review of prospective route art; no live network or
## production asset changes. Preserve exact approved camera basis and lights.
var folder:=""
func _snap(file:String)->void:
	if folder.is_empty() or DisplayServer.get_name()=="headless":return
	for i in 3:await process_frame
	await RenderingServer.frame_post_draw
	var pic:=root.get_texture().get_image()
	assert(pic.get_size()==Vector2i(720,1600))
	assert(pic.save_png(folder.path_join(file))==OK)
func _focus(at:Vector3,zoom:float)->void:
	scene.focus=at
	scene.desired_focus=at
	scene.distance=zoom
	scene.desired_distance=zoom
	scene._sync_camera(1.0)
func _replace_review_gates()->void:
	var candidate:PackedScene=load("res://art/world/referencecastlewalls_portal_review.glb")
	assert(candidate!=null)
	var count:=0
	for lot in scene.lots:
		if lot.tier<2:continue
		var walls:Node3D
		for child in lot.residence.get_children():
			if child.get_meta("distant_architecture_kind","")=="walls":walls=child;break
		assert(is_instance_valid(walls))
		var old:=walls.transform
		var new_walls:=candidate.instantiate() as Node3D
		assert(new_walls!=null)
		walls.free()
		lot.residence.add_child(new_walls)
		new_walls.transform=old
		new_walls.set_meta("distant_architecture_kind","walls")
		scene._filter_materials(new_walls)
		count+=1
	assert(count==75)
func _road_surface_review()->void:
	var mask:Texture2D=load("res://art/world/review-road-mask.png")
	assert(mask!=null and mask.get_size()==Vector2(1024,1024))
	var terrain:Node3D
	for child in scene.root_geometry.get_children():
		if child.scene_file_path.ends_with("referenceterrain.glb"):terrain=child;break
	assert(is_instance_valid(terrain))
	var original:ShaderMaterial
	for node in terrain.find_children("*","MeshInstance3D",true,false):
		if node.material_override is ShaderMaterial:original=node.material_override;break
	assert(original!=null)
	var code:=original.shader.code
	var anchor:="uniform bool private_estate = false;"
	assert(code.contains(anchor))
	code=code.replace(anchor,anchor+"\nuniform sampler2D exact_public_road : filter_linear_mipmap, repeat_disable;")
	var worn:="greenery*=1.0-worn*(.94+.05*mottling);"
	assert(code.contains(worn))
	code=code.replace(worn,"if (!private_estate && abs(p.x)<100.0 && abs(p.y)<100.0) { worn=max(worn, texture(exact_public_road,(p+vec2(100.0))/200.0).r); }\n"+worn)
	var shader:=Shader.new()
	shader.code=code
	var review:=original.duplicate() as ShaderMaterial
	review.shader=shader
	# Bind every original shared photograph/normal without changing them.
	for name in ["private_estate","earth_tex","grass_tex","rock_tex","fractured_rock_tex","earth_normal_tex","grass_normal_tex","rock_normal_tex","fractured_rock_normal_tex"]:
		review.set_shader_parameter(name,original.get_shader_parameter(name))
	review.set_shader_parameter("exact_public_road",mask)
	scene._override_terrain_material(terrain,review)
func _offset_npc_review()->void:
	for i in scene.npc_homes.size():
		var node:Node3D=scene.npc_homes[i]
		if i<8:
			var z:=node.position.z
			node.position.z=-49.0 if z==-52.0 else (-21.0 if z==-18.0 else (21.0 if z==18.0 else 49.0))
		elif i==17:node.position.z=-49.0
func _run()->void:
	folder=OS.get_environment("LOTV_VISUAL_REVIEW_DIR")
	if not folder.is_empty():DirAccess.make_dir_recursive_absolute(folder)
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
	scene.render_quality_mode="high"
	scene._apply_mobile_render_budget(true)
	var plot:Dictionary=scene.lots[45]
	assert(plot.tier>=2 and plot.expanded)
	var focus:Vector3=plot.position+Vector3(0,0,3.0)
	_focus(focus,13.0)
	scene.process_mode=Node.PROCESS_MODE_DISABLED
	var basis:Basis=scene.camera.global_basis
	var old_cam:Transform3D=scene.camera.global_transform
	await _snap("01-frontage-original.png")
	if is_instance_valid(scene.distant_architecture_review):
		scene.distant_architecture_review.invalidate()
		scene.distant_architecture_review.free()
		scene.distant_architecture_review=null
	scene.distant_architecture_allowed=false
	_replace_review_gates()
	_replace_frontage_visuals()
	_offset_npc_review()
	_road_surface_review()
	assert(scene.camera.global_transform==old_cam)
	await _snap("02-frontage-candidate.png")
	# Real imported mounted walk actor shown at the gate only for diagnostic
	# appearance. No server command or production navigation is performed.
	var actor:Node3D=load("res://art/character/mounted_companion_walk_review.glb").instantiate()
	scene.root_geometry.add_child(actor)
	actor.position=plot.position+Vector3(0,.10,6.4)
	actor.rotation.y=0.0
	for node in actor.find_children("*","MeshInstance3D",true,false):
		var mesh:=node as MeshInstance3D
		if mesh.mesh==null or not str(mesh.name).contains("Bay_Horse"):continue
		for surface in mesh.mesh.get_surface_count():
			var raw:=mesh.mesh.surface_get_material(surface) as StandardMaterial3D
			if raw==null or raw.resource_name not in ["Coat","Hair"]:continue
			var material:=raw.duplicate() as StandardMaterial3D
			material.albedo_color=Color("#79472f") if raw.resource_name=="Coat" else Color("#292524")
			mesh.set_surface_override_material(surface,material)
	var ap:AnimationPlayer
	for child in actor.find_children("*","AnimationPlayer",true,false):
		ap=child
		break
	assert(is_instance_valid(ap))
	var clips:=ap.get_animation_list()
	assert(clips.size()>0)
	ap.play(clips[0])
	ap.advance(.24)
	await _snap("03-frontage-mounted-candidate.png")
	actor.free()
	_focus(Vector3.ZERO,scene.ZOOM_MAX)
	assert(scene.camera.global_basis.is_equal_approx(basis))
	await _snap("04-roads-overview-candidate.png")
	assert(session.attempted_network==0)
	print("PASS actual review gates, crop geometry, NPC placement and road material, original camera preserved; no live movement")
	quit(0)
