extends "res://tests/royal_window_skin_smoke.gd"
## Archived production focus, info/choice reader and current settings families.
## Uses synthetic authoritative fixture only; no remote writes or camera edits.
const P=preload("res://scripts/strategy/production_panel.gd")
const ST=preload("res://scripts/strategy/story_panel.gd")
const HUD=preload("res://scripts/strategy/outdoor_royal_hud.gd")
const GOODS={"wheat":{"quantity":25,"buyGold":14,"sellGold":6},"wood":{"quantity":20,"buyGold":16,"sellGold":8},"stone":{"quantity":20,"buyGold":20,"sellGold":10},"marble":{"quantity":10,"buyGold":24,"sellGold":12}}
const SPECS={"farm":["wheat",100,5],"marble":["marble",30,1],"mine":["gold",60,2],"wood":["wood",120,4],"stone":["stone",90,3]}
class TestSession extends VillageSession:
	var requests:Array[Dictionary]=[]
	func strategy_request(action:Dictionary)->void:requests.append(action.duplicate(true))
# The actual cinematic route is separately exercised by market_story_stage_smoke.
# This double checks former presentation region and button ownership only.
class StageLayoutDouble extends Node:
	var active:=true
	var market_stage:Node
	func present(_i:int,_speaker:String="")->void:pass
	func stop()->void:active=false
	func available(_id:String)->bool:return false

func _fixture()->Dictionary:
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"Test Estate","homeTier":3,"farmTier":1,"expanded":true}
	var price={"gold":10,"wood":10,"stone":10,"marble":0}
	var defs={}
	var rows={}
	for site in SPECS:
		var spec:Array=SPECS[site]
		defs[site]={"resource":spec[0],"capacity":spec[1],"unitsPerMinute":spec[2]}
		rows[site]={"resource":spec[0],"capacity":spec[1],"unitsPerMinute":spec[2],"workers":0,"active":false,"stock":0,"unlocked":true,"nextTickAtMs":null}
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":4,"memberCount":1,"ownSeat":44,"ownRevision":4,"resources":{"gold":100,"wood":400,"stone":400,"marble":80,"wheat":0},"catalog":{"home":[price,price,price,price,price],"farm":[price,price,price],"expand":price,"production":{"hireGold":30,"maxWorkers":5,"sites":defs}},"serverTimeMs":1700000000000,"production":{"hiredWorkers":0,"availableWorkers":0,"sites":rows},"market":{"version":1,"unlocked":true,"maxTradesPerDay":20,"remaining":20,"goods":GOODS.duplicate(true)},"plots":plots,"receipt":null}

func _run()->void:
	var data:=_fixture()
	var baseline:=data.duplicate(true)
	var pro:=P.new()
	root.add_child(pro)
	var story:=ST.new()
	root.add_child(story)
	var stage_double:=StageLayoutDouble.new()
	story.add_child(stage_double)
	story.intro_stage=stage_double
	var sample={"schemaVersion":1,"chapter":"heirs-oath","week":1,"revision":0,"startedAtMs":1800000000000,"serverTimeMs":1800000000000,"nextChapterEarliestMs":1800000000000+ST.WEEK_MS,"complete":false,"nextChapterPublished":false,"homeTier":3,"beat":{"id":"return","minimumHome":0,"available":true,"choices":["listen","ask"]},"choices":[],"receipt":null}
	assert(ST.valid_snapshot(sample))
	var scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	var server:=TestSession.new()
	scene.add_child(server)
	server.verified=true
	scene.session=server
	scene.boot_snapshot=data
	root.add_child(scene)
	await _settle()
	assert(scene.world_ready and scene.private_view)
	var fixed:Control=scene.private_court
	var outdoor:Control=scene.outdoor_royal_hud
	var cases:=0
	for size in [Vector2i(720,1600),Vector2i(720,1280),Vector2i(540,1200),Vector2i(1080,2400)]:
		root.size=size
		for lang in ["ar","en"]:
			TranslationServer.set_locale("ar_SA" if lang=="ar" else "en")
			pro.open_site("farm",data,lang)
			await _settle()
			_inside(pro._panel,root.get_visible_rect())
			assert(pro._resource_rail.get_child_count()==5 and pro._stage.visible)
			assert(pro._stage.get_global_rect().end.y<=pro._scroll.global_position.y+1)
			assert(pro._scroll.get_global_rect().end.y<=pro._site_footer.global_position.y+1)
			assert(pro._close_button.get_parent()==pro._header)
			assert(pro._site_footer.is_ancestor_of(pro.action_buttons.collect_production))
			for b in pro.action_buttons.values():_inside(b,pro._panel.get_global_rect())
			assert(pro.snapshot==baseline)
			if size==Vector2i(720,1600):_save_layout(pro,"r6-production-"+lang)
			pro.open_market(data,lang)
			await _settle()
			assert(not pro._stage.visible and pro._close_button.get_parent()==pro._market_footer)
			var view:=root.get_visible_rect().size
			assert(pro._panel.size.x<=view.x*.9+2 and pro._panel.size.y<=view.y*.85+2, "market rect="+str(pro._panel.size)+" logical target="+str(view))
			var grid:GridContainer=pro._content.get_node("MarketTwoColumnQuotes")
			assert(grid.columns==2 and grid.get_child_count()==4)
			for b in pro.action_buttons.values():assert(pro._content.is_ancestor_of(b))
			_inside(pro._close_button,root.get_visible_rect())
			assert(pro.snapshot==baseline)
			if size==Vector2i(720,1600):_save_layout(pro,"r6-market-"+lang)
			pro.close()
			cases+=2
			story.lang=lang
			story.layout_direction=Control.LAYOUT_DIRECTION_RTL if lang=="ar" else Control.LAYOUT_DIRECTION_LTR
			story.heading.text="عهد الوريث" if lang=="ar" else "The heir's oath"
			story.daily_button.text="أعمال اليوم" if lang=="ar" else "Today's work"
			story.close_button.text="إغلاق" if lang=="ar" else "Close"
			story.daily_available=true
			story.story=sample.duplicate(true)
			story.read_all=false
			stage_double.active=false
			story.show()
			story._render()
			await _settle()
			var rect:Rect2=story.panel.get_global_rect()
			assert(absf(rect.size.x-view.x*.90)<3 and absf(rect.size.y-view.y*.80)<3)
			assert(story.reader_actions.has_node("StoryReaderNavigation"))
			assert(story.close_button.get_parent()==story.reader_close_row)
			for b in _buttons(story.reader_actions):_inside(b,story.panel.get_global_rect())
			story.read_all=true
			story._render()
			await _settle()
			assert(story.reader_actions.has_node("StoryReaderChoicePair"))
			var pair:HBoxContainer=story.reader_actions.get_node("StoryReaderChoicePair")
			assert(pair.get_child_count()==2)
			for b in _buttons(pair):_inside(b,story.panel.get_global_rect())
			if size==Vector2i(720,1600):_save_layout(story,"r6-reader-"+lang)
			stage_double.active=true
			story.read_all=false
			story._render()
			await _settle()
			assert(absf(story.panel.anchor_top-.53)<.0001 and absf(story.panel.anchor_bottom-.98)<.0001)
			assert(not story.reader_actions.visible and not story.reader_close_row.visible and story.close_button.get_parent()==story.story_header)
			assert(story.story==sample)
			story.close()
			cases+=1
			fixed.language=lang
			fixed.modal_kind="settings"
			fixed._sync_modal()
			await _settle()
			_inside(fixed.modal,root.get_visible_rect())
			assert(fixed.settings_grid.columns==2 and fixed.settings_grid.get_child_count()==5)
			assert(fixed.modal_buttons.close.get_parent()!=fixed.settings_grid)
			for b in fixed.settings_grid.get_children():_inside(b,fixed.modal.get_global_rect())
			if size==Vector2i(720,1600):_save_layout(fixed.modal,"r6-private-settings-"+lang)
			fixed._close_modal()
			fixed.modal_kind="keep"
			fixed._sync_modal()
			await _settle()
			assert(fixed.modal_row is VBoxContainer and fixed.modal_row.visible and not fixed.settings_grid.visible)
			_inside(fixed.modal_buttons.close,fixed.modal.get_global_rect())
			fixed._close_modal()
			# Outdoor HUD setup in actual live scene, force visibility only in local fixture.
			outdoor.show()
			outdoor.language_changed(lang)
			outdoor._pressed("settings")
			await _settle()
			assert(outdoor.settings_grid.columns==2 and outdoor.settings_grid.get_child_count()==5)
			_inside(outdoor.modal,root.get_visible_rect())
			_inside(outdoor.modal_buttons.close,outdoor.modal.get_global_rect())
			if size==Vector2i(720,1600):_save_layout(outdoor.modal,"r6-outdoor-settings-"+lang)
			outdoor.hide_modal()
			outdoor.hide()
			cases+=2
	assert(cases==40 and server.requests.is_empty() and data==baseline)
	print("PASS remaining windows R6: 40 bilingual actual Control layouts, four portrait sizes, production focus+market+reader+private/outdoor settings, pinned actions and unchanged cinematic region/receipts")
	quit(0)
