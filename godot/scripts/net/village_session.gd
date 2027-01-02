extends Node
class_name VillageSession

signal status_changed(message: String)
signal account_ready(email: String, verified: bool)
signal membership_ready(membership: Dictionary)
signal joined(membership: Dictionary, position: Vector3)
signal snapshot_received(players: Array, doors: Array, ack: int)
signal interaction_result(code: String, ok: bool)
signal failure(code: String)
signal signed_out
signal outfit_result(ok: bool, code: String)
signal strategy_ready(snapshot: Dictionary)

const SecureSession = preload("res://scripts/net/secure_session.gd")
const SCENE_REVISION = "lotv-village-001-8ff575a7c86f"
const PACKAGE = "com.zeekoltd.breakthethrones"
# Public Web OAuth client from the existing Firebase registration; no client secret.
const GOOGLE_WEB_CLIENT = "695103021887-jm9ktnul68kseko9lc6q3g4gtjucfp7g.apps.googleusercontent.com"
const CERT_SHA1 = "0F8FBCCA5EF37EAFA6729E2AFA9B88A6015CB364"
const ADMISSION = "https://europe-west1-break-the-thrones.cloudfunctions.net/lotvEnterVillage"
const ROOM = "wss://lotv-room-v1-695103021887.europe-west1.run.app/v1/room"
const INVALID_SESSION = ["USER_DISABLED","USER_NOT_FOUND","ACCOUNT_INVALID","INVALID_REFRESH_TOKEN","TOKEN_EXPIRED","INVALID_GRANT","INVALID_ID_TOKEN","LOGIN_REQUIRED"]
var membership: Dictionary = {}
var verified: bool = false
var is_joined: bool = false
var email: String = ""
var _config: Dictionary = {}
var _uid: String = ""
var _id_token: String = ""
var _refresh_token: String = ""
var _expires_at: int = 0
var _busy: bool = false
var _persisted: bool = false
var _connect_busy: bool = false
var _epoch: int = 0
var _socket: WebSocketPeer
var _retiring_socket: WebSocketPeer
var _want_room: bool = false
var _auth_sent: bool = false
var _connection_deadline: int = 0
var _retry_at: int = 0
var _retry_delay: int = 1000
var _next_input_at: int = 0
var _direction: Vector2 = Vector2.ZERO
var _sprint: bool = false
var _sequence: int = 0
var _request_id: int = 0
var _last_interact_at: int = -1000
var _force_refresh: bool = false
var _auth_retry: bool = false

func _ready() -> void:
	_load_config()

func _load_config() -> bool:
	_config = {}
	if not FileAccess.file_exists("res://config/runtime.json"):
		return false
	var value: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://config/runtime.json"))
	if not value is Dictionary:
		return false
	var data: Dictionary = value
	if data.get("projectId") != "break-the-thrones" or data.get("applicationId") != PACKAGE or str(data.get("androidCertSha1","")).replace(":", "").to_upper() != CERT_SHA1 or data.get("callableUrl") != ADMISSION or data.get("roomUrl") != ROOM:
		return false
	var pattern := RegEx.new()
	pattern.compile("^AIza[A-Za-z0-9_-]+$")
	if pattern.search(str(data.get("apiKey",""))) == null:
		return false
	_config = data
	return true

func _begin() -> bool:
	if _busy:
		return false
	if _config.is_empty() and not _load_config():
		failure.emit("CONFIG_REQUIRED")
		return false
	_busy = true
	return true

func _headers(content: String, auth: bool = false) -> PackedStringArray:
	var headers := PackedStringArray(["Content-Type: " + content])
	if auth:
		headers.append("Authorization: Bearer " + _id_token)
	else:
		headers.append("X-Android-Package: " + PACKAGE)
		headers.append("X-Android-Cert: " + CERT_SHA1)
	return headers

func _post(url: String, body: String, headers: PackedStringArray) -> Dictionary:
	var http := HTTPRequest.new()
	add_child(http)
	http.timeout = 20.0
	http.max_redirects = 0
	http.body_size_limit = 131072
	if http.request(url, headers, HTTPClient.METHOD_POST, body) != OK:
		http.queue_free()
		return {"ok":false,"error":"NETWORK_ERROR"}
	var result: Array = await http.request_completed
	http.queue_free()
	if result[0] != HTTPRequest.RESULT_SUCCESS:
		return {"ok":false,"error":"NETWORK_ERROR"}
	var json: Variant = JSON.parse_string(result[3].get_string_from_utf8())
	if not json is Dictionary:
		return {"ok":false,"error":"BAD_SERVER_RESPONSE","http_status":int(result[1])}
	var data: Dictionary = json
	if int(result[1]) < 200 or int(result[1]) >= 300 or data.has("error"):
		var raw: Variant = data.get("error", {})
		var error: String = "SERVER_ERROR"
		var auth_denial: String = ""
		if raw is Dictionary:
			var reason:=str(raw.get("message",""))
			# These are the existing callable's exact getUser/revocation
			# failures, not arbitrary upstream 401/403 errors. Retain only
			# a fixed category so no server text or credentials are exposed.
			if url==ADMISSION and int(result[1]) in [401,403]:
				if reason in ["Account session revoked","Account removed","Verified account required"]:
					auth_denial="invalid_account"
				elif reason=="Verified active account required":
					auth_denial="active_required"
			error = str(raw.get("message",raw.get("status","SERVER_ERROR"))).split(" : ")[0].strip_edges()
		var valid := RegEx.new()
		valid.compile("^[A-Z][A-Z0-9_]{1,80}$")
		if valid.search(error) == null:
			error = "SERVER_ERROR"
		return {"ok":false,"error":error,"http_status":int(result[1]),"auth_denial":auth_denial}
	return {"ok":true,"data":data}

func _firebase(method: String, data: Dictionary) -> Dictionary:
	return await _post("https://identitytoolkit.googleapis.com/v1/accounts:" + method + "?key=" + str(_config["apiKey"]).uri_encode(), JSON.stringify(data), _headers("application/json"))

func _tokens(data: Dictionary, refreshed: bool = false) -> bool:
	# Reject malformed Firebase envelopes before touching either token or
	# the encrypted session. Do not silently coerce objects to credentials.
	var id_value:Variant=data.get("id_token" if refreshed else "idToken")
	var rt_value:Variant=data.get("refresh_token" if refreshed else "refreshToken")
	var uid_value:Variant=data.get("user_id" if refreshed else "localId")
	var lifetime_value:Variant=data.get("expires_in" if refreshed else "expiresIn")
	if not id_value is String or not rt_value is String or not uid_value is String:
		return false
	if lifetime_value is String:
		if not lifetime_value.is_valid_int():return false
	elif not lifetime_value is int and not lifetime_value is float:
		return false
	elif lifetime_value is float and (not is_finite(lifetime_value) or floorf(lifetime_value)!=lifetime_value):
		return false
	var id:String=id_value
	var rt:String=rt_value
	var uid:String=uid_value
	var lifetime:=int(lifetime_value)
	if id.is_empty() or rt.is_empty() or uid.is_empty() or lifetime<=0 or lifetime>86400 or (refreshed and not _uid.is_empty() and uid!=_uid):
		return false
	var changed: bool = rt != _refresh_token
	_id_token = id
	_refresh_token = rt
	_uid = uid
	_expires_at = int(Time.get_unix_time_from_system()) + lifetime
	if OS.get_name()=="Android" and (changed or not _persisted):
		_persisted=SecureSession.store_token(rt)
		if not _persisted:
			status_changed.emit("SESSION_NOT_PERSISTED")
	return true

func _token(force: bool = false) -> bool:
	if not force and not _id_token.is_empty() and _expires_at > int(Time.get_unix_time_from_system()) + 180:
		return true
	if _refresh_token.is_empty():
		return false
	var original_epoch: int = _epoch
	var response: Dictionary = await _post("https://securetoken.googleapis.com/v1/token?key=" + str(_config["apiKey"]).uri_encode(), "grant_type=refresh_token&refresh_token=" + _refresh_token.uri_encode(), _headers("application/x-www-form-urlencoded"))
	if original_epoch != _epoch:
		return false
	if not response.get("ok",false):
		if response.get("error") in INVALID_SESSION:
			sign_out()
		failure.emit(str(response.get("error","SESSION_EXPIRED")))
		return false
	var payload:Variant=response.get("data")
	if not payload is Dictionary or not _tokens(payload,true):
		# A successful HTTP code is not enough. Keep the prior refresh token
		# but leave the world gated and report retry instead of hanging.
		failure.emit("BAD_REFRESH_RESPONSE")
		return false
	return true

func _lookup() -> bool:
	var original_epoch: int = _epoch
	var response: Dictionary = await _firebase("lookup",{"idToken":_id_token})
	if original_epoch != _epoch:
		return false
	if not response.get("ok",false):
		if response.get("error") in INVALID_SESSION:
			sign_out()
		failure.emit(str(response.get("error","SERVER_ERROR")))
		return false
	var payload:Variant=response.get("data")
	var users:Variant=payload.get("users",[]) if payload is Dictionary else []
	if not users is Array or users.size() != 1 or not users[0] is Dictionary or str(users[0].get("localId","")) != _uid:
		failure.emit("BAD_ACCOUNT_RESPONSE")
		return false
	if users[0].get("disabled",false)==true:
		sign_out()
		failure.emit("USER_DISABLED")
		return false
	email = str(users[0].get("email",""))
	verified = users[0].get("emailVerified",false) == true
	return true

func sign_in(account_email: String, password: String, create: bool = false, strategy_first: bool = false) -> void:
	if _want_room or is_joined:
		failure.emit("SIGN_OUT_REQUIRED")
		return
	if not _begin():
		return
	var original_epoch: int = _epoch
	status_changed.emit("AUTHENTICATING")
	var response: Dictionary = await _firebase("signUp" if create else "signInWithPassword",{"email":account_email.strip_edges(),"password":password,"returnSecureToken":true})
	if _epoch != original_epoch:
		return
	if not response.get("ok",false) or not _tokens(response.get("data",{})):
		_busy = false
		failure.emit(str(response.get("error","BAD_ACCOUNT_RESPONSE")))
		return
	# Existing accounts in the production strategy boot need only the
	# authoritative callable; new registrations retain email verification.
	if strategy_first and not create:
		await _admit_strategy_after_auth(original_epoch)
		return
	var looked_up: bool = await _lookup()
	if _epoch != original_epoch:
		return
	if looked_up and create and not verified:
		var result: Dictionary = await _firebase("sendOobCode",{"requestType":"VERIFY_EMAIL","idToken":_id_token})
		if original_epoch != _epoch:
			return
		if not result.get("ok",false):
			failure.emit(str(result.get("error","VERIFICATION_ERROR")))
		else:
			status_changed.emit("VERIFICATION_SENT")
	_busy = false
	if looked_up:
		account_ready.emit(email,verified)

# Native Android Credential Manager obtains a Google ID token from an
# explicit account picker, then only the existing Firebase project exchanges
# and verifies it. No Browser scraping, local identity, or extra cloud service.
func sign_in_google(strategy_first: bool = false) -> void:
	if _want_room or is_joined:
		failure.emit("SIGN_OUT_REQUIRED")
		return
	if not _begin():
		return
	var original_epoch:=_epoch
	var begin_status:=SecureSession.begin_google(GOOGLE_WEB_CLIENT)
	if begin_status!="OK":
		# Cancel any native request whose acknowledgement failed to return.
		# A retry must not inherit a pending picker from this attempt.
		SecureSession.cancel_google()
		_busy=false
		failure.emit(begin_status)
		return
	status_changed.emit("GOOGLE_SELECT_ACCOUNT")
	var deadline:=Time.get_ticks_msec()+180000
	var outcome:Dictionary={}
	while original_epoch==_epoch and Time.get_ticks_msec()<deadline:
		outcome=SecureSession.google_result()
		if not outcome.is_empty():
			break
		await get_tree().create_timer(.18,true,false,true).timeout
	if original_epoch!=_epoch:
		return
	if outcome.get("status")!="OK":
		SecureSession.cancel_google()
		_busy=false
		failure.emit(str(outcome.get("status","GOOGLE_TIMEOUT")))
		return
	var google_token:=str(outcome.get("idToken",""))
	outcome.clear()
	if google_token.is_empty():
		_busy=false
		failure.emit("GOOGLE_BAD_CREDENTIAL")
		return
	status_changed.emit("AUTHENTICATING")
	var request:Dictionary={"postBody":"id_token="+google_token.uri_encode()+"&providerId=google.com","requestUri":"http://localhost","returnSecureToken":true,"returnIdpCredential":false}
	google_token=""
	var response:Dictionary=await _firebase("signInWithIdp",request)
	request.clear()
	if original_epoch!=_epoch:
		return
	var payload:Dictionary=response.get("data",{})
	if payload.get("needConfirmation",false)==true:
		_busy=false
		failure.emit("GOOGLE_ACCOUNT_CONFLICT")
		return
	if not response.get("ok",false):
		_busy=false
		failure.emit(str(response.get("error","GOOGLE_FIREBASE_FAILED")))
		return
	if not _tokens(payload):
		_busy=false
		failure.emit("GOOGLE_FIREBASE_BAD_RESPONSE")
		return
	if strategy_first:
		await _admit_strategy_after_auth(original_epoch)
		return
	var looked_up:bool=await _lookup()
	if original_epoch!=_epoch:
		return
	_busy=false
	if looked_up:
		account_ready.emit(email,verified)

func has_session() -> bool:
	return not _refresh_token.is_empty()

func is_busy() -> bool:
	return _busy

func restore(strategy_first: bool = false) -> void:
	if not _begin():
		return
	# This is a new authorization attempt, so never retain an earlier
	# in-memory verified flag after failing to refresh the saved session.
	verified=false
	status_changed.emit("RESTORING_SESSION")
	if _refresh_token.is_empty():
		var stored:=SecureSession.read_session()
		if stored.get("status")=="unavailable":
			_busy=false
			failure.emit("SESSION_STORAGE_UNAVAILABLE")
			return
		_refresh_token=str(stored.get("token","")) if stored.get("status")=="ok" else ""
		_persisted=not _refresh_token.is_empty()
	if _refresh_token.is_empty():
		_busy = false
		status_changed.emit("LOGIN_REQUIRED")
		return
	# A stored token means the user is actually restoring, rather than
	# sitting at the sign-in form. Only then may boot warm local game art.
	if strategy_first:
		status_changed.emit("PREPARING_LOCAL_WORLD")
	var original_epoch: int = _epoch
	var ok: bool = false
	if await _token(true):
		if strategy_first:
			await _admit_strategy_after_auth(original_epoch)
			return
		ok = await _lookup()
	if original_epoch == _epoch:
		_busy = false
		if ok:
			account_ready.emit(email,verified)

# Existing Firebase callable independently checks the authenticated token,
# current account existence, disabled/emailVerified flags and revocation
# (verifiedAccountUid). A fresh receipt therefore replaces the redundant
# accounts:lookup on successful strategy sign-in, NOT server verification.
# No local claim, cached email, or receipt is used to grant access. A denied
# call falls back to the normal account lookup only to route verification UI.
# Old and updated servers share the fieldless read/entry request.
# Only an authenticated needsName response can authorize an automatic
# allocation attempt. Older servers reject the new field before mutating;
# use their verified creation contract once, with a non-personal default.
const LEGACY_AUTO_NAME:="فارس الوادي"
func _entry_same_identity(epoch:int,uid:String)->bool:
	return epoch==_epoch and not uid.is_empty() and uid==_uid and _busy

func _needs_entry_name(response:Dictionary)->bool:
	var result:Variant=_strategy_result(response)
	return response.get("ok",false)==true and result is Dictionary and _strategy_integer(result.get("schemaVersion"),2,2) and result.get("needsName") is bool and result.needsName and not result.has("plots")

func _compatible_strategy_enter(epoch:int,uid:String)->Dictionary:
	var response:Dictionary=await _post_strategy({"action":"enter"})
	if not _entry_same_identity(epoch,uid) or not _needs_entry_name(response):return response
	response=await _post_strategy({"action":"enter","autoName":true})
	if not _entry_same_identity(epoch,uid):return response
	# Strict explicit invalid-argument rejection only: no fallback after
	# unknown transport outcomes, authentication errors or other failures.
	if not response.get("ok",false) and response.get("http_status")==400 and response.get("auth_denial","")=="" and response.get("error")=="ACTION_FIELDS_INVALID":
		response=await _post_strategy({"action":"enter","name":LEGACY_AUTO_NAME})
	return response

func _admit_strategy_after_auth(original_epoch: int) -> void:
	verified=false
	status_changed.emit("ALLOCATING_STRATEGY")
	var original_uid:=_uid
	var response: Dictionary = await _compatible_strategy_enter(original_epoch,original_uid)
	if not _entry_same_identity(original_epoch,original_uid):
		return
	var receipt: Variant=response.get("data",{}).get("result",{})
	if response.get("ok",false) and receipt is Dictionary and int(receipt.get("schemaVersion",0))==2 and (receipt.get("needsName",false)==true or (receipt.get("plots") is Array and receipt.plots.size()==100)):
		# The authenticated server has now approved the current account.
		# Email is a presentation hint only; it never authorizes anything.
		email=_id_token_email_hint()
		verified=true
		_busy=false
		strategy_ready.emit(receipt)
		return
	if not response.get("ok",false) and response.get("auth_denial")=="invalid_account":
		# The existing backend positively identified revocation/removal or
		# invalid identity. Clear the encrypted token just as refresh does.
		sign_out()
		failure.emit("STRATEGY_AUTH_DENIED")
		return
	if not response.get("ok",false) and (int(response.get("http_status",0)) in [401,403] or response.get("error") in ["PERMISSION_DENIED","UNAUTHENTICATED","VERIFIED_EMAIL_REQUIRED"]):
		var looked_up:bool=await _lookup()
		if original_epoch!=_epoch:
			return
		_busy=false
		if not looked_up:
			return
		if not verified:
			account_ready.emit(email,false)
			return
		# Lookup alone must not overrule a callable denial. An explicit
		# inactive-account response with verified email means the current
		# account is disabled/inactive; clear its saved session as well.
		# For an ambiguous upstream denial retain the stored credential.
		if response.get("auth_denial")=="active_required":
			sign_out()
		else:
			verified=false
		failure.emit("STRATEGY_AUTH_DENIED")
		return
	_busy=false
	failure.emit(str(response.get("error","STRATEGY_SERVER_UPDATE_REQUIRED" if receipt is Dictionary and int(receipt.get("schemaVersion",0))!=2 else "BAD_ADMISSION_RESPONSE")))

func _id_token_email_hint() -> String:
	# Fresh Firebase JWT may include the email. This is not a signature
	# verifier and is never consulted for login, ownership, or permission.
	var parts:=_id_token.split(".")
	if parts.size()!=3:
		return ""
	var payload:=parts[1].replace("-","+").replace("_","/")
	while payload.length()%4!=0:
		payload+="="
	var value:Variant=JSON.parse_string(Marshalls.base64_to_utf8(payload))
	if value is Dictionary and str(value.get("sub",""))==_uid:
		return str(value.get("email",""))
	return ""

func verify_email() -> void:
	if not _begin():
		return
	var original_epoch: int = _epoch
	var ok: bool = false
	if await _token(true):
		ok = await _lookup()
	if original_epoch == _epoch:
		_busy = false
		if ok:
			account_ready.emit(email,verified)

func resend_verification() -> void:
	if not _begin():
		return
	var original_epoch: int = _epoch
	if await _token():
		var result: Dictionary = await _firebase("sendOobCode",{"requestType":"VERIFY_EMAIL","idToken":_id_token})
		if _epoch != original_epoch:
			return
		if result.get("ok",false):
			status_changed.emit("VERIFICATION_SENT")
		else:
			failure.emit(str(result.get("error","VERIFICATION_ERROR")))
	if _epoch == original_epoch:
		_busy = false

func reset_password(account_email: String) -> void:
	if not _begin():
		return
	var original_epoch: int = _epoch
	var result: Dictionary = await _firebase("sendOobCode",{"requestType":"PASSWORD_RESET","email":account_email.strip_edges()})
	if _epoch != original_epoch:
		return
	_busy = false
	if result.get("ok",false):
		status_changed.emit("PASSWORD_RESET_SENT")
	else:
		failure.emit(str(result.get("error","PASSWORD_RESET_ERROR")))

# Strategy uses the same verified Firebase login and existing callable, without
# opening the old four-person movement socket or a new cloud service.
func _post_strategy(action: Dictionary) -> Dictionary:
	return await _post(ADMISSION,JSON.stringify({"data":{"strategy":action}}),_headers("application/json",true))

# Story is a distinct authenticated route. It does not emit strategy_ready
# or replace the authoritative economy snapshot, so no resource/UI mutation
# can be inferred from a story receipt. Same session busy/epoch guards apply.
func story_request(action: Dictionary) -> Dictionary:
	if not verified:return {"ok":false,"error":"LOGIN_REQUIRED"}
	if not _begin():return {"ok":false,"error":"ACTION_BUSY"}
	var epoch:=_epoch
	if not await _token():
		if epoch==_epoch:_busy=false
		return {"ok":false,"error":"LOGIN_REQUIRED"}
	var response:Dictionary=await _post(ADMISSION,JSON.stringify({"data":{"story":action}}),_headers("application/json",true))
	if epoch!=_epoch:return {"ok":false,"error":"SESSION_CHANGED"}
	_busy=false
	var payload:Variant=response.get("data",{})
	var result:Variant=payload.get("result") if payload is Dictionary else null
	if not response.get("ok",false) or not result is Dictionary:
		return {"ok":false,"error":str(response.get("error","STORY_UNAVAILABLE"))}
	return {"ok":true,"story":result}

func hero_request(action: Dictionary) -> Dictionary:
	if not verified:return {"ok":false,"error":"LOGIN_REQUIRED"}
	if not _begin():return {"ok":false,"error":"ACTION_BUSY"}
	var epoch:=_epoch
	if not await _token():
		if epoch==_epoch:_busy=false
		return {"ok":false,"error":"LOGIN_REQUIRED"}
	var response:Dictionary=await _post(ADMISSION,JSON.stringify({"data":{"heroes":action}}),_headers("application/json",true))
	if epoch!=_epoch:return {"ok":false,"error":"SESSION_CHANGED"}
	_busy=false
	var payload:Variant=response.get("data",{})
	var result:Variant=payload.get("result") if payload is Dictionary else null
	if not response.get("ok",false) or not result is Dictionary:
		return {"ok":false,"error":str(response.get("error","HERO_UNAVAILABLE"))}
	return {"ok":true,"hero":result}

# Only an explicitly requested current-session operation can be retransmitted.
# The exact strategy.mjs server contract checks requestId, action fields,
# expectedRevision, and returns the original receipt for an exact last replay.
# Never persist a mutation, automatically create an account, repeat a story/
# hero/purchase request, fabricate a receipt, or retry an old session.
const STRATEGY_RETRY_DELAY := .35
const STRATEGY_FAST_FAILURE_MS := 4000
const STRATEGY_NO_SITE := ["build","upgrade","farm","expand","hire_worker","claim_starter_pack"]
const STRATEGY_WITH_SITE := ["assign_worker","unassign_worker","start_production","stop_production","collect_production"]
const STRATEGY_SITES := ["farm","marble","mine","wood","stone"]
const STRATEGY_GOODS := ["wheat","wood","stone","marble"]
const STRATEGY_SAFE_INT := 9007199254740991

static func _strategy_integer(value:Variant,lo:int,hi:int)->bool:
	return (value is int or value is float) and is_finite(float(value)) and float(value)==floorf(float(value)) and float(value)>=float(lo) and float(value)<=float(hi)

static func _strategy_id_matches(value:Variant,pattern:String)->bool:
	if not value is String:return false
	var regex:=RegEx.new()
	return regex.compile(pattern)==OK and regex.search(value)!=null

static func _strategy_retryable_body(body:Dictionary)->bool:
	var action:Variant=body.get("action")
	if not action is String:return false
	if action=="snapshot":return body.size()==1
	if not _strategy_id_matches(body.get("requestId"),"^[A-Za-z0-9_-]{12,80}$") or not _strategy_integer(body.get("expectedRevision"),0,STRATEGY_SAFE_INT-1):return false
	var allowed:Array=["action","requestId","expectedRevision"]
	if action in STRATEGY_NO_SITE:pass
	elif action=="profile":
		allowed.append_array(["name","avatarId"])
		if not body.get("name") is String or body.name.length()<2 or body.name.length()>28 or body.get("avatarId") not in ["default","road-companion","royal-warrior","wolf-knight","sun-knight"]:return false
	elif action in STRATEGY_WITH_SITE:
		allowed.append("site")
		if body.get("site") not in STRATEGY_SITES:return false
	elif action in ["market_buy","market_sell"]:
		allowed.append_array(["good","marketVersion"])
		if body.get("good") not in STRATEGY_GOODS or not _strategy_integer(body.get("marketVersion"),1,1000):return false
	elif action=="claim_daily_task":
		allowed.append_array(["task","dailyVersion","dailyDay"])
		if body.get("task") not in ["grain","materials","surplus"] or not _strategy_integer(body.get("dailyVersion"),1,1000) or not _strategy_integer(body.get("dailyDay"),0,STRATEGY_SAFE_INT):return false
	elif action=="deliver_resident_request":
		allowed.append_array(["contractId","residentIndex","contractDay","contractVersion"])
		if not _strategy_id_matches(body.get("contractId"),"^resident-v1-[0-9]{1,6}-[0-9]{1,9}-[0-9]{1,2}$") or not _strategy_integer(body.get("residentIndex"),0,19) or not _strategy_integer(body.get("contractDay"),0,104249990) or not _strategy_integer(body.get("contractVersion"),1,1000):return false
	else:return false
	if body.size()!=allowed.size():return false
	for key in allowed:
		if not body.has(key):return false
	return true

static func _strategy_retryable_response(response:Dictionary)->bool:
	if response.get("ok",false):return false
	if response.get("auth_denial","")!="":return false
	if response.get("error")=="NETWORK_ERROR":return not response.has("http_status")
	# A truncated/non-JSON success envelope is a transport ambiguity. An
	# actual HTTP rejection, including a non-JSON 401/403/429, is not.
	return response.get("error")=="BAD_SERVER_RESPONSE" and _strategy_integer(response.get("http_status"),200,299)

func _strategy_same_session(epoch:int,uid:String)->bool:
	return _epoch==epoch and _uid==uid and verified and _busy

static func _strategy_result(response:Dictionary)->Variant:
	var data:Variant=response.get("data")
	return data.get("result") if data is Dictionary else null

static func _strategy_matches_mutation(body:Dictionary,result:Dictionary)->bool:
	if body.get("action")=="snapshot":return result.get("receipt")==null
	var r:Variant=result.get("receipt")
	if not r is Dictionary or r.get("requestId")!=body.get("requestId") or r.get("action")!=body.get("action") or not r.get("replayed") is bool or r.get("site","")!=body.get("site",""):return false
	var revision:=int(body.expectedRevision)+1
	if not _strategy_integer(result.get("ownRevision"),revision,revision):return false
	if body.get("action")=="profile":
		var plots:Variant=result.get("plots")
		if not plots is Array or not _strategy_integer(result.get("ownSeat"),0,plots.size()-1):return false
		var own:Variant=plots[int(result.ownSeat)]
		var profile:Variant=result.get("profile")
		# The server canonicalizes names using NFKC and normalizes spaces.
		# Request ID + action + revision bind the mutation; the canonical
		# name must agree in the private profile and owned public slot.
		if not own is Dictionary or not profile is Dictionary:return false
		if not profile.get("name") is String or profile.name.length()<2 or profile.name.length()>28:return false
		if own.get("name")!=profile.name or own.get("avatarId","default")!=profile.get("avatarId") or profile.avatarId!=body.avatarId:return false
	# Site-specific and quote-specific details remain independently validated
	# by the existing production/market/daily/resident receipt contracts.
	return true

func strategy_request(action: Dictionary) -> void:
	if not verified:
		failure.emit("VERIFIED_EMAIL_REQUIRED")
		return
	if not _begin():
		failure.emit("ACTION_BUSY")
		return
	var original_epoch := _epoch
	var original_uid:=_uid
	# Caller may reuse/change its UI dictionary during an awaited request.
	# Own one immutable-in-practice copy throughout this operation.
	var body:=action.duplicate(true)
	if not await _token():
		if _epoch == original_epoch:
			_busy=false
			if _refresh_token.is_empty():
				failure.emit("LOGIN_REQUIRED")
		return
	# A legacy in-memory verified session may only learn its UID after a
	# successful refresh. Bind the retransmission to that verified UID,
	# without ever accepting a changed previously-known identity.
	if original_uid.is_empty() and original_epoch==_epoch:original_uid=_uid
	if not _strategy_same_session(original_epoch,original_uid):
		if _epoch==original_epoch:_busy=false
		return
	var can_retry:=not original_uid.is_empty() and _strategy_retryable_body(body)
	var started:=Time.get_ticks_msec()
	var response: Dictionary
	if body=={"action":"enter"}:
		response=await _compatible_strategy_enter(original_epoch,original_uid)
	else:
		response=await _post_strategy(body)
	if not _strategy_same_session(original_epoch,original_uid):
		if _epoch==original_epoch:_busy=false
		return
	# Only one brief recovery attempt. Do not double the existing 20s
	# HTTP timeout; a slow/ambiguous request stays pending for manual retry.
	if can_retry and Time.get_ticks_msec()-started<=STRATEGY_FAST_FAILURE_MS and _strategy_retryable_response(response):
		await get_tree().create_timer(STRATEGY_RETRY_DELAY,true,false,true).timeout
		if not _strategy_same_session(original_epoch,original_uid):
			if _epoch==original_epoch:_busy=false
			return
		# This call originally carried a fresh Firebase token. Never start
		# another auth flow solely to retransmit a mutation.
		if Time.get_ticks_msec()-started<=STRATEGY_FAST_FAILURE_MS+1000 and not _id_token.is_empty() and _expires_at>int(Time.get_unix_time_from_system())+180:
			response=await _post_strategy(body)
	if not _strategy_same_session(original_epoch,original_uid):
		if _epoch==original_epoch:_busy=false
		return
	_busy=false
	if not response.get("ok",false):
		# The host already preserves the exact request ID on NETWORK_ERROR.
		# Treat a broken success transport as ambiguous, not a rejection.
		failure.emit("NETWORK_ERROR" if can_retry and _strategy_retryable_response(response) else str(response.get("error","BAD_ADMISSION_RESPONSE")))
		return
	var result:Variant=_strategy_result(response)
	if not result is Dictionary:
		failure.emit("NETWORK_ERROR" if can_retry else "BAD_ADMISSION_RESPONSE")
		return
	if not _strategy_integer(result.get("schemaVersion"),2,2):
		failure.emit("STRATEGY_SERVER_UPDATE_REQUIRED")
		return
	if can_retry and not _strategy_matches_mutation(body,result):
		# Never pass an unrelated/stale receipt to the economy UI, and keep
		# the same pending ID for a manual reconciliation.
		failure.emit("NETWORK_ERROR")
		return
	strategy_ready.emit(result)

func enter_village(creation: Dictionary = {}) -> void:
	if not verified:
		failure.emit("VERIFIED_EMAIL_REQUIRED")
		return
	if not _begin():
		return
	var original_epoch: int = _epoch
	if not await _token():
		if _epoch == original_epoch:
			_busy = false
		return
	var response: Dictionary = await _post(ADMISSION,JSON.stringify({"data":{} if creation.is_empty() else {"creation":creation}}),_headers("application/json",true))
	if _epoch != original_epoch:
		return
	_busy = false
	var result: Variant = response.get("data",{}).get("result",{})
	if not response.get("ok",false) or not result is Dictionary:
		failure.emit(str(response.get("error","BAD_ADMISSION_RESPONSE")))
		return
	if result.get("needsCreation",false) == true:
		membership_ready.emit(result)
		return
	if not _valid_membership(result):
		failure.emit("BAD_ADMISSION_RESPONSE")
		return
	membership = result
	membership_ready.emit(membership)
	_want_room = true
	_auth_retry = false
	_retry_at = 0
	_retry_delay = 1000

# Only Apply contacts the server. Require explicit complete-outfit receipt.
func change_outfit(outfit: String) -> void:
	if outfit not in ["outfit01","outfit02","outfit03"] or not verified or not is_joined or not _begin():
		outfit_result.emit(false,"OUTFIT_UNAVAILABLE")
		return
	var original_epoch: int = _epoch
	var prior := membership.duplicate(true)
	if not await _token():
		if original_epoch == _epoch:
			_busy = false
			outfit_result.emit(false,"OUTFIT_UNAVAILABLE")
		return
	var response: Dictionary = await _post(ADMISSION,JSON.stringify({"data":{"outfit":outfit}}),_headers("application/json",true))
	if original_epoch != _epoch:
		return
	_busy = false
	var result: Variant = response.get("data",{}).get("result",{})
	if not response.get("ok",false):
		outfit_result.emit(false,str(response.get("error","OUTFIT_UNAVAILABLE")))
		return
	if not result is Dictionary or not _valid_outfit_membership(result,prior,outfit):
		# The old callable ignores the request. Never report a successful
		# change without the new explicit confirmation.
		outfit_result.emit(false,"OUTFIT_NOT_CONFIRMED")
		return
	membership = result
	outfit_result.emit(true,"OUTFIT_SAVED")
	# Reauthenticate replacement socket, letting existing Cloud Run read the
	# newly saved membership. Keep the old socket alive until replaced; the
	# room can preserve the authoritative position and open doors.
	if _retiring_socket != null:
		_retiring_socket.close()
	_retiring_socket = _socket
	_socket = null
	is_joined = false
	_auth_sent = false
	_direction = Vector2.ZERO
	_sprint = false
	_retry_at = 0
	_retry_delay = 1000
	_want_room = true
	status_changed.emit("CONNECTING")

func _valid_outfit_membership(data: Dictionary, prior: Dictionary, outfit: String) -> bool:
	if outfit not in ["outfit01","outfit02","outfit03"] or data.get("outfit") != outfit or not _valid_membership(data):
		return false
	for field in ["regionId","villageId","ownFamilyId","ownSeat","playerName","familyName","face","crest","language"]:
		if data.get(field) != prior.get(field):
			return false
	var suffix := outfit.right(2)
	if data.get("hair") != "hair"+suffix or data.get("clothing") != "robe"+suffix:
		return false
	var slot: Variant = data["occupants"][int(data["ownSeat"])]
	return slot is Dictionary and slot.get("hair") == data["hair"] and slot.get("clothing") == data["clothing"]

func _valid_membership(data: Dictionary) -> bool:
	for name: String in ["regionId","villageId","ownFamilyId","playerName","familyName","face","hair","clothing","crest","language"]:
		if not data.get(name) is String or str(data[name]).is_empty():
			return false
	var seat: int = int(data.get("ownSeat",-1))
	var occupants: Variant = data.get("occupants",[])
	return seat in range(4) and occupants is Array and occupants.size() == 4

func send_input(direction: Vector2, sprint: bool) -> void:
	if not direction.is_finite():
		return
	_direction = direction.limit_length(1.0)
	_sprint = sprint

func interact(action: String, seat: int) -> void:
	if not is_joined or action not in ["door","merchant"] or (action == "door" and seat not in range(4)) or (action == "merchant" and seat != -1):
		return
	var now: int = Time.get_ticks_msec()
	if now - _last_interact_at < 350:
		return
	_last_interact_at = now
	_request_id += 1
	_send({"type":"interaction","action":action,"seat":seat,"requestId":_request_id})

func _start_room() -> void:
	if _connect_busy or _busy or not _want_room or membership.is_empty():
		return
	_connect_busy = true
	var original_epoch: int = _epoch
	var force: bool = _force_refresh
	_force_refresh = false
	var token_ok: bool = await _token(force)
	_connect_busy = false
	if original_epoch != _epoch or not _want_room:
		return
	if not token_ok:
		_room_lost("RECONNECTING")
		return
	_socket = WebSocketPeer.new()
	_socket.inbound_buffer_size = 65536
	_socket.outbound_buffer_size = 65536
	_auth_sent = false
	_sequence = 0
	_request_id = 0
	_connection_deadline = Time.get_ticks_msec() + 15000
	if _socket.connect_to_url(ROOM) != OK:
		_room_lost("RECONNECTING")
	else:
		status_changed.emit("CONNECTING")

func _process(_delta: float) -> void:
	# Drain only to finish closure of the transport being replaced.
	if _retiring_socket != null:
		_retiring_socket.poll()
		if _retiring_socket.get_ready_state() == WebSocketPeer.STATE_CLOSED:
			_retiring_socket = null
	if not _want_room:
		return
	var now: int = Time.get_ticks_msec()
	if _socket == null:
		if now >= _retry_at:
			_start_room()
		return
	_socket.poll()
	var state: int = _socket.get_ready_state()
	if state == WebSocketPeer.STATE_CLOSED:
		var reason: String = _socket.get_close_reason()
		match reason:
			"Session replaced":
				disconnect_room()
				failure.emit("SESSION_REPLACED")
			"Scene version mismatch":
				disconnect_room()
				failure.emit("SCENE_VERSION_MISMATCH")
			"Authentication or membership rejected", "Connection rejected":
				if _auth_retry:
					disconnect_room()
					failure.emit("ROOM_AUTH_REJECTED")
				else:
					_auth_retry = true
					_force_refresh = true
					_room_lost("RECONNECTING")
			"Session expired", "Token expired":
				_force_refresh = true
				_room_lost("RECONNECTING")
			_:
				_room_lost("RECONNECTING")
		return
	if not is_joined and now >= _connection_deadline:
		_room_lost("RECONNECTING")
		return
	if state != WebSocketPeer.STATE_OPEN:
		return
	if not _auth_sent:
		_auth_sent = true
		_send({"type":"auth","idToken":_id_token,"sceneRevision":SCENE_REVISION})
		if _socket == null:
			return
	while _socket != null and _socket.get_available_packet_count() > 0:
		var packet: PackedByteArray = _socket.get_packet()
		if packet.size() > 32768 or not _socket.was_string_packet():
			_room_lost("BAD_ROOM_PACKET")
			return
		var parsed: Variant = JSON.parse_string(packet.get_string_from_utf8())
		if not parsed is Dictionary:
			_room_lost("BAD_ROOM_PACKET")
			return
		_receive(parsed)
	if is_joined and now >= _next_input_at:
		_next_input_at = now + 50
		_sequence += 1
		_send({"type":"input","sequence":_sequence,"x":_direction.x,"z":_direction.y,"sprint":_sprint})
	# A room token is fixed at its authentication; reconnect briefly before expiry.
	if is_joined and _expires_at <= int(Time.get_unix_time_from_system()) + 90:
		_room_lost("RECONNECTING")

func _send(data: Dictionary) -> void:
	if _socket != null and _socket.send_text(JSON.stringify(data)) != OK:
		_room_lost("RECONNECTING")

func _receive(packet: Dictionary) -> void:
	match str(packet.get("type","")):
		"joined":
			var position: Variant = packet.get("position")
			if is_joined or packet.get("villageId") != membership.get("villageId") or int(packet.get("seat",-1)) != int(membership.get("ownSeat",-2)) or not position is Dictionary or not _valid_coordinates(position):
				_room_lost("BAD_ROOM_PACKET")
				return
			if _retiring_socket != null:
				_retiring_socket.close()
				_retiring_socket = null
			is_joined = true
			_auth_retry = false
			_retry_delay = 1000
			status_changed.emit("CONNECTED")
			joined.emit(membership,Vector3(float(position["x"]),0.0,float(position["z"])))
		"snapshot":
			if not is_joined or not _valid_snapshot(packet):
				_room_lost("BAD_ROOM_PACKET")
				return
			snapshot_received.emit(packet["players"],packet["doors"],int(packet["ack"]))
		"interaction-result":
			if is_joined:
				interaction_result.emit(str(packet.get("code","SERVER_ERROR")),packet.get("ok",false) == true)
		"error":
			var code: String = str(packet.get("code","ROOM_ERROR"))
			if code in INVALID_SESSION:
				sign_out()
			else:
				_room_lost(code)
			failure.emit(code)
		_:
			_room_lost("BAD_ROOM_PACKET")

func _valid_coordinates(data: Dictionary) -> bool:
	for key: String in ["x","z"]:
		var value: Variant = data.get(key)
		if not (value is float or value is int) or not is_finite(float(value)) or absf(float(value)) > 1000.0:
			return false
	return true

func _valid_snapshot(data: Dictionary) -> bool:
	if data.get("villageId") != membership.get("villageId"):
		return false
	var doors: Variant = data.get("doors")
	var players: Variant = data.get("players")
	if not doors is Array or doors.size() != 4 or not players is Array or players.is_empty() or players.size() > 4:
		return false
	for door: Variant in doors:
		if not door is bool:
			return false
	var seen: Array[int] = []
	for player: Variant in players:
		if not player is Dictionary or not _valid_coordinates(player):
			return false
		var seat: int = int(player.get("seat",-1))
		if seat not in range(4) or seat in seen or not is_finite(float(player.get("yaw",NAN))):
			return false
		seen.append(seat)
		var appearance: Variant = player.get("appearance",{})
		if not appearance is Dictionary:
			return false
	var ack: int = int(data.get("ack",-1))
	return int(membership.get("ownSeat",-1)) in seen and ack >= 0 and ack <= _sequence

func _room_lost(code: String) -> void:
	if _socket != null:
		_socket.close()
	_socket = null
	is_joined = false
	_auth_sent = false
	_direction = Vector2.ZERO
	_sprint = false
	_retry_at = Time.get_ticks_msec() + _retry_delay
	_retry_delay = mini(_retry_delay * 2,15000)
	status_changed.emit(code)

func disconnect_room() -> void:
	if _retiring_socket != null:
		_retiring_socket.close()
		_retiring_socket = null
	_want_room = false
	_force_refresh = false
	_auth_retry = false
	_room_lost("DISCONNECTED")

func sign_out() -> void:
	_epoch += 1
	_busy = false
	disconnect_room()
	_id_token = ""
	_refresh_token = ""
	_uid = ""
	_expires_at = 0
	email = ""
	verified = false
	membership = {}
	_persisted=false
	SecureSession.clear_token()
	SecureSession.clear_google_state()
	signed_out.emit()

