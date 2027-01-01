extends "res://tests/royal_window_skin_smoke.gd"
## Archived BTT production XML layout hierarchy; newly authored Godot Controls.
## Only actual LOTV data/routes are displayed, no old game systems or assets.
const D=preload("res://scripts/strategy/daily_life_panel.gd")
const B=preload("res://scripts/strategy/starter_pack_panel.gd")

func _fixture()->Dictionary:
	return {"resources":{"gold":500,"wood":400,"stone":400,"marble":80,"wheat":0},"dailyLife":{"version":1,"day":20000,"available":true,"reputation":4,"tasks":{"grain":{"goal":25,"rewardReputation":1,"progress":25,"claimed":false},"materials":{"goal":30,"rewardReputation":2,"progress":10,"claimed":false},"surplus":{"goal":1,"rewardReputation":1,"progress":0,"claimed":false}}},"starterPack":{"version":1,"claimed":false,"resources":{"gold":300,"wood":250,"stone":300,"marble":40,"wheat":100}}}

func _modal_shape(card:Control)->void:
	var view:=root.get_visible_rect()
	var rect:=card.get_global_rect()
	_inside(card,view)
	assert(absf(rect.size.x-view.size.x*.9)<3,str(rect))
	assert(absf(rect.size.y-view.size.y*.85)<3,str(rect))
	assert(rect.get_center().distance_to(view.get_center())<3)

func _run()->void:
	var daily:=D.new()
	root.add_child(daily)
	var bag:=B.new()
	root.add_child(bag)
	var hero:=H.new()
	root.add_child(hero)
	var data:=_fixture()
	var untouched:=data.duplicate(true)
	var hero_data={"schemaVersion":1,"hero":"road-companion","revision":1,"serverTimeMs":1800000000000,"homeTier":3,"minimumHome":2,"chapterComplete":true,"recruitAvailable":false,"level":1,"maxLevel":3,"lockedCompanions":2,"training":null,"trainingDurationMs":H.DURATIONS[1],"receipt":null}
	var checked:=0
	for size in [Vector2i(720,1600),Vector2i(720,1280),Vector2i(540,1200),Vector2i(1080,2400)]:
		root.size=size
		for lang in ["ar","en"]:
			TranslationServer.set_locale("ar_SA" if lang=="ar" else "en")
			daily.show()
			daily.present(data,lang,false,{})
			await _settle()
			_modal_shape(daily.card)
			assert(daily.mission_tabs.get_child_count()==3)
			assert(daily.permanent_button.disabled and not daily.active_daily_button.disabled)
			assert(not daily.claim_buttons.grain.disabled and daily.claim_buttons.materials.disabled)
			for key in ["grain","materials","surplus"]:
				var claim:Button=daily.claim_buttons[key]
				var row:Control=claim.get_parent()
				var pic:Control=row.get_child(0)
				var text_col:Control=row.get_child(1)
				assert(row is HBoxContainer and row.get_child_count()==3)
				assert(lang=="ar" and pic.global_position.x>claim.global_position.x or lang=="en" and pic.global_position.x<claim.global_position.x)
				assert(text_col.size.x>65)
				assert(row.get_global_rect().encloses(claim.get_global_rect()))
			_inside(daily.close_button,daily.card.get_global_rect())
			assert(daily.close_button.get_global_rect().size.x<daily.card.get_global_rect().size.x*.8)
			if size==Vector2i(720,1600):_save_layout(daily,"r5-missions-"+lang)
			daily.hide()
			checked+=1
			bag.present(data,lang,false,{})
			bag.show()
			await _settle()
			_modal_shape(bag.card)
			assert(bag.bag_grid.columns==2 and bag.bag_grid.get_child_count()==5)
			assert(not bag.claim.disabled)
			for b in [bag.claim,bag.refresh,bag.close_button,bag.store_button]:_inside(b,bag.card.get_global_rect())
			if size==Vector2i(720,1600):_save_layout(bag,"r5-bag-"+lang)
			bag.hide()
			checked+=1
			hero.language=lang
			hero.layout_direction=Control.LAYOUT_DIRECTION_RTL if lang=="ar" else Control.LAYOUT_DIRECTION_LTR
			hero.heading.text="الأبطال" if lang=="ar" else "Heroes"
			hero.close_button.text="إغلاق" if lang=="ar" else "Close"
			hero.help_button.text="مساعدة" if lang=="ar" else "Help"
			hero.snapshot=hero_data.duplicate(true)
			hero.show()
			hero._choose_slot(0)
			await _settle()
			assert(hero.roster_scroll is ScrollContainer and hero.roster.get_child_count()==5)
			for i in 4:assert(hero.roster.get_child(i) is Button)
			assert(hero.roster.get_child(4)==hero.collection and hero.collection is Label)
			assert(hero.collection.text.contains("1") and hero.collection.text.contains("4"))
			assert(hero.roster.get_global_rect().encloses(hero.collection.get_global_rect()))
			assert(hero.collection.global_position.x>=hero.roster.get_child(3).get_global_rect().end.x)
			assert(hero.roster_scroll.get_global_rect().end.y<=hero.stage.global_position.y+1)
			assert(hero.stage.get_global_rect().end.y<=hero.hero_footer.global_position.y+1)
			var stage:Control=hero.hero_stage_holder
			var left:Control=stage.get_node("HeroLeftActions")
			var right:Control=stage.get_node("HeroRightActions")
			var prev:Control=stage.get_node("HeroPrevious")
			var next:Control=stage.get_node("HeroNext")
			for c in [left,right,prev,next]:_inside(c,stage.get_global_rect())
			assert(left.global_position.x<right.global_position.x and prev.global_position.x<next.global_position.x)
			assert(left.get_child_count()==2 and right.get_child_count()==2)
			for b in _buttons(hero.body):_inside(b,hero.hero_footer.get_global_rect())
			hero._show_detail("readiness")
			await _settle()
			var overlay:Control=hero.hero_stage_holder.get_node("HeroDetailsOverlay")
			_inside(overlay,hero.hero_stage_holder.get_global_rect())
			assert(overlay.is_visible_in_tree())
			if size==Vector2i(720,1600):_save_layout(hero,"r5-hero-detail-"+lang)
			hero._show_detail("readiness")
			await _settle()
			assert(not hero.hero_stage_holder.has_node("HeroDetailsOverlay"))
			assert(hero.snapshot==hero_data)
			hero.close()
			checked+=1
	assert(checked==24 and data==untouched)
	print("PASS Archive layout R5: 24 bilingual native layouts, three modal families, four viewport sizes; exact source-derived 90x85 geometry, RTL horizontal quest rows, compact rail/stage/fixed footer, real receipt values unchanged")
	quit(0)
