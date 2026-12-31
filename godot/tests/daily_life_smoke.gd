extends SceneTree
## Actual Missions → weekly story → daily-life panel route. The fake session
## is test-only and cannot mint any live reputation or resources.
const STORY=preload("res://scripts/strategy/story_panel.gd")
const DAILY=preload("res://scripts/strategy/daily_life_contract.gd")
const START=1800000000000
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
func _fixture()->Dictionary:
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"Test Household","homeTier":2,"farmTier":0,"expanded":false}
	var price={"gold":10,"wood":10,"stone":10,"marble":0}
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":1,"memberCount":1,"ownSeat":44,"ownRevision":1,"resources":{"gold":500,"wood":400,"stone":400,"marble":80},"plots":plots,"catalog":{"home":[price,price,price,price,price],"farm":[price,price,price],"expand":price},"dailyLife":{"version":1,"day":20000,"available":true,"reputation":4,"tasks":{"grain":{"goal":25,"rewardReputation":1,"progress":25,"claimed":false},"materials":{"goal":30,"rewardReputation":2,"progress":10,"claimed":false},"surplus":{"goal":1,"rewardReputation":1,"progress":0,"claimed":false}}},"receipt":null}

func _run()->void:
	TranslationServer.set_locale("ar_SA")
	root.size=Vector2i(720,1600)
	await process_frame
	var data:=_fixture()
	assert(DAILY.valid(data))
	var corrupt:=data.duplicate(true)
	corrupt.dailyLife.tasks.grain.progress=99
	assert(not DAILY.valid(corrupt))
	var scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	var server:=TestSession.new()
	scene.session=server
	scene.add_child(server)
	server.verified=true
	scene.boot_snapshot=data.duplicate(true)
	root.add_child(scene)
	await _settle()
	assert(scene.world_ready and scene.private_view)
	var private:Control=scene.private_court
	private.buttons.tasks.pressed.emit()
	await _settle()
	var weekly:Control=private.story_panel
	assert(weekly.visible and STORY.valid_snapshot(weekly.story))
	assert(weekly.daily_button.visible and not weekly.daily_button.disabled)
	weekly.daily_button.pressed.emit()
	await _settle()
	var daily:Control=scene.daily_panel
	assert(daily.visible and not weekly.visible and scene._production_overlay_open())
	assert(root.get_visible_rect().encloses(daily.card.get_global_rect()))
	assert(daily.claim_buttons.materials.disabled and daily.claim_buttons.surplus.disabled)
	assert(not daily.claim_buttons.grain.disabled and server.requests.is_empty())
	daily.claim_buttons.grain.pressed.emit()
	assert(server.requests.size()==1 and scene.request_busy and scene.snapshot.dailyLife.reputation==4)
	var first:=server.requests[0]
	assert(first.task=="grain" and first.dailyDay==20000 and first.dailyVersion==1 and not first.has("reward") and not first.has("progress"))
	scene._failure("NETWORK_ERROR")
	assert(not scene.request_busy and not daily.claim_buttons.grain.disabled and scene.pending_action==first)
	daily.claim_buttons.grain.pressed.emit()
	assert(server.requests.size()==2 and server.requests[1]==first)
	data.ownRevision+=1
	data.dailyLife.reputation+=1
	data.dailyLife.tasks.grain.claimed=true
	data.receipt={"requestId":first.requestId,"action":"claim_daily_task","replayed":true,"dailyClaim":{"task":"grain","day":20000,"version":1,"reputation":1}}
	scene._strategy_ready(data.duplicate(true))
	assert(scene.pending_action.is_empty() and scene.snapshot.dailyLife.reputation==5 and daily.claim_buttons.grain.disabled)
	assert(scene.snapshot.resources==data.resources)
	data.dailyLife.day+=1
	for key in DAILY.TASKS:
		data.dailyLife.tasks[key].claimed=false
		data.dailyLife.tasks[key].progress=0
	data.receipt=null
	scene._strategy_ready(data.duplicate(true))
	assert(scene.snapshot.dailyLife.reputation==5 and daily.claim_buttons.grain.disabled)
	scene.language="en"
	scene._update_info()
	assert(daily.title.text.contains("Today's work") and daily.rep.text.contains("5"))
	daily.weekly_button.pressed.emit()
	await _settle()
	assert(not daily.visible and weekly.visible and STORY.valid_snapshot(weekly.story) and weekly.story.revision==0)
	scene._signed_out()
	assert(not daily.visible)
	print("PASS daily life: actual Missions/weekly/daily routes, AR/EN, claims only after server receipt, exact retry, day rollover and preserved weekly progress")
	quit()
