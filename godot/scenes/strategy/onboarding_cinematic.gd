extends Control
## Optional, local one-time opening. Host owns the persisted seen marker.
## One mutually exclusive terminal signal; no account, server, or gameplay effects.
signal completed
signal skip_requested

const FONT = preload("res://assets/ui/LOTV-UI.ttf")
const SHOTS = [
	{"duration": 6.0, "image":"res://assets/cinematic/01_palace.jpg", "audio":"res://assets/cinematic/audio/01_palace.ogg", "ar":"آخر وريث", "en":"THE LAST HEIR", "motion":Vector2(0.05,-0.02), "fx":"dust"},
	{"duration": 8.0, "image":"res://assets/cinematic/02_ring.jpg", "audio":"res://assets/cinematic/audio/02_ring.ogg", "ar":"القوة ليست أن تملك العرش، بل أن تحمي من يثق بك", "en":"Strength is not owning a throne, but protecting those who trust you.", "motion":Vector2(-0.025,0.03), "fx":"dust"},
	{"duration": 5.5, "image":"res://assets/cinematic/03_storm.jpg", "audio":"res://assets/cinematic/audio/03_storm.ogg", "ar":"في ليلةٍ واحدة، تغيّر كل شيء…", "en":"In a single night, everything changed…", "motion":Vector2(0.04,-0.02), "fx":"storm"},
	{"duration": 5.5, "image":"res://assets/cinematic/04_captives.jpg", "audio":"res://assets/cinematic/audio/04_captives.ogg", "ar":"", "en":"", "motion":Vector2(0.014,-0.04), "fx":"storm"},
	{"duration": 2.4, "image":"", "audio":"", "ar":"", "en":"", "motion":Vector2.ZERO, "fx":""},
	{"duration": 8.0, "image":"res://assets/cinematic/05_heir.jpg", "audio":"res://assets/cinematic/audio/05_heir.ogg", "ar":"سقط العرش يومًا… لكن آخر وريث عاد", "en":"The throne fell once… but the last heir returned.", "motion":Vector2(0.01,0.025), "fx":"dust"},
]
const TOTAL_SECONDS := 35.4
var elapsed := 0.0
var shot_time := 0.0
var shot := 0
var terminal := false
var frame_texture: Texture2D
var artwork_bytes := 0
var arabic: Label
var english: Label
var skip: Button
var caption_back: ColorRect
var last_draw_time := -1.0
var audio_player:AudioStreamPlayer
var audio_path:=""
var glow_texture:Texture2D

func _build_glow_texture()->Texture2D:
	# One tiny radial texture shared by lanterns, haze and embers (16 KiB raw).
	var image:=Image.create_empty(64,64,false,Image.FORMAT_RGBA8)
	for y in range(64):
		for x in range(64):
			var d:=Vector2(float(x)-31.5,float(y)-31.5).length()/31.5
			image.set_pixel(x,y,Color(1,1,1,pow(clampf(1.0-d,0.0,1.0),2.5)))
	return ImageTexture.create_from_image(image)

func _stop_audio()->void:
	if is_instance_valid(audio_player):
		audio_player.stop()
		audio_player.stream=null
	audio_path=""

func _play_shot_audio(path:String)->void:
	_stop_audio()
	if path.is_empty() or not is_instance_valid(audio_player):return
	var stream:=ResourceLoader.load(path,"AudioStream",ResourceLoader.CACHE_MODE_IGNORE) as AudioStream
	# Missing audio never blocks the approved story or the skip path.
	if stream==null:return
	audio_player.stream=stream
	audio_path=path
	audio_player.play()

func _exit_tree()->void:
	_stop_audio()
	glow_texture=null

func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP
	_build_overlay()
	glow_texture=_build_glow_texture()
	audio_player=AudioStreamPlayer.new()
	audio_player.bus="Master" # Inherits normal app/device volume and mute.
	audio_player.volume_db=-3.0 # Original foley is already peak-limited.
	audio_player.max_polyphony=1
	add_child(audio_player)
	_show_shot(0)
	resized.connect(_layout)
	_layout()
	set_process(true)

func _build_overlay() -> void:
	caption_back = ColorRect.new()
	caption_back.color = Color(0.025,0.019,0.013,0.78)
	caption_back.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(caption_back)
	arabic = _label(32, Control.TEXT_DIRECTION_RTL)
	english = _label(22, Control.TEXT_DIRECTION_LTR)
	skip = Button.new()
	skip.text = "تخطي  •  Skip"
	skip.add_theme_font_override("font",FONT)
	skip.add_theme_font_size_override("font_size",22)
	skip.add_theme_color_override("font_color",Color("#fff0c6"))
	for key in ["normal","hover","pressed","focus"]:
		var style := StyleBoxFlat.new()
		style.bg_color = Color(0.025,0.02,0.014,0.82)
		style.border_color = Color("#caa260") if key != "focus" else Color("#fff1be")
		style.set_border_width_all(1 if key != "focus" else 3)
		style.set_corner_radius_all(10)
		skip.add_theme_stylebox_override(key,style)
	skip.pressed.connect(_on_skip)
	add_child(skip)

func _label(font_size:int, direction:Control.TextDirection) -> Label:
	var lbl := Label.new()
	lbl.add_theme_font_override("font",FONT)
	lbl.add_theme_font_size_override("font_size",font_size)
	lbl.add_theme_color_override("font_color",Color("#fff0ce"))
	lbl.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	lbl.vertical_alignment=VERTICAL_ALIGNMENT_CENTER
	lbl.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	lbl.text_direction=direction
	lbl.mouse_filter=Control.MOUSE_FILTER_IGNORE
	add_child(lbl)
	return lbl

func _layout() -> void:
	if skip==null:return
	skip.position = Vector2(size.x-220,22)
	skip.size = Vector2(200,58)
	var margin:= maxf(24.0,size.x*0.045)
	var y:=size.y*0.78
	caption_back.position=Vector2(margin,y)
	caption_back.size=Vector2(size.x-margin*2,size.y*0.18)
	arabic.position=caption_back.position+Vector2(14,5)
	arabic.size=Vector2(caption_back.size.x-28,caption_back.size.y*0.53)
	english.position=caption_back.position+Vector2(14,caption_back.size.y*0.55)
	english.size=Vector2(caption_back.size.x-28,caption_back.size.y*0.40)
	queue_redraw()

func _show_shot(index:int) -> void:
	frame_texture=null
	artwork_bytes=0
	var data:Dictionary=SHOTS[index]
	var path:String=data.image
	_stop_audio()
	if not path.is_empty():
		frame_texture=ResourceLoader.load(path,"Texture2D",ResourceLoader.CACHE_MODE_IGNORE) as Texture2D
		if frame_texture==null:
			# Fail open into login; never remove a child during its own _ready.
			set_process(false)
			call_deferred("_finish",false)
			return
		artwork_bytes=frame_texture.get_width()*frame_texture.get_height()*4
	arabic.text=data.ar
	english.text=data.en
	caption_back.visible=not arabic.text.is_empty()
	arabic.visible=caption_back.visible
	english.visible=caption_back.visible
	_play_shot_audio(str(data.audio))
	_layout()

func _process(delta:float) -> void:
	advance(delta)
	# Atmospheres and camera run at 30hz; no 3D windows or hidden worlds.
	if elapsed-last_draw_time>=1.0/30.0:
		last_draw_time=elapsed
		queue_redraw()

func advance(delta:float) -> void:
	if terminal:return
	var remaining:=maxf(0.0,delta)
	elapsed+=remaining
	while remaining>0.0 and not terminal:
		var duration:float=SHOTS[shot].duration
		var step:=minf(remaining,duration-shot_time)
		shot_time+=step
		remaining-=step
		if shot_time+0.00001>=duration:
			if shot==SHOTS.size()-1:
				_finish(false)
			else:
				shot+=1
				shot_time=0.0
				_show_shot(shot)
		if step<=0.0 and remaining>0.0 and not terminal and shot_time!=0.0:break

func _on_skip() -> void:
	_finish(true)

func _finish(skipped:bool) -> void:
	if terminal:return
	terminal=true
	set_process(false)
	frame_texture=null
	artwork_bytes=0
	_stop_audio()
	glow_texture=null
	queue_redraw()
	if skipped: skip_requested.emit()
	else: completed.emit()

func _draw() -> void:
	draw_rect(Rect2(Vector2.ZERO,size),Color.BLACK)
	if terminal or size.x<=0.0 or size.y<=0.0:return
	# Hard cut contains no picture, captions, ambience or decorative progress.
	if frame_texture==null:return
	var tex_size:=frame_texture.get_size()
	var cover_scale:=maxf(size.x/tex_size.x,size.y/tex_size.y)
	var duration:float=SHOTS[shot].duration
	var t:=clampf(shot_time/duration,0.0,1.0)
	var ease_t:=smoothstep(0.0,1.0,t)
	# Only rigid whole-picture pan/zoom; identical X/Y scale, never skeleton/face warping.
	var amplitude:float=[0.075,0.045,0.060,0.040,0.0,0.080][shot]
	var zoom:=1.035+ease_t*amplitude
	var crop:=size/(cover_scale*zoom)
	var offset:Vector2=SHOTS[shot].motion
	var src_pos:Vector2=(tex_size-crop)*0.5+tex_size*offset*(ease_t-0.5)
	src_pos=src_pos.clamp(Vector2.ZERO,tex_size-crop)
	var region:=Rect2(src_pos,crop)
	draw_texture_rect_region(frame_texture,Rect2(Vector2.ZERO,size),region)
	_draw_atmosphere(str(SHOTS[shot].fx),shot_time,region,tex_size)
	var fade_in:=smoothstep(0.0,0.48,shot_time)
	var fade_out:=smoothstep(0.0,0.42,duration-shot_time)
	# Threat ends in an abrupt cut BEFORE any harm; audio stops at the same boundary.
	if shot==3:fade_out=1.0
	draw_rect(Rect2(Vector2.ZERO,size),Color(0,0,0,1.0-minf(fade_in,fade_out)))
	var bar:=Rect2(Vector2(18,size.y-8),Vector2((size.x-36)*clampf(elapsed/TOTAL_SECONDS,0.0,1.0),2))
	draw_rect(bar,Color("#b68e51"))

func _soft_cloud(at:Vector2,radius:Vector2,color:Color)->void:
	if glow_texture==null:return
	draw_texture_rect(glow_texture,Rect2(at-radius,radius*2.0),false,color)

func _image_point(uv:Vector2,region:Rect2,tex_size:Vector2)->Vector2:
	# Effects tied to real points in the original artwork follow the rigid camera crop.
	return (uv*tex_size-region.position)/region.size*size

func _lantern(uv:Vector2,t:float,region:Rect2,tex_size:Vector2)->void:
	var at:=_image_point(uv,region,tex_size)
	var w:=size.x
	var flicker:=0.82+0.10*sin(t*5.5)+0.06*sin(t*11.7+0.8)
	_soft_cloud(at,Vector2(w*.075,w*.105),Color(1.0,0.46,0.09,0.15*flicker))
	_soft_cloud(at,Vector2(w*.025,w*.037),Color(1.0,0.78,0.30,0.14*flicker))

func _draw_atmosphere(kind:String,t:float,region:Rect2,tex_size:Vector2) -> void:
	var unit:=size.x/720.0
	if kind=="storm":
		# Soft drifting smoke stays high and to the sides, not over the actors' faces.
		for i in range(10):
			var lane:=0.10 if i%2==0 else 0.83
			var drift:=sin(t*.23+float(i)*1.9)*size.x*.065
			var y:=size.y*(.13+float(i%5)*.065)-t*5.0*unit
			_soft_cloud(Vector2(size.x*lane+drift,y),Vector2(size.x*.20,size.y*.105),Color(.24,.24,.29,.16))
		# Rain's three parallax depths translate independently of the artwork;
		# foreground streaks are larger/faster, distant rain is fine and restrained.
		for i in range(62):
			var depth:=0.42+float(i%3)*0.29
			var x:=fposmod(float(i*383)*unit-t*(108+depth*70)*unit,size.x+140*unit)-70*unit
			var y:=fposmod(float(i*197)*unit+t*(310+depth*240)*unit,size.y+100*unit)-50*unit
			draw_line(Vector2(x,y),Vector2(x-16*depth*unit,y+49*depth*unit),Color(.69,.79,.91,.20*depth),maxf(.6,1.6*depth*unit),true)
		# One distant lightning stroke only in the exposed storm sky. No fullscreen strobe.
		if shot==2:
			var pulse:=maxf(0.0,1.0-absf(t-0.96)/0.30)
			if pulse>0.0:
				var bolt:=PackedVector2Array([Vector2(.49,.015)*size,Vector2(.465,.065)*size,Vector2(.515,.102)*size,Vector2(.485,.149)*size,Vector2(.516,.186)*size])
				draw_polyline(bolt,Color(.72,.83,1.0,.22*pulse),2.2*unit,true)
				_soft_cloud(Vector2(.49,.09)*size,Vector2(size.x*.29,size.y*.12),Color(.45,.58,.88,.14*pulse))
		for i in range(18):
			var depth:=0.55+float(i%3)*.3
			var x:=fposmod(float(i*313)*unit+t*(12+float(i%4)*5)*unit,size.x)
			var y:=size.y*.86-fposmod(float(i*173)*unit+t*(25+float(i%3)*15)*unit,size.y*.44)
			var r:=(.9+depth*1.6)*unit
			draw_circle(Vector2(x,y),r,Color(1.0,.49,.14,.23*depth),true,-1.0,true)
			if i%3==0:_soft_cloud(Vector2(x,y),Vector2.ONE*r*3.5,Color(1.0,.27,.03,.20))
		if shot==3:_lantern(Vector2(.86,.27),t,region,tex_size)
	else:
		# Warm dust catches the light at two depths, creating parallax independently
		# of every character; no image displacements or facial animation.
		for i in range(31):
			var depth:=.46+float(i%4)*.22
			var x:=fposmod(float(i*457)*unit+t*(5+depth*13)*unit,size.x)
			var y:=fposmod(float(i*217)*unit-t*(3+depth*12)*unit,size.y)
			var at:=Vector2(x+sin(t*.8+float(i))*.8*unit,y)
			draw_circle(at,depth*1.65*unit,Color(1.0,.83,.46,.14*depth),true,-1.0,true)
			if i%5==0:_soft_cloud(at,Vector2.ONE*depth*7.0*unit,Color(1.0,.76,.27,.10))
		if shot==0:_lantern(Vector2(.24,.07),t,region,tex_size)
		if shot==1:_lantern(Vector2(.84,.16),t,region,tex_size)
		if shot==5:
			for i in range(4):
				var at:=Vector2(size.x*(.08+float(i)*.27)+sin(t*.4+i)*size.x*.045,size.y*(.75+float(i%2)*.08))
				_soft_cloud(at,Vector2(size.x*.19,size.y*.08),Color(.79,.57,.31,.10))
