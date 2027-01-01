extends Control
## Optional, local one-time opening. Host owns the persisted seen marker.
## One mutually exclusive terminal signal; no account, server, or gameplay effects.
signal completed
signal skip_requested

const FONT = preload("res://assets/ui/LOTV-UI.ttf")
const SHOTS = [
	{"duration": 6.0, "image":"res://assets/cinematic/01_palace.jpg", "ar":"آخر وريث", "en":"THE LAST HEIR", "motion":Vector2(0.05,-0.02), "fx":"dust"},
	{"duration": 8.0, "image":"res://assets/cinematic/02_ring.jpg", "ar":"القوة ليست أن تملك العرش، بل أن تحمي من يثق بك", "en":"Strength is not owning a throne, but protecting those who trust you.", "motion":Vector2(-0.025,0.03), "fx":"dust"},
	{"duration": 5.5, "image":"res://assets/cinematic/03_storm.jpg", "ar":"في ليلةٍ واحدة، تغيّر كل شيء…", "en":"In a single night, everything changed…", "motion":Vector2(0.04,-0.02), "fx":"storm"},
	{"duration": 5.5, "image":"res://assets/cinematic/04_captives.jpg", "ar":"", "en":"", "motion":Vector2(0.014,-0.04), "fx":"storm"},
	{"duration": 2.4, "image":"", "ar":"", "en":"", "motion":Vector2.ZERO, "fx":""},
	{"duration": 8.0, "image":"res://assets/cinematic/05_heir.jpg", "ar":"سقط العرش يومًا… لكن آخر وريث عاد", "en":"The throne fell once… but the last heir returned.", "motion":Vector2(0.01,0.025), "fx":"dust"},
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

func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP
	_build_overlay()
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
	if skipped: skip_requested.emit()
	else: completed.emit()

func _draw() -> void:
	draw_rect(Rect2(Vector2.ZERO,size),Color.BLACK)
	if terminal:return
	if frame_texture!=null:
		var tex_size:=frame_texture.get_size()
		var cover_scale:=maxf(size.x/tex_size.x,size.y/tex_size.y)
		var duration:float=SHOTS[shot].duration
		var t:=clampf(shot_time/duration,0.0,1.0)
		var ease_t:=smoothstep(0.0,1.0,t)
		var zoom:=1.02+ease_t*0.05 if shot==3 else 1.04+ease_t*0.10
		var crop:=size/(cover_scale*zoom)
		var offset:Vector2=SHOTS[shot].motion
		var src_pos:Vector2=(tex_size-crop)*0.5+tex_size*offset*(ease_t-0.5)
		if shot==3:
			# Reveal the distant sword from the child's sheltered viewpoint.
			src_pos.x=lerpf(0.08,0.25,ease_t)*tex_size.x
		src_pos=src_pos.clamp(Vector2.ZERO,tex_size-crop)
		draw_texture_rect_region(frame_texture,Rect2(Vector2.ZERO,size),Rect2(src_pos,crop))
		_draw_atmosphere(str(SHOTS[shot].fx),shot_time)
		var fade_in:=clampf(shot_time/0.5,0.0,1.0)
		var fade_out:=clampf((duration-shot_time)/0.5,0.0,1.0)
		# Sword threat cuts abruptly to BLACK, before any impact.
		if shot==3:fade_out=1.0
		draw_rect(Rect2(Vector2.ZERO,size),Color(0,0,0,1.0-minf(fade_in,fade_out)))
	# Progress is decorative and not an input gate.
	var bar:=Rect2(Vector2(18,size.y-8),Vector2((size.x-36)*clampf(elapsed/TOTAL_SECONDS,0.0,1.0),2))
	draw_rect(bar,Color("#b68e51"))

func _draw_atmosphere(kind:String,t:float) -> void:
	if kind=="storm":
		# Fine streaks; no rapidly flashing fullscreen light.
		for i in range(42):
			var depth:=0.55+float(i%4)*0.18
			var x:=fposmod(float(i*383)-t*(95+depth*55),size.x+140)-70
			var y:=fposmod(float(i*197)+t*(330+depth*200),size.y+100)-50
			draw_line(Vector2(x,y),Vector2(x-17*depth,y+48*depth),Color(0.7,0.78,0.9,0.10*depth),1.2*depth,true)
		for i in range(15):
			var x:=fposmod(float(i*313)+t*(12+i%4),size.x)
			var y:=size.y*0.70-fposmod(float(i*173)+t*(26+i%3),size.y*0.36)
			draw_circle(Vector2(x,y),1.4+float(i%2),Color(1.0,0.44,0.11,0.23),true,-1.0,true)
	else:
		# Slow particles at two different apparent depths reinforce camera motion.
		for i in range(27):
			var depth:=0.5+float(i%4)*0.25
			var x:=fposmod(float(i*457)+t*(6+depth*9),size.x)
			var y:=fposmod(float(i*217)-t*(4+depth*8),size.y)
			draw_circle(Vector2(x,y),depth*1.4,Color(1.0,0.82,0.46,0.12*depth),true,-1.0,true)
