extends SceneTree
## Run against isolated XDG_DATA_HOME: tests the real persisted marker,
## real cinematic scene (complete or actual skip button), and fake offline auth.
const BOOT=preload("res://scenes/strategy/boot.tscn")
class TestSession extends VillageSession:
	var restore_count:=0
	func restore(_fast:bool=false)->void:
		restore_count+=1
		status_changed.emit("LOGIN_REQUIRED")
func _initialize()->void:
	call_deferred("_run")
func _run()->void:
	assert(OS.get_environment("LOTV_CANDIDATE_TEST_ISOLATED")=="1")
	root.size=Vector2i(720,1600)
	var boot=BOOT.instantiate()
	var session:=TestSession.new()
	boot.session=session
	assert(not FileAccess.file_exists(boot.INTRO_MARKER))
	root.add_child(boot)
	await process_frame
	assert(is_instance_valid(boot.entry_intro) and boot.page==null and session.restore_count==0)
	assert(boot.entry_intro.frame_texture!=null and boot.entry_intro.skip.visible)
	assert(not ResourceLoader.has_cached("res://scenes/strategy/live_village.tscn"))
	var cinematic:Control=boot.entry_intro
	if "complete" in OS.get_cmdline_user_args():
		cinematic.advance(cinematic.TOTAL_SECONDS+.01)
	else:
		cinematic.skip.pressed.emit()
	for _i in range(4):await process_frame
	assert(not is_instance_valid(boot.entry_intro) and boot.state=="login" and boot.first_frame_ready)
	assert(FileAccess.get_file_as_string(boot.INTRO_MARKER)=="1")
	assert(session.restore_count==1 and boot.find_children("*","MeshInstance3D",true,false).is_empty())
	for shot in ["01_palace.jpg","02_ring.jpg","03_storm.jpg","04_captives.jpg","05_heir.jpg"]:
		assert(not ResourceLoader.has_cached("res://assets/cinematic/"+shot))
	assert(boot.legacy_splash==null)
	assert(boot.page.find_children("*","Label",true,false).any(func(l:Label):return l.text=="رايات الممالك: حرب القلاع"))
	boot.language="en"
	boot._show_login()
	await process_frame
	assert(boot.page.find_children("*","Label",true,false).any(func(l:Label):return l.text=="Kingdom Banners: Castle War"))
	boot.queue_free()
	await process_frame
	var returning=BOOT.instantiate()
	var returning_session:=TestSession.new()
	returning.session=returning_session
	root.add_child(returning)
	for _i in range(3):await process_frame
	assert(returning.first_frame_ready and returning.state=="login" and returning.entry_intro==null and returning_session.restore_count==1)
	print("PASS real cinematic host ",OS.get_cmdline_user_args()," -> persisted one-time marker -> branded login -> returning start without film")
	quit()
