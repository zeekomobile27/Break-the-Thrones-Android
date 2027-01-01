extends Control
## Isolated free test preview. No purchase or ownership state is created.
signal closed
signal apply_requested(enabled:bool)
const R=preload("res://scripts/strategy/royal_window.gd")
const LION=preload("res://scripts/strategy/lion_decoration.gd")
var holder:SubViewportContainer
var viewport:SubViewport
var model:Node3D
var camera:Camera3D
var title:Label
var status:Label
var stage:Control
var apply_button:Button
var close_button:Button
var covered:Viewport
var prior_disabled:=false
var yaw:=.05
var enabled_now:=false

func _ready()->void:
	name="LionDecorationPreview"
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter=Control.MOUSE_FILTER_STOP
	R.background(self)
	var margin:=MarginContainer.new()
	for side in ["left","right","top","bottom"]:margin.add_theme_constant_override("margin_"+side,14)
	add_child(margin)
	margin.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var col:=VBoxContainer.new()
	col.add_theme_constant_override("separation",8)
	margin.add_child(col)
	var bar:=R.title_bar(col)
	title=R.label("",32,R.GOLD)
	title.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	bar.add_child(title)
	stage=R.card(col)
	stage.get_parent().size_flags_vertical=Control.SIZE_EXPAND_FILL
	status=R.label("",21,R.LIGHT)
	col.add_child(status)
	apply_button=R.button("",_apply,22)
	col.add_child(apply_button)
	close_button=R.button("",close,22)
	col.add_child(close_button)
	hide()

func present(lang:String,active:bool)->void:
	_release()
	enabled_now=active
	var ar:=lang=="ar"
	title.text="زينة الأسد العائمة" if ar else "Floating Lion Decoration"
	status.text="معاينة مجانية مؤقتة، دون شراء أو تغيير ملكية." if ar else "Free temporary visual test. No payment or ownership changes."
	apply_button.text=("إزالة المعاينة" if ar else "Remove test appearance") if active else ("تطبيق تجريبي مجانًا" if ar else "Apply free visual test")
	close_button.text="العودة للمتجر" if ar else "Back to store"
	layout_direction=Control.LAYOUT_DIRECTION_RTL if ar else Control.LAYOUT_DIRECTION_LTR
	show()
	covered=get_viewport()
	prior_disabled=covered.disable_3d
	covered.disable_3d=true
	holder=SubViewportContainer.new()
	holder.stretch=true
	holder.size_flags_vertical=Control.SIZE_EXPAND_FILL
	holder.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	holder.custom_minimum_size.y=320
	holder.mouse_filter=Control.MOUSE_FILTER_IGNORE
	stage.add_child(holder)
	viewport=SubViewport.new()
	viewport.own_world_3d=true
	viewport.render_target_update_mode=SubViewport.UPDATE_WHEN_VISIBLE
	viewport.msaa_3d=Viewport.MSAA_2X
	holder.add_child(viewport)
	var scene:=Node3D.new()
	viewport.add_child(scene)
	model=LION.create(scene,3.0)
	apply_button.disabled=model==null or (not active and not LION.marble_available())
	if model==null:
		status.text="المجسم غير متاح للمعاينة بعد." if ar else "The 3D decoration is not available yet."
		return
	if apply_button.disabled:status.text="المعاينة متاحة، أرضية التجربة غير جاهزة." if ar else "Preview available; trial courtyard not ready."
	var env:=WorldEnvironment.new()
	env.environment=Environment.new()
	env.environment.background_mode=Environment.BG_COLOR
	env.environment.background_color=Color("#221b25")
	env.environment.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR
	env.environment.ambient_light_color=Color("#d9cab4")
	env.environment.ambient_light_energy=.62
	scene.add_child(env)
	var key:=DirectionalLight3D.new()
	key.rotation_degrees=Vector3(-45,-32,0)
	key.light_color=Color("#ffe9c5")
	key.light_energy=1.1
	key.shadow_enabled=true
	scene.add_child(key)
	var fill:=DirectionalLight3D.new()
	fill.rotation_degrees=Vector3(-24,142,0)
	fill.light_color=Color("#c1d3ff")
	fill.light_energy=.32
	scene.add_child(fill)
	camera=Camera3D.new()
	camera.projection=Camera3D.PROJECTION_ORTHOGONAL
	camera.keep_aspect=Camera3D.KEEP_HEIGHT
	scene.add_child(camera)
	_update_camera()
	camera.make_current()
	holder.resized.connect(_update_camera)
	holder.mouse_filter=Control.MOUSE_FILTER_STOP
	holder.gui_input.connect(_rotate)

func _update_camera()->void:
	if not is_instance_valid(camera) or not is_instance_valid(model):return
	camera.size=maxf(float(model.height)*1.28,3.55/maxf(holder.size.x/maxf(holder.size.y,1.0),.45))
	camera.position=Vector3(sin(yaw)*7.0,float(model.height)*.5+3.5,cos(yaw)*7.0)
	camera.look_at(Vector3(0,float(model.height)*.5,0))

func _rotate(event:InputEvent)->void:
	if event is InputEventScreenDrag or (event is InputEventMouseMotion and (event.button_mask&MOUSE_BUTTON_MASK_LEFT)!=0):
		yaw=wrapf(yaw-event.relative.x*.006,-PI,PI)
		_update_camera()
		holder.accept_event()

func _release()->void:
	if is_instance_valid(viewport):viewport.render_target_update_mode=SubViewport.UPDATE_DISABLED
	if is_instance_valid(holder):
		if holder.get_parent()!=null:holder.get_parent().remove_child(holder)
		holder.queue_free()
	holder=null
	viewport=null
	model=null
	camera=null
	if is_instance_valid(covered):covered.disable_3d=prior_disabled
	covered=null

func _apply()->void:
	if not is_instance_valid(model) or apply_button.disabled:return
	var next:=not enabled_now
	clear()
	apply_requested.emit(next)

func clear()->void:
	_release()
	hide()

func close()->void:
	clear()
	closed.emit()

func _exit_tree()->void:
	_release()
