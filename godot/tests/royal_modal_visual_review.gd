extends SceneTree
const BAG=preload("res://scripts/strategy/starter_pack_panel.gd")
const PROD=preload("res://scripts/strategy/production_panel.gd")
const DAILY=preload("res://scripts/strategy/daily_life_panel.gd")
const RESIDENT=preload("res://scripts/strategy/resident_request_panel.gd")
const STORY=preload("res://scripts/strategy/story_panel.gd")
const HUD=preload("res://scripts/strategy/outdoor_royal_hud.gd")
var folder:String
func _initialize()->void:call_deferred("_run")
func _capture(file:String)->void:
	for i in 3:
		await process_frame
		await RenderingServer.frame_post_draw
	var frame:=root.get_texture().get_image()
	assert(frame.get_size()==Vector2i(720,1600))
	assert(frame.save_png(folder.path_join(file))==OK)
	print("ROYAL_MODAL_CAPTURE ",file)
func _run()->void:
	folder=OS.get_environment("LOTV_VISUAL_REVIEW_DIR")
	assert(not folder.is_empty())
	DirAccess.make_dir_recursive_absolute(folder)
	root.size=Vector2i(720,1600)
	var sites:Dictionary={}
	for site in ["farm","marble","mine","wood","stone"]:
		var resource:String="gold" if site=="mine" else ("wheat" if site=="farm" else site)
		sites[site]={"resource":resource,"workers":0,"active":false,"stock":0,"capacity":100,"unitsPerMinute":5,"unlocked":true}
	sites.farm.workers=1
	sites.farm.active=true
	sites.farm.stock=9
	var data={"villageId":"village-000001","resources":{"gold":45,"wood":50,"stone":50,"marble":10,"wheat":25},"serverTimeMs":1700000000000,"production":{"hiredWorkers":3,"availableWorkers":1,"sites":sites},"catalog":{"production":{"hireGold":30,"maxWorkers":5,"sites":{}}},"starterPack":{"version":1,"claimed":false,"resources":{"gold":300,"wood":250,"stone":300,"marble":40,"wheat":100}},"dailyLife":{"version":1,"day":20000,"available":true,"reputation":4,"tasks":{"grain":{"goal":25,"rewardReputation":1,"progress":25,"claimed":false},"materials":{"goal":30,"rewardReputation":2,"progress":10,"claimed":false},"surplus":{"goal":1,"rewardReputation":1,"progress":0,"claimed":false}}},"residentRequest":{"version":1,"contractId":"resident-v1-1-20000-0","ordinal":1,"day":20000,"residentIndex":0,"resource":"wheat","quantity":10,"reputation":2,"expiresAtMs":20001*86400000,"available":true,"completed":false}}
	var bag:=BAG.new()
	var prod:=PROD.new()
	var daily:=DAILY.new()
	var resident:=RESIDENT.new()
	var story:=STORY.new()
	var hud:=HUD.new()
	for p in [bag,prod,daily,resident,story,hud]:root.add_child(p);p.hide()
	hud.setup()
	for lang in ["ar","en"]:
		bag.present(data,lang,false,{})
		bag.show()
		await _capture("bag-"+lang+".png")
		bag.hide()
		prod.open_site("farm",data,lang)
		await _capture("production-"+lang+".png")
		prod.close()
		prod.open_market(data,lang)
		await _capture("market-"+lang+".png")
		prod.close()
		daily.present(data,lang,false,{})
		daily.show()
		await _capture("daily-"+lang+".png")
		daily.hide()
		assert(RESIDENT.CONTRACT.valid(data))
		resident.present(data,lang,false,{},0)
		resident.show()
		await _capture("resident-"+lang+".png")
		resident.hide()
		story.lang=lang
		story.layout_direction=Control.LAYOUT_DIRECTION_RTL if lang=="ar" else Control.LAYOUT_DIRECTION_LTR
		story.heading.text=STORY.SCRIPT.local(STORY.SCRIPT.CHAPTER,lang)
		story.close_button.text="إغلاق" if lang=="ar" else "Close"
		story.story={"schemaVersion":1,"chapter":"heirs-oath","week":1,"revision":0,"startedAtMs":1800000000000,"serverTimeMs":1800000000000,"nextChapterEarliestMs":1800000000000+STORY.WEEK_MS,"complete":false,"nextChapterPublished":false,"homeTier":2,"beat":{"id":"return","minimumHome":0,"available":true,"choices":["listen","ask"]},"choices":[],"receipt":null}
		story.read_all=true # review actual text and choices without optional Linux TTS
		story.show()
		story._render()
		await _capture("story-"+lang+".png")
		story.hide()
		hud.show()
		hud.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		hud.apply_receipt(data.resources,"Test",2,"Valley",1,true,false)
		hud.language_changed(lang)
		hud.set_quality_caption("جودة الرسومات: عالية" if lang=="ar" else "Graphics: High")
		hud._pressed("settings")
		assert(hud.modal.visible)
		await _capture("settings-"+lang+".png")
		assert(hud.modal.get_global_rect().size.y<root.get_visible_rect().size.y*.65,"Settings first-open height is clipped")
		hud.hide_modal()
		hud.hide()
	print("PASS actual seven royal modal types in AR/EN, 14 rendered portrait frames")
	quit()
