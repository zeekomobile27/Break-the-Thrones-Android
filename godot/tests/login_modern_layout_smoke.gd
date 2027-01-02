extends SceneTree
## Isolated actual Boot controls; no live session or 3D loaded.
class FakeSession extends VillageSession:
	var calls:Array[String]=[]
	func restore(_fast:bool=false)->void:
		calls.append("restore")
		status_changed.emit("LOGIN_REQUIRED")
	func sign_in(_mail:String,_pass:String,create:bool=false,_strategy_first:bool=false)->void:
		calls.append("create" if create else "login")
	func sign_in_google(_strategy_first:bool=false)->void:
		calls.append("google")
	func reset_password(_mail:String)->void:
		calls.append("reset")
	func sign_out()->void:
		calls.append("signout")
		signed_out.emit()

# Regress the exact symptom: Godot returns a valid cached Java class even
# when a prior, unrelated Java call left the global exception set.
const Secure=preload("res://scripts/net/secure_session.gd")
class FakeJavaWrapper extends RefCounted:
	var cached:Object
	var exception:Variant="previous unrelated Java error"
	func wrap(_name:String)->Object:return cached
	func get_exception()->Variant:return exception
class FakeJavaBridge extends RefCounted:
	var wrapper:FakeJavaWrapper
	var raw:String=""
	var fail_call:bool=false
	var start_value:Variant="OK"
	var starts:int=0
	func beginGoogleRequest(_activity:Object,_client_id:String)->Variant:
		starts+=1
		wrapper.exception="new Java error" if fail_call else null
		return start_value
	func takeResult()->String:
		wrapper.exception="new Java error" if fail_call else null
		return raw

func _regress_google_bridge()->void:
	var wrapper:=FakeJavaWrapper.new()
	var bridge:=FakeJavaBridge.new()
	bridge.wrapper=wrapper
	wrapper.cached=bridge
	assert(Secure._resolve_class(wrapper,"fixture")==bridge)
	assert(wrapper.get_exception()!=null)
	# Regression for the real JNI return type: 1 is not a bool in Godot.
	var old_jni_ack:Variant=1
	assert(typeof(old_jni_ack)==TYPE_INT and not old_jni_ack is bool)
	assert(Secure._begin_google_request(wrapper,bridge,bridge,"fixture")=="OK")
	assert(bridge.starts==1)
	bridge.start_value=1
	assert(Secure._begin_google_request(wrapper,bridge,bridge,"fixture")=="GOOGLE_BRIDGE_CALL_FAILED")
	bridge.start_value="GOOGLE_REQUEST_NOT_STARTED"
	assert(Secure._begin_google_request(wrapper,bridge,bridge,"fixture")=="GOOGLE_REQUEST_NOT_STARTED")
	bridge.start_value="GOOGLE_CONFIG_INVALID"
	assert(Secure._begin_google_request(wrapper,bridge,bridge,"fixture")=="GOOGLE_CONFIG_INVALID")
	bridge.start_value="OK"
	bridge.fail_call=true
	assert(Secure._begin_google_request(wrapper,bridge,bridge,"fixture")=="GOOGLE_BRIDGE_CALL_FAILED")
	bridge.fail_call=false
	assert(Secure._read_google_result(wrapper,bridge).is_empty())
	wrapper.exception="unrelated error while picker visible"
	bridge.raw='{"status":"OK","idToken":"fixture-not-a-real-token"}'
	assert(Secure._read_google_result(wrapper,Secure._resolve_class(wrapper,"fixture")).get("status")=="OK")
	bridge.fail_call=true
	assert(Secure._read_google_result(wrapper,bridge).get("status")=="GOOGLE_BRIDGE_CALL_FAILED")
	bridge.fail_call=false
	bridge.raw="[]"
	assert(Secure._read_google_result(wrapper,bridge).get("status")=="GOOGLE_BRIDGE_RESPONSE_INVALID")
	wrapper.cached=null
	assert(Secure._read_google_result(wrapper,Secure._resolve_class(wrapper,"fixture")).get("status")=="GOOGLE_BRIDGE_UNAVAILABLE")
	print("PASS native Google string ABI and cached Java class ignore stale unrelated exceptions and check actual calls")

class MockBoot extends "res://scripts/strategy/boot.gd":
	func _entry_intro_seen()->bool:return true

func _initialize()->void:
	call_deferred("_run")

func _button(boot:Control,text:String)->Button:
	for node in boot.page.find_children("*","Button",true,false):
		if node is Button and node.text==text:return node
	assert(false,"Button missing: "+text)
	return null

func _run()->void:
	_regress_google_bridge()
	for screen_size in [Vector2i(720,1600),Vector2i(540,960)]:
		root.size=screen_size
		for lang in ["ar","en"]:
			var boot:=MockBoot.new()
			var session:=FakeSession.new()
			boot.language=lang
			boot.session=session
			root.add_child(boot)
			boot.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
			for _i in range(4):await process_frame
			assert(boot.state=="login" and boot.first_frame_ready)
			assert(ResourceLoader.exists(boot.LOGIN_ART) and boot.login_scenery.texture!=null and boot.brand_logo.texture!=null)
			assert(boot.login_scenery.texture.get_width()==1024 and boot.login_scenery.texture.get_height()==1536)
			assert(not ResourceLoader.has_cached(boot.LOGIN_ART))
			assert(boot.page.size.x<=boot.size.x and boot.page.size.x>=260)
			assert(boot.email_field.editable and boot.password_field.secret and boot.password_field.editable)
			var login:=_button(boot,"تسجيل الدخول" if lang=="ar" else "Sign in")
			var google:=_button(boot,"المتابعة باستخدام Google" if lang=="ar" else "Continue with Google")
			var create:=_button(boot,"إنشاء حساب" if lang=="ar" else "Create account")
			var reset:=_button(boot,"نسيت كلمة المرور؟" if lang=="ar" else "Forgot password?")
			for button in [login,google,create,reset]:
				assert(button.size.x>40 and button.size.y>=44)
				assert(button.global_position.x>=boot.page.global_position.x and button.global_position.x+button.size.x<=boot.page.global_position.x+boot.page.size.x+.5)
			assert(login.get_theme_stylebox("normal").bg_color==boot.GOLD_ACCENT)
			var fields:=[boot.email_field.get_global_rect(),boot.password_field.get_global_rect()]
			assert(not fields[0].intersects(fields[1]))
			google.pressed.emit()
			assert(session.calls.back()=="google" and boot.busy and boot.language_button.disabled and not boot.email_field.editable)
			boot._failure("GOOGLE_CANCELED")
			assert(not boot.busy and boot.login_scenery.texture!=null and boot.status.visible)
			boot.email_field.text="fixture@example.invalid"
			boot.password_field.text="fixture-not-real"
			login.pressed.emit()
			assert(session.calls.back()=="login" and boot.password_field.text.is_empty())
			boot._failure("INVALID_LOGIN_CREDENTIALS")
			boot.email_field.text="fixture@example.invalid"
			reset.pressed.emit()
			assert(session.calls.back()=="reset")
			boot._failure("NETWORK_ERROR")
			boot.email_field.text="fixture@example.invalid"
			boot.password_field.text="fixture-not-real"
			create.pressed.emit()
			assert(session.calls.back()=="create")
			boot._failure("EMAIL_EXISTS")
			boot.last_failure_code="ACTION_FIELDS_INVALID"
			boot.login_scenery.texture=null
			boot._show_retry()
			for _i in range(3):await process_frame
			assert(boot.state=="error" and boot.login_scenery.texture!=null)
			assert(not boot.status.text.contains("ACTION_FIELDS_INVALID") and boot.status.visible)
			assert(boot.page.size.x<=boot.size.x)
			var retry:=_button(boot,"إعادة المحاولة" if lang=="ar" else "Retry")
			assert(retry.get_theme_stylebox("normal").bg_color==boot.GOLD_ACCENT)
			boot.language_button.pressed.emit()
			for _i in range(3):await process_frame
			assert(boot.login_scenery.texture!=null and boot.status.visible and not boot.status.text.contains("ACTION_FIELDS_INVALID"))
			assert(boot.language!=lang)
			var retry_switch:=_button(boot,"Retry" if lang=="ar" else "إعادة المحاولة")
			retry_switch.pressed.emit()
			assert(session.calls.back()=="restore" and boot.state=="login")
			assert(boot.find_children("*","MeshInstance3D",true,false).is_empty())
			assert(not ResourceLoader.has_cached(boot.WORLD))
			boot.queue_free()
			await process_frame
			print("PASS actual ",screen_size," ",lang," login, form, Google/email/retry mock dispatch, localized error, background restored, zero 3D")
	quit()
