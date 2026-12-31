extends SceneTree
## Actual live entry + test-only authenticated transport double. No Firebase
## requests or writes outside the local fixture.
class TestSession extends VillageSession:
	var requests:Array[Dictionary]=[]
	func strategy_request(action:Dictionary)->void:
		requests.append(action.duplicate(true))
const PACK=preload("res://scripts/strategy/starter_pack_panel.gd")
const GRANT={"gold":300,"wood":250,"stone":300,"marble":40,"wheat":100}

func _initialize()->void:call_deferred("_run")

func _tap(control:Control)->void:
	var rect:=control.get_global_rect()
	assert(root.get_visible_rect().encloses(rect),"Actual control clipped: "+str(control.name))
	var tap:=InputEventScreenTouch.new()
	tap.index=0
	tap.position=root.get_final_transform()*rect.get_center()
	tap.pressed=true
	root.push_input(tap,true)
	tap.pressed=false
	root.push_input(tap,true)

func _fixture()->Dictionary:
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"Test Estate","homeTier":1,"farmTier":0,"expanded":false}
	var price={"gold":10,"wood":20,"stone":30,"marble":0}
	var prices=[]
	for i in 10:prices.append(price.duplicate())
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":4,"memberCount":1,"ownSeat":44,"ownRevision":4,"resources":{"gold":500,"wood":400,"stone":400,"marble":80,"wheat":0},"catalog":{"home":prices,"farm":[price,price,price],"expand":price},"plots":plots,"receipt":null,"starterPack":{"version":1,"claimed":false,"resources":GRANT.duplicate()}}

func _run()->void:
	TranslationServer.set_locale("ar_SA")
	root.size=Vector2i(720,1600)
	await process_frame
	var data:=_fixture()
	assert(PACK.valid_pack(data))
	var corrupt:=data.duplicate(true)
	corrupt.starterPack.resources.gold=1.5
	assert(not PACK.valid_pack(corrupt))
	var scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	var server:=TestSession.new()
	scene.add_child(server)
	server.verified=true
	scene.session=server
	scene.boot_snapshot=data.duplicate(true)
	root.add_child(scene)
	await process_frame
	assert(scene.world_ready and scene.private_view and server.requests.is_empty())
	assert(scene._starter_pack_available() and scene._starter_pack_unclaimed())
	# Both royal HUDs have the same bag route, no automatic grant.
	_tap(scene.private_court.buttons.bag)
	await process_frame
	var p:Control=scene.starter_pack_panel
	assert(p.visible and scene._production_overlay_open() and not p.claim.disabled)
	assert(server.requests.is_empty() and scene.snapshot.resources.gold==500)
	assert(root.get_visible_rect().encloses(p.card.get_global_rect()))
	_tap(p.claim)
	assert(scene.request_busy and server.requests.size()==1)
	assert(server.requests[0].action=="claim_starter_pack" and scene.snapshot.resources.gold==500)
	var first:Dictionary=server.requests[0].duplicate(true)
	scene._failure("NETWORK_ERROR")
	assert(not scene.request_busy and not p.claim.disabled and scene.pending_action==first)
	_tap(p.claim)
	assert(server.requests.size()==2 and server.requests[1]==first)
	# Receipt confirms state only after server response; no double credit.
	for k in GRANT:data.resources[k]+=GRANT[k]
	data.starterPack.claimed=true
	data.ownRevision+=1
	data.receipt={"requestId":first.requestId,"action":first.action,"replayed":true}
	scene._strategy_ready(data.duplicate(true))
	assert(scene.pending_action.is_empty() and not scene.request_busy)
	assert(p.claimed and p.claim.disabled and scene.snapshot.resources.gold==800)
	assert(not scene._starter_pack_unclaimed())
	_tap(p.close_button)
	assert(not p.visible and not scene._production_overlay_open())
	scene._show_village()
	await process_frame
	_tap(scene.outdoor_royal_hud.buttons.bag)
	await process_frame
	assert(p.visible and p.claimed and p.claim.disabled and server.requests.size()==2)
	scene.language="en"
	scene._update_info()
	assert(p.title.text.contains("Starter pack") and p.status.text.contains("cannot be claimed twice"))
	assert(root.get_visible_rect().encloses(p.card.get_global_rect()))
	_tap(p.close_button)
	# Future receipt with real level 10 is accepted, never an optimistic change.
	data.plots[44].homeTier=10
	data.revision+=1
	data.ownRevision+=1
	data.receipt=null
	scene._strategy_ready(data.duplicate(true))
	assert(scene.lots[44].tier==10)
	scene._focus_own()
	assert(scene.private_court.loaded_tier==10)
	scene._signed_out()
	assert(not p.visible)
	print("PASS starter pack: real private and village bag taps, AR/EN, no local grant, exact retry, claimed receipt, level 10, logout")
	quit()
