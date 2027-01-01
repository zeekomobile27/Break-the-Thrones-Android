extends SceneTree
const PROFILE=preload("res://scripts/strategy/profile_panel.gd")
const HUD=preload("res://scripts/strategy/outdoor_royal_hud.gd")
const SESSION=preload("res://scripts/net/village_session.gd")
const SPLASH=preload("res://scripts/strategy/legacy_splash.gd")
const BOOT=preload("res://scenes/strategy/boot.tscn")
class TestSession extends VillageSession:
	var requests:Array=[]
	func restore(_fast:bool=false)->void:
		status_changed.emit("LOGIN_REQUIRED")
	func strategy_request(action:Dictionary)->void:
		requests.append(action.duplicate(true))

class IntroFixture extends Control:
	signal completed
	signal skip_requested

class BootWithIntro extends "res://scripts/strategy/boot.gd":
	var remembered:=false
	var valid_fixture:=true
	func _intro_candidate()->Control:
		return IntroFixture.new() if valid_fixture else Control.new()
	func _entry_intro_seen()->bool:
		return remembered
	func _remember_intro_seen()->void:
		remembered=true

func _initialize()->void:
	call_deferred("_run")
func _run()->void:
	root.size=Vector2i(720,1600)
	var splash:=SPLASH.new()
	root.add_child(splash)
	splash.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	await process_frame
	assert(splash.backdrop.texture!=null and splash.hero.texture!=null)
	assert(splash.backdrop.stretch_mode==TextureRect.STRETCH_KEEP_ASPECT_COVERED and splash.hero.stretch_mode==TextureRect.STRETCH_KEEP_ASPECT_CENTERED)
	assert(splash.bar.indeterminate and splash.bar.size.x==560 and splash.bar.size.y==24 and splash.bar.position.y==1416)
	splash.release_textures()
	assert(splash.hero.texture==null and splash.backdrop.texture==null and not splash.is_processing())
	splash.queue_free()
	await process_frame
	assert(not ResourceLoader.has_cached(SPLASH.BACKGROUND) and not ResourceLoader.has_cached(SPLASH.HERO))
	for event in ["completed","skip_requested"]:
		var gated:=BootWithIntro.new()
		var gated_session:=TestSession.new()
		gated.session=gated_session
		root.add_child(gated)
		await process_frame
		assert(is_instance_valid(gated.entry_intro) and gated.page==null and not gated.first_frame_ready)
		gated.entry_intro.emit_signal(event)
		await process_frame
		await process_frame
		assert(gated.remembered and gated.first_frame_ready and gated.state=="login")
		gated.queue_free()
		await process_frame
	var previously_seen:=BootWithIntro.new()
	previously_seen.remembered=true
	previously_seen.session=TestSession.new()
	root.add_child(previously_seen)
	await process_frame
	await process_frame
	assert(previously_seen.state=="login" and previously_seen.entry_intro==null)
	previously_seen.queue_free()
	await process_frame
	var fake:=TestSession.new()
	var boot=BOOT.instantiate()
	boot.session=fake
	root.add_child(boot)
	await process_frame
	if is_instance_valid(boot.entry_intro):
		boot.entry_intro.skip.pressed.emit()
	await process_frame
	await process_frame
	assert(boot.state=="login")
	for lang in ["ar","en"]:
		boot.language=lang
		boot._show_login()
		await process_frame
		assert(boot.page.size.x<=720 and boot.page.size.y<=1600)
		assert(boot.password_field.secret)
		assert(boot.find_children("*","MeshInstance3D",true,false).is_empty())
		assert(not ResourceLoader.has_cached("res://scenes/strategy/live_village.tscn"))
	boot._strategy_ready({"schemaVersion":2,"needsName":true})
	assert(boot.state=="login" or boot.state=="error")
	boot.queue_free()
	await process_frame
	var profile=PROFILE.new()
	root.add_child(profile)
	var plots:Array=[{"name":"فارس 000001-001","homeTier":1,"avatarId":"default"}]
	var data:={"ownSeat":0,"ownRevision":1,"plots":plots,"profile":{"name":"فارس 000001-001","avatarId":"default"}}
	var emitted:Array=[]
	profile.save_requested.connect(func(value:String,avatar:String):emitted.append([value,avatar]))
	for lang in ["ar","en"]:
		profile.present(data,lang,{},false,true)
		profile.show()
		await process_frame
		await process_frame
		assert(profile.card.size.x<=720 and profile.card.size.y<=1600)
		assert(profile.save_button.disabled)
		profile.field.text="Knight One"
		profile._select("sun-knight")
		assert(not profile.save_button.disabled)
		profile.save_button.pressed.emit()
		assert(emitted.back()==["Knight One","sun-knight"])
		var body={"action":"profile","name":"Knight One","avatarId":"sun-knight","requestId":"profile-test-012345","expectedRevision":1}
		assert(SESSION._strategy_retryable_body(body))
		profile.present(data,lang,body,true)
		assert(profile.save_button.disabled and not profile.field.editable)
		profile.present(data,lang,body,false)
		assert(not profile.save_button.disabled and not profile.field.editable)
		var result={"ownSeat":0,"ownRevision":2,"plots":[{"name":"Knight One","avatarId":"sun-knight"}],"profile":{"name":"Knight One","avatarId":"sun-knight"},"receipt":{"action":"profile","requestId":body.requestId,"replayed":false}}
		assert(SESSION._strategy_matches_mutation(body,result))
		# Canonical response can differ from submitted UI string.
		body.name="Knight  One"
		assert(SESSION._strategy_matches_mutation(body,result))
		result.plots[0].avatarId="wolf-knight"
		assert(not SESSION._strategy_matches_mutation(body,result))
	profile.queue_free()
	await process_frame
	var hud=HUD.new()
	root.add_child(hud)
	hud.setup()
	var picked=[]
	hud.action_requested.connect(func(key:String):picked.append(key))
	hud.apply_receipt({},"Test",1,"Valley",1,true,false,"wolf-knight")
	await process_frame
	assert(hud.buttons.profile.size.x>50 and not hud.buttons.profile.disabled)
	hud.buttons.profile.pressed.emit()
	assert(picked==["profile"] and hud.profile_avatar=="wolf-knight")
	print("PASS exact archived splash proportions and actual waiting indicator; intro completion / skip / one-time hook; profile: Arabic / English layout, login no 3D, portrait choice, receipt validation, retry lock, outdoor HUD hitbox")
	quit()
