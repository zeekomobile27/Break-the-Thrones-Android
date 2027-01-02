extends SceneTree
## Exact live village + real session strategy_request, synthetic HTTP only.
## There is no server/account/network interaction in this test.
const S=preload("res://scripts/net/village_session.gd")
const E=preload("res://scripts/strategy/economy_intent_queue.gd")
class OfflineSession extends S:
	var bodies:Array[Dictionary]=[]
	var replies:Array[Dictionary]=[]
	var first_delay:=5.0
	signal received
	func _load_config()->bool:
		_config={"apiKey":"fixture-only"}
		return true
	func _ready()->void:
		super._ready()
		_uid="fixture-only"
		verified=true
		_id_token="fixture-token"
		_refresh_token="fixture-refresh"
		_expires_at=int(Time.get_unix_time_from_system())+7200
	func _post(url:String,body:String,headers:PackedStringArray)->Dictionary:
		assert(url==ADMISSION and "Authorization: Bearer fixture-token" in headers)
		var request:Dictionary=JSON.parse_string(body).data.strategy
		bodies.append(request.duplicate(true))
		if bodies.size()==1 and first_delay>0.0:
			var release_at:=Time.get_ticks_msec()+int(first_delay*1000.0)
			while Time.get_ticks_msec()<release_at:await get_tree().process_frame
		while replies.is_empty():await received
		return replies.pop_front()
	func answer(row:Dictionary)->void:
		replies.append(row.duplicate(true))
		received.emit()

func _initialize()->void:call_deferred("_run")
func _fixture()->Dictionary:
	var plots:Array=[];plots.resize(100)
	plots[44]={"seat":44,"name":"Fixture Estate","homeTier":2,"farmTier":1,"expanded":true}
	var prices={"gold":10,"wood":10,"stone":10,"marble":0}
	var definitions:Dictionary={};var sites:Dictionary={}
	var spec={"farm":["wheat",100,5],"marble":["marble",30,1],"mine":["gold",60,2],"wood":["wood",120,4],"stone":["stone",90,3]}
	for name in spec:
		definitions[name]={"resource":spec[name][0],"capacity":spec[name][1],"unitsPerMinute":spec[name][2]}
		sites[name]={"resource":spec[name][0],"capacity":spec[name][1],"unitsPerMinute":spec[name][2]+(1 if name=="farm" else 0),"workers":1 if name=="farm" else 0,"active":false,"stock":6 if name=="farm" else 0,"unlocked":true,"nextTickAtMs":null}
	var goods:Dictionary={}
	for good in E.MARKET.GOODS:goods[good]={"quantity":25,"buyGold":14,"sellGold":6}
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":4,"memberCount":1,"ownSeat":44,"ownRevision":4,"resources":{"gold":100,"wood":400,"stone":400,"marble":80,"wheat":0},"catalog":{"home":[prices,prices,prices,prices,prices],"farm":[prices,prices,prices],"expand":prices,"production":{"hireGold":30,"maxWorkers":5,"sites":definitions}},"serverTimeMs":1700000000000,"production":{"hiredWorkers":2,"availableWorkers":1,"sites":sites},"market":{"version":1,"unlocked":true,"remaining":8,"maxTradesPerDay":8,"goods":goods},"plots":plots,"receipt":null}
func _success(data:Dictionary,body:Dictionary,replayed:=false)->Dictionary:
	data.ownRevision=int(body.expectedRevision)+1
	data.revision=int(data.revision)+1
	var receipt:Dictionary={"requestId":body.requestId,"action":body.action,"replayed":replayed}
	if body.has("site"):receipt.site=body.site
	if body.action=="collect_production":receipt.merge({"resource":"wheat","amount":6})
	if body.action=="market_buy":receipt.marketTrade={"good":body.good,"version":body.marketVersion,"quantity":25,"gold":14}
	data.receipt=receipt
	return {"ok":true,"data":{"result":data.duplicate(true)}}
func _same_body(a:Dictionary,b:Dictionary)->bool:
	return a.size()==b.size() and a.get("action")==b.get("action") and a.get("requestId")==b.get("requestId") and int(a.get("expectedRevision",-1))==int(b.get("expectedRevision",-2)) and a.get("site","")==b.get("site","") and a.get("good","")==b.get("good","") and int(a.get("marketVersion",-1))==int(b.get("marketVersion",-1))
func _wait_bodies(server:OfflineSession,n:int,timeout:=8000)->void:
	var end:=Time.get_ticks_msec()+timeout
	while server.bodies.size()<n and Time.get_ticks_msec()<end:await process_frame
	assert(server.bodies.size()==n,"Unexpected HTTP request count: "+str(server.bodies.size()))
func _wait_idle(scene:Node,server:OfflineSession)->void:
	var end:=Time.get_ticks_msec()+8000
	while (scene.request_busy or server.is_busy()) and Time.get_ticks_msec()<end:await process_frame
	assert(not scene.request_busy and not server.is_busy())

func _run()->void:
	root.size=Vector2i(720,1600)
	var scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	var server:=OfflineSession.new();scene.add_child(server);scene.session=server
	var data:=_fixture();scene.boot_snapshot=data.duplicate(true);root.add_child(scene)
	await process_frame
	assert(scene.world_ready and scene.private_view and server.bodies.is_empty())
	var co:Node=scene.production_coordinator
	var farm:Control=co.panel
	co.open_site("farm")
	assert(farm.visible and not farm.action_buttons.collect_production.disabled)
	var start:=Time.get_ticks_msec()
	farm.action_buttons.collect_production.pressed.emit()
	var immediate:=Time.get_ticks_msec()-start
	assert(immediate<250 and scene.economy_feedback.mode=="pending" and scene.economy_feedback.panel.visible)
	assert(scene.economy_feedback.label.text.contains("تأكيد") or scene.economy_feedback.label.text.contains("Awaiting"))
	assert(scene.economy_feedback.label.text.contains("+6") and (scene.economy_feedback.label.text.contains("غير مؤكد") or scene.economy_feedback.label.text.contains("Provisional")),"Immediate visible predicted delta missing")
	assert(scene.snapshot.resources.wheat==0 and scene.snapshot.production.sites.farm.stock==6)
	assert(scene.private_court.displayed_resources.wheat==6 and scene.private_court.resources.wheat==0)
	assert(scene.private_court.resource_display_text("wheat")=="≈6")
	assert(farm.action_buttons.collect_production.disabled and server.bodies.size()==1)
	var first:Dictionary=server.bodies[0].duplicate(true)
	# Duplicate tap from stale event: no second transaction and no queued duplicate.
	farm.action_buttons.collect_production.pressed.emit()
	assert(scene.economy.waiting.is_empty() and server.bodies.size()==1)
	co.close()
	scene.selected=scene.own_seat
	scene._request_action("upgrade")
	assert(scene.economy.waiting.size()==1 and scene.snapshot.plots[44].homeTier==2 and scene.snapshot.resources.gold==100)
	assert(scene.private_court.resource_display_text("gold")=="≈90" and scene.private_court.resources.gold==100)
	scene._show_village()
	var market:Dictionary={}
	for m:Dictionary in scene.landmarks:
		if m.kind=="market":market=m;break
	assert(not market.is_empty())
	scene._select_landmark(market)
	co.open_market()
	assert(farm.visible and not farm.action_buttons.market_buy_wood.disabled)
	farm.action_buttons.market_buy_wood.pressed.emit()
	assert(scene.economy.waiting.size()==2 and server.bodies.size()==1)
	assert(scene.outdoor_royal_hud.resource_display_text("gold")=="≈76" and scene.outdoor_royal_hud.resource_display_text("wood")=="≈415")
	assert(scene.outdoor_royal_hud.resources.gold==100 and scene.outdoor_royal_hud.resources.wood==400)
	assert(farm.action_buttons.market_buy_wood.disabled and farm.action_buttons.market_buy_stone.disabled)
	farm.action_buttons.market_buy_wood.pressed.emit()
	farm.action_buttons.market_buy_stone.pressed.emit()
	assert(scene.economy.waiting.size()==2 and server.bodies.size()==1)
	# Camera remains usable while waiting. No action owns the SceneTree.
	co.close()
	var old:=scene.camera.global_position as Vector3
	scene.desired_focus=scene.focus+Vector3(3.5,0,2.5)
	scene._clamp_focus();scene._sync_camera(1.0)
	assert(scene.camera.global_position.distance_to(old)>.1 and not scene.private_view)
	assert(scene.snapshot.resources.gold==100 and scene.snapshot.resources.wheat==0)
	# Real five-second synthetic HTTP pause; actual first result is still pending.
	await create_timer(4.8).timeout
	assert(scene.request_busy and server.bodies.size()==1 and scene.economy.waiting.size()==2 and scene.snapshot.resources.wheat==0)
	assert(not scene.economy_feedback.panel.visible and scene.outdoor_royal_hud.resource_display_text("gold")=="≈76")
	data.resources.wheat=6;data.production.sites.farm.stock=0
	server.answer(_success(data,first))
	await _wait_bodies(server,2)
	var delayed:=Time.get_ticks_msec()-start
	assert(delayed>=5000)
	assert(scene.snapshot.resources.wheat==6 and scene.snapshot.plots[44].homeTier==2)
	assert(scene.outdoor_royal_hud.resource_display_text("gold")=="≈76")
	var second:Dictionary=server.bodies[1].duplicate(true)
	assert(second.action=="upgrade" and second.expectedRevision==first.expectedRevision+1 and second.requestId!=first.requestId)
	# Old replay callback arrives during another in-flight mutation: ignored.
	var stale:=data.duplicate(true)
	stale.resources.gold=99999
	scene._strategy_ready(stale)
	assert(scene.request_busy and scene.pending_action.requestId==second.requestId and scene.snapshot.resources.gold==100)
	data.resources.gold-=10;data.resources.wood-=10;data.resources.stone-=10;data.plots[44].homeTier=3
	server.answer(_success(data,second))
	await _wait_bodies(server,3)
	assert(scene.snapshot.plots[44].homeTier==3 and scene.snapshot.resources.gold==90)
	var third:Dictionary=server.bodies[2].duplicate(true)
	assert(third.action=="market_buy" and third.good=="wood" and third.marketVersion==1 and third.expectedRevision==second.expectedRevision+1 and not third.has("price") and not third.has("collect_preview"))
	assert(scene.economy_feedback.label.text.contains("+25") and scene.economy_feedback.label.text.contains("−14"),"Visible market forecast missing")
	# A lost acknowledgement causes one exact wire retry, never another id.
	server.answer({"ok":false,"error":"NETWORK_ERROR"})
	await _wait_bodies(server,4)
	assert(server.bodies[3]==third)
	server.answer({"ok":false,"error":"NETWORK_ERROR"})
	await _wait_idle(scene,server)
	assert(_same_body(scene.pending_action,third) and scene.economy.waiting.is_empty() and scene.economy_feedback.mode=="failed")
	assert(scene.snapshot.resources.gold==90 and scene.snapshot.resources.wood==390)
	assert(scene.outdoor_royal_hud.resource_display_text("gold")=="90" and scene.outdoor_royal_hud.resource_display_text("wood")=="390")
	scene._select_landmark(market);co.open_market()
	assert(farm._retry_button.visible and farm.action_buttons.market_buy_wood.disabled)
	farm._retry_button.pressed.emit()
	await _wait_bodies(server,5)
	assert(server.bodies[4]==third)
	assert(scene.outdoor_royal_hud.resource_display_text("gold")=="≈76")
	data.resources.gold-=14;data.resources.wood+=25;data.market.remaining-=1
	server.answer(_success(data,third,true))
	await _wait_idle(scene,server)
	assert(scene.pending_action.is_empty() and scene.snapshot.resources.gold==76 and scene.snapshot.resources.wood==415)
	assert(scene.outdoor_royal_hud.resource_display_text("gold")=="76" and scene.outdoor_royal_hud.resource_display_text("wood")=="415" and not scene.economy_feedback.panel.visible)
	# Server refusal stops queued work. No local level or resource is granted.
	co.close();scene._focus_own();scene.selected=scene.own_seat
	scene._request_action("farm")
	await _wait_bodies(server,6)
	co.open_site("mine")
	farm.action_buttons.assign_worker.pressed.emit()
	assert(scene.economy.waiting.size()==1 and server.bodies.size()==6)
	server.answer({"ok":false,"error":"STRATEGY_STATE_CHANGED"})
	await _wait_idle(scene,server)
	assert(scene.pending_action.is_empty() and scene.economy.waiting.is_empty() and scene.snapshot.plots[44].farmTier==1)
	assert(scene.snapshot.resources.gold==76 and scene.snapshot.production.sites.mine.workers==0)
	assert(scene.private_court.resource_display_text("gold")=="76" and scene.private_court.resources.gold==76)
	assert(scene.economy_feedback.mode=="failed")
	co.close()
	# Unconfirmed action retains ID on an unchanged read-only snapshot. A
	# different authoritative revision clears ambiguity but does not imply success.
	scene._request_action("farm")
	await _wait_bodies(server,7)
	var seventh:Dictionary=server.bodies[-1]
	server.answer({"ok":false,"error":"NETWORK_ERROR"})
	await _wait_bodies(server,8)
	server.answer({"ok":false,"error":"NETWORK_ERROR"})
	await _wait_idle(scene,server)
	scene._refresh();await _wait_bodies(server,9)
	data.receipt=null
	server.answer({"ok":true,"data":{"result":data.duplicate(true)}})
	await _wait_idle(scene,server)
	assert(_same_body(scene.pending_action,seventh))
	scene._refresh();await _wait_bodies(server,10)
	data.ownRevision+=1;data.revision+=1
	server.answer({"ok":true,"data":{"result":data.duplicate(true)}})
	await _wait_idle(scene,server)
	assert(scene.pending_action.is_empty() and scene.snapshot.plots[44].farmTier==1)
	# Queue cost reservation must not draw from pending (unearned) credits.
	var sample:=_fixture()
	sample.resources.gold=20
	var q:=E.new()
	assert(q.enqueue(sample,"upgrade",""))
	var dequeued:=q.next_intent();assert(not q.dispatch(sample,dequeued).is_empty())
	assert(not q.can_enqueue(sample,"market_buy","wood"))
	assert(not q.can_enqueue(sample,"upgrade",""))
	print("PASS optimistic economy actual scene + session; immediate feedback ms=",immediate," actual delayed confirmation ms=",delayed," immutable tokens/revisions, 2 waiting max, HUD projection with rollback, no durable local credit/geometry/spend, duplicate taps ignored, stale replay ignored, refused queue cleared, offline exact retry, refresh reconciliation, responsive camera and conservative reservation; fixture requests=",server.bodies.size())
	scene.free()
	await process_frame
	quit(0)
