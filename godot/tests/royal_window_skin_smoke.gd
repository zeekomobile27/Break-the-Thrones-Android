extends SceneTree
## Real Control layout and style checks, without live services or transactions.
const R=preload("res://scripts/strategy/royal_window.gd")
const HS=preload("res://scripts/strategy/hero_showroom_skin.gd")
const H=preload("res://scripts/strategy/hero_panel.gd")
const S=preload("res://scripts/strategy/store_panel.gd")

func _initialize()->void:call_deferred("_run")
func _settle()->void:
	for i in 5:await process_frame

func _inside(c:Control,rect:Rect2)->void:
	assert(rect.grow(1).encloses(c.get_global_rect()),str(c.name)+" escaped "+str(rect)+" at "+str(c.get_global_rect()))

func _coherent(b:Button)->void:
	assert(b.get_theme_stylebox("normal") is StyleBoxTexture)
	assert(b.get_theme_stylebox("hover") is StyleBoxTexture)
	assert(b.get_theme_stylebox("disabled") is StyleBoxTexture)
	assert(b.get_theme_stylebox("pressed") is StyleBoxTexture)
	assert(b.get_theme_stylebox("disabled")!=b.get_theme_stylebox("normal"))
	assert(b.get_theme_stylebox("pressed")!=b.get_theme_stylebox("normal"))
	assert(b.get_theme_stylebox("focus") is StyleBoxFlat)
	assert(b.get_theme_stylebox("focus").bg_color.a==0)
	assert(b.size.y>=52)

func _buttons(n:Node)->Array[Button]:
	var result:Array[Button]=[]
	if n is Button:result.append(n)
	for child in n.get_children():result.append_array(_buttons(child))
	return result

# Optional layout/asset export for exact-geometry visual review when no
# graphical display is available. It is NOT a Godot framebuffer capture.
func _layout_data(n:Node)->Dictionary:
	var item:Dictionary={}
	if n is Control:
		if not n.is_visible_in_tree():return {}
		var rect:Rect2=n.get_global_rect()
		item={"kind":n.get_class(),"rect":[rect.position.x,rect.position.y,rect.size.x,rect.size.y],"clip":n.clip_contents}
		var skin:StyleBox=null
		if n is PanelContainer:skin=n.get_theme_stylebox("panel")
		if n is Button:skin=n.get_theme_stylebox("disabled" if n.disabled else "normal")
		if skin is StyleBoxTexture:
			item["texture"]=skin.texture.resource_path
			item["insets"]=[skin.get_texture_margin(SIDE_LEFT),skin.get_texture_margin(SIDE_TOP),skin.get_texture_margin(SIDE_RIGHT),skin.get_texture_margin(SIDE_BOTTOM)]
		elif skin is StyleBoxFlat:
			item["fill"]=skin.bg_color.to_html()
			item["edge"]=skin.border_color.to_html()
		if n is Label or n is Button:
			item["text"]=n.text
			item["fontSize"]=n.get_theme_font_size("font_size")
			item["fontColor"]=n.get_theme_color("font_disabled_color" if n is Button and n.disabled else "font_color").to_html()
			item["rtl"]=n.is_layout_rtl()
		if n is Label:
			item["align"]=n.horizontal_alignment
			item["lines"]=n.get_visible_line_count()
		if n is TextureRect and is_instance_valid(n.texture):
			item["image"]=n.texture.resource_path
			item["stretch"]=n.stretch_mode
			item["modulate"]=n.modulate.to_html()
		if n is Button and is_instance_valid(n.icon):item["icon"]=n.icon.resource_path
		item["children"]=[]
		for c in n.get_children():
			var child:=_layout_data(c)
			if not child.is_empty():item.children.append(child)
	return item

func _save_layout(n:Control,filename:String)->void:
	var folder:=OS.get_environment("LOTV_UI_GEOMETRY_DIR")
	if folder.is_empty():return
	DirAccess.make_dir_recursive_absolute(folder)
	var file:=FileAccess.open(folder.path_join(filename+".json"),FileAccess.WRITE)
	assert(file!=null)
	file.store_string(JSON.stringify(_layout_data(n),"  "))

func _run()->void:
	var hero:=H.new()
	root.add_child(hero)
	var fake={"schemaVersion":1,"hero":"road-companion","revision":1,"serverTimeMs":1800000000000,"homeTier":3,"minimumHome":2,"chapterComplete":true,"recruitAvailable":false,"level":1,"maxLevel":3,"lockedCompanions":2,"training":null,"trainingDurationMs":H.DURATIONS[1],"receipt":null}
	assert(H.valid_snapshot(fake))
	var store:=S.new()
	root.add_child(store)
	var price={"gold":10,"wood":20,"stone":30,"marble":0}
	var snapshot={"ownSeat":0,"plots":[{"homeTier":1,"farmTier":0}],"resources":{"gold":100,"wood":400,"stone":400,"marble":80,"wheat":0},"catalog":{"home":[price,price],"farm":[price],"expand":price},"starterPack":{"version":1,"claimed":false,"resources":{"gold":300,"wood":250,"stone":300,"marble":40,"wheat":100}}}
	snapshot.market={"version":1,"unlocked":true,"maxTradesPerDay":20,"remaining":20,"goods":{"wheat":{"quantity":25,"buyGold":14,"sellGold":6},"wood":{"quantity":20,"buyGold":16,"sellGold":8},"stone":{"quantity":20,"buyGold":20,"sellGold":10},"marble":{"quantity":10,"buyGold":24,"sellGold":12}}}
	var cases:=0
	for size in [Vector2i(720,1600),Vector2i(720,1280),Vector2i(540,1200),Vector2i(1080,2400)]:
		root.size=size
		for lang in ["ar","en"]:
			TranslationServer.set_locale("ar_SA" if lang=="ar" else "en")
			store.show()
			store.present(snapshot,lang,false)
			for tab in 4:
				store._choose(tab)
				await _settle()
				assert(store.tabs.get_child_count()==4 and store.cards.columns==2)
				assert(store.cards.get_child_count()==(6 if tab==1 else 2))
				_inside(store.heading,root.get_visible_rect())
				_inside(store.close_button,root.get_visible_rect())
				for i in 4:
					var b:Button=store.tabs.get_child(i)
					_inside(b,root.get_visible_rect())
					_coherent(b)
					assert(b.get_theme_stylebox("normal").texture==(R.SELECTED if i==tab else R.NORMAL))
				for b in _buttons(store):
					_coherent(b)
				assert(store.receipt==snapshot)
				if size==Vector2i(720,1600):_save_layout(store,"store-%d-%s"%[tab,lang])
				cases+=1
			store.hide()
			hero.language=lang
			hero.layout_direction=Control.LAYOUT_DIRECTION_RTL if lang=="ar" else Control.LAYOUT_DIRECTION_LTR
			hero.heading.text="الأبطال" if lang=="ar" else "Heroes"
			hero.close_button.text="إغلاق" if lang=="ar" else "Close"
			hero.help_button.text="مساعدة" if lang=="ar" else "Help"
			hero.snapshot=fake.duplicate(true)
			hero.show()
			for slot in 4:
				hero._choose_slot(slot)
				await _settle()
				_inside(hero.heading,root.get_visible_rect())
				_inside(hero.close_button,root.get_visible_rect())
				_inside(hero.help_button,root.get_visible_rect())
				assert(hero.roster.get_child_count()==5 and hero.roster.get_child(4)==hero.collection and hero.collection is Label)
				assert(hero.collection.text==("المملوك\n1 من 4" if lang=="ar" else "Owned\n1 / 4"))
				assert(hero.collection.text_direction==(Control.TEXT_DIRECTION_RTL if lang=="ar" else Control.TEXT_DIRECTION_LTR))
				assert(hero.roster.get_global_rect().encloses(hero.collection.get_global_rect()))
				if hero.roster_scroll.size.x>=680:_inside(hero.collection,hero.roster_scroll.get_global_rect())
				for i in 4:
					var b:Button=hero.roster.get_child(i)
					assert(b.size.x>=120 and b.size.y>=100)
					if i==slot:_inside(b,hero.roster_scroll.get_global_rect())
					assert(b.get_theme_stylebox("normal").texture==(HS.SELECTED if i==slot else HS.NORMAL))
				for b in _buttons(hero):_coherent(b)
				assert(hero.snapshot==fake)
				if size==Vector2i(720,1600):_save_layout(hero,"hero-%d-%s"%[slot,lang])
				cases+=1
			if size==Vector2i(720,1600):
				hero.trial_unlock_button.pressed.emit()
				assert(hero.trial_claimed and hero.trial_unlock_button.disabled and not hero.trial_attack_button.disabled)
				assert(hero.snapshot==fake and hero.collection.text==("المملوك\n1 من 4" if lang=="ar" else "Owned\n1 / 4"))
				for i in range(1,4):
					var card:Button=hero.roster.get_child(i)
					assert(card.text.ends_with("\n"+("تجربة مجانية" if lang=="ar" else "Free practice")))
				var unowned:Dictionary=fake.duplicate(true)
				unowned.merge({"revision":0,"level":0,"recruitAvailable":true,"trainingDurationMs":0},true)
				assert(H.valid_snapshot(unowned))
				hero.snapshot=unowned.duplicate(true)
				hero._choose_slot(0)
				assert(hero.trial_claimed and hero.snapshot==unowned)
				assert(hero.collection.text==("المملوك\n0 من 4" if lang=="ar" else "Owned\n0 / 4"))
				hero.clear_session()
			else:
				hero.close()
	assert(cases==64)
	assert(R.panel_style()==R.panel_style())
	assert(R.button_style(R.NORMAL)==R.button_style(R.NORMAL))
	print("PASS Royal window R4: 64 real bilingual Control layouts; 4 viewport sizes, 4 store tabs, 4 hero roster slots; distinct states, shared nine-slice skin, close/help visible, receipts unchanged")
	quit(0)
