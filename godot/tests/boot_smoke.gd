extends SceneTree
# Offline UI test only. No real accounts or cloud requests are made.
func _initialize()->void:
	call_deferred("_run")
func _run()->void:
	var scene:=load("res://scenes/strategy/boot.tscn") as PackedScene
	assert(scene!=null)
	assert(not ResourceLoader.has_cached("res://scenes/strategy/live_village.tscn"))
	var boot=scene.instantiate()
	root.add_child(boot)
	current_scene=boot
	await process_frame
	await process_frame
	assert(boot.first_frame_ready)
	assert(boot.find_children("*","MeshInstance3D",true,false).is_empty())
	assert(not ResourceLoader.has_cached("res://scenes/strategy/live_village.tscn"))
	boot._show_login()
	var google_found:=false
	for b in boot.find_children("*","Button",true,false):
		if "Google" in b.text:
			google_found=true
	assert(google_found)
	assert(boot.password_field.secret)
	# Transient error should retain session and present retry (memory-only fixture).
	boot.session._refresh_token="test-only-not-a-real-token"
	boot._failure("NETWORK_ERROR")
	assert(boot.state=="error" and boot.session.has_session())
	boot.session._refresh_token=""
	boot._signed_out()
	assert(boot.state=="login")
	assert(not boot.session.has_session())
	print("PASS lightweight startup, no world preload, Google button, secret password field, retry retains session")
	# Test-only server-shaped receipt: assert the exact session survives the
	# async handoff and no second login or allocation request is issued.
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"Test Household","homeTier":1,"farmTier":0,"expanded":false}
	var price:={"gold":10,"wood":10,"stone":10,"marble":0}
	var data:={"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":1,"memberCount":1,"ownSeat":44,"ownRevision":1,"resources":{"gold":500,"wood":400,"stone":400,"marble":80},"plots":plots,"catalog":{"home":[price,price,price,price,price],"farm":[price,price,price],"expand":price}}
	var carried:VillageSession=boot.session
	carried.verified=true
	boot._load_world(data)
	var end:=Time.get_ticks_msec()+35000
	while current_scene==boot and Time.get_ticks_msec()<end:
		await create_timer(.05).timeout
	assert(current_scene!=boot and current_scene!=null)
	assert(current_scene.session==carried and current_scene.world_ready)
	assert(current_scene.own_seat==44 and current_scene.lots[44].tier==1)
	print("PASS threaded world loading and authenticated session handoff without a second login")
	quit()
