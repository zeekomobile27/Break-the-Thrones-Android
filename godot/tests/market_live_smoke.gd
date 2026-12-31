extends SceneTree
## Actual authenticated live entry/market route using an explicit fixture-only
## transport. No live Firebase writes, local resources, or production shortcuts.
class TestSession extends VillageSession:
	var requests:Array[Dictionary]=[]
	func strategy_request(action:Dictionary)->void:
		requests.append(action.duplicate(true))
const MARKET=preload("res://scripts/strategy/market_contract.gd")
const GOODS={"wheat":{"quantity":25,"buyGold":14,"sellGold":6},"wood":{"quantity":20,"buyGold":16,"sellGold":8},"stone":{"quantity":20,"buyGold":20,"sellGold":10},"marble":{"quantity":10,"buyGold":24,"sellGold":12}}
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
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":4,"memberCount":1,"ownSeat":44,"ownRevision":4,"resources":{"gold":100,"wood":400,"stone":400,"marble":80,"wheat":0},"catalog":{"home":[prices,prices,prices,prices,prices],"farm":[prices,prices,prices],"expand":prices,"production":{"hireGold":30,"maxWorkers":5,"sites":defs}},"serverTimeMs":1700000000000,"production":{"hiredWorkers":0,"availableWorkers":0,"sites":rows},"market":{"version":1,"unlocked":true,"maxTradesPerDay":20,"remaining":20,"goods":GOODS.duplicate(true)},"plots":plots,"receipt":null}

func _tap(p:Vector2)->void:
	var e:=InputEventScreenTouch.new()
	e.index=0
	e.position=p
	e.pressed=true
	root.push_input(e,true)
	e.pressed=false
	root.push_input(e,true)

func _tap_button(panel:Control,b:Button)->void:
	var scroll:ScrollContainer=panel._content.get_parent()
	scroll.ensure_control_visible(b)
	await process_frame
	await process_frame
	assert(root.get_visible_rect().encloses(b.get_global_rect()),"Trade control clipped")
	assert(scroll.get_global_rect().intersects(b.get_global_rect()),"Trade control not in visible scroll area")
	_tap(b.get_global_rect().get_center())

func _run()->void:
	TranslationServer.set_locale("ar_SA")
	root.size=Vector2i(720,1600)
	await process_frame
	var data:=_fixture()
	assert(MARKET.valid(data))
	var malformed:=data.duplicate(true)
	malformed.market.goods.wood.sellGold=17
	assert(not MARKET.valid(malformed))
	var scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	var server:=TestSession.new()
	scene.add_child(server)
	server.verified=true
	scene.session=server
	scene.boot_snapshot=data.duplicate(true)
	root.add_child(scene)
	await process_frame
	assert(scene.world_ready and scene.private_view and server.requests.is_empty())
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
	assert(scene.outdoor_arc.is_open())
	var i:int=scene.outdoor_arc._actions.map(func(a):return a.id).find("hire")
	assert(i>=0)
	_tap(scene.outdoor_arc._cards[i].get_global_rect().get_center())
	await process_frame
	var panel:Control=scene.production_coordinator.panel
	assert(panel.visible and panel.mode=="market" and server.requests.is_empty())
	assert(panel.action_buttons.has("hire_worker"))
	assert(panel.action_buttons.market_sell_wheat.disabled)
	var buy:Button=panel.action_buttons.market_buy_wheat
	assert(not buy.disabled)
	await _tap_button(panel,buy)
	assert(server.requests.size()==1 and scene.snapshot.resources.gold==100 and scene.snapshot.resources.wheat==0)
	var first:=server.requests[0]
	assert(first.action=="market_buy" and first.good=="wheat" and first.marketVersion==1 and not first.has("price") and not first.has("amount") and not first.has("site"))
	scene._failure("NETWORK_ERROR")
	assert(panel._retry_button.visible and panel.action_buttons.market_buy_wheat.disabled)
	panel._retry_button.pressed.emit()
	assert(server.requests.size()==2 and server.requests[1]==first)
	data.ownRevision+=1
	data.resources.gold-=14
	data.resources.wheat+=25
	data.market.remaining-=1
	data.receipt={"requestId":first.requestId,"action":"market_buy","replayed":true,"marketTrade":{"good":"wheat","version":1,"quantity":25,"gold":14}}
	scene._strategy_ready(data.duplicate(true))
	assert(scene.pending_action.is_empty() and scene.snapshot.resources.gold==86 and scene.snapshot.resources.wheat==25)
	assert(not panel.action_buttons.market_sell_wheat.disabled)
	scene.language="en"
	scene._update_info()
	await process_frame
	assert(panel.action_buttons.market_sell_wheat.text.contains("Sell"))
	await _tap_button(panel,panel.action_buttons.market_sell_wheat)
	assert(server.requests.size()==3 and server.requests[2].action=="market_sell")
	var second:=server.requests[2]
	data.ownRevision+=1
	data.resources.gold+=6
	data.resources.wheat-=25
	data.market.remaining-=1
	data.receipt={"requestId":second.requestId,"action":"market_sell","replayed":false,"marketTrade":{"good":"wheat","version":1,"quantity":25,"gold":6}}
	scene._strategy_ready(data.duplicate(true))
	assert(scene.pending_action.is_empty() and scene.snapshot.resources.gold==92 and scene.snapshot.resources.wheat==0)
	data.receipt=null
	data.market.remaining=0
	scene._strategy_ready(data.duplicate(true))
	assert(panel.action_buttons.market_buy_wheat.disabled and panel.action_buttons.market_sell_wood.disabled)
	assert(not panel.action_buttons.hire_worker.disabled)
	panel.close()
	scene._signed_out()
	assert(not panel.visible)
	print("PASS real market arc and bilingual purchase/sale controls; no local grant, same-ID retry, exact server receipt, quota and logout")
	quit()
