extends RefCounted
class_name LotvSecureSession
## Only encrypted Android Keystore bearer storage. Desktop remains memory-only.
## A transient Keystore/network failure must not erase a saved account.

static func _wrapper() -> Object:
	if OS.get_name()!="Android" or not Engine.has_singleton("JavaClassWrapper"):
		return null
	return Engine.get_singleton("JavaClassWrapper")

static func _bridge(class_name_value:String) -> Object:
	var wrapper:=_wrapper()
	if wrapper==null or not Engine.has_singleton("AndroidRuntime"):
		return null
	var bridge:Object=wrapper.wrap(class_name_value)
	return bridge if wrapper.get_exception()==null else null

static func _context() -> Object:
	if not Engine.has_singleton("AndroidRuntime"):
		return null
	var runtime:Object=Engine.get_singleton("AndroidRuntime")
	var context:Object=runtime.getApplicationContext()
	if context==null:
		context=runtime.getActivity()
	return context

static func _activity() -> Object:
	if not Engine.has_singleton("AndroidRuntime"):
		return null
	return Engine.get_singleton("AndroidRuntime").getActivity()

static func read_session() -> Dictionary:
	if OS.get_name()!="Android":
		return {"status":"missing"}
	var bridge:=_bridge("com.zeekoltd.lotv.LotvSecureSession")
	var context:=_context()
	if bridge==null or context==null:
		return {"status":"unavailable"}
	var raw:Variant=bridge.readSession(context)
	if _wrapper().get_exception()!=null or not raw is String:
		return {"status":"unavailable"}
	var decoded:Variant=JSON.parse_string(raw)
	if not decoded is Dictionary:
		return {"status":"unavailable"}
	if decoded.get("status")=="ok" and str(decoded.get("token","")).is_empty():
		return {"status":"missing"}
	return decoded

static func load_token() -> String:
	var result:=read_session()
	return str(result.get("token","")) if result.get("status")=="ok" else ""

static func store_token(token: String) -> bool:
	var bridge:=_bridge("com.zeekoltd.lotv.LotvSecureSession")
	var context:=_context()
	if bridge==null or context==null or token.is_empty():
		return false
	var result:Variant=bridge.storeToken(context,token)
	if _wrapper().get_exception()!=null or result!=true:
		return false
	# Read-back catches missing/inaccessible Keystore or wrong bridge. Never
	# report a token as saved simply because an API call was attempted.
	return load_token()==token

static func clear_token() -> void:
	var bridge:=_bridge("com.zeekoltd.lotv.LotvSecureSession")
	var context:=_context()
	if bridge!=null and context!=null:
		bridge.clearToken(context)

static func begin_google(client_id:String) -> bool:
	var bridge:=_bridge("com.zeekoltd.lotv.LotvGoogleSignIn")
	var activity:=_activity()
	if bridge==null or activity==null:
		return false
	var ok:Variant=bridge.begin(activity,client_id)
	return _wrapper().get_exception()==null and ok==true

static func google_result() -> Dictionary:
	var bridge:=_bridge("com.zeekoltd.lotv.LotvGoogleSignIn")
	if bridge==null:
		return {"status":"GOOGLE_UNAVAILABLE"}
	var raw:Variant=bridge.takeResult()
	if _wrapper().get_exception()!=null or not raw is String:
		return {"status":"GOOGLE_SIGN_IN_FAILED"}
	if raw.is_empty():
		return {}
	var data:Variant=JSON.parse_string(raw)
	return data if data is Dictionary else {"status":"GOOGLE_SIGN_IN_FAILED"}

static func cancel_google() -> void:
	var bridge:=_bridge("com.zeekoltd.lotv.LotvGoogleSignIn")
	if bridge!=null:
		bridge.cancel()

static func clear_google_state() -> void:
	var bridge:=_bridge("com.zeekoltd.lotv.LotvGoogleSignIn")
	var activity:=_activity()
	if bridge!=null and activity!=null:
		bridge.clearState(activity)
