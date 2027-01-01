extends SceneTree
## Actual engine render target inspection, not generated screenshots or mockups.
const SCENE=preload("res://scenes/strategy/onboarding_cinematic.tscn")
const NAMES=["01-palace.png","02-ring.png","03-storm.png","04-captives.png","05-black-cut.png","06-heir.png"]
# Storm includes actual localized lightning pulse. Black cut is truly black apart from Skip.
const TIMES=[3.0,9.0,14.96,22.25,26.2,31.4]

func _initialize()->void:
	call_deferred("run")

func run()->void:
	var dir:=OS.get_environment("LOTV_CINEMATIC_VISUAL_DIR")
	if dir.is_empty() or DisplayServer.get_name()=="headless":
		print("CINEMATIC VISUAL: skipped (requires native GPU and LOTV_CINEMATIC_VISUAL_DIR)")
		quit()
		return
	assert(DirAccess.make_dir_recursive_absolute(dir)==OK)
	var viewport:=SubViewport.new()
	viewport.size=Vector2i(720,1600)
	viewport.disable_3d=true
	viewport.render_target_update_mode=SubViewport.UPDATE_ALWAYS
	get_root().add_child(viewport)
	var cine=SCENE.instantiate()
	viewport.add_child(cine)
	cine.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	cine.set_process(false)
	# Capture has no audio output (doesn't change global Master bus or app preferences).
	cine.audio_player.volume_db=-80.0
	await process_frame
	var prior:=0.0
	for i in range(TIMES.size()):
		var now:float=TIMES[i]
		cine.advance(now-prior)
		cine.queue_redraw()
		prior=now
		await process_frame
		await RenderingServer.frame_post_draw
		assert(cine.shot==i)
		assert(cine.size==Vector2(720,1600))
		var image:=viewport.get_texture().get_image()
		assert(image!=null and image.get_width()==720 and image.get_height()==1600)
		# Black cut samples exclude the visible Skip control at top-right.
		if i==4:
			assert(image.get_pixel(360,800).v<.02)
			assert(image.get_pixel(160,1400).v<.02)
			assert(cine.frame_texture==null and cine.audio_player.stream==null)
		assert(image.save_png(dir.path_join(NAMES[i]))==OK)
		print("CINEMATIC VISUAL: actual frame ",NAMES[i]," at ",now)
	cine._on_skip()
	viewport.queue_free()
	await process_frame
	await create_timer(.75).timeout
	print("CINEMATIC VISUAL: six native 720x1600 outputs PASS")
	quit()
