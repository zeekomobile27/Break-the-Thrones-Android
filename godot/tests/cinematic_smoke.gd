extends SceneTree
const SCENE=preload("res://scenes/strategy/onboarding_cinematic.tscn")
var completions:=0
var skips:=0
func _initialize() -> void:
	call_deferred("run")
func run()->void:
	get_root().size=Vector2i(720,1600)
	var before:=Performance.get_monitor(Performance.OBJECT_NODE_COUNT)
	var c=SCENE.instantiate()
	c.completed.connect(func():completions+=1)
	c.skip_requested.connect(func():skips+=1)
	get_root().add_child(c)
	c.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	c.set_process(false)
	await process_frame
	assert(c.size==Vector2(720,1600))
	assert(c.frame_texture!=null)
	assert(c.arabic.text=="آخر وريث")
	assert(c.skip.text.contains("تخطي"))
	assert(c.artwork_bytes>0)
	assert(c.audio_player!=null and c.audio_player.max_polyphony==1)
	assert(c.audio_player.stream!=null and c.audio_path.ends_with("01_palace.ogg"))
	assert(absf(c.audio_player.stream.get_length()-6.0)<0.1)
	# Let the real audio mixer advance, even under a headless dummy output.
	await create_timer(.40).timeout
	assert(c.audio_player.playing and c.audio_player.get_playback_position()>0.05)
	c.advance(6.0)
	assert(c.shot==1 and c.audio_path.ends_with("02_ring.ogg"))
	assert(c.arabic.text=="القوة ليست أن تملك العرش، بل أن تحمي من يثق بك")
	c.advance(8.0)
	assert(c.shot==2 and c.audio_path.ends_with("03_storm.ogg"))
	c.advance(5.5)
	assert(c.shot==3 and c.audio_path.ends_with("04_captives.ogg"))
	assert(c.frame_texture!=null)
	c.advance(5.5)
	assert(c.shot==4 and c.frame_texture==null and c.artwork_bytes==0)
	assert(not c.caption_back.visible)
	assert(c.audio_player.stream==null and not c.audio_player.playing and c.audio_path.is_empty())
	c.advance(2.4)
	assert(c.shot==5 and c.frame_texture!=null and c.audio_path.ends_with("05_heir.ogg"))
	assert(c.arabic.text=="سقط العرش يومًا… لكن آخر وريث عاد")
	c.advance(8.0)
	assert(completions==1 and skips==0 and c.terminal)
	assert(c.frame_texture==null and c.artwork_bytes==0)
	assert(c.audio_player.stream==null and not c.audio_player.playing and c.glow_texture==null)
	c._on_skip()
	c.advance(1.0)
	assert(completions==1 and skips==0)
	c.queue_free()
	await process_frame
	await process_frame
	print("COMPLETE: 35.4 seconds; black cut contains no art; release on completion")
	for i in range(6):
		var next=SCENE.instantiate()
		next.completed.connect(func():completions+=1)
		next.skip_requested.connect(func():skips+=1)
		get_root().add_child(next)
		next.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		next.set_process(false)
		next.advance([0.0,6.1,14.1,19.6,25.1,27.5][i])
		next.skip.pressed.emit()
		next.skip.pressed.emit()
		next.advance(90)
		assert(next.terminal and next.frame_texture==null and next.artwork_bytes==0)
		assert(next.audio_player.stream==null and not next.audio_player.playing and next.glow_texture==null)
		assert(completions==1 and skips==i+1)
		next.queue_free()
		await process_frame
		await process_frame
	# Audio server asynchronously drops its last decoder refs on the next mix cycle.
	await create_timer(.75).timeout
	assert(Performance.get_monitor(Performance.OBJECT_NODE_COUNT)==before)
	for filename in ["01_palace.jpg","02_ring.jpg","03_storm.jpg","04_captives.jpg","05_heir.jpg"]:
		assert(not ResourceLoader.has_cached("res://assets/cinematic/"+filename))
	for filename in ["01_palace.ogg","02_ring.ogg","03_storm.ogg","04_captives.ogg","05_heir.ogg"]:
		assert(not ResourceLoader.has_cached("res://assets/cinematic/audio/"+filename))
	print("SKIP: every shot, single mutual terminal emission; node count baseline restored")
	print("AUDIO: correct cues, one player; absolute silence at black, stream released on every exit")
	print("720x1600 PORTRAIT | offline | bilingual exact quotes | PASS")
	quit()
