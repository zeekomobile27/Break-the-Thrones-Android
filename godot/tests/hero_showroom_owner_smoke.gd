extends SceneTree
const PANEL=preload("res://scripts/strategy/hero_panel.gd")
const START=1800000000000
class FakeSession extends Node:
	var progress:=0
	var level:=0
	var home:=1
	var chapter:=false
	var training:Variant=null
	var now:=START
	var last_req:Dictionary={}
	var fail_once:=false
	func hero_request(req:Dictionary)->Dictionary:
		await get_tree().process_frame
		var receipt:Variant=null
		if req.action!="open":
			last_req=req.duplicate()
			if fail_once:
				fail_once=false
				return {"ok":false,"error":"NETWORK_ERROR"}
			assert(req.expectedRevision==progress)
			match req.action:
				"recruit":assert(home>=2 and chapter);level=1
				"start_training":training={"startedAtMs":now,"readyAtMs":now+PANEL.DURATIONS[level],"targetLevel":level+1}
				"finish_training":assert(now>=training.readyAtMs);level=training.targetLevel;training=null
			progress+=1
			receipt={"requestId":req.requestId,"action":req.action,"replayed":false}
		var active:Variant=null
		if training!=null:active={ "startedAtMs":training.startedAtMs,"readyAtMs":training.readyAtMs,"targetLevel":training.targetLevel,"ready":now>=training.readyAtMs,"remainingMs":maxi(0,training.readyAtMs-now)}
		return {"ok":true,"hero":{"schemaVersion":1,"hero":"road-companion","revision":progress,"serverTimeMs":now,"homeTier":home,"minimumHome":2,"chapterComplete":chapter,"recruitAvailable":level==0 and home>=2 and chapter,"level":level,"maxLevel":3,"lockedCompanions":2,"training":active,"trainingDurationMs":PANEL.DURATIONS.get(level,0) if training==null else 0,"receipt":receipt}}

func _initialize()->void:call_deferred("_run")
func _settle()->void:
	for i in 4:await process_frame
const IMAGE=preload("res://scripts/strategy/hero_living_portrait.gd")
const PINNED_POINTS=[
	[Vector2(.605,.20),Vector2(.35,.485),Vector2(.88,.445),Vector2(.32,.91),Vector2(.79,.985)],
	[Vector2(.50,.09),Vector2(.60,.36),Vector2(.26,.47),Vector2(.30,.96),Vector2(.64,.96)],
	[Vector2(.43,.09),Vector2(.75,.46),Vector2(.14,.48),Vector2(.11,.98),Vector2(.72,.98)],
	[Vector2(.34,.12),Vector2(.16,.45),Vector2(.55,.43),Vector2(.135,.96),Vector2(.525,.98)]
]
var folder:=""
var review_height:=1600
func _wait_portrait(panel:Control)->void:
	var end:=Time.get_ticks_msec()+20000
	while Time.get_ticks_msec()<end:
		if is_instance_valid(panel.preview) and panel.preview.ready_for_display and is_instance_valid(panel.preview.hall_camera):return
		await create_timer(.05).timeout
	assert(false,"Actual portrait or approved hall unavailable")
func _snap(file:String)->Image:
	if folder.is_empty() or DisplayServer.get_name()=="headless":return null
	for i in 3:
		await process_frame
		await RenderingServer.frame_post_draw
	var pic:=root.get_texture().get_image()
	assert(pic.get_size()==Vector2i(720,review_height))
	assert(pic.save_png(folder.path_join(file))==OK)
	return pic
func _diff_region(a:Image,b:Image,rect:Rect2)->int:
	var changes:=0
	var r:=Rect2i(rect).intersection(Rect2i(Vector2i.ZERO,a.get_size()))
	for y in range(r.position.y,r.end.y,2):
		for x in range(r.position.x,r.end.x,2):
			var c:=a.get_pixel(x,y)
			var d:=b.get_pixel(x,y)
			if absf(c.r-d.r)+absf(c.g-d.g)+absf(c.b-d.b)>.045:changes+=1
	return changes
func _hall_pixels(view:Control)->PackedByteArray:
	assert(view.hall_viewport.render_target_update_mode==SubViewport.UPDATE_DISABLED,"Hall must not render continuously")
	var atlas:Image=view.hall_viewport.get_texture().get_image()
	assert(atlas!=null and not atlas.is_empty() and atlas.get_size()==view.hall_viewport.size,"Cached hall image missing")
	# A blank clear-color image is not a valid cached hall. Check native
	# pixels across the actual render target, not just its texture object.
	var origin:=atlas.get_pixel(0,0)
	var varied:=0
	for y in range(0,atlas.get_height(),maxi(1,atlas.get_height()/20)):
		for x in range(0,atlas.get_width(),maxi(1,atlas.get_width()/20)):
			var c:=atlas.get_pixel(x,y)
			if absf(c.r-origin.r)+absf(c.g-origin.g)+absf(c.b-origin.b)>.08:varied+=1
	assert(varied>=10,"Hall capture blank or without scene geometry")
	return atlas.get_data()

func _run()->void:
	folder=OS.get_environment("LOTV_VISUAL_REVIEW_DIR")
	if not folder.is_empty():DirAccess.make_dir_recursive_absolute(folder)
	if OS.get_environment("LOTV_VISUAL_VIEWPORT_HEIGHT")=="1280":review_height=1280
	root.size=Vector2i(720,review_height)
	var fake:=FakeSession.new()
	fake.home=2
	fake.chapter=true
	fake.level=1
	fake.progress=1
	root.add_child(fake)
	var panel:=PANEL.new()
	root.add_child(panel)
	panel.open_for(fake,"ar")
	await _wait_portrait(panel)
	await _settle()
	var view:Control=panel.preview
	assert(root.disable_3d and view.hall_viewport.own_world_3d)
	assert(view.hall.find_children("*","MeshInstance3D",true,false).size()==13)
	assert(view.hall.has_node("CurvedDistantOpening"))
	assert(panel.hero_stage_holder.has_node("HeroOrnateStageBorder"))
	assert(panel.body.has_node("HeroReadinessAndGearFooter"))
	assert(panel.hero_stage_holder.get_node("HeroCentralPreview").size.x>=panel.hero_stage_holder.size.x-1)
	assert(view.hall_camera.projection==Camera3D.PROJECTION_ORTHOGONAL and absf(view.hall_camera.h_offset+.032)<.0001)
	assert(view.find_children("*","Skeleton3D",true,false).is_empty())
	assert(not view.has_method("_rotate_display") and not view.has_method("toggle_walk"))
	var cam:Transform3D=view.hall_camera.transform
	var hall:Node3D=view.hall
	var capture_count:int=view.hall_capture_count
	var hall_pixels:=PackedByteArray()
	for slot in 4:
		panel._choose_slot(slot)
		await _settle()
		assert(panel.preview==view and view.hall==hall and view.hall_camera.transform==cam and view.hall_capture_count==capture_count)
		var bounds:Rect2=view.portrait.get_global_rect()
		assert(view.get_global_rect().encloses(bounds))
		assert(view.selected_texture.get_size()==(Vector2(1312,1199) if slot==0 else Vector2(1024,1536)))
		assert(view.selected_motion_mask is Texture2D and view.selected_motion_mask.get_size()==Vector2(512,512),"Exact per-portrait motion map missing")
		var motion_map:Image=view.selected_motion_mask.get_image()
		assert(not motion_map.is_empty())
		for point:Vector2 in PINNED_POINTS[slot]:
			var value:=motion_map.get_pixelv(Vector2i(point*511.0))
			assert(maxf(value.r,maxf(value.g,value.b))<.015,"Pinned face, hand, weapon or sole may not shift")
		var source:Rect2=view.portrait_source_rect
		var anchor:Vector2=source.position+source.size*IMAGE.BODY_ANCHORS[slot]
		assert(absf(anchor.y-view.podium_anchor.y)<1.0 and absf(anchor.x-view.podium_anchor.x)<view.size.x*.09)
		if slot==3:assert(source.size.x>=minf(view.size.x*.77,(view.podium_anchor.y-48.0)/(IMAGE.BODY_ANCHORS[3].y+IMAGE.PORTRAIT_PAD)*2.0/3.0)-1.0 and anchor.x>=view.size.x*.43)
		view.set_motion_active(false)
		view.portrait_material.set_shader_parameter("motion_time",.11)
		var frame_a:=await _snap("portrait-%d-phase0-ar.png"%slot)
		view.portrait_material.set_shader_parameter("motion_time",.87)
		var frame_b:=await _snap("portrait-%d-phase1-ar.png"%slot)
		if frame_a!=null:
			assert(_diff_region(frame_a,frame_b,bounds)>20,"Portrait must visibly animate in actual GL renderer")
			# Both fire and lightning must move at their actual sword regions.
			if slot in [0,2]:
				var blade:=Rect2(bounds.position+bounds.size*(Vector2(.42,.49) if slot==0 else Vector2(.14,.55)),bounds.size*(Vector2(.55,.24) if slot==0 else Vector2(.43,.44)))
				assert(_diff_region(frame_a,frame_b,blade)>5,"Blade effect did not animate in actual GL")
				print("PASS native portrait weapon effect slot=",slot)
			var cached_pixels:=_hall_pixels(view)
			if hall_pixels.is_empty():hall_pixels=cached_pixels
			else:assert(cached_pixels==hall_pixels,"Cached hall pixels changed across hero slots")
		view.set_motion_active(true)
	# Preserve two actual images of the fixed first portrait, not walk poses.
	panel._choose_slot(0)
	await _settle()
	view.set_motion_active(false)
	view.portrait_material.set_shader_parameter("motion_time",.11)
	await _snap("owner-portrait-phase0-ar.png")
	view.portrait_material.set_shader_parameter("motion_time",.87)
	await _snap("owner-portrait-phase1-ar.png")
	view.set_motion_active(true)
	panel.help_button.pressed.emit()
	await _settle()
	assert(not view.is_processing() and panel.hero_stage_holder.has_node("HeroDetailsOverlay"))
	assert(panel.hero_stage_holder.find_child("HeroMotion",true,false)==null)
	panel._show_detail("help")
	await _settle()
	assert(view.is_processing())
	panel.open_for(fake,"en")
	await _wait_portrait(panel)
	await _settle()
	await _snap("owner-portrait-phase0-en.png")
	panel.close()
	await _settle()
	assert(not root.disable_3d and not is_instance_valid(panel.preview) and not is_instance_valid(hall))
	assert(fake.last_req.is_empty() and panel.snapshot.level==1 and panel.snapshot.lockedCompanions==2)
	panel.queue_free()
	fake.queue_free()
	await _settle()
	await create_timer(.25).timeout
	print("PASS approved static showroom + exact four 2D living portraits, fixed orientation, animated sword FX and no receipt changes")
	quit()
