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
	return _resolve_class(wrapper,class_name_value)

static func _resolve_class(wrapper:Object,class_name_value:String) -> Object:
	if wrapper==null:
		return null
	# Godot JavaClassWrapper.wrap() returns null on lookup failure. Cached
	# classes return before updating the global last-call exception. An
	# unrelated JNI exception therefore must not invalidate a valid class.
	return wrapper.wrap(class_name_value)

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
	var result:Variant=bridge.storeTokenStatus(context,token)
	if _wrapper().get_exception()!=null or not result is String or result!="ok":
		return false
	# Read-back catches missing/inaccessible Keystore or wrong bridge. Never
	# report a token as saved simply because an API call was attempted.
	return load_token()==token

static func clear_token() -> void:
	var bridge:=_bridge("com.zeekoltd.lotv.LotvSecureSession")
	var context:=_context()
	if bridge!=null and context!=null:
		bridge.clearToken(context)

static func begin_google(client_id:String) -> String:
	var bridge:=_bridge("com.zeekoltd.lotv.LotvGoogleSignIn")
	if bridge==null:
		return "GOOGLE_BRIDGE_UNAVAILABLE"
	var activity:=_activity()
	if activity==null:
		return "GOOGLE_ACTIVITY_UNAVAILABLE"
	return _begin_google_request(_wrapper(),bridge,activity,client_id)

static func _begin_google_request(wrapper:Object,bridge:Object,activity:Object,client_id:String) -> String:
	if wrapper==null or bridge==null:
		return "GOOGLE_BRIDGE_UNAVAILABLE"
	if activity==null:
		return "GOOGLE_ACTIVITY_UNAVAILABLE"
	# A Java boolean is JNI jboolean (uint8_t). Godot 4.8's wrapper
	# assigns it directly to Variant, producing int, not bool.
	# The native method now returns a String and distinguishes its outcomes.
	var status:Variant=bridge.beginGoogleRequest(activity,client_id)
	if wrapper.get_exception()!=null or not status is String:
		return "GOOGLE_BRIDGE_CALL_FAILED"
	if status in ["OK","GOOGLE_ACTIVITY_UNAVAILABLE","GOOGLE_CONFIG_INVALID","GOOGLE_REQUEST_NOT_STARTED","GOOGLE_BRIDGE_CALL_FAILED"]:
		return status
	return "GOOGLE_BRIDGE_RESPONSE_INVALID"

static func google_result() -> Dictionary:
	var wrapper:=_wrapper()
	return _read_google_result(wrapper,_bridge("com.zeekoltd.lotv.LotvGoogleSignIn"))

static func _read_google_result(wrapper:Object,bridge:Object) -> Dictionary:
	if bridge==null or wrapper==null:
		return {"status":"GOOGLE_BRIDGE_UNAVAILABLE"}
	# Check the exception only AFTER the corresponding Java method; a cached
	# class lookup may leave the last exception from an unrelated subsystem.
	var raw:Variant=bridge.takeResult()
	if wrapper.get_exception()!=null or not raw is String:
		return {"status":"GOOGLE_BRIDGE_CALL_FAILED"}
	if raw.is_empty():
		return {}
	var data:Variant=JSON.parse_string(raw)
	return data if data is Dictionary else {"status":"GOOGLE_BRIDGE_RESPONSE_INVALID"}

static func cancel_google() -> void:
	var bridge:=_bridge("com.zeekoltd.lotv.LotvGoogleSignIn")
	if bridge!=null:
		bridge.cancel()

static func clear_google_state() -> void:
	var bridge:=_bridge("com.zeekoltd.lotv.LotvGoogleSignIn")
	var activity:=_activity()
	if bridge!=null and activity!=null:
		bridge.clearState(activity)
