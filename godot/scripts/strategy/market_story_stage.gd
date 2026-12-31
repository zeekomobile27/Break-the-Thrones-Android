extends Node
## Optional review-only third weekly scene. Real village and authored Layan
## model. Uses the existing outward pan/zoom solver; no gameplay transition,
## requests, new economy, camera angle, shadow settings or permanent writes.
const MODEL="res://art/character/layan_review.glb"
const POINT=Vector3(0,.02,42.2)
var court:Control
var world:Node
var actor:Node3D
var player:AnimationPlayer
var clips:Dictionary={}
var active:=false
var saved:Dictionary={}
var lane:Dictionary={}
var projected:Vector2
var line:=-1
var current_clip:StringName=&""

func setup(host:Control)->void:
	court=host
	set_process(false)

func available(beat:String)->bool:
	if beat!="market-request" or not ResourceLoader.exists(MODEL):return false
	if not is_instance_valid(court) or not court.is_visible_in_tree():return false
	var v:Node=court.village
	return is_instance_valid(v) and bool(v.world_ready) and bool(v.private_view) and not bool(v.request_busy) and is_instance_valid(v.session) and bool(v.session.verified) and is_instance_valid(court.estate) and is_instance_valid(court.estate_camera) and court.estate_camera.current and is_instance_valid(v.root_geometry) and is_instance_valid(v.camera)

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
	return Vector2(clampf(point.x,box.position.x,box.end.x),clampf(point.z,box.position.z,box.end.z)).distance_to(Vector2(point.x,point.z))

func market_lane(v:Node)->Dictionary:
	# Check the actual current market well and six stall surfaces every time.
	# If any asset moves, refuse the optional stage; ordinary text is available.
	var origin:Node3D=v.root_geometry
	var pos:=origin.to_global(POINT)
	var well:Node3D
	for child in origin.get_children():
		if child is Node3D and child.position.distance_to(Vector3(0,0,37))<.025:
			var bounds:=_mesh_bounds(child)
			if bounds.size.y>2.0 and bounds.size.x>1.5:
				well=child
				break
	var market:=origin.get_node_or_null("VillageHistoricalSouq") as Node3D
	if well==null or market==null:return {}
	var stalls:=market.find_children("Souq_*","Node3D",true,false)
	if stalls.size()!=6:return {}
	var well_box:=_mesh_bounds(well)
	var envelope:=AABB(pos-Vector3(.65,0,.65),Vector3(1.30,1.90,1.30)).grow(.20)
	if well_box.size.x<1.5 or envelope.intersects(well_box):return {}
	var nearest:=INF
	for stall in stalls:
		var box:=_mesh_bounds(stall as Node3D)
		if box.size.x<1.0 or envelope.intersects(box):return {}
		nearest=minf(nearest,_distance_xz(box,pos))
	var well_clear:=_distance_xz(well_box,pos)
	if nearest<1.0 or well_clear<1.0:return {}
	return {"well_clearance":well_clear,"stall_clearance":nearest,"count":stalls.size()}

func start(beat:String)->bool:
	if active or not available(beat):return false
	world=court.village
	lane=market_lane(world)
	if lane.is_empty():return false
	var packed:=load(MODEL) as PackedScene
	if packed==null:return false
	actor=packed.instantiate() as Node3D
	if actor==null:return false
	var players:=actor.find_children("*","AnimationPlayer",true,false)
	var skeletons:=actor.find_children("*","Skeleton3D",true,false)
	if players.size()!=1 or skeletons.size()!=1 or (skeletons[0] as Skeleton3D).get_bone_count()!=163:
		actor.free()
		actor=null
		return false
	player=players[0] as AnimationPlayer
	clips={}
	for label in ["idle","listen","speak"]:
		for key in player.get_animation_list():
			if str(key).to_lower().contains("layan_"+label):clips[label]=key
	if clips.size()!=3:
		actor.free()
		actor=null
		player=null
		return false
	# Keep the actual private view/session logically active. The portrait panel
	# remains in the same CanvasLayer and no normal village-navigation action fires.
	var buttons:Dictionary={}
	for key in court.buttons:buttons[key]=court.buttons[key].visible
	saved={"session":world.session,"root_visible":world.root_geometry.visible,"root_mode":world.root_geometry.process_mode,
		"estate_visible":court.estate.visible,"estate_mode":court.estate.process_mode,"world_tick":world.is_processing(),
		"village_hud":world.village_hud.visible,"camera_transform":world.camera.transform,
		"focus":world.focus,"desired_focus":world.desired_focus,"distance":world.distance,"desired_distance":world.desired_distance,
		"private_transform":court.estate_camera.transform,"private_current":court.estate_camera.current,
		"hud_mode":court.story_presentation_mode,"buttons":buttons}
	active=true
	world._stop_camera_motion()
	world._reset_gesture()
	world._release_world_mouse()
	court.reset_input()
	world.set_process(false)
	court.estate.hide()
	court.estate.process_mode=Node.PROCESS_MODE_DISABLED
	world.root_geometry.show()
	world.root_geometry.process_mode=Node.PROCESS_MODE_DISABLED
	world.village_hud.hide()
	court.story_presentation_mode=true
	for key in court.buttons:court.buttons[key].hide()
	court.queue_redraw()
	world.root_geometry.add_child(actor)
	actor.process_mode=Node.PROCESS_MODE_ALWAYS
	actor.position=POINT
	world.camera.make_current()
	world.desired_distance=world.ZOOM_MIN
	world.desired_focus=POINT
	world._sync_camera(1.0)
	# Frame the genuine model within the unobscured upper story area using
	# only the same approved pan and zoom functions the player already uses.
	var target:Vector2=world.get_viewport().get_visible_rect().size*Vector2(.5,.32)
	var face:=actor.to_global(Vector3(0,1.0,0))
	for i in 8:
		var offset:Vector2=target-world.camera.unproject_position(face)
		if offset.length()<2:break
		world._pan(offset)
		world._sync_camera(1.0)
	projected=world.camera.unproject_position(face)
	var facing:Vector3=world.root_geometry.to_local(world.camera.global_position)-POINT
	actor.rotation.y=atan2(facing.x,facing.z)
	var screen:Vector2=world.get_viewport().get_visible_rect().size
	var foot:Vector2=world.camera.unproject_position(actor.to_global(Vector3.ZERO))
	var crown:Vector2=world.camera.unproject_position(actor.to_global(Vector3(0,1.70,0)))
	# Keep the full character clear of dialogue; exact centering need not
	# overpower the approved terrain and zoom bounds.
	if projected.x<screen.x*.20 or projected.x>screen.x*.80 or crown.y<screen.y*.08 or foot.y>screen.y*.50:
		stop()
		return false
	set_process(true)
	present(0,"Narrator")
	return true

func present(index:int,speaker:String="")->void:
	if not active or not is_instance_valid(player):return
	if index==line and not current_clip.is_empty():return
	line=index
	var key:="speak" if speaker.to_lower().contains("layan") or speaker.contains("ليان") else "listen"
	if index==0:key="idle"
	current_clip=clips[key]
	player.play(current_clip,.16)
	player.seek(0.0,true)

func _process(_delta:float)->void:
	if not active:return
	if not is_instance_valid(court) or not court.is_visible_in_tree() or not is_instance_valid(world) or not world.world_ready or not world.private_view or world.session!=saved.get("session") or not bool(world.session.verified):
		stop()
		return
	if is_instance_valid(player) and not player.is_playing():
		# Do not replay an entire speaking gesture over and over while the
		# player reads; a completed phrase resolves into a real idle loop.
		current_clip=clips["idle"] if current_clip==clips["speak"] else current_clip
		player.play(current_clip,.18)

func stop()->void:
	if not active:return
	active=false
	set_process(false)
	if is_instance_valid(actor):
		if is_instance_valid(player):player.stop()
		actor.hide()
		if is_instance_valid(actor.get_parent()):actor.get_parent().remove_child(actor)
		actor.queue_free()
	actor=null
	player=null
	current_clip=&""
	line=-1
	if is_instance_valid(world):
		world.set_process(bool(saved.get("world_tick",true)))
		if is_instance_valid(world.camera):
			world.focus=saved.focus
			world.desired_focus=saved.desired_focus
			world.distance=saved.distance
			world.desired_distance=saved.desired_distance
			world.camera.transform=saved.camera_transform
		if bool(world.private_view) and bool(world.world_ready) and is_instance_valid(court):
			if is_instance_valid(world.root_geometry):
				world.root_geometry.visible=saved.root_visible
				world.root_geometry.process_mode=saved.root_mode
			if is_instance_valid(court.estate):
				court.estate.visible=saved.estate_visible
				court.estate.process_mode=saved.estate_mode
			if is_instance_valid(world.village_hud):world.village_hud.visible=saved.village_hud
			if is_instance_valid(court.estate_camera):
				court.estate_camera.transform=saved.private_transform
				if saved.private_current:court.estate_camera.make_current()
	if is_instance_valid(court):
		court.story_presentation_mode=bool(saved.get("hud_mode",false))
		for key in saved.get("buttons",{}):
			if court.buttons.has(key) and is_instance_valid(court.buttons[key]):court.buttons[key].visible=bool(saved.buttons[key])
		court.reset_input()
		court.queue_redraw()
	world=null
	saved={}
	clips={}

func _exit_tree()->void:stop()
