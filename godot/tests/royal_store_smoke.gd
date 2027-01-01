extends "res://tests/market_live_smoke.gd"
const STORE=preload("res://scripts/strategy/store_panel.gd")
func _button(node:Node,caption:String)->Button:
	if node is Button and node.text==caption:return node
	for child in node.get_children():
		var b:=_button(child,caption)
		if b!=null:return b
	return null
func _settle()->void:
	for i in 4:await process_frame
func _touch(b:Button)->void:
	assert(is_instance_valid(b) and b.is_visible_in_tree() and not b.disabled)
	assert(root.get_visible_rect().encloses(b.get_global_rect()),str(b.text)+" clipped: "+str(b.get_global_rect()))
	_tap(b.get_global_rect().get_center())
func _run()->void:
	TranslationServer.set_locale("ar_SA")
	root.size=Vector2i(720,1600)
	await process_frame
	var scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	var server:=TestSession.new()
	server.verified=true
	scene.add_child(server)
	scene.session=server
	var data:=_fixture()
	data.starterPack={"version":1,"claimed":false,"resources":{"gold":300,"wood":250,"stone":300,"marble":40,"wheat":100}}
	scene.boot_snapshot=data
	root.add_child(scene)
	await _settle()
	assert(scene.world_ready and scene.private_view)
	var court:Control=scene.private_court
	_touch(court.buttons.settings)
	await _settle()
	_touch(court.modal_buttons.store)
	await _settle()
	var store:Control=scene.store_panel
	assert(store.visible and scene._production_overlay_open() and server.requests.is_empty())
	assert(store.cards.get_child_count()==2)
	assert(store.receipt.resources.gold==100)
	_touch(_button(store,"الموارد"))
	await _settle()
	_touch(_button(store,"فتح السوق"))
	await _settle()
	assert(not store.visible and not scene.private_view and scene.production_coordinator.panel.visible and scene.production_coordinator.panel.mode=="market")
	assert(server.requests.is_empty())
	scene.production_coordinator.close()
	_touch(scene.outdoor_royal_hud.buttons.settings)
	await _settle()
	_touch(scene.outdoor_royal_hud.modal_buttons.store)
	await _settle()
	assert(store.visible)
	_touch(_button(store,"الزينات"))
	await _settle()
	if STORE.ASSETS.lion_available():assert(not _button(store,"معاينة الزينة").disabled)
	else:assert(_button(store,"غير متاح حاليًا").disabled)
	_touch(_button(store,"الموارد"))
	await _settle()
	_touch(_button(store,"فتح الحقيبة"))
	await _settle()
	assert(scene.starter_pack_panel.visible and not store.visible)
	_touch(scene.starter_pack_panel.store_button)
	await _settle()
	assert(store.visible and not scene.starter_pack_panel.visible)
	scene.language="en"
	scene._update_info()
	await _settle()
	assert(store.heading.text=="Valley store")
	for size in [Vector2i(720,1280),Vector2i(540,1200),Vector2i(1080,2400)]:
		root.size=size
		await _settle()
		for tab in ["Build","Resources","Skins","Riders"]:
			_touch(_button(store,tab))
			await _settle()
			assert(store.cards.get_child_count()==(6 if tab=="Resources" else 2) and store.category==["Build","Resources","Skins","Riders"].find(tab))
			assert(root.get_visible_rect().encloses(store.close_button.get_global_rect()))
	_touch(_button(store,"Close"))
	await _settle()
	assert(not store.visible and not scene._production_overlay_open() and server.requests.is_empty())
	assert(scene.snapshot.resources.gold==100)
	scene._signed_out()
	assert(store.receipt.is_empty())
	print("PASS Royal Store private/outdoor/Bag touch routes, AR/EN, four tabs, real market, locked unavailable products, no transactions")
	quit()
