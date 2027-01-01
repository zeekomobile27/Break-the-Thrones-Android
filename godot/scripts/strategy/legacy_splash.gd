extends Control
## Faithful 2D recreation of the approved archived Android splash.
## Images are byte-identical, and the indeterminate bar reflects waiting
## for actual local/auth preparation rather than the old fixed five seconds.
const BACKGROUND="res://assets/ui/legacy_splash/img_splash_bg.png"
const HERO="res://assets/ui/legacy_splash/img_hero_splash.webp"
var backdrop:TextureRect
var hero:TextureRect
var bar:ProgressBar
var elapsed:=0.0
var base_size:=Vector2.ZERO

func _ready()->void:
	name="LegacySplash"
	mouse_filter=Control.MOUSE_FILTER_STOP
	var black:=ColorRect.new()
	black.color=Color.BLACK
	add_child(black)
	black.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	backdrop=TextureRect.new()
	backdrop.texture=ResourceLoader.load(BACKGROUND,"Texture2D",ResourceLoader.CACHE_MODE_IGNORE) as Texture2D
	backdrop.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
	backdrop.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_COVERED
	backdrop.mouse_filter=Control.MOUSE_FILTER_IGNORE
	add_child(backdrop)
	backdrop.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hero=TextureRect.new()
	hero.texture=ResourceLoader.load(HERO,"Texture2D",ResourceLoader.CACHE_MODE_IGNORE) as Texture2D
	hero.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
	hero.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	hero.mouse_filter=Control.MOUSE_FILTER_IGNORE
	add_child(hero)
	bar=ProgressBar.new()
	bar.show_percentage=false
	bar.indeterminate=true
	bar.mouse_filter=Control.MOUSE_FILTER_IGNORE
	var track:=StyleBoxFlat.new()
	track.bg_color=Color(1,1,1,.2)
	track.set_corner_radius_all(12)
	bar.add_theme_stylebox_override("background",track)
	# Exact archived three-stop golden horizontal gradient; round ends.
	var bitmap:=Image.create(64,24,false,Image.FORMAT_RGBA8)
	var a:=Color("#D4AF37")
	var m:=Color("#F4D03F")
	var z:=Color("#B8860B")
	for y in 24:
		for x in 64:
			var edge_x:=clampf(float(x),11.0,52.0)
			var dist:=Vector2(float(x)-edge_x,float(y)-11.5).length()
			var f:=float(x)/63.0
			var c:=a.lerp(m,f*2.0) if f<.5 else m.lerp(z,(f-.5)*2.0)
			c.a=clampf(12.0-dist,0.0,1.0)
			bitmap.set_pixel(x,y,c)
	var fill:=StyleBoxTexture.new()
	fill.texture=ImageTexture.create_from_image(bitmap)
	fill.set_texture_margin(SIDE_LEFT,12)
	fill.set_texture_margin(SIDE_RIGHT,12)
	bar.add_theme_stylebox_override("fill",fill)
	add_child(bar)
	resized.connect(_layout)
	_layout()

func _layout()->void:
	if not is_instance_valid(hero) or size.x<=0:return
	base_size=size
	hero.size=size
	var u:=size.x/360.0
	bar.size=Vector2(minf(280*u,size.x*.84),12*u)
	bar.position=Vector2((size.x-bar.size.x)*.5,size.y-80*u-bar.size.y)

func release_textures()->void:
	# Drop strong references before authenticated world prewarm starts.
	# The node can still await queue_free at frame end without keeping art.
	set_process(false)
	if is_instance_valid(backdrop):backdrop.texture=null
	if is_instance_valid(hero):hero.texture=null

func _process(delta:float)->void:
	# Original AccelerateDecelerate float sequence: 2.7s each way and a
	# 20-pixel translation on a 720px reference. Neither asset is reloaded.
	elapsed+=delta
	if is_instance_valid(hero):
		var t:float=fmod(elapsed,5.4)/2.7
		var phase:float=t if t<=1.0 else 2.0-t
		hero.position=Vector2(0,-20.0*base_size.x/720.0*(.5-.5*cos(PI*phase)))
