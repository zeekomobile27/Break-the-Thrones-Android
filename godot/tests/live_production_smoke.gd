extends SceneTree
## Production entry integration with test-only session double. No network or live writes.
class TestSession extends VillageSession:
	var requests:Array[Dictionary]=[]
	func strategy_request(action:Dictionary)->void:
		requests.append(action.duplicate(true))
const SPECS={"farm":["wheat",100,5],"marble":["marble",30,1],"mine":["gold",60,2],"wood":["wood",120,4],"stone":["stone",90,3]}
func _initialize()->void:call_deferred("_run")
func _fixture()->Dictionary:
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"Test Estate","homeTier":3,"farmTier":1,"expanded":true}
	var prices={"gold":10,"wood":10,"stone":10,"marble":0}
	var defs={}
	var rows={}
	for site in SPECS:
		var spec:Array=SPECS[site]
		defs[site]={"resource":spec[0],"capacity":spec[1],"unitsPerMinute":spec[2]}
		rows[site]={"resource":spec[0],"capacity":spec[1],"unitsPerMinute":spec[2]+(1 if site=="farm" else 0),"workers":0,"active":false,"stock":0,"unlocked":true,"nextTickAtMs":null}
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":4,"memberCount":1,"ownSeat":44,"ownRevision":4,"resources":{"gold":100,"wood":400,"stone":400,"marble":80,"wheat":0},"catalog":{"home":[prices,prices,prices,prices,prices],"farm":[prices,prices,prices],"expand":prices,"production":{"hireGold":30,"maxWorkers":5,"sites":defs}},"serverTimeMs":1700000000000,"production":{"hiredWorkers":0,"availableWorkers":0,"sites":rows},"plots":plots,"receipt":null}
func _click_arc(arc:Control,id:String)->void:
	var i:int=arc._actions.map(func(a):return a.id).find(id)
	assert(i>=0,"Missing action "+id)
	var tap:=InputEventScreenTouch.new()
	tap.index=0
	# Use the actual Control coordinates, not the predicted layout.
	# Locale-dependent RTL mirroring previously moved these nodes offscreen.
	var card:Control=arc._cards[i]
	var actual:=card.get_global_rect()
	var viewport_rect:=root.get_visible_rect()
	assert(card.is_visible_in_tree() and viewport_rect.encloses(actual), "Actual context action card clipped")
	assert(actual.position.distance_to(arc.layout_boxes[i].position)<2.0, "Predicted layout and actual action rect disagree")
	for visual in card.get_children():
		if visual is Control:
			assert(viewport_rect.grow(1.0).encloses(visual.get_global_rect()),"Action icon or label clipped")
	tap.position=actual.get_center()
	tap.pressed=true
	root.push_input(tap,true)
	tap.pressed=false
	root.push_input(tap,true)
func _accept(scene:Node,server:TestSession,data:Dictionary)->void:
	var request:Dictionary=server.requests.back()
	data.ownRevision=int(request.expectedRevision)+1
	data.receipt={"requestId":request.requestId,"action":request.action,"replayed":false}
	if request.has("site"):data.receipt.site=request.site
	if request.action=="collect_production":
		data.receipt.resource="wheat"
		data.receipt.amount=6
	scene._strategy_ready(data.duplicate(true))
	assert(scene.pending_action.is_empty() and not scene.request_busy)
func _run()->void:
	var tall:=OS.get_environment("LOTV_TEST_TALL_ROUNDTRIP")=="1"
	root.size=Vector2i(720,1600) if tall else Vector2i(720,1280)
	await process_frame
	if tall:
		assert(TranslationServer.get_locale().begins_with("ar"),"Expected Arabic device locale")
		assert(root.get_visible_rect().size.y/root.get_visible_rect().size.x>2.0,"Expected actual tall phone viewport")
	var scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	var server:=TestSession.new()
	scene.add_child(server)
	server.verified=true
	scene.session=server
	var data:=_fixture()
	scene.boot_snapshot=data.duplicate(true)
	root.add_child(scene)
	await process_frame
	assert(scene.world_ready and scene.private_view and scene.outdoor_hire_enabled)
	var co:Node=scene.production_coordinator
	var panel:Control=co.panel
	assert(not panel.visible and server.requests.is_empty())
	# Private bottom market routes to outdoor market; actual market tap opens arc first.
	scene.private_court._hud_pressed("market")
	assert(not scene.private_view)
	var market:Dictionary={}
	for landmark:Dictionary in scene.landmarks:
		if landmark.kind=="market":market=landmark;break
	assert(not market.is_empty())
	scene.desired_focus=market.node.global_position
	scene.desired_distance=24.0
	scene._sync_camera(1.0)
	scene._select_landmark(market)
	assert(scene.outdoor_arc.is_open() and not panel.visible and not scene.panel.visible)
	_click_arc(scene.outdoor_arc,"hire")
	assert(panel.visible and panel.mode=="market")
	panel.action_buttons.hire_worker.pressed.emit()
	assert(server.requests.size()==1 and server.requests[0].action=="hire_worker")
	assert(scene.snapshot.resources.gold==100 and scene.request_busy)
	data.resources.gold=70
	data.production.hiredWorkers=1
	data.production.availableWorkers=1
	_accept(scene,server,data)
	assert(scene.snapshot.resources.gold==70 and not panel.pending)
	co.close()
	scene._focus_own()
	assert(scene.private_view)
	var fixed:Control=scene.private_court
	fixed.focus_region("farm")
	fixed.select_region("farm")
	assert(fixed.arc.is_open() and not panel.visible)
	# Production contextual action is a separate deliberate selection.
	_click_arc(fixed.arc,"produce")
	assert(panel.visible and panel.current_site=="farm")
	panel.action_buttons.assign_worker.pressed.emit()
	assert(server.requests.size()==2 and server.requests.back().action=="assign_worker" and server.requests.back().site=="farm")
	data.production.availableWorkers=0
	data.production.sites.farm.workers=1
	_accept(scene,server,data)
	panel.action_buttons.start_production.pressed.emit()
	assert(server.requests.size()==3 and server.requests.back().action=="start_production")
	data.production.sites.farm.active=true
	data.production.sites.farm.nextTickAtMs=data.serverTimeMs+60000
	_accept(scene,server,data)
	assert(scene.snapshot.production.sites.farm.active and scene.snapshot.resources.wheat==0)
	# Server snapshot accrues six wheat; no writes are generated by display.
	data.serverTimeMs+=60000
	data.production.sites.farm.stock=6
	data.production.sites.farm.nextTickAtMs=data.serverTimeMs+60000
	data.receipt=null
	scene._strategy_ready(data.duplicate(true))
	assert(server.requests.size()==3 and scene.snapshot.resources.wheat==0)
	panel.action_buttons.collect_production.pressed.emit()
	assert(server.requests.size()==4 and server.requests.back().action=="collect_production")
	data.resources.wheat=6
	data.production.sites.farm.stock=0
	_accept(scene,server,data)
	assert(scene.snapshot.resources.wheat==6)
	co.close()
	if tall:print("PASS 720x1600 Arabic-device actual visual control bounds")
	print("PASS actual live scene: market arc-hire, private site arc, assign/start/collect, verified receipts and no local or network fixture writes")
	quit(0)
