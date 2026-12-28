extends RefCounted
class_name LotvSecureSession
## Android-only encrypted token storage. Desktop sessions are memory-only.

static func _bridge() -> Object:
	if OS.get_name() != "Android" or not Engine.has_singleton("AndroidRuntime") or not Engine.has_singleton("JavaClassWrapper"):
		return null
	var wrapper: Object = Engine.get_singleton("JavaClassWrapper")
	return wrapper.wrap("com.zeekoltd.lotv.LotvSecureSession")

static func load_token() -> String:
	var bridge: Object = _bridge()
	if bridge == null:
		return ""
	var runtime: Object = Engine.get_singleton("AndroidRuntime")
	var token: Variant = bridge.loadToken(runtime.getApplicationContext())
	if Engine.get_singleton("JavaClassWrapper").get_exception() != null:
		return ""
	return token if token is String else ""

static func store_token(token: String) -> bool:
	var bridge: Object = _bridge()
	if bridge == null:
		return false
	var runtime: Object = Engine.get_singleton("AndroidRuntime")
	var result: Variant = bridge.storeToken(runtime.getApplicationContext(),token)
	if Engine.get_singleton("JavaClassWrapper").get_exception() != null:
		return false
	return result == true

static func clear_token() -> void:
	var bridge: Object = _bridge()
	if bridge != null:
		bridge.clearToken(Engine.get_singleton("AndroidRuntime").getApplicationContext())
