extends SceneTree
## Real private-castle Missions button and panel, server-shaped story fixture.
## The fixture exists only in tests and never grants local game progression.
const PANEL=preload("res://scripts/strategy/story_panel.gd")
const CONT=preload("res://scripts/strategy/story_text.gd")
const START=1800000000000
class FakeSession extends VillageSession:
	var progress:=0
	var chosen:Array=[]
	var actual_home:=0
	var attempted:Dictionary={}
	var reject_once:=false
	var requests:=0
	func restore(_strategy_first:bool=false)->void:pass
	func story_request(action:Dictionary)->Dictionary:
		requests+=1
		await get_tree().process_frame
		var receipt:Variant=null
		if action.action=="choose":
			attempted=action.duplicate()
			if reject_once:
				reject_once=false
				return {"ok":false,"error":"NETWORK_ERROR"}
			assert(int(action.expectedRevision)==progress)
			assert(actual_home>=PANEL.LEVELS[progress])
			assert(action.choice in PANEL.CHOICES[progress])
			chosen.append({"beat":action.beat,"choice":action.choice})
			progress+=1
			receipt={"requestId":action.requestId,"beat":action.beat,"choice":action.choice,"replayed":false}
		var beat:Variant=null
		if progress<PANEL.IDS.size():
			beat={"id":PANEL.IDS[progress],"minimumHome":PANEL.LEVELS[progress],"available":actual_home>=PANEL.LEVELS[progress],"choices":PANEL.CHOICES[progress].duplicate()}
		return {"ok":true,"story":{"schemaVersion":1,"chapter":"heirs-oath","week":1,"revision":progress,"startedAtMs":START,"serverTimeMs":START,"nextChapterEarliestMs":START+PANEL.WEEK_MS,"complete":progress==PANEL.IDS.size(),"nextChapterPublished":false,"homeTier":actual_home,"beat":beat,"choices":chosen.duplicate(true),"receipt":receipt}}

func _initialize()->void:
	call_deferred("_run")

func _receipt(tier:int)->Dictionary:
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"Test Household","homeTier":tier,"farmTier":0,"expanded":false}
	var price:={"gold":10,"wood":10,"stone":10,"marble":0}
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":1,"memberCount":1,"ownSeat":44,"ownRevision":1,"resources":{"gold":500,"wood":400,"stone":400,"marble":80},"plots":plots,"catalog":{"home":[price,price,price,price,price],"farm":[price,price,price],"expand":price}}

func _settle()->void:
	for i in 4:await process_frame

func _find_button(node:Node,caption:String)->Button:
	if node is Button and node.text==caption:return node
	for c in node.get_children():
		var child:=_find_button(c,caption)
		if child!=null:return child
	return null


var output_dir:=""
var shots:Array[String]=[]

func _capture(name:String)->void:
	if output_dir.is_empty():return
	await RenderingServer.frame_post_draw
	var frame:Image=root.get_texture().get_image()
	assert(frame!=null and not frame.is_empty() and frame.get_width()>=300 and frame.get_height()>=500)
	var path:=output_dir.path_join(name+".png")
	assert(frame.save_png(path)==OK)
	var f:=FileAccess.open(path,FileAccess.READ)
	assert(f!=null and f.get_length()>10000)
	f.close()
	shots.append(path)

func _walking_actor(estate:Node3D)->Node3D:
	for r:Dictionary in estate.court_residents:
		if r.role=="walk":return r.node
	return null

func _snapshot_camera(court:Control)->Dictionary:
	var visible:Dictionary={}
	for key in court.buttons:visible[key]=court.buttons[key].visible
	return {"hud_mode":court.story_presentation_mode,"hud_visibility":visible,"transform":court.estate_camera.transform,"target":court.target,"view_target":court.view_target,"size":court.estate_camera.size,"view_zoom":court.view_zoom,"fov":court.estate_camera.fov,"projection":court.estate_camera.projection}

func _check_restore(court:Control,pre:Dictionary)->void:
	assert(court.estate_camera.transform.is_equal_approx(pre.transform))
	assert(court.target.is_equal_approx(pre.target) and court.view_target.is_equal_approx(pre.view_target))
	assert(is_equal_approx(court.estate_camera.size,pre.size) and is_equal_approx(court.view_zoom,pre.view_zoom))
	assert(court.estate_camera.fov==pre.fov and court.estate_camera.projection==pre.projection)
	assert(court.story_presentation_mode==pre.hud_mode)
	for key in pre.hud_visibility:assert(court.buttons[key].visible==pre.hud_visibility[key])

func _report_visual()->void:
	assert(shots.size()==4)
	var f:=FileAccess.open(output_dir.path_join("weekly_intro_review.json"),FileAccess.WRITE)
	assert(f!=null)
	f.store_string(JSON.stringify({"actual_scene":true,"actual_screenshots":shots,"actual_actor":true,"renderer":DisplayServer.get_name(),"camera_restored":true,"hud_restored":true,"rtl_ltr_verified":true,"no_progress_mutation":true,"full_retry_navigation_proof":"separate headless smoke","review_only":true,"visual_approved":false},"\t"))
	f.close()

func _run()->void:
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--output-dir="):output_dir=arg.trim_prefix("--output-dir=")
	if not output_dir.is_empty():
		assert(DisplayServer.get_name()!="headless" and output_dir.is_absolute_path())
		assert(DirAccess.make_dir_recursive_absolute(output_dir)==OK)
	root.content_scale_mode=Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect=Window.CONTENT_SCALE_ASPECT_EXPAND
	root.content_scale_size=Vector2i(720,1280)
	root.size=Vector2i(720,1600)
	var scene:Node=load("res://scenes/strategy/live_village.tscn").instantiate()
	var fake:=FakeSession.new()
	scene.session=fake
	scene.add_child(fake)
	scene.boot_snapshot=_receipt(0)
	root.add_child(scene)
	await _settle()
	assert(scene.world_ready and scene.private_view and scene.own_seat==44)
	var court:Control=scene.private_court
	var missions:Button=court.buttons.tasks
	missions.pressed.emit()
	await _settle()
	var panel:Control=court.story_panel
	assert(panel.visible and panel.story.revision==0 and not panel.intro_stage.active)
	var button:=_find_button(panel,"شاهد المشهد الافتتاحي ثلاثي الأبعاد")
	assert(button!=null)
	# No automatic camera change and no server request to watch the scene.
	var pre:=_snapshot_camera(court)
	var requests:=fake.requests
	var estate:Node3D=court.estate
	var actor_record:Dictionary={}
	for r:Dictionary in estate.court_residents:
		if r.role=="walk":actor_record=r
	assert(not actor_record.is_empty())
	var actor:Node3D=actor_record.node
	var actor_before:=actor.transform
	var record_before:=actor_record.duplicate()
	button.pressed.emit()
	assert(panel.intro_stage.active and estate.story_staged_resident==actor)
	assert(actor.find_children("*","Skeleton3D",true,false).size()==1)
	assert(court.estate_camera.current and court.estate_camera.transform.basis.is_equal_approx(pre.transform.basis))
	assert(court.estate_camera.fov==pre.fov and court.estate_camera.projection==pre.projection)
	assert(court.estate_camera.size>=court.ZOOM_MIN and court.estate_camera.size<=court.ZOOM_MAX)
	assert(court.target.x>=-court.PAN_LIMIT.x and court.target.x<=court.PAN_LIMIT.x and court.target.y>=-court.PAN_LIMIT.y and court.target.y<=court.PAN_LIMIT.y)
	assert(panel.panel.anchor_top>.5 and panel.lang=="ar")
	assert(court.story_presentation_mode and not court.buttons.tasks.visible)
	assert(panel.heading.layout_direction==Control.LAYOUT_DIRECTION_LTR and panel.heading.text_direction==Control.TEXT_DIRECTION_RTL and panel.heading.horizontal_alignment==HORIZONTAL_ALIGNMENT_RIGHT)
	var start:=actor.position
	await create_timer(.65).timeout
	assert(actor.position.distance_to(start)>.05)
	assert(actor_record.clock==record_before.clock and actor_record.target==record_before.target and actor_record.pause==record_before.pause)
	assert(fake.requests==requests and fake.progress==0 and scene.snapshot.resources.gold==500)
	if not output_dir.is_empty():
		var projected:Vector2=court.estate_camera.unproject_position(actor.global_position+Vector3(0,.75,0))
		var size:Vector2=root.get_visible_rect().size
		assert(projected.x>0 and projected.x<size.x and projected.y>0 and projected.y<size.y*.53,"opening actor must be visible above subtitles")
	await _capture("01-real-ar-opening")
	_find_button(panel,"متابعة الحوار").pressed.emit()
	await create_timer(.5).timeout
	assert(panel.line_index==1 and panel.intro_stage.active and actor._motion_state=="idle")
	await _capture("02-real-ar-salem")
	_find_button(panel,"العودة للقراءة العادية").pressed.emit()
	assert(not panel.intro_stage.active and estate.story_staged_resident==null)
	_check_restore(court,pre)
	assert(actor.transform.is_equal_approx(actor_before))
	assert(actor_record.clock==record_before.clock and actor_record.target==record_before.target and actor_record.pause==record_before.pause)
	assert(fake.requests==requests and panel.story.revision==0)

	# Revisit the same server-confirmed chapter in English. Explicit replay
	# starts at the first subtitle without changing server progress.
	panel.close()
	scene.language="en"
	scene._update_info()
	missions.pressed.emit()
	await _settle()
	assert(panel.lang=="en")
	pre=_snapshot_camera(court)
	actor_before=actor.transform
	requests=fake.requests
	_find_button(panel,"Watch the 3D opening scene").pressed.emit()
	assert(panel.line_index==0 and panel.intro_stage.active)
	assert(court.story_presentation_mode and not court.buttons.tasks.visible)
	assert(panel.heading.layout_direction==Control.LAYOUT_DIRECTION_LTR and panel.heading.text_direction==Control.TEXT_DIRECTION_LTR and panel.heading.horizontal_alignment==HORIZONTAL_ALIGNMENT_LEFT)
	await create_timer(.5).timeout
	await _capture("03-real-en-opening")
	# The actual desktop software renderer is much slower than headless.
	# The graphical branch proves four visual shots and restoration;
	# full retry/navigation assertions run separately in the headless test.
	if not output_dir.is_empty():
		_find_button(panel,"Return to reading").pressed.emit()
		assert(not panel.intro_stage.active and estate.story_staged_resident==null)
		_check_restore(court,pre)
		assert(actor.transform.is_equal_approx(actor_before))
		assert(fake.requests==requests and fake.progress==0 and scene.snapshot.resources.gold==500)
		# Isolated fixture advances to the verified inherited-home scene.
		# This is an actual scene render after the newly built dwelling.
		panel.close()
		fake.progress=1
		fake.chosen=[{"beat":"return","choice":"listen"}]
		fake.actual_home=1
		scene._strategy_ready(_receipt(1))
		scene.language="ar"
		scene._update_info()
		await _settle()
		missions.pressed.emit()
		await _settle()
		assert(panel.story.beat.id=="first-home" and panel.story.beat.available)
		estate=court.estate
		actor=_walking_actor(estate)
		assert(is_instance_valid(actor))
		pre=_snapshot_camera(court)
		actor_before=actor.transform
		requests=fake.requests
		_find_button(panel,"شاهد مشهد الدار ثلاثي الأبعاد").pressed.emit()
		assert(panel.intro_stage.active and estate.story_staged_resident==actor and actor._motion_state=="idle")
		var home_projected:Vector2=court.estate_camera.unproject_position(actor.global_position+Vector3(0,.75,0))
		assert(home_projected.x>0 and home_projected.x<root.get_visible_rect().size.x and home_projected.y>0 and home_projected.y<root.get_visible_rect().size.y*.53)
		await _capture("04-real-ar-dwelling")
		_find_button(panel,"العودة للقراءة العادية").pressed.emit()
		assert(not panel.intro_stage.active and estate.story_staged_resident==null)
		_check_restore(court,pre)
		assert(actor.transform.is_equal_approx(actor_before) and fake.requests==requests and panel.story.revision==1)
		_report_visual()
		print("PASS four actual graphical weekly scene captures and exact restoration; visual inspection required")
		scene.queue_free()
		quit(0)
		return
	_find_button(panel,"Continue dialogue").pressed.emit()
	_find_button(panel,"Continue dialogue").pressed.emit()
	fake.reject_once=true
	_find_button(panel,"Listen to my father's counsel").pressed.emit()
	assert(not panel.intro_stage.active and estate.story_staged_resident==null)
	_check_restore(court,pre)
	assert(actor.transform.is_equal_approx(actor_before))
	await _settle()
	assert(panel.story.revision==0 and fake.progress==0 and not panel.pending.is_empty())
	var request_id:String=panel.pending.requestId
	_find_button(panel,"Retry").pressed.emit()
	await _settle()
	assert(fake.attempted.requestId==request_id and fake.progress==1 and panel.story.revision==1)
	assert(_find_button(panel,"Watch the 3D opening scene")==null)
	assert(scene.snapshot.resources.gold==500 and scene.snapshot.ownRevision==1)
	# With the real inherited home ready, the next scene uses Salem waiting
	# at the proven courtyard path. No repeated approach animation or write.
	panel.close()
	fake.actual_home=1
	scene._strategy_ready(_receipt(1))
	await _settle()
	missions.pressed.emit()
	await _settle()
	assert(panel.story.beat.id=="first-home" and panel.story.beat.available)
	estate=court.estate
	actor=_walking_actor(estate)
	assert(is_instance_valid(actor))
	pre=_snapshot_camera(court)
	actor_before=actor.transform
	requests=fake.requests
	var dwelling:=_find_button(panel,"Watch the 3D dwelling scene")
	assert(dwelling!=null)
	dwelling.pressed.emit()
	assert(panel.intro_stage.active and estate.story_staged_resident==actor and actor._motion_state=="idle")
	assert(court.estate_camera.transform.basis.is_equal_approx(pre.transform.basis))
	var waiting_position:=actor.position
	await create_timer(.25).timeout
	assert(actor.position.is_equal_approx(waiting_position))
	_find_button(panel,"Continue dialogue").pressed.emit()
	assert(panel.line_index==1 and panel.intro_stage.active)
	_find_button(panel,"Return to reading").pressed.emit()
	assert(not panel.intro_stage.active and estate.story_staged_resident==null)
	_check_restore(court,pre)
	assert(actor.transform.is_equal_approx(actor_before) and fake.requests==requests and panel.story.revision==1)
	print("PASS actual inherited-home 3D scene, stationary Salem, previous confirmed choice and exact restoration")
	# Force the test fixture into a new verified chapter state solely to
	# exercise scene-leave cleanup, never retained in real game state.
	panel.clear_session()
	fake.progress=0
	fake.chosen.clear()
	missions.pressed.emit()
	await _settle()
	pre=_snapshot_camera(court)
	actor_before=actor.transform
	_find_button(panel,"Watch the 3D opening scene").pressed.emit()
	assert(panel.intro_stage.active)
	scene._show_village()
	await _settle()
	assert(not panel.visible and not panel.intro_stage.active and panel.story.is_empty() and panel.session==null)
	assert(estate.story_staged_resident==null)
	_check_restore(court,pre)
	assert(actor.transform.is_equal_approx(actor_before))

	print("PASS optional actual 3D first weekly scene, AR/EN, real rig walk and idle, no extra request, exact camera/actor/route restoration, retry and navigation cleanup; visual review required")
	scene.queue_free()
	await _settle()
	quit(0)
