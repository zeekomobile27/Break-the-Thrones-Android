extends SceneTree
const H=preload("res://scripts/strategy/hero_panel.gd")
const S=preload("res://scripts/strategy/store_panel.gd")
var folder:String
func _initialize()->void:call_deferred("_run")
func _capture(file:String)->void:
	for i in 3:
		await process_frame
		await RenderingServer.frame_post_draw
	var frame:=root.get_texture().get_image()
	assert(frame.get_size()==Vector2i(720,1600))
	assert(frame.save_png(folder.path_join(file))==OK)
	print("ROYAL_WINDOW_CAPTURE ",file)
func _run()->void:
	folder=OS.get_environment("LOTV_VISUAL_REVIEW_DIR")
	assert(not folder.is_empty())
	DirAccess.make_dir_recursive_absolute(folder)
	root.size=Vector2i(720,1600)
	var hero:=H.new()
	root.add_child(hero)
	var fake={"schemaVersion":1,"hero":"road-companion","revision":1,"serverTimeMs":1800000000000,"homeTier":3,"minimumHome":2,"chapterComplete":true,"recruitAvailable":false,"level":1,"maxLevel":3,"lockedCompanions":2,"training":null,"trainingDurationMs":H.DURATIONS[1],"receipt":null}
	assert(H.valid_snapshot(fake))
	for lang in ["ar","en"]:
		hero.language=lang
		hero.layout_direction=Control.LAYOUT_DIRECTION_RTL if lang=="ar" else Control.LAYOUT_DIRECTION_LTR
		hero.heading.text="الأبطال" if lang=="ar" else "Heroes"
		hero.close_button.text="إغلاق" if lang=="ar" else "Close"
		hero.help_button.text="مساعدة" if lang=="ar" else "Help"
		hero.snapshot=fake.duplicate(true)
		hero.slot=0
		hero.show()
		hero._render()
		await _capture("hero-"+lang+".png")
		assert(root.get_visible_rect().encloses(hero.close_button.get_global_rect()))
		hero._choose_slot(1)
		await _capture("hero-locked-"+lang+".png")
	hero.hide()
	var store:=S.new()
	root.add_child(store)
	var price={"gold":10,"wood":20,"stone":30,"marble":0}
	var snapshot={"ownSeat":0,"plots":[{"homeTier":1,"farmTier":0}],"resources":{"gold":100,"wood":400,"stone":400,"marble":80,"wheat":0},"catalog":{"home":[price,price],"farm":[price],"expand":price},"starterPack":{"version":1,"claimed":false,"resources":{"gold":300,"wood":250,"stone":300,"marble":40,"wheat":100}}}
	snapshot.market={"version":1,"unlocked":true,"maxTradesPerDay":20,"remaining":20,"goods":{"wheat":{"quantity":25,"buyGold":14,"sellGold":6},"wood":{"quantity":20,"buyGold":16,"sellGold":8},"stone":{"quantity":20,"buyGold":20,"sellGold":10},"marble":{"quantity":10,"buyGold":24,"sellGold":12}}}
	store.show()
	for lang in ["ar","en"]:
		store.present(snapshot,lang,false)
		for i in 4:
			store._choose(i)
			await _capture("store-%d-%s.png"%[i,lang])
			assert(root.get_visible_rect().encloses(store.close_button.get_global_rect()))
	print("PASS actual royal Store and Heroes 12 bilingual portrait captures; no live transactions")
	quit()
