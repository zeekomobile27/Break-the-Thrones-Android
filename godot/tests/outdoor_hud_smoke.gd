extends SceneTree
const HUD=preload("res://scripts/strategy/outdoor_royal_hud.gd")
var actions:Array[String]=[]
func _initialize()->void:
	call_deferred("_run")
func _tap(p:Vector2)->void:
	for pressed in [true,false]:
		var e:=InputEventMouseButton.new()
		e.button_index=MOUSE_BUTTON_LEFT
		e.position=p
		e.global_position=p
		e.pressed=pressed
		root.push_input(e)

func _assert_hud_actual(hud:Control)->void:
	var settings:Rect2=hud.buttons.settings.get_global_rect()
	var top:Rect2=hud.hud_top
	var bottom:Rect2=hud.hud_bottom
	var u:float=hud.unit
	assert(top.encloses(settings),"settings outside real top strip")
	assert(settings.position.x>=hud.size.x-82*u,"settings overlaps resource column")
	var previous:=Rect2()
	for i in HUD.BOTTOM_KEYS.size():
		var b:Button=hud.buttons[HUD.BOTTOM_KEYS[i]]
		var rect:=b.get_global_rect()
		assert(bottom.encloses(rect),"footer icon outside screen: "+str(b.name))
		assert(not previous.intersects(rect),"footer hit boxes collided")
		assert(absf(rect.position.x-hud.size.x*i/5.0)<.1,"locale moved footer icon: "+str(b.name))
		previous=rect

func _run()->void:
	TranslationServer.set_locale("ar_SA")
	var hud=HUD.new()
	root.add_child(hud)
	hud.setup()
	hud.action_requested.connect(func(key:String):actions.append(key))
	for dims in [Vector2(360,800),Vector2(540,1200),Vector2(720,1600)]:
		hud.size=dims
		hud._layout()
		assert(hud.layout_ready)
		_assert_hud_actual(hud)
		assert(hud.hud_top.end.y<hud.hud_bottom.position.y)
		assert(hud.status_rect.end.y<hud.hud_bottom.position.y)
		assert(hud.mouse_filter==Control.MOUSE_FILTER_IGNORE)
		assert(hud.top_block.mouse_filter==Control.MOUSE_FILTER_STOP)
		assert(hud.bottom_block.mouse_filter==Control.MOUSE_FILTER_STOP)
		var previous:=Rect2()
		for key in HUD.BOTTOM_KEYS:
			var b:Button=hud.buttons[key]
			var r:=Rect2(b.position,b.size)
			assert(hud.hud_bottom.encloses(r))
			assert(not previous.intersects(r))
			assert(b.size.y>=44)
			previous=r
	assert(hud.resources.is_empty())
	assert(hud.buttons.castle.disabled and hud.buttons.heroes.disabled)
	hud.apply_receipt({"gold":128,"wood":355,"stone":251,"marble":12},"Test",2,"Valley",16,true,false)
	assert(hud.resources.gold==128 and hud.member_count==16)
	assert(not hud.buttons.heroes.disabled and not hud.buttons.tasks.disabled and hud.buttons.bag.disabled)
	hud._pressed("heroes")
	assert(actions==["heroes"])
	hud._pressed("castle")
	hud._pressed("market")
	hud._pressed("tasks")
	assert(actions==["heroes","castle","market","tasks"])
	hud._pressed("settings")
	assert(hud.modal.visible)
	hud.language_changed("en")
	assert(hud.buttons.castle.accessibility_name=="My castle")
	assert(hud.modal_buttons.logout.text=="Sign out")
	hud.language_changed("ar")
	assert(hud.buttons.castle.accessibility_name=="قلعتي")
	hud._modal_pressed("refresh")
	assert(actions.back()=="refresh")
	hud.apply_receipt({},"",-1,"",0,false,true)
	var count:=actions.size()
	hud._modal_pressed("refresh")
	hud._pressed("castle")
	hud._pressed("tasks")
	hud._pressed("heroes")
	assert(actions.size()==count and hud.resources.is_empty())
	hud.hide_modal()
	assert(not hud.modal.visible)
	# Actual phone viewport and canvas_items/expand scaling. Arabic system
	# locale and English UI are independent; neither may mirror controls.
	root.content_scale_mode=Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect=Window.CONTENT_SCALE_ASPECT_EXPAND
	root.content_scale_size=Vector2i(720,1280)
	hud.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hud.apply_receipt({"gold":128,"wood":355,"stone":251,"marble":12},"Test",2,"Valley",16,true,false)
	for physical in [Vector2i(720,1600),Vector2i(540,1200),Vector2i(1080,2400)]:
		root.size=physical
		await process_frame
		await process_frame
		assert(hud.size.distance_to(root.get_visible_rect().size)<.1)
		for sys_locale in ["ar_SA","en_US"]:
			TranslationServer.set_locale(sys_locale)
			await process_frame
			for game_language in ["ar","en"]:
				hud.language_changed(game_language)
				await process_frame
				_assert_hud_actual(hud)
				var s:Vector2=root.get_final_transform()*hud.buttons.settings.get_global_rect().get_center()
				_tap(s)
				assert(hud.modal.visible,"actual settings tap missed on RTL/scaled phone")
				await process_frame
				await process_frame
				assert(hud.modal.get_global_rect().size.y<hud.size.y*.65,"First open settings wraps beyond safe height")
				hud.set_quality_caption("الجودة: متوازنة" if game_language=="ar" else "Graphics: Balanced")
				var quality:Button=hud.modal_buttons.quality
				assert(hud.modal.get_global_rect().encloses(quality.get_global_rect()))
				_tap(root.get_final_transform()*quality.get_global_rect().get_center())
				assert(actions.back()=="quality" and hud.modal.visible)
				hud.hide_modal()
				for key in ["castle","market","heroes","tasks"]:
					var a:Vector2=root.get_final_transform()*hud.buttons[key].get_global_rect().get_center()
					_tap(a)
					assert(actions.back()==key,"actual footer tap missed: "+key)
	print("PASS: shared royal bars portrait geometry, AR/EN, server receipts, locked future features and live routes")
	quit(0)
