extends SceneTree
## This harness checks actual production HUD routing after source art is
## generated. It does not simulate real server deployment or a 3D combat hero.
const PANEL=preload("res://scripts/strategy/hero_panel.gd")
class FakeSession extends VillageSession:
	var count:=0
	func hero_request(req:Dictionary)->Dictionary:
		await get_tree().process_frame
		count+=1
		assert(req.action=="open")
		return {"ok":true,"hero":{"schemaVersion":1,"hero":"road-companion","revision":0,"serverTimeMs":1800000000000,"homeTier":1,"minimumHome":2,"chapterComplete":false,"recruitAvailable":false,"level":0,"maxLevel":3,"lockedCompanions":2,"training":null,"trainingDurationMs":0,"receipt":null}}
func _initialize()->void:call_deferred("_run")
func _settle()->void:
	for i in 4:await process_frame
func _receipt()->Dictionary:
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"Test Household","homeTier":1,"farmTier":0,"expanded":false}
	var price:={"gold":10,"wood":10,"stone":10,"marble":0}
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":1,"memberCount":1,"ownSeat":44,"ownRevision":1,"resources":{"gold":500,"wood":400,"stone":400,"marble":80},"plots":plots,"catalog":{"home":[price,price,price,price,price], "farm":[price,price,price],"expand":price}}
func _run()->void:
	var scene:Node=load("res://scenes/strategy/live_village.tscn").instantiate()
	var fake:=FakeSession.new()
	scene.session=fake
	scene.add_child(fake)
	scene.boot_snapshot=_receipt()
	root.add_child(scene)
	await _settle()
	assert(scene.world_ready and scene.private_view)
	var court:Control=scene.private_court
	assert(not is_instance_valid(court.hero_panel) and court.buttons.heroes.is_visible_in_tree())
	court.buttons.heroes.pressed.emit()
	await _settle()
	var p:Control=court.hero_panel
	assert(p.visible and PANEL.valid_snapshot(p.snapshot) and fake.count==1)
	assert(scene._production_overlay_open() and scene.snapshot.resources.gold==500)
	scene._show_village()
	await _settle()
	assert(not p.visible and p.snapshot.is_empty() and p.session==null)
	assert(not scene.outdoor_royal_hud.buttons.heroes.disabled)
	scene.outdoor_royal_hud.buttons.heroes.pressed.emit()
	await _settle()
	assert(scene.private_view and p.visible and fake.count==2)
	scene._show_village()
	await _settle()
	assert(not p.visible and not scene._production_overlay_open())
	print("PASS real private/outdoor Heroes routing, authenticated fixture, modal input block and leave-view cleanup")
	quit(0)
