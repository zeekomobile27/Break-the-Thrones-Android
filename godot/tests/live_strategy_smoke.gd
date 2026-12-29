extends SceneTree
## Offline test only: inject a server-shaped contract to verify UI rendering,
## never exporting this harness or labeling it a live Firebase test.
func _initialize() -> void:
	call_deferred("_run")
func _run() -> void:
	var scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	assert(scene.get_script()!=null)
	assert(scene.visual_review_mode==false)
	assert(scene.world_ready==false)
	assert(scene.npc_homes.size()==20)
	assert(scene.HOME_LEVELS.size()==5)
	for lot in scene.lots:
		assert(lot.tier==0)
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"Test Household","homeTier":1,"farmTier":0,"expanded":false}
	var price:={"gold":10,"wood":10,"stone":10,"marble":0}
	var data:={"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":1,"memberCount":1,"ownSeat":44,"ownRevision":1,"resources":{"gold":500,"wood":400,"stone":400,"marble":80},"plots":plots,"catalog":{"home":[price,price,price,price,price],"farm":[price,price,price],"expand":price}}
	assert(scene._valid_snapshot(data))
	scene._strategy_ready(data)
	assert(scene.world_ready and scene.own_seat==44)
	assert(scene.lots[44].tier==1)
	assert(scene.lots[43].tier==0)
	# An unverified client must not apply a local upgrade.
	scene.session.verified=false
	scene._request_upgrade()
	await process_frame
	assert(scene.lots[44].tier==1)
	# Simulate server receipt only in the test harness and check actual tier 5 geometry.
	plots[44].homeTier=5
	plots[44].expanded=true
	plots[44].farmTier=3
	data.ownRevision=5
	data.revision=5
	scene._strategy_ready(data)
	assert(scene.lots[44].tier==5 and scene.lots[44].expanded and scene.lots[44].farmTier==3)
	assert(scene.lots[44].visual.get_child_count()>1)
	# Palace is a shared building, not an authenticated player's parcel.
	var palace:Dictionary={}
	for landmark in scene.landmarks:
		if landmark.kind=="palace":
			palace=landmark
			break
	assert(not palace.is_empty())
	scene._select_landmark(palace)
	assert(scene.selected==-1 and not scene.selected_landmark.is_empty())
	assert(not scene.upgrade_button.visible and not scene.expand_button.visible and not scene.farm_button.visible)
	scene._request_action("upgrade")
	assert(scene.pending_action.is_empty() and scene.lots[44].tier==5)
	scene._select(44)
	assert(scene.upgrade_button.visible and scene.expand_button.visible and scene.farm_button.visible)
	print("PASS palace selection is informational; player plot actions remain isolated")
	scene._signed_out()
	assert(not scene.world_ready and scene.lots[44].tier==0 and scene.account_layer.visible)
	print("PASS production strategy login gate, server-only land changes, five home models, expansion/farm presentation and logout")
	quit()
