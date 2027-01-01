extends SceneTree
# Offline UI test only. No real accounts or cloud requests are made.
# Test-only session transport: the actual production auth methods run against
# deterministic replies, without keys, live users, network, or cloud writes.
class StartupSession extends VillageSession:
	var requests:Array[String]=[]
	var contract:Dictionary={}
	var mode:="valid"
	var hold_refresh:=false
	var hold_admission:=false
	signal release_refresh
	signal release_admission
	func _load_config()->bool:
		_config={"apiKey":"test-only-not-a-real-key"}
		return true
	func _post(url:String,body:String,headers:PackedStringArray)->Dictionary:
		if url.begins_with("https://securetoken.googleapis.com/"):
			requests.append("refresh")
			if hold_refresh:await release_refresh
			if mode=="disabled_refresh":return {"ok":false,"error":"USER_DISABLED"}
			if mode=="refresh_network":return {"ok":false,"error":"NETWORK_ERROR"}
			if mode=="refresh_malformed":return {"ok":true,"data":{"id_token":{},"refresh_token":"bad","user_id":"bad","expires_in":[]}}
			if mode=="refresh_bad_lifetime":return {"ok":true,"data":{"id_token":"bad","refresh_token":"bad","user_id":"bad","expires_in":"not-an-integer"}}
			if mode=="refresh_wrong_uid":return {"ok":true,"data":{"id_token":"bad","refresh_token":"bad","user_id":"mismatch","expires_in":"3600"}}
			return {"ok":true,"data":{"id_token":"test-only-id","refresh_token":"test-only-refresh","user_id":"test-only-uid","expires_in":3600}}
		if "signInWithPassword" in url:
			requests.append("password")
			return {"ok":true,"data":{"idToken":"test-only-id","refreshToken":"test-only-refresh","localId":"test-only-uid","expiresIn":3600}}
		if url==ADMISSION:
			assert("Authorization: Bearer test-only-id" in headers)
			var action:Dictionary=JSON.parse_string(body).data.strategy
			if action.action=="profile":
				requests.append("profile")
				assert(VillageSession._strategy_retryable_body(action))
				assert(action.name=="Knight  One" and action.avatarId=="sun-knight" and int(action.expectedRevision)==1)
				var updated:=contract.duplicate(true)
				updated.ownRevision=2
				updated.revision=2
				updated.plots[int(updated.ownSeat)].name="Knight One"
				updated.plots[int(updated.ownSeat)].avatarId=action.avatarId
				updated.profile={"name":"Knight One","avatarId":action.avatarId}
				updated.receipt={"action":"profile","requestId":action.requestId,"replayed":false}
				return {"ok":true,"data":{"result":updated}}
			requests.append("enter")
			assert(action=={"action":"enter"})
			if hold_admission:await release_admission
			if mode in ["denied","unverified","inactive","lookup_network","lookup_malformed","lookup_disabled"]:
				return {"ok":false,"error":"SERVER_ERROR","http_status":403,"auth_denial":"active_required" if mode!="denied" else ""}
			if mode=="revoked":return {"ok":false,"error":"SERVER_ERROR","http_status":401,"auth_denial":"invalid_account"}
			if mode=="offline":return {"ok":false,"error":"NETWORK_ERROR"}
			if mode=="bad_schema":return {"ok":true,"data":{"result":{"schemaVersion":1}}}
			return {"ok":true,"data":{"result":contract}}
		if "accounts:lookup" in url:
			requests.append("lookup")
			if mode=="lookup_network":return {"ok":false,"error":"NETWORK_ERROR"}
			if mode=="lookup_malformed":return {"ok":true,"data":{"users":{}}}
			if mode=="lookup_disabled":return {"ok":false,"error":"USER_DISABLED"}
			return {"ok":true,"data":{"users":[{"localId":"test-only-uid","email":"fixture@example.invalid","emailVerified":mode!="unverified"}]}}
		assert(false,"Unexpected startup request: "+url)
		return {"ok":false,"error":"UNEXPECTED"}

func _exercise_authority(contract:Dictionary)->void:
	# Server must remain the sole admission authority. A current lookup may
	# route unverified users to verification, but cannot overrule a denial.
	for mode in ["unverified","denied","inactive","revoked","disabled_refresh","offline","bad_schema","refresh_network","refresh_malformed","refresh_bad_lifetime","refresh_wrong_uid","lookup_network","lookup_malformed","lookup_disabled"]:
		var s:=StartupSession.new()
		root.add_child(s)
		s._refresh_token="test-only-refresh"
		s.contract=contract
		s.mode=mode
		if mode=="refresh_wrong_uid":s._uid="test-only-uid"
		# Even a formerly verified in-memory session must be cleared before
		# reauthorization; an error must not preserve that stale status.
		s.verified=true
		var rejected:Array[String]=[]
		var accounts:Array[bool]=[]
		var receipts:Array=[]
		s.failure.connect(func(code:String):rejected.append(code))
		s.account_ready.connect(func(_email:String,ok:bool):accounts.append(ok))
		s.strategy_ready.connect(func(receipt:Dictionary):receipts.append(receipt))
		s.restore(true)
		await process_frame
		assert(not s.verified and not s.is_busy() and receipts.is_empty())
		if mode=="unverified":
			assert(s.requests==["refresh","enter","lookup"] and accounts==[false] and rejected.is_empty())
		elif mode in ["denied","inactive"]:
			assert(s.requests==["refresh","enter","lookup"] and rejected==["STRATEGY_AUTH_DENIED"] and accounts.is_empty())
		elif mode=="revoked":
			assert(s.requests==["refresh","enter"] and rejected==["STRATEGY_AUTH_DENIED"] and accounts.is_empty())
		elif mode=="disabled_refresh":
			assert(s.requests==["refresh"] and rejected==["USER_DISABLED"] and accounts.is_empty())
		elif mode.begins_with("refresh_"):
			assert(s.requests==["refresh"] and rejected==["NETWORK_ERROR" if mode=="refresh_network" else "BAD_REFRESH_RESPONSE"] and accounts.is_empty())
			assert(s._refresh_token=="test-only-refresh" and s._id_token.is_empty())
		elif mode.begins_with("lookup_"):
			var expected_code:String={"lookup_network":"NETWORK_ERROR","lookup_malformed":"BAD_ACCOUNT_RESPONSE","lookup_disabled":"USER_DISABLED"}[mode]
			assert(s.requests==["refresh","enter","lookup"] and rejected==[expected_code] and accounts.is_empty())
		else:
			assert(s.requests==["refresh","enter"] and rejected.size()==1 and accounts.is_empty())
		assert(s.has_session()==(mode not in ["inactive","revoked","disabled_refresh","lookup_disabled"]))
		s.free()
	# Sign out during a pending request: receipt from a prior epoch cannot
	# reactivate the account or show the 3D world.
	var stale:=StartupSession.new()
	root.add_child(stale)
	stale._refresh_token="test-only-refresh"
	stale.contract=contract
	stale.hold_admission=true
	var stale_receipts:Array=[]
	stale.strategy_ready.connect(func(receipt:Dictionary):stale_receipts.append(receipt))
	stale.restore(true)
	assert(stale.requests==["refresh","enter"] and not stale.verified)
	stale.sign_out()
	stale.release_admission.emit()
	await process_frame
	assert(not stale.verified and not stale.has_session() and stale_receipts.is_empty())
	stale.free()
	# Existing password login also saves the independent account-lookup
	# round trip. New signup/verification still uses its established flow.
	var direct:=StartupSession.new()
	root.add_child(direct)
	direct.contract=contract
	var direct_receipts:Array=[]
	direct.strategy_ready.connect(func(receipt:Dictionary):direct_receipts.append(receipt))
	direct.sign_in("fixture@example.invalid","test-only",false,true)
	await process_frame
	assert(direct.requests==["password","enter"] and direct.verified and direct_receipts.size()==1)
	direct.free()
	print("PASS authoritative startup: direct two requests, unverified/denied/revoked/disabled/offline/malformed fallback, refresh and fallback lookup error signals, stale sign-out and password")

func _initialize()->void:
	call_deferred("_run")
func _run()->void:
	var scene:=load("res://scenes/strategy/boot.tscn") as PackedScene
	assert(scene!=null)
	assert(not ResourceLoader.has_cached("res://scenes/strategy/live_village.tscn"))
	var boot=scene.instantiate()
	var carried:=StartupSession.new()
	boot.session=carried
	root.add_child(boot)
	current_scene=boot
	await process_frame
	if is_instance_valid(boot.entry_intro):boot.entry_intro.skip.pressed.emit()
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
	# Exercise the actual production boot retry UI using transient refresh
	# and lookup failures, rather than calling its error handler directly.
	for mode in ["refresh_network","refresh_malformed","lookup_network","lookup_malformed"]:
		carried.mode=mode
		carried._refresh_token="test-only-refresh"
		boot._show_restore()
		carried.restore(true)
		assert(boot.state=="error" and carried.has_session() and not carried.is_busy() and not carried.verified)
		assert(boot.status.text.length()>0 and boot.find_children("*","MeshInstance3D",true,false).is_empty())
		assert(not boot.keep_warm and not boot.awaiting_world and boot.initial_snapshot.is_empty())
		# Retain the credential through retry; never leave UI stuck at restore.
		assert(carried._refresh_token=="test-only-refresh")
		var retry_found:=false
		for b in boot.find_children("*","Button",true,false):
			if ("Retry" in b.text or "إعادة المحاولة" in b.text) and not b.disabled:retry_found=true
		assert(retry_found)
	# Drain any abandoned preload before measuring a new successful restore.
	var drain_end:=Time.get_ticks_msec()+35000
	while boot.warm_in_flight and Time.get_ticks_msec()<drain_end:
		await create_timer(.01).timeout
	assert(not boot.warm_in_flight and boot.loaded_world==null)
	carried.sign_out()
	assert(boot.state=="login" and not carried.has_session())
	carried.requests.clear()
	carried.mode="valid"
	print("PASS lightweight startup, no world preload, Google button, secret password field, retry retains session")
	# Test-only server-shaped receipt: assert the exact session survives the
	# async handoff and no second login or allocation request is issued.
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"Test Household","avatarId":"default","homeTier":1,"farmTier":0,"expanded":false}
	var price:={"gold":10,"wood":10,"stone":10,"marble":0}
	var data:={"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":1,"memberCount":1,"ownSeat":44,"ownRevision":1,"profile":{"name":"Test Household","avatarId":"default"},"resources":{"gold":500,"wood":400,"stone":400,"marble":80},"plots":plots,"catalog":{"home":[price,price,price,price,price],"farm":[price,price,price],"expand":price}}
	await _exercise_authority(data)
	# Actual production boot starts a read-only local resource request while
	# the two authoritative network steps are in flight. Hold each simulated
	# reply to prove causality (no fake account/receipt before server success).
	carried.contract=data
	carried._refresh_token="test-only-refresh"
	carried.hold_refresh=true
	carried.hold_admission=true
	boot._show_restore()
	boot.session.restore(true)
	assert(carried.requests==["refresh"] and not carried.verified)
	assert(boot.keep_warm and boot.warm_in_flight and boot.initial_snapshot.is_empty())
	carried.release_refresh.emit()
	assert(carried.requests==["refresh","enter"] and not carried.verified)
	var warm_deadline:=Time.get_ticks_msec()+35000
	while boot.loaded_world==null and Time.get_ticks_msec()<warm_deadline:
		await create_timer(.01).timeout
	assert(boot.loaded_world!=null and current_scene==boot and boot.initial_snapshot.is_empty() and not carried.verified)
	assert(boot.find_children("*","MeshInstance3D",true,false).is_empty())
	var warm_ms:int=boot.warm_ready_msec-boot.warm_started_msec
	var receipt_at:=Time.get_ticks_msec()
	carried.release_admission.emit()
	assert(carried.verified and boot.receipt_msec>=boot.warm_ready_msec)
	var end:=Time.get_ticks_msec()+35000
	while current_scene==boot and Time.get_ticks_msec()<end:
		await create_timer(.05).timeout
	assert(current_scene!=boot and current_scene!=null)
	assert(current_scene.session==carried and current_scene.world_ready)
	assert(carried.requests==["refresh","enter"])
	print("PASS overlapping local world preload before authoritative receipt; local resource read %dms, post-receipt handoff %dms (headless, held test-only network)" % [warm_ms,Time.get_ticks_msec()-receipt_at])
	assert(current_scene.own_seat==44 and current_scene.lots[44].tier==1)
	# The user's actual startup opens the private castle. Exercise both
	# scenes from the same exported resources, with a single carried session.
	assert(current_scene.private_view and is_instance_valid(current_scene.private_court))
	assert(current_scene.private_court.estate.visible)
	var court:Node3D=current_scene.private_court.estate
	assert(court.find_children("*","MeshInstance3D",true,false).size()>50)
	assert(court.keep_root.get_child(0).scene_file_path.ends_with("referencehome1.glb"))
	current_scene._show_village()
	await process_frame
	assert(not current_scene.private_view and current_scene.camera.current)
	assert(current_scene.lots[44].residence.get_child(1).scene_file_path.ends_with("referencehome1.glb"))
	current_scene._focus_own()
	await process_frame
	assert(current_scene.private_view and current_scene.session==carried)
	# Real private HUD button, profile mutation through the existing auth
	# transport, authoritative public identity, and real exterior HUD button.
	assert(current_scene.lots[44].name=="Test Household")
	current_scene.private_court.buttons.profile.pressed.emit()
	await process_frame
	var profile:Control=current_scene.profile_panel
	assert(profile.visible and profile.field.text=="Test Household")
	profile.field.text="Knight  One"
	profile._select("sun-knight")
	assert(not profile.save_button.disabled)
	profile.save_button.pressed.emit()
	await process_frame
	assert(current_scene.snapshot.plots[44].name=="Knight One" and current_scene.pending_action.is_empty())
	assert(current_scene.private_court.profile_avatar=="sun-knight" and current_scene.lots[44].name=="Knight One")
	assert(carried.requests==["refresh","enter","profile"])
	profile.close_button.pressed.emit()
	current_scene._show_village()
	await process_frame
	current_scene.outdoor_royal_hud.buttons.profile.pressed.emit()
	await process_frame
	assert(profile.visible and profile.field.text=="Knight One" and profile.selected=="sun-knight")
	assert(current_scene.outdoor_royal_hud.profile_avatar=="sun-knight")
	print("PASS actual private/exterior HUD profile save and receipt-confirmed portrait/name")
	print("PASS private estate and approved external castle switch in same session")
	print("PASS threaded world loading and authenticated session handoff without a second login")
	quit()

