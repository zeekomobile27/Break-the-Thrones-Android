extends SceneTree
## Exercises the actual VillageSession.strategy_request entry point, replacing
## only the HTTP transport. No live network, identity, production reads/writes
## or device credentials. Backend replay is separately tested on domain source.
const S=preload("res://scripts/net/village_session.gd")
class TestSession extends S:
	var wires:Array[String]=[]
	var replies:Array[Dictionary]=[]
	var receipts:Array[Dictionary]=[]
	var errors:Array[String]=[]
	var hold:=false
	var delay_first:=0.0
	signal release_http
	func _load_config()->bool:
		_config={"apiKey":"fixture-only-not-a-real-key"}
		return true
	func _ready()->void:
		super._ready()
		_uid="fixture-only-uid"
		verified=true
		_id_token="fixture-only-not-a-real-token"
		_refresh_token="fixture-only-not-a-real-refresh"
		_expires_at=int(Time.get_unix_time_from_system())+7200
		strategy_ready.connect(func(r:Dictionary):receipts.append(r))
		failure.connect(func(code:String):errors.append(code))
	func _post(url:String,body:String,headers:PackedStringArray)->Dictionary:
		assert(url==ADMISSION and "Authorization: Bearer fixture-only-not-a-real-token" in headers)
		wires.append(body)
		if wires.size()==1 and hold:await release_http
		if wires.size()==1 and delay_first>0.0:await get_tree().create_timer(delay_first,true,false,true).timeout
		assert(not replies.is_empty(),"Unexpected additional wire request")
		return replies.pop_front()

const LOST={"ok":false,"error":"NETWORK_ERROR"}
func _make(replies:Array[Dictionary])->TestSession:
	var s:=TestSession.new()
	s.replies=replies.duplicate(true)
	root.add_child(s)
	return s

func _body(action:="upgrade")->Dictionary:
	return {"action":action,"requestId":"fixture_request_00000001","expectedRevision":0}

func _success(body:Dictionary,replayed:=false,revision:=1)->Dictionary:
	return {"ok":true,"data":{"result":{"schemaVersion":2,"ownRevision":revision,"receipt":{"action":body.action,"requestId":body.requestId,"replayed":replayed}}}}

func _wait_done(s:TestSession)->void:
	var until:=Time.get_ticks_msec()+7500
	while s.is_busy() and Time.get_ticks_msec()<until:
		await create_timer(.015,true,false,true).timeout
	assert(not s.is_busy(),"Session busy did not clear")

func _initialize()->void:
	call_deferred("_run")

func _run()->void:
	var body:=_body()
	var good:=_success(body)
	var replay:=_success(body,true)
	# Healthy connections still use exactly one request, with no added wait.
	var s:=_make([good])
	s.strategy_request(body)
	await _wait_done(s)
	assert(s.wires.size()==1 and s.receipts==[good.data.result] and s.errors.is_empty())
	s.free()
	# A lost acknowledgement after commitment: exactly the same wire JSON
	# is retried once; the caller may change the dictionary after submission.
	s=_make([LOST,replay])
	s.strategy_request(body)
	assert(s.is_busy() and s.wires.size()==1 and s.receipts.is_empty())
	body["action"]="farm"
	body["expectedRevision"]=42
	await _wait_done(s)
	assert(s.wires.size()==2 and s.wires[0]==s.wires[1] and s.receipts==[replay.data.result] and s.errors.is_empty())
	assert(JSON.parse_string(s.wires[0]).data.strategy.action=="upgrade")
	s.free()
	body=_body()
	# No unbounded repeats when the network remains unavailable.
	s=_make([LOST,LOST])
	s.strategy_request(body)
	await _wait_done(s)
	assert(s.wires.size()==2 and s.wires[0]==s.wires[1] and s.receipts.is_empty() and s.errors==["NETWORK_ERROR"])
	s.free()
	# A truncated successful HTTP envelope is ambiguous; no retry for a
	# malformed denial/explicit error or any unproved action shape.
	s=_make([{"ok":false,"error":"BAD_SERVER_RESPONSE","http_status":200},replay])
	s.strategy_request(body)
	await _wait_done(s)
	assert(s.wires.size()==2 and s.receipts==[replay.data.result] and s.errors.is_empty())
	s.free()
	for response in [{"ok":false,"error":"BAD_SERVER_RESPONSE","http_status":403},{"ok":false,"error":"RESOURCES_INSUFFICIENT"},{"ok":false,"error":"SERVER_ERROR","http_status":401,"auth_denial":"invalid_account"},{"ok":false,"error":"STRATEGY_STATE_CHANGED"},{"ok":false,"error":"REQUEST_ID_REUSED"}]:
		s=_make([response])
		s.strategy_request(body)
		await _wait_done(s)
		assert(s.wires.size()==1 and s.receipts.is_empty() and s.errors==[response.error])
		s.free()
	for invalid in [{"action":"enter","name":"fixture"},{"action":"purchase"},{"action":"upgrade","requestId":"short","expectedRevision":0},{"action":"upgrade","requestId":"fixture_request_00000001","expectedRevision":0,"gold":999},{"action":"assign_worker","requestId":"fixture_request_00000001","expectedRevision":0},{"action":"market_buy","requestId":"fixture_request_00000001","expectedRevision":0,"good":"gold","marketVersion":1}]:
		s=_make([LOST])
		s.strategy_request(invalid)
		await _wait_done(s)
		assert(s.wires.size()==1 and s.receipts.is_empty() and s.errors==["NETWORK_ERROR"])
		s.free()
	# Snapshot recovery is safe because it never mutates server state.
	var snapshot:Dictionary={"ok":true,"data":{"result":{"schemaVersion":2,"ownRevision":1,"receipt":null}}}
	s=_make([LOST,snapshot])
	s.strategy_request({"action":"snapshot"})
	await _wait_done(s)
	assert(s.wires.size()==2 and s.wires[0]==s.wires[1] and s.receipts==[snapshot.data.result] and s.errors.is_empty())
	s.free()
	# A bogus success payload or mismatched receipt must not reach the UI;
	# retain its original pending ID through the existing NETWORK_ERROR path.
	for bad in [{"ok":true,"data":[]},{"ok":true,"data":{"result":{}}},_success(body,false,2),_success(_body("farm")),{"ok":true,"data":{"result":{"schemaVersion":2,"ownRevision":1,"receipt":null}}}]:
		s=_make([bad])
		s.strategy_request(body)
		await _wait_done(s)
		assert(s.wires.size()==1 and s.receipts.is_empty() and s.errors.size()==1)
		assert(s.errors[0] in ["NETWORK_ERROR","STRATEGY_SERVER_UPDATE_REQUIRED"])
		s.free()
	# While silently recovering there is still exactly one in-flight
	# authoritative operation. A second tap cannot start another request.
	s=_make([LOST,replay])
	s.strategy_request(body)
	s.strategy_request(_body("farm"))
	await _wait_done(s)
	assert(s.wires.size()==2 and s.wires[0]==s.wires[1] and s.receipts.size()==1 and s.errors==["ACTION_BUSY"])
	s.free()
	# Sign-out before the retry countdown, or while the first HTTP
	# response is pending, cannot send or accept a stale operation.
	s=_make([LOST])
	s.strategy_request(body)
	s.sign_out()
	await create_timer(.5,true,false,true).timeout
	assert(s.wires.size()==1 and s.receipts.is_empty() and not s.verified and not s.is_busy())
	s.free()
	s=_make([LOST])
	s.hold=true
	s.strategy_request(body)
	s.sign_out()
	s.release_http.emit()
	await create_timer(.5,true,false,true).timeout
	assert(s.wires.size()==1 and s.receipts.is_empty() and not s.verified and not s.is_busy())
	s.free()
	# Long first attempt does not automatically double the waiting time.
	s=_make([LOST])
	s.delay_first=4.2
	s.strategy_request(body)
	await _wait_done(s)
	assert(s.wires.size()==1 and s.errors==["NETWORK_ERROR"] and s.receipts.is_empty())
	s.free()
	# The allow-list matches the real strategy domain and ignores arbitrary
	# requests or stale/malformed revisions, including NaN or Infinity.
	for name in S.STRATEGY_NO_SITE:
		assert(S._strategy_retryable_body(_body(name)))
	for name in S.STRATEGY_WITH_SITE:
		var site_body:=_body(name)
		site_body.site="farm"
		assert(S._strategy_retryable_body(site_body))
	var market_body:=_body("market_buy")
	market_body.merge({"good":"wheat","marketVersion":1})
	assert(S._strategy_retryable_body(market_body))
	var daily_body:=_body("claim_daily_task")
	daily_body.merge({"task":"grain","dailyVersion":1,"dailyDay":20000})
	assert(S._strategy_retryable_body(daily_body))
	var resident_body:=_body("deliver_resident_request")
	resident_body.merge({"contractId":"resident-v1-1-20000-0","residentIndex":0,"contractDay":20000,"contractVersion":1})
	assert(S._strategy_retryable_body(resident_body))
	for revision in [-1,INF,NAN,9007199254740992,0.5,"0",true]:
		var invalid_body:=_body()
		invalid_body.expectedRevision=revision
		assert(not S._strategy_retryable_body(invalid_body))
	print("PASS bounded silent exact strategy wire retry; healthy request once; lost acknowledgement replay emits once; no repeated/unknown action; denied/malformed response guarded; read-only snapshot; concurrent tap; sign-out cancellation; long timeout stays manual")
	quit()
