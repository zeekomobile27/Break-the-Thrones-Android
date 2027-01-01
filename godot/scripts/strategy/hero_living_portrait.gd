extends Control
## The production roster presents the owner's exact 2D cutout. The approved
## hall is rendered once (or on resize) with its previous real camera/lights.
## No hero model, skeleton, AnimationPlayer, user rotation or drag input.
const SHOWROOM=preload("res://scripts/strategy/hero_showroom.gd")
const PORTRAIT_SHADER=preload("res://scripts/strategy/hero_living_portrait.gdshader")
const PORTRAIT_PATHS=[
	"res://assets/ui/showroom/living/road-companion.png",
	"res://assets/ui/showroom/living/royal-warrior.png",
	"res://assets/ui/showroom/living/wolf-knight.png",
	"res://assets/ui/showroom/living/sun-knight.png"
]
const CAMERA_YAW=deg_to_rad(-18.0)
const INITIAL_HALL_YAW=atan2(4.4,5.1)
const PARTICLE_COUNT=26
var slot:int=0
var language:="ar"
var selected_texture:Texture2D
var portrait:TextureRect
var portrait_material:ShaderMaterial
var hall_viewport:SubViewport
var hall_texture:TextureRect
var hall:Node3D
var hall_camera:Camera3D
var hall_stage:Node3D
var sparks:Control
var motion_time:=0.0
var _draw_tick:=0.0
var _motion_allowed:=true
var ready_for_display:=false
var _prepared:=false
var _hall_aspect:=0.0
var _screen_size:=Vector2.ZERO
var missing_label:Label
var _layout_pending:=false
var hall_capture_count:=0
var _hall_capture_generation:=0

class EmberLayer extends Control:
	var clock:=0.0
	var hue:=Color("#ffca83")
	func _ready()->void:mouse_filter=Control.MOUSE_FILTER_IGNORE
	func _draw()->void:
		if size.x<1.0 or size.y<1.0:return
		for i in 26:
			var life:=fposmod(clock*(.08+.009*(i%6))+float(i)*.371,1.0)
			var x:=fposmod(float(i)*.6180339+.022*sin(clock*1.8+float(i)*2.3),1.0)
			var pt:=Vector2(size.x*(.10+x*.80),size.y*(.88-life*.76))
			var a:=sin(life*PI)*(.25+.40*float(i%4)/3.0)
			var r:=1.0+float(i%3)*.52
			draw_circle(pt,r*2.25,Color(hue.r,hue.g,hue.b,a*.105))
			draw_circle(pt,r,Color(hue.r,hue.g,hue.b,a*.78))
			draw_circle(pt,maxf(.5,r*.35),Color(1.0,.96,.80,a))

func _ready()->void:
	name="HeroLivingPortrait"
	mouse_filter=Control.MOUSE_FILTER_IGNORE
	size_flags_horizontal=Control.SIZE_EXPAND_FILL
	size_flags_vertical=Control.SIZE_EXPAND_FILL
	clip_contents=true
	if not _prepared:
		_prepared=true
		_build_canvas()
	resized.connect(_queue_layout)
	visibility_changed.connect(_sync_motion)
	_sync_motion()
	_queue_layout()

func _build_canvas()->void:
	hall_viewport=SubViewport.new()
	hall_viewport.name="StaticApprovedHallViewport"
	hall_viewport.own_world_3d=true
	hall_viewport.render_target_update_mode=SubViewport.UPDATE_DISABLED
	hall_viewport.transparent_bg=false
	hall_viewport.msaa_3d=Viewport.MSAA_2X
	add_child(hall_viewport)
	hall_texture=TextureRect.new()
	hall_texture.name="StaticApprovedHall"
	hall_texture.texture=hall_viewport.get_texture()
	hall_texture.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
	hall_texture.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_COVERED
	hall_texture.mouse_filter=Control.MOUSE_FILTER_IGNORE
	add_child(hall_texture)
	hall_texture.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	sparks=EmberLayer.new()
	sparks.name="PortraitSparksBehind"
	add_child(sparks)
	sparks.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	portrait=TextureRect.new()
	portrait.name="ExactSourcePortrait"
	portrait.mouse_filter=Control.MOUSE_FILTER_IGNORE
	portrait.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
	portrait.stretch_mode=TextureRect.STRETCH_SCALE
	portrait.texture_filter=CanvasItem.TEXTURE_FILTER_LINEAR
	portrait.texture_repeat=CanvasItem.TEXTURE_REPEAT_DISABLED
	portrait_material=ShaderMaterial.new()
	portrait_material.shader=PORTRAIT_SHADER
	portrait.material=portrait_material
	add_child(portrait)
	missing_label=Label.new()
	missing_label.mouse_filter=Control.MOUSE_FILTER_IGNORE
	missing_label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	missing_label.vertical_alignment=VERTICAL_ALIGNMENT_CENTER
	missing_label.add_theme_font_override("font",preload("res://assets/ui/LOTV-UI.ttf"))
	missing_label.add_theme_font_size_override("font_size",21)
	missing_label.modulate=Color("#f5d7a3")
	add_child(missing_label)
	missing_label.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_apply_texture()

func configure_slot(index:int,lang:String)->void:
	language=lang
	var index_safe:=clampi(index,0,PORTRAIT_PATHS.size()-1)
	if slot!=index_safe or selected_texture==null:
		slot=index_safe
		motion_time=0.0
		_apply_texture()
	_queue_layout()

func _apply_texture()->void:
	if not is_instance_valid(portrait):return
	# Load exactly one image, not four full textures or any combat GLB.
	selected_texture=ResourceLoader.load(PORTRAIT_PATHS[slot],"Texture2D",ResourceLoader.CACHE_MODE_IGNORE) as Texture2D if ResourceLoader.exists(PORTRAIT_PATHS[slot]) else null
	portrait.texture=selected_texture
	ready_for_display=selected_texture!=null
	missing_label.visible=not ready_for_display
	missing_label.text="الصورة غير متاحة" if language=="ar" else "Portrait unavailable"
	portrait.visible=ready_for_display
	if ready_for_display:
		portrait_material.set_shader_parameter("hero_slot",slot)
		portrait_material.set_shader_parameter("motion_time",motion_time)
		portrait_material.set_shader_parameter("image_aspect",float(selected_texture.get_width())/float(selected_texture.get_height()))
	if is_instance_valid(sparks):
		sparks.hue=Color("#93caff") if slot==2 else Color("#ffc577")
		sparks.queue_redraw()

func _queue_layout()->void:
	if _layout_pending:return
	_layout_pending=true
	call_deferred("_layout")

func _layout()->void:
	_layout_pending=false
	if not is_inside_tree() or not is_instance_valid(portrait) or size.x<100.0 or size.y<100.0:return
	# The footer may change height when selecting a different slot. Keep
	# the original hall snapshot; cover using uniform scaling, never stretch
	# the hall or rebuild meshes merely to show a new portrait. Only a real
	# screen resize creates a new exact-aspect camera and capture.
	var screen_size:=get_viewport().get_visible_rect().size
	if not is_instance_valid(hall) or _screen_size!=screen_size:
		_screen_size=screen_size
		var aspect:=size.x/size.y
		var pixel_scale:=minf(1.0,minf(720.0/size.x,1600.0/size.y))
		hall_viewport.size=Vector2i(roundi(size.x*pixel_scale),roundi(size.y*pixel_scale))
		_create_static_hall(aspect)
		_request_hall_capture()
		hall_capture_count+=1
	if not ready_for_display:return
	# Stage side buttons remain as in the approved layout. Reserve their
	# lanes and banner. Wide kneeling picture uses uniform contain (no crop).
	# In portrait stages the feet align with the old dais at 87% height.
	var image_size:=Vector2(selected_texture.get_size())
	var max_width:=maxf(40.0,size.x-minf(208.0,size.x*.30))
	var max_height:=maxf(40.0,size.y*.82-10.0)
	var scale_factor:=minf(max_width/image_size.x,max_height/image_size.y)
	var display_size:=image_size*scale_factor
	var bottom:=size.y*.89
	if is_instance_valid(hall_camera) and hall_viewport.size.y>0:
		var base_point:=hall_camera.unproject_position(Vector3.ZERO)
		var cover_scale:=maxf(size.x/float(hall_viewport.size.x),size.y/float(hall_viewport.size.y))
		var cover_y:=size.y*.5+(base_point.y-float(hall_viewport.size.y)*.5)*cover_scale
		bottom=clampf(cover_y,size.y*.80,size.y*.91)
	var top:=maxf(43.0,bottom-display_size.y)
	if top+display_size.y>bottom:
		scale_factor*=maxf(0.1,(bottom-top)/display_size.y)
		display_size=image_size*scale_factor
	# Shader overscan fits all source pixels inside expanded transparent rect.
	var pad:=display_size*(.025/.95)
	portrait.position=Vector2((size.x-display_size.x)*.5,top)-pad
	portrait.size=display_size+pad*2.0

func _request_hall_capture()->void:
	_hall_capture_generation+=1
	var generation:=_hall_capture_generation
	# The rendering server consumes UPDATE_ONCE internally; the scripted
	# SubViewport property may still read UPDATE_ONCE. Acknowledge the
	# completed render explicitly, not ahead of the rendering server.
	if DisplayServer.get_name()=="headless":
		hall_viewport.render_target_update_mode=SubViewport.UPDATE_DISABLED
		return
	RenderingServer.frame_post_draw.connect(_finish_hall_capture.bind(generation),CONNECT_ONE_SHOT)
	hall_viewport.render_target_update_mode=SubViewport.UPDATE_ONCE

func _finish_hall_capture(generation:int)->void:
	if generation!=_hall_capture_generation or not is_inside_tree() or not is_instance_valid(hall_viewport):return
	hall_viewport.render_target_update_mode=SubViewport.UPDATE_DISABLED

func _create_static_hall(aspect:float)->void:
	_hall_aspect=aspect
	if is_instance_valid(hall_stage):
		hall_viewport.remove_child(hall_stage)
		hall_stage.free()
	hall_stage=Node3D.new()
	hall_viewport.add_child(hall_stage)
	var env:=WorldEnvironment.new()
	env.environment=Environment.new()
	env.environment.background_mode=Environment.BG_COLOR
	env.environment.background_color=Color.TRANSPARENT
	env.environment.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR
	env.environment.ambient_light_color=Color("#c6b6a5")
	env.environment.ambient_light_energy=.29
	env.environment.fog_enabled=true
	env.environment.fog_mode=Environment.FOG_MODE_DEPTH
	env.environment.fog_light_color=Color("#786871")
	env.environment.fog_density=.12
	env.environment.fog_depth_begin=5.60
	env.environment.fog_depth_end=9.50
	env.environment.fog_depth_curve=1.30
	hall_stage.add_child(env)
	hall=SHOWROOM.build(hall_stage,true,INITIAL_HALL_YAW,aspect)
	hall.rotation.y=CAMERA_YAW
	var key:=DirectionalLight3D.new()
	key.light_color=Color("#ffe2bc")
	key.light_energy=.91
	key.shadow_enabled=true
	key.rotation_degrees=Vector3(-42,-32,0)
	hall_stage.add_child(key)
	var fill:=DirectionalLight3D.new()
	fill.light_color=Color("#a7b8d2")
	fill.light_energy=.24
	fill.rotation_degrees=Vector3(-27,147,0)
	hall_stage.add_child(fill)
	hall_camera=Camera3D.new()
	hall_camera.projection=Camera3D.PROJECTION_ORTHOGONAL
	hall_camera.keep_aspect=Camera3D.KEEP_HEIGHT
	hall_camera.size=maxf(2.13,1.30/maxf(aspect,.45))
	hall_camera.h_offset=-.032
	hall_stage.add_child(hall_camera)
	hall_camera.position=Vector3(sin(CAMERA_YAW)*4.3,1.38,cos(CAMERA_YAW)*4.3)
	hall_camera.look_at(Vector3(0,.87,0),Vector3.UP)
	hall_camera.make_current()

func set_motion_active(active:bool)->void:
	_motion_allowed=active
	_sync_motion()

func _sync_motion()->void:
	set_process(_motion_allowed and is_visible_in_tree())

func _process(delta:float)->void:
	if not _motion_allowed or not is_visible_in_tree():return
	_draw_tick+=delta
	if _draw_tick<1.0/30.0:return
	motion_time+=_draw_tick
	_draw_tick=0.0
	if is_instance_valid(portrait_material):
		portrait_material.set_shader_parameter("motion_time",motion_time)
	if is_instance_valid(sparks):
		sparks.clock=motion_time
		sparks.queue_redraw()

func release()->void:
	_hall_capture_generation+=1
	set_process(false)
	_motion_allowed=false
	if is_instance_valid(hall_viewport):hall_viewport.render_target_update_mode=SubViewport.UPDATE_DISABLED
	if is_instance_valid(portrait):portrait.texture=null
	selected_texture=null
	ready_for_display=false
