extends SceneTree
## Real Missions discovery, actual village resident landmark/arc, and explicit
## delivery. Fake transport is fixture-only; no live writes.
const STORY=preload("res://scripts/strategy/story_panel.gd")
const CONTRACT=preload("res://scripts/strategy/resident_request_contract.gd")
const START=1800000000000
const DAY=86400000
class TestSession extends VillageSession:
	var requests:Array[Dictionary]=[]
	func strategy_request(action:Dictionary)->void:
		requests.append(action.duplicate(true))
	func story_request(_action:Dictionary)->Dictionary:
		await get_tree().process_frame
		return {"ok":true,"story":{"schemaVersion":1,"chapter":"heirs-oath","week":1,"revision":0,"startedAtMs":START,"serverTimeMs":START,"nextChapterEarliestMs":START+STORY.WEEK_MS,"complete":false,"nextChapterPublished":false,"homeTier":2,"beat":{"id":"return","minimumHome":0,"available":true,"choices":["listen","ask"]},"choices":[],"receipt":null}}

func _initialize()->void:call_deferred("_run")
func _settle()->void:
	for i in 4:await process_frame
func _quote(day:int)->Dictionary:
	var idx:=day%20
	var resources=["wheat","wood","stone","marble"]
	var quantities=[10,8,6,3]
	return {"version":1,"contractId":"resident-v1-1-%d-%d"%[day,idx],"ordinal":1,"day":day,"residentIndex":idx,"resource":resources[day%4],"quantity":quantities[day%4],"reputation":2,"expiresAtMs":(day+1)*DAY,"available":true,"completed":false}
func _fixture()->Dictionary:
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"Test Estate","homeTier":2,"farmTier":0,"expanded":false}
	var price={"gold":10,"wood":10,"stone":10,"marble":0}
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":1,"memberCount":1,"ownSeat":44,"ownRevision":1,"resources":{"gold":500,"wood":400,"stone":400,"marble":80,"wheat":25},"plots":plots,"catalog":{"home":[price,price,price,price,price],"farm":[price,price,price],"expand":price},"dailyLife":{"version":1,"day":20000,"available":true,"reputation":4,"tasks":{"grain":{"goal":25,"rewardReputation":1,"progress":25,"claimed":false},"materials":{"goal":30,"rewardReputation":2,"progress":0,"claimed":false},"surplus":{"goal":1,"rewardReputation":1,"progress":0,"claimed":false}}},"residentRequest":_quote(20000),"receipt":null}
func _resident(scene:Node,index:int)->Dictionary:
	for site:Dictionary in scene.landmarks:
		if site.kind=="resident" and int(site.index)==index:return site
	return {}
func _tap_arc(arc:Control,id:String)->void:
	var i:int=arc._actions.map(func(a):return a.id).find(id)
	assert(i>=0)
	var rect:Rect2=arc._cards[i].get_global_rect()
	assert(root.get_visible_rect().encloses(rect))
	var tap:=InputEventScreenTouch.new()
	tap.index=0
	tap.position=rect.get_center()
	tap.pressed=true
	root.push_input(tap,true)
	tap.pressed=false
	root.push_input(tap,true)

func _run()->void:
	TranslationServer.set_locale("ar_SA")
	root.size=Vector2i(720,1600)
	await process_frame
	var data:=_fixture()
	assert(CONTRACT.valid(data))
	var corrupt:=data.duplicate(true)
	corrupt.residentRequest.residentIndex=3
	assert(not CONTRACT.valid(corrupt))
	var scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	var server:=TestSession.new()
	scene.add_child(server)
	scene.session=server
	server.verified=true
	scene.boot_snapshot=data.duplicate(true)
	root.add_child(scene)
	await _settle()
	assert(scene.world_ready and scene.private_view and scene.npc_homes.size()==20)
	scene.private_court.buttons.tasks.pressed.emit()
	await _settle()
	scene.private_court.story_panel.daily_button.pressed.emit()
	await _settle()
	assert(scene.daily_panel.visible and scene.daily_panel.resident_frame.visible and not scene.daily_panel.resident_button.disabled)
	scene.daily_panel.resident_button.pressed.emit()
	await _settle()
	assert(not scene.private_view and not scene.daily_panel.visible and server.requests.is_empty())
	var intended:=_resident(scene,0)
	assert(not intended.is_empty())
	var desired:Vector3=scene.desired_focus
	var home:Vector3=intended.node.global_position
	assert(Vector2(desired.x,desired.z).distance_to(Vector2(home.x,home.z))<1.0)
	scene._sync_camera(1.0)
	var wrong:=_resident(scene,1)
	assert(not wrong.is_empty())
	scene._select_landmark(wrong)
	assert(not ("resident_request" in scene.outdoor_arc._actions.map(func(a):return a.id)))
	scene.outdoor_arc._dismiss()
	scene._select_landmark(intended)
	assert("resident_request" in scene.outdoor_arc._actions.map(func(a):return a.id))
	_tap_arc(scene.outdoor_arc,"resident_request")
	await _settle()
	var panel:Control=scene.resident_request_panel
	assert(panel.visible and panel.title.text.contains("1") and not panel.deliver_button.disabled)
	assert(root.get_visible_rect().encloses(panel.card.get_global_rect()))
	assert(server.requests.is_empty() and scene.snapshot.resources.wheat==25)
	panel.deliver_button.pressed.emit()
	assert(server.requests.size()==1 and scene.request_busy and scene.snapshot.resources.wheat==25 and scene.snapshot.dailyLife.reputation==4)
	var first:=server.requests[0]
	assert(first.residentIndex==0 and first.contractId=="resident-v1-1-20000-0" and not first.has("quantity") and not first.has("reward"))
	scene._failure("NETWORK_ERROR")
	assert(not panel.deliver_button.disabled and scene.pending_action==first)
	panel.deliver_button.pressed.emit()
	assert(server.requests.size()==2 and server.requests[1]==first)
	var delivery:Dictionary=data.residentRequest.duplicate(true)
	delivery.erase("available")
	delivery.erase("completed")
	data.ownRevision+=1
	data.resources.wheat-=10
	data.dailyLife.reputation+=2
	data.residentRequest.completed=true
	data.residentRequest.available=false
	data.receipt={"requestId":first.requestId,"action":CONTRACT.ACTION,"replayed":true,"residentDelivery":delivery}
	scene._strategy_ready(data.duplicate(true))
	assert(scene.pending_action.is_empty() and scene.snapshot.resources.wheat==15 and scene.snapshot.dailyLife.reputation==6)
	assert(panel.deliver_button.disabled)
	data.residentRequest=_quote(20001)
	data.dailyLife.day+=1
	data.receipt=null
	scene._strategy_ready(data.duplicate(true))
	assert(panel.deliver_button.disabled)
	scene.language="en"
	scene._update_info()
	assert(panel.title.text.contains("Resident home 2") and panel.status.text.contains("request changed"))
	panel.close_button.pressed.emit()
	assert(not panel.visible)
	scene._signed_out()
	assert(not panel.visible)
	print("PASS actual daily discovery and resident home arc, AR/EN, exact receipt/no local grant, same-ID retry and next-day home guard")
	quit()
