extends SceneTree
## Isolated art review only. Genuine authored female asset, loaded on demand
## in the actual production village market scene. No game state, no Layan
## story choice, no live account, no gameplay camera/lighting modification.
const MODEL="res://art/character/layan_review.glb"
const AUDIT="res://art/character/layan_review.json"
class FixtureSession extends VillageSession:
	func restore(_strategy_first:bool=false)->void:pass
var output_dir:=""
var shots:Array[String]=[]

func _initialize()->void:call_deferred("_run")
func _fail(message:String)->void:
	push_error("LAYAN REVIEW FAILED: "+message)
	quit(1)

func _receipt()->Dictionary:
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"Art review household","homeTier":1,"farmTier":0,"expanded":false}
	var price:={"gold":10,"wood":10,"stone":10,"marble":0}
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":1,"memberCount":1,"ownSeat":44,"ownRevision":1,"resources":{"gold":500,"wood":400,"stone":400,"marble":80},"plots":plots,"catalog":{"home":[price,price,price,price,price],"farm":[price,price,price],"expand":price}}

func _save(name:String)->bool:
	await RenderingServer.frame_post_draw
	var img:=root.get_texture().get_image()
	if img==null or img.is_empty() or img.get_width()<300 or img.get_height()<500:return false
	var path:=output_dir.path_join(name+".png")
	if img.save_png(path)!=OK:return false
	var f:=FileAccess.open(path,FileAccess.READ)
	if f==null:return false
	var length:=f.get_length()
	f.close()
	if length<10000:return false
	shots.append(path)
	return true

func _clip(player:AnimationPlayer,needle:String)->StringName:
	for key in player.get_animation_list():
		if str(key).to_lower().contains(needle.to_lower()):return key
	return &""

# Compute the actual imported geometry bounds, not a hard-coded radius
# or merely the player parcel label. The authored stone well stood at z37
# and the former z38 staging was inside the mesh.
func _mesh_bounds(node:Node3D)->AABB:
	var bounds:=AABB()
	var found:=false
	var meshes:Array[Node]=node.find_children("*","MeshInstance3D",true,false)
	if node is MeshInstance3D:meshes.push_front(node)
	for child in meshes:
		var mi:=child as MeshInstance3D
		if mi.mesh==null:continue
		var box:=mi.global_transform*mi.get_aabb()
		bounds=bounds.merge(box) if found else box
		found=true
	return bounds if found else AABB()

func _distance_xz(box:AABB,point:Vector3)->float:
	var nearest:=Vector2(clampf(point.x,box.position.x,box.end.x),clampf(point.z,box.position.z,box.end.z))
	return Vector2(point.x,point.z).distance_to(nearest)

func _market_lane(scene:Node,point:Vector3)->Dictionary:
	var world:Node3D=scene.root_geometry
	var p:=world.to_global(point)
	var well:Node3D
	for child in world.get_children():
		if child is Node3D and child.position.distance_to(Vector3(0,0,37))<.025:
			var candidate_bounds:=_mesh_bounds(child)
			if candidate_bounds.size.y>2.0 and candidate_bounds.size.x>1.5:
				well=child
				break
	var market:=world.get_node_or_null("VillageHistoricalSouq") as Node3D
	if well==null or market==null:return {}
	var well_box:=_mesh_bounds(well)
	var stall_nodes:=market.find_children("Souq_*","Node3D",true,false)
	if well_box.size.x<1.5 or stall_nodes.size()!=6:return {}
	var min_stall:=INF
	var envelope:=AABB(p-Vector3(.65,0,.65),Vector3(1.30,1.90,1.30))
	if envelope.grow(.20).intersects(well_box):return {}
	for stall in stall_nodes:
		var box:=_mesh_bounds(stall as Node3D)
		if box.size.x<1.0 or envelope.grow(.20).intersects(box):return {}
		min_stall=minf(min_stall,_distance_xz(box,p))
	var well_clear:=_distance_xz(well_box,p)
	if min_stall<1.0 or well_clear<1.0:return {}
	return {"point":[point.x,point.y,point.z],"actual_well_bounds":[well_box.position.x,well_box.position.y,well_box.position.z,well_box.size.x,well_box.size.y,well_box.size.z],"well_surface_clearance_m":well_clear,"min_stall_surface_clearance_m":min_stall,"actual_stall_count":stall_nodes.size(),"conservative_actor_envelope_m":[1.3,1.9,1.3],"clearance_verified":true}

func _pose(player:AnimationPlayer,name:StringName,phase:float)->void:
	player.play(name)
	player.seek(phase*player.get_animation(name).length,true)
	player.pause()
	await process_frame

func _run()->void:
	if DisplayServer.get_name()=="headless":
		_fail("real renderer required")
		return
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--output-dir="):output_dir=arg.trim_prefix("--output-dir=")
	if output_dir.is_empty() or not output_dir.is_absolute_path() or DirAccess.make_dir_recursive_absolute(output_dir)!=OK:
		_fail("provide real review output directory")
		return
	if not ResourceLoader.exists(MODEL) or not FileAccess.file_exists(AUDIT):
		_fail("generate/import the actual review-only asset")
		return
	var meta:Variant=JSON.parse_string(FileAccess.get_file_as_string(AUDIT))
	if not meta is Dictionary or meta.review_only!=true or meta.visual_approved!=false or meta.numeric_pass!=true or meta.output_sha256!=FileAccess.get_sha256(MODEL):
		_fail("numeric asset/identity gate not satisfied")
		return
	root.content_scale_mode=Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect=Window.CONTENT_SCALE_ASPECT_EXPAND
	root.content_scale_size=Vector2i(720,1280)
	root.size=Vector2i(720,1600)
	var scene:Node=load("res://scenes/strategy/live_village.tscn").instantiate()
	var fake:=FixtureSession.new()
	scene.session=fake
	scene.add_child(fake)
	scene.boot_snapshot=_receipt()
	root.add_child(scene)
	for i in 4:await process_frame
	if not scene.world_ready or not scene.private_view:
		_fail("actual village did not load")
		return
	scene._show_village()
	scene._focus_market()
	scene._sync_camera(1.0)
	var packed:=load(MODEL) as PackedScene
	var actor:=packed.instantiate() as Node3D
	scene.root_geometry.add_child(actor)
	var stage_point:=Vector3(0,.02,42.2)
	var lane:=_market_lane(scene,stage_point)
	if lane.is_empty():
		_fail("actual market lane intersects well or stall geometry")
		return
	actor.position=stage_point
	var facing:Vector3=scene.root_geometry.to_local(scene.camera.global_position)-actor.position
	actor.rotation.y=atan2(facing.x,facing.z)
	var players:=actor.find_children("*","AnimationPlayer",true,false)
	var skeletons:=actor.find_children("*","Skeleton3D",true,false)
	var meshes:=actor.find_children("*","MeshInstance3D",true,false)
	if players.size()!=1 or skeletons.size()!=1 or meshes.size()<9:
		_fail("genuine articulated model not present")
		return
	var skeleton:=skeletons[0] as Skeleton3D
	var player:=players[0] as AnimationPlayer
	if skeleton.get_bone_count()!=int(meta.bone_count):
		_fail("imported skeleton cardinality differs")
		return
	var idle:=_clip(player,"layan_idle")
	var listen:=_clip(player,"layan_listen")
	var speak:=_clip(player,"layan_speak")
	if idle==&"" or listen==&"" or speak==&"":
		_fail("actual three animation resources absent")
		return
	await _pose(player,idle,.20)
	if not await _save("01-layan-actual-market-approved-camera"):
		_fail("actual market overview missing")
		return
	# Separate test-only camera for anatomical/cloth details. The approved
	# game camera, controls, orientation and world lights remain untouched.
	var diag:=Camera3D.new()
	root.add_child(diag)
	diag.projection=Camera3D.PROJECTION_ORTHOGONAL
	diag.size=3.75
	diag.far=100.0
	var basis:Basis=scene.camera.global_basis
	diag.global_transform=Transform3D(basis,actor.to_global(Vector3(0,.80,0))+basis.z*15)
	diag.current=true
	await _pose(player,idle,.20)
	if not await _save("02-layan-idle-diagnostic"):
		_fail("idle diagnostic missing")
		return
	await _pose(player,listen,.50)
	if not await _save("03-layan-listen-diagnostic"):
		_fail("listening diagnostic missing")
		return
	await _pose(player,speak,.50)
	if not await _save("04-layan-speak-diagnostic"):
		_fail("speaking diagnostic missing")
		return
	# A face-specific diagnostic cannot be substituted for an actual 3D model.
	diag.size=1.45
	diag.global_transform=Transform3D(basis,actor.to_global(Vector3(0,1.34,0))+basis.z*15)
	await _pose(player,speak,.32)
	if not await _save("05-layan-face-and-headscarf-diagnostic"):
		_fail("face detail missing")
		return
	var report:={"actual_scene":true,"actual_market":true,"actual_actor":true,"market_lane":lane,"bone_count":skeleton.get_bone_count(),"actual_rendered_screenshots":shots,"actual_animation_tracks":[player.get_animation(idle).get_track_count(),player.get_animation(listen).get_track_count(),player.get_animation(speak).get_track_count()],"sha256":meta.output_sha256,"numeric_pass":true,"review_only":true,"visual_approved":false}
	var f:=FileAccess.open(output_dir.path_join("layan_engine_review.json"),FileAccess.WRITE)
	if f==null:
		_fail("cannot store engine review report")
		return
	f.store_string(JSON.stringify(report,"\t"))
	f.close()
	print("PASS actual on-demand female Layan asset and real market screenshots; VISUAL APPROVAL STILL REQUIRED")
	quit(0)
