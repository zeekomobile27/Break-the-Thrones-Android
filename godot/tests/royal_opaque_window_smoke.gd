extends "res://tests/royal_remaining_layout_smoke.gd"
## Real 285 controls on actual short/tall portrait viewports.
## No outbound account/material changes or screenshot simulation.
const D=preload("res://scripts/strategy/daily_life_panel.gd")
const B=preload("res://scripts/strategy/starter_pack_panel.gd")
const RR=preload("res://scripts/strategy/resident_request_panel.gd")
const PR=preload("res://scripts/strategy/profile_panel.gd")
func _within(c:Control,rect:Rect2)->bool:
	return rect.grow(1.0).encloses(c.get_global_rect())
func _opaque(surface:Control)->bool:
	var style:StyleBox=surface.get_theme_stylebox("panel")
	if style is StyleBoxFlat:return style.bg_color.a==1.0
	if style is StyleBoxTexture:
		var im:Image=style.texture.get_image()
		return im!=null and not im.is_empty() and im.get_pixel(im.get_width()/2,im.get_height()/2).a>.99
	return false
func _run()->void:
	var data:=_fixture()
	data.dailyLife={"version":1,"day":20000,"available":true,"reputation":4,"tasks":{"grain":{"goal":25,"rewardReputation":1,"progress":25,"claimed":false},"materials":{"goal":30,"rewardReputation":2,"progress":10,"claimed":false},"surplus":{"goal":1,"rewardReputation":1,"progress":0,"claimed":false}}}
	data.starterPack={"version":1,"claimed":false,"resources":{"gold":300,"wood":250,"stone":300,"marble":40,"wheat":100}}
	data.residentRequest={"version":1,"ordinal":1,"day":20000,"residentIndex":0,"resource":"marble","quantity":10,"reputation":1,"available":true,"completed":false,"contractId":"resident-v1-1-20000-0","expiresAtMs":20001*86400000}
	data.profile={"name":"Test Estate","avatarId":"default"}
	data.plots[44].avatarId="default"
	var baseline:=data.duplicate(true)
	var pro:=P.new();root.add_child(pro)
	var daily:=D.new();root.add_child(daily)
	var bag:=B.new();root.add_child(bag)
	var resident:=RR.new();root.add_child(resident)
	var store:=S.new();root.add_child(store)
	var profile:=PR.new();root.add_child(profile)
	var scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	var server:=TestSession.new()
	scene.add_child(server)
	server.verified=true
	scene.session=server
	scene.boot_snapshot=data.duplicate(true)
	root.add_child(scene)
	await _settle()
	assert(scene.world_ready and scene.private_view)
	var fixed:Control=scene.private_court
	var outdoor:Control=scene.outdoor_royal_hud
	var checked:=0
	for screen in [Vector2i(720,1600),Vector2i(540,960)]:
		root.content_scale_size=screen
		root.size=screen
		await _settle()
		var view:=root.get_visible_rect()
		assert(view.size==Vector2(screen))
		for lang in ["ar","en"]:
			pro.open_site("marble",data,lang)
			await _settle()
			assert(_within(pro._panel,view))
			assert(pro._shade.color.a>=.45 and _opaque(pro._scroll))
			assert(_opaque(pro._header.get_parent()) and _opaque(pro._resource_rail.get_parent()) and _opaque(pro._site_footer.get_parent()))
			var border:StyleBoxFlat=pro._stage.get_node("ProductionStageAperture").get_theme_stylebox("panel")
			assert(border.bg_color.a==0 and border.border_width_top==2)
			assert(pro._stage.visible and pro._stage.size.y>=120 and pro._scroll.size.y>=48)
			assert(pro._stage.get_global_rect().end.y<=pro._scroll.global_position.y+1)
			assert(pro._scroll.get_global_rect().end.y<=pro._site_footer.global_position.y+1)
			assert(pro._header_icon.texture==R.marble_icon())
			assert(pro._resource_rail.get_child(4).get_child(0).texture==R.marble_icon())
			for b in pro.action_buttons.values():assert(_within(b,pro._panel.get_global_rect()))
			pro.open_market(data,lang)
			await _settle()
			assert(_within(pro._panel,view) and _opaque(pro._panel) and _opaque(pro._scroll))
			assert(not pro._stage.visible and _within(pro._close_button,view))
			pro.close()
			daily.present(data,lang,false,{})
			daily.show()
			await _settle()
			assert(_within(daily.card,view) and _opaque(daily.card) and _opaque(daily.mission_scroll))
			for b in [daily.refresh_button,daily.close_button]:assert(_within(b,daily.card.get_global_rect()))
			for b in daily.claim_buttons.values():
				var row:Control=b.get_parent()
				assert(row.get_child(1).size.x>=65 and _within(b,row.get_global_rect()))
			daily.hide()
			bag.present(data,lang,false,{})
			bag.show()
			await _settle()
			assert(_within(bag.card,view) and _opaque(bag.card))
			assert(bag.refresh.get_parent()==bag.store_button.get_parent() and bag.refresh.get_parent() is HBoxContainer)
			assert(bag.bag_items.marble.amount.get_parent().get_child(0).texture==R.marble_icon())
			for b in [bag.claim,bag.refresh,bag.store_button,bag.close_button]:assert(_within(b,bag.card.get_global_rect()))
			bag.hide()
			resident.present(data,lang,false,{},0)
			resident.show()
			await _settle()
			assert(_within(resident.card,view) and _opaque(resident.card) and _within(resident.close_button,resident.card.get_global_rect()))
			resident.hide()
			store.present(data,lang,false)
			store.show()
			store._choose(1)
			await _settle()
			for b in store.tabs.get_children():assert(_within(b,view))
			assert(_within(store.close_button,view))
			assert(store.cards.get_child(5).get_child(0).get_child(0).texture==R.marble_icon())
			store.hide()
			profile.present(data,lang,{},false,true)
			profile.show()
			await _settle()
			assert(profile.card.size.x<=view.size.x and _opaque(profile.card) and profile.field.editable)
			profile.hide()
			fixed.language=lang
			fixed.modal_kind="settings"
			fixed._sync_modal()
			await _settle()
			assert(_within(fixed.modal,view) and _opaque(fixed.modal))
			assert(_within(fixed.modal_credits_scroll,fixed.modal.get_global_rect()) and _within(fixed.modal_buttons.close,view))
			fixed._close_modal()
			outdoor.show()
			outdoor.language_changed(lang)
			outdoor._pressed("settings")
			await _settle()
			assert(_within(outdoor.modal,view) and _opaque(outdoor.modal))
			assert(_within(outdoor.modal_credits_scroll,outdoor.modal.get_global_rect()) and _within(outdoor.modal_buttons.close,view))
			outdoor.hide_modal()
			outdoor.hide()
			checked+=9
			print("PASS ",screen," ",lang,": production aperture + solid details, market, daily, bag, resident, store, profile, private/outdoor settings")
	assert(checked==36 and data==baseline and server.requests.is_empty())
	print("PASS 36 exact short/tall bilingual window families; actual controls/opaque surfaces and correct marble atlas; zero mutations")
	quit(0)
