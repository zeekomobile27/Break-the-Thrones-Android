extends SceneTree
const ARC=preload("res://scripts/strategy/context_arc.gd")
var arc:Control
var selected:String=""
var closes:int=0

func _initialize()->void:
	call_deferred("_run")

func _act(key:String)->void:selected=key
func _closed()->void:closes+=1

func _actions(count:int)->Array[Dictionary]:
	var src:Array[Dictionary]=[
		{"id":"details","ar":"التفاصيل","en":"Details","icon":"details"},
		{"id":"upgrade","ar":"ترقية","en":"Upgrade","icon":"upgrade"},
		{"id":"expand","ar":"توسيع الأرض","en":"Expand land","icon":"expand"},
		{"id":"hire","ar":"استئجار العمال","en":"Hire workers","icon":"hire"},
		{"id":"collect","ar":"جمع الموارد","en":"Collect stock","icon":"collect"},
	]
	var subset:Array[Dictionary]=[]
	for i in count:subset.append(src[i])
	return subset

func _assert_layout(available:Rect2,obstacles:Array,count:int)->void:
	assert(arc.is_open(),"arc unexpectedly closed")
	assert(arc.layout_boxes.size()==count)
	for i in count:
		var b:Rect2=arc.layout_boxes[i]
		assert(available.encloses(b),"outside play area: "+str(b))
		for j in i:
			assert(not b.intersects(arc.layout_boxes[j]),"overlap at "+str(i))
		for obs in obstacles:
			assert(not b.intersects(obs),"obstacle overlap "+str(b))
		var closest:Vector2=arc.spotlight_center.clamp(b.position,b.end)
		assert(closest.distance_to(arc.spotlight_center)>arc.spotlight_radius*.35)
		var control:Control=arc._cards[i]
		var label:Label=control.get_child(1)
		var expected:Rect2=Rect2(arc.get_global_transform()*b.position,b.size)
		var actual:Rect2=control.get_global_rect()
		assert(actual.position.distance_to(expected.position)<.1,"actual action rect shifted from layout: "+str(actual)+" vs "+str(expected))
		assert(actual.size.distance_to(expected.size)<.1,"actual action min-size differs from layout")
		assert(actual.grow(.1).encloses(control.get_child(0).get_global_rect()),"action icon exceeds its click area")
		assert(actual.grow(.1).encloses(label.get_global_rect()),"action label exceeds its click area")
		assert(label.get_minimum_size().y<=label.size.y+.1,"label text height exceeds actual bounds")
		assert(label.get_minimum_size().x<=label.size.x+.1,"label text width exceeds actual bounds")
		assert(label.size.x<=b.size.x+.1)
		assert(label.get_visible_line_count()>=1)
		assert(label.get_line_count()<=2,"translation wraps into more than 2 lines: "+label.text)
		assert(label.get_visible_line_count()==label.get_line_count(),"translated action label is clipped: "+label.text)

func _touch(index:int,p:Vector2,down:bool)->void:
	var e:=InputEventScreenTouch.new()
	e.index=index
	e.position=p
	e.pressed=down
	root.push_input(e)

func _mouse(p:Vector2,down:bool)->void:
	var e:=InputEventMouseButton.new()
	e.button_index=MOUSE_BUTTON_LEFT
	e.position=p
	e.global_position=p
	e.pressed=down
	root.push_input(e)

func _run()->void:
	# Simulate the Android device locale reported by the user's screenshots.
	# Previous tests merely passed Arabic strings on an English/LTR device.
	TranslationServer.set_locale("ar_SA")
	var layer:=CanvasLayer.new()
	root.add_child(layer)
	arc=ARC.new()
	layer.add_child(arc)
	arc.chosen.connect(_act)
	arc.dismissed.connect(_closed)
	await process_frame
	var n:=0
	var start:=Time.get_ticks_msec()
	for screen in [Vector2(360,640),Vector2(720,1280),Vector2(720,1600),Vector2(1080,1920),Vector2(393,873)]:
		arc.size=screen
		var u:float=screen.x/720
		var room:=Rect2(Vector2(0,126*u),Vector2(screen.x,screen.y-228*u))
		var obs:Array[Rect2]=[
			Rect2(Vector2(9*u,room.position.y+24*u),Vector2(70*u,324*u)),
			Rect2(Vector2(screen.x-79*u,room.position.y+24*u),Vector2(70*u,324*u)),
		]
		var c:=room.get_center()
		for pos in [c,room.position+Vector2(8,8),Vector2(room.end.x-8,room.position.y+8),Vector2(8,room.end.y-8),room.end-Vector2(8,8),Vector2(room.get_center().x,room.position.y+8),Vector2(room.get_center().x,room.end.y-8),Vector2(8,room.get_center().y),Vector2(room.end.x-8,room.get_center().y)]:
			for count in [1,2,3,5]:
				var focal:=Rect2(pos-Vector2(44,50)*u,Vector2(88,100)*u)
				for lang in ["en","ar"]:
					arc.open(focal,room,_actions(count),lang,obs)
					await process_frame
					_assert_layout(room,obs,count)
					if pos==c and count==3:
						assert(absf(wrapf(arc.arc_direction+PI*.5,-PI,PI))<.1,"default arc must be upward")
					if pos==c and count==2:
						assert(arc.layout_boxes[0].get_center().distance_to(arc.layout_boxes[1].get_center())<=125*u+.1,"neutral pair must remain compact")
					arc.close()
					n+=1
					# Free nodes queued for deletion and update font label layout.
					await process_frame
	# Enormous selected building near all edges still leaves a usable arc;
	# the dim layer's feather preserves the focal center.
	arc.size=Vector2(720,1280)
	var available:=Rect2(0,126,720,1052)
	arc.open(Rect2(90,250,510,730),available,_actions(5),"ar",[])
	await process_frame
	_assert_layout(available,[],5)
	arc.close()
	# User's 720x1600 portrait report: a large object must not space the
	# same two icons farther apart solely because it has a larger spotlight.
	# Preserve the 68px art and a 108x120 touch target for the default arc.
	arc.size=Vector2(720,1600)
	var tall:=Rect2(0,153,720,1345)
	var hud:Array[Rect2]=[Rect2(9,177,70,324),Rect2(641,177,70,324)]
	for focal in [Rect2(300,700,120,120),Rect2(255,710,220,230),Rect2(100,620,150,200),Rect2(245,650,300,320),Rect2(90,250,510,730)]:
		for lang in ["ar","en"]:
			for count in [2,3]:
				arc.open(focal,tall,_actions(count),lang,hud)
				await process_frame
				_assert_layout(tall,hud,count)
				for i in range(1,count):
					var gap:float=arc.layout_boxes[i].get_center().distance_to(arc.layout_boxes[i-1].get_center())
					assert(gap<=125.0,"overspaced pair or trio: "+str(gap))
				for button in arc._cards:
					assert(button.size.distance_to(Vector2(108,120))<.1,"compact layout reduced tap target unnecessarily")
					assert(button.get_child(0).size.distance_to(Vector2(68,68))<.1,"artwork was shrunk to hide spacing problem")
				arc.close()
				n+=1
	# Real GUI input path: selected sequence is triggered only by release
	# inside a button; outside press/release clears without an action.
	root.size=Vector2i(720,1280)
	var cam:=Camera3D.new()
	root.add_child(cam)
	cam.make_current()
	var projected:=ARC.project_aabb(cam,AABB(Vector3(-1,-1,-5),Vector3(2,2,2)))
	assert(projected.has_area() and root.get_visible_rect().encloses(projected))
	assert(not ARC.project_aabb(cam,AABB(Vector3(-1,-1,1),Vector3(2,2,2))).has_area())
	var close_up:=ARC.project_aabb(cam,AABB(Vector3(-1,-1,-1),Vector3(2,2,2)))
	assert(close_up.has_area() and root.get_visible_rect().encloses(close_up))
	arc.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	await process_frame
	arc.open(Rect2(310,560,100,100),available,_actions(3),"ar",[])
	await process_frame
	var tap:Vector2=arc.layout_boxes[1].get_center()
	_touch(0,tap,true)
	assert(selected=="")
	_touch(0,tap,false)
	assert(selected=="upgrade" and not arc.is_open(),"touch emulation chose "+selected)
	selected=""
	arc.open(Rect2(310,560,100,100),available,_actions(3),"en",[])
	await process_frame
	_mouse(Vector2(3,3),true)
	_mouse(Vector2(3,3),false)
	assert(not arc.is_open() and selected=="" and closes>=1)
	var acts:=_actions(3)
	acts[1].disabled=true
	arc.open(Rect2(310,560,100,100),available,acts,"en",[])
	await process_frame
	tap=arc.layout_boxes[1].get_center()
	_mouse(tap,true)
	_mouse(tap,false)
	assert(arc.is_open() and selected=="","disabled contextual action must not trigger")
	arc.close()
	# Test the actual tall Android viewport, with canvas_items+expand scaling.
	# Push raw embedder-space events (not synthetic calls to _act or guessed
	# boxes), after idle layout and using each visible card's real position.
	root.content_scale_mode=Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect=Window.CONTENT_SCALE_ASPECT_EXPAND
	root.content_scale_size=Vector2i(720,1280)
	for physical in [Vector2i(720,1600),Vector2i(540,1200),Vector2i(1080,2400)]:
		root.size=physical
		await process_frame
		await process_frame
		var rect:Rect2=root.get_visible_rect()
		assert(rect.size.y>1280 and arc.size.distance_to(rect.size)<.1,"phone canvas did not expand")
		var play:=Rect2(0,153,rect.size.x,rect.size.y-255)
		for system_locale in ["ar_SA","en_US"]:
			TranslationServer.set_locale(system_locale)
			await process_frame
			for lang in ["ar","en"]:
				for point in [Vector2(180,640),Vector2(rect.end.x-16,play.end.y-25),Vector2(8,play.position.y+20)]:
					selected=""
					arc.open(Rect2(point-Vector2(40,40),Vector2(80,80)),play,_actions(1 if point.x<10 else 3),lang,[])
					await process_frame
					_assert_layout(play,[],1 if point.x<10 else 3)
					var card:Control=arc._cards[0]
					var physical_tap:Vector2=root.get_final_transform()*card.get_global_rect().get_center()
					_touch(0,physical_tap,true)
					_touch(0,physical_tap,false)
					assert(selected=="details" and not arc.is_open(),"scaled actual Android touch missed card: "+str(physical_tap))
					n+=1
	print("PASS ",n+1," portrait/context layouts including extreme corner, bilingual labels, actual touch/click/dismiss/disabled, default upward arc; elapsed ", (Time.get_ticks_msec()-start), "ms")
	quit()
