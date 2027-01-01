extends SceneTree
## Actual VillageSession transport, deterministic mocked old/new server.
const PROFILE=preload("res://scripts/strategy/profile_panel.gd")
class MockSession extends VillageSession:
	var kind:="old_existing"
	var calls:Array[Dictionary]=[]
	var allocations:=0
	var hold_auto:=false
	signal release_auto
	func _load_config()->bool:
		_config={"apiKey":"fixture-only"}
		return true
	func _receipt(new_profile:bool=false,created:bool=false)->Dictionary:
		var plots:Array=[]
		plots.resize(100)
		plots[7]={"seat":7,"name":LEGACY_AUTO_NAME if created else "Existing Player","homeTier":1,"farmTier":0,"expanded":false}
		var result={"schemaVersion":2,"ownSeat":7,"ownRevision":1,"plots":plots}
		if new_profile:
			plots[7].avatarId="default"
			result.profile={"name":plots[7].name,"avatarId":"default"}
		return {"ok":true,"data":{"result":result}}
	func _post(url:String,body:String,header:PackedStringArray)->Dictionary:
		if "securetoken.googleapis.com" in url:
			return {"ok":true,"data":{"id_token":"fixture-id","refresh_token":"fixture-refresh","user_id":"fixture-uid","expires_in":3600}}
		if "signInWithPassword" in url:
			return {"ok":true,"data":{"idToken":"fixture-id","refreshToken":"fixture-refresh","localId":"fixture-uid","expiresIn":3600}}
		if "accounts:lookup" in url:
			return {"ok":true,"data":{"users":[{"localId":"fixture-uid","email":"fixture@example.invalid","emailVerified":true}]}}
		assert(url==ADMISSION and "Authorization: Bearer fixture-id" in header)
		var action:Dictionary=JSON.parse_string(body).data.strategy
		calls.append(action)
		if action=={"action":"enter"}:
			if kind in ["old_existing","new_existing"]:return _receipt(kind=="new_existing")
			if kind=="first_rejected":return {"ok":false,"error":"ACTION_FIELDS_INVALID","http_status":400}
			if kind=="malformed":return {"ok":true,"data":{"result":{"schemaVersion":1,"needsName":true}}}
			return {"ok":true,"data":{"result":{"schemaVersion":2,"needsName":true}}}
		if action=={"action":"enter","autoName":true}:
			if hold_auto:await release_auto
			match kind:
				"new_first":
					allocations+=1
					return _receipt(true,true)
				"old_first","held_auto":
					return {"ok":false,"error":"ACTION_FIELDS_INVALID","http_status":400,"auth_denial":""}
				"auto_auth_denied":
					return {"ok":false,"error":"ACTION_FIELDS_INVALID","http_status":403,"auth_denial":"active_required"}
				"auto_timeout":
					return {"ok":false,"error":"NETWORK_ERROR"}
				"auto_other":
					return {"ok":false,"error":"ACTION_INVALID","http_status":400}
				_:
					assert(false,"Unexpected automatic entry")
		assert(action=={"action":"enter","name":LEGACY_AUTO_NAME})
		assert(kind=="old_first")
		allocations+=1
		return _receipt(false,true)

func _initialize()->void:
	call_deferred("_run")
func _run()->void:
	var legacy={"action":"enter"}
	var auto={"action":"enter","autoName":true}
	var named={"action":"enter","name":VillageSession.LEGACY_AUTO_NAME}
	for mode in ["old_existing","new_existing","old_first","new_first","auto_timeout","auto_auth_denied","auto_other","first_rejected","malformed"]:
		var s:=MockSession.new()
		s.kind=mode
		root.add_child(s)
		s._refresh_token="fixture-refresh"
		var receipts:Array=[]
		var errors:Array=[]
		s.strategy_ready.connect(func(r:Dictionary):receipts.append(r))
		s.failure.connect(func(e:String):errors.append(e))
		s.restore(true)
		await process_frame
		var expected:Array=[legacy]
		if mode in ["old_first","new_first","auto_timeout","auto_auth_denied","auto_other"]:expected.append(auto)
		if mode=="old_first":expected.append(named)
		assert(s.calls==expected)
		if mode in ["old_existing","new_existing","old_first","new_first"]:
			assert(s.verified and receipts.size()==1 and errors.is_empty())
			assert(s.allocations==(1 if mode in ["old_first","new_first"] else 0))
			if mode in ["old_existing","new_existing"]:
				assert(receipts[0].plots[7].name=="Existing Player")
			else:
				assert(receipts[0].plots[7].name==VillageSession.LEGACY_AUTO_NAME)
		else:assert(not s.verified and receipts.is_empty() and errors.size()==1 and s.allocations==0)
		assert(not s.is_busy())
		s.queue_free()
		await process_frame
	# New verified email path and explicit retry use same helper.
	var manual:=MockSession.new()
	manual.kind="old_first"
	root.add_child(manual)
	manual._uid="fixture-uid"
	manual._id_token="fixture-id"
	manual._expires_at=int(Time.get_unix_time_from_system())+3600
	manual.verified=true
	var manual_receipts:Array=[]
	manual.strategy_ready.connect(func(r:Dictionary):manual_receipts.append(r))
	manual.strategy_request(legacy)
	await process_frame
	assert(manual.calls==[legacy,auto,named] and manual_receipts.size()==1)
	manual.queue_free()
	await process_frame
	# Existing password login still uses exactly one entry request.
	var password:=MockSession.new()
	root.add_child(password)
	password.sign_in("fixture@example.invalid","fixture-password",false,true)
	await process_frame
	assert(password.calls==[legacy] and password.verified)
	password.queue_free()
	await process_frame
	# Signout during negotiated autoName must not dispatch legacy creation.
	var stale:=MockSession.new()
	stale.kind="held_auto"
	stale.hold_auto=true
	stale._refresh_token="fixture-refresh"
	root.add_child(stale)
	var stale_receipts:Array=[]
	stale.strategy_ready.connect(func(r:Dictionary):stale_receipts.append(r))
	stale.restore(true)
	await process_frame
	assert(stale.calls==[legacy,auto])
	stale.sign_out()
	stale.release_auto.emit()
	await process_frame
	assert(stale.calls==[legacy,auto] and stale_receipts.is_empty() and not stale.verified)
	stale.queue_free()
	await process_frame
	# Build 284 profile must be safe read-only when old server has no contract.
	var profile=PROFILE.new()
	root.add_child(profile)
	var old={"ownSeat":0,"plots":[{"name":"Existing Player","homeTier":1}]}
	var sent:Array=[]
	profile.save_requested.connect(func(n:String,a:String):sent.append([n,a]))
	profile.present(old,"ar",{},false,true)
	profile.show()
	await process_frame
	assert(not profile.field.editable and profile.save_button.disabled and profile.choices["wolf-knight"].disabled)
	profile.field.text="Attempt"
	profile._select("wolf-knight")
	profile.save_button.pressed.emit()
	assert(sent.is_empty() and profile.selected=="default")
	profile.present(old,"en",{},false,true)
	assert(profile.field.text=="Existing Player" and profile.status.text.contains("temporarily unavailable"))
	old.profile={"name":"Existing Player","avatarId":"default"}
	profile.present(old,"en",{},false,false)
	assert(profile.field.editable and not profile.choices["wolf-knight"].disabled)
	profile.field.text="New Name"
	profile._select("wolf-knight")
	profile.save_button.pressed.emit()
	assert(sent==[["New Name","wolf-knight"]])
	print("PASS actual VillageSession legacy/new existing entry; old/new first-user negotiation; strict bounded safe fallback; failures never allocate; verified manual path; password; stale signout; legacy profile read-only")
	quit()
