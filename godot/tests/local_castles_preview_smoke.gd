extends SceneTree
## Actual authenticated entry with offline receipt and explicit local-only
## preview flag. No simulated participant ever enters the receipt or network.
class OfflinePreviewSession extends VillageSession:
	var requests:Array[Dictionary]=[]
	var attempted_network:=0
	func _ready()->void:pass
	func _process(_delta:float)->void:pass
	func restore(_strategy_first:bool=false)->void:
		attempted_network+=1
	func strategy_request(action:Dictionary)->void:
		requests.append(action.duplicate(true))
	func _post(_url:String,_body:String,_headers_value:PackedStringArray)->Dictionary:
		attempted_network+=1
		return {"ok":false,"error":"OFFLINE_PREVIEW_NETWORK_BLOCKED"}

func _initialize()->void:call_deferred("_run")
func _receipt()->Dictionary:
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"LOCAL_OWNER","homeTier":5,"farmTier":0,"expanded":false}
	var p={"gold":10,"wood":20,"stone":30,"marble":0}
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"fixture",
		"villageName":{"ar":"اختبار محلي","en":"Local test"},"revision":1,"memberCount":1,"ownSeat":44,"ownRevision":1,
		"resources":{"gold":500,"wood":400,"stone":400,"marble":80,"wheat":0},"catalog":{"home":[p,p,p,p,p,p,p,p,p,p],"farm":[p,p,p],"expand":p},"plots":plots,"receipt":null}

func _assert_models(scene:Node3D,expected_demo:int,expected_real:int)->void:
	var demo:=0
	var real:=0
	var shared:Dictionary={}
	for i in scene.lots.size():
		var lot:Dictionary=scene.lots[i]
		if bool(lot.get("local_demo",false)):
			demo+=1
			assert(i!=44 and not lot.owned and scene.snapshot.plots[i]==null)
			assert(lot.tier in [2,5,10])
			var mesh_ids:Array[int]=[]
			var keep:Node3D=lot.residence.get_node("ReceiptCastleAppearance")
			var nodes:=keep.find_children("*","MeshInstance3D",true,false)
			if keep is MeshInstance3D:nodes.push_front(keep)
			for node in nodes:mesh_ids.append(node.mesh.get_instance_id())
			mesh_ids.sort()
			if shared.has(lot.tier):assert(shared[lot.tier]==mesh_ids)
			else:shared[lot.tier]=mesh_ids
		elif scene.snapshot.plots[i]!=null:
			real+=1
			assert(lot.name==scene.snapshot.plots[i].name and lot.tier==scene.snapshot.plots[i].homeTier)
		else:
			assert(lot.tier==0 and lot.name=="" and lot.visual.has_node("VacantPlotMarkers"))
	assert(demo==expected_demo and real==expected_real and scene.local_village_preview_count==demo)
	assert(scene.outdoor_royal_hud.local_preview_count==demo)
	assert(scene.outdoor_royal_hud.member_count==real and scene.snapshot.memberCount==real)
	assert(scene.npc_homes.size()==20 and scene.relocation_plots.size()==80)

func _run()->void:
	root.size=Vector2i(720,1600)
	var data:=_receipt()
	var baseline:=data.duplicate(true)
	var scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	var session:=OfflinePreviewSession.new()
	scene.add_child(session)
	session.verified=true
	scene.session=session
	scene.boot_snapshot=data
	scene.local_village_preview_enabled=true
	scene.defer_exterior_build=true
	scene.mobile_runtime_budget=true
	root.add_child(scene)
	await process_frame
	assert(scene.world_ready and scene.private_view and not scene.exterior_ready and scene.local_village_preview_count==99)
	assert(scene.snapshot==baseline and scene.lots[44].tier==5)
	var start:=Time.get_ticks_usec()
	scene._show_village()
	await process_frame
	assert(scene.exterior_ready and scene.private_court.estate==null)
	_assert_models(scene,99,1)
	print("LOCAL_CASTLE_PREVIEW 99 models + one real owner built, CPU wall ms=",float(Time.get_ticks_usec()-start)/1000.0)
	var before:Vector3=scene.desired_focus
	var center:=root.get_visible_rect().get_center()
	var touch:=InputEventScreenTouch.new()
	touch.index=0;touch.position=center;touch.pressed=true
	root.push_input(touch,true)
	for step in 5:
		var drag:=InputEventScreenDrag.new()
		drag.index=0;drag.relative=Vector2(25,-10);drag.position=center+Vector2(25,-10)*(step+1)
		root.push_input(drag,true)
		await process_frame
	touch.pressed=false;touch.position=center+Vector2(125,-50)
	root.push_input(touch,true)
	assert(scene.desired_focus.distance_to(before)>.1)
	assert(scene.camera_yaw==scene.VILLAGE_YAW and scene.camera_pitch==scene.VILLAGE_PITCH)
	scene.desired_distance=scene.ZOOM_MAX
	scene._sync_camera(1.0)
	await process_frame
	await process_frame
	assert(is_instance_valid(scene.occupied_plot_renderer) and scene.occupied_plot_renderer.active and scene.distant_architecture_allowed)
	assert(scene.snapshot==baseline)
	# Receipt refresh of a new REAL player replaces only their placeholder.
	var newer:=data.duplicate(true)
	newer.plots[0]={"seat":0,"name":"ACTUAL_MEMBER","homeTier":3,"farmTier":0,"expanded":false}
	newer.revision=2
	newer.memberCount=2
	scene._strategy_ready(newer)
	_assert_models(scene,98,2)
	var real_id:int=scene.lots[0].visual.get_instance_id()
	var toggle:Button=scene.outdoor_royal_hud.modal_buttons.local_castles
	assert(toggle.text.contains("إخفاء") and not toggle.disabled)
	toggle.pressed.emit()
	_assert_models(scene,0,2)
	assert(scene.lots[0].visual.get_instance_id()==real_id and scene.snapshot==newer)
	toggle.pressed.emit()
	_assert_models(scene,98,2)
	assert(scene.lots[0].visual.get_instance_id()==real_id and scene.snapshot==newer)
	scene._select(1)
	scene._outdoor_arc_chosen("upgrade")
	scene._request_upgrade()
	assert(scene.pending_action.is_empty() and session.requests.is_empty())
	assert(scene.info.text.contains("تجريبية"))
	scene._focus_own()
	assert(scene.private_view and not scene.exterior_ready)
	scene._show_village()
	await process_frame
	_assert_models(scene,98,2)
	assert(scene.snapshot==newer and session.attempted_network==0 and session.requests.is_empty())
	scene.queue_free()
	await process_frame
	print("PASS 99 visual-only castles + owner, shared assets, 20 system homes/80 reserves, genuine gesture, real member replacement, exact receipt unchanged, settings toggle, re-entry, zero outbound requests")
	quit()
