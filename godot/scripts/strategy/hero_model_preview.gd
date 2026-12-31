extends Control
## On-demand isolated 3D preview for the first companion. It does not load
## during login or world navigation and never changes the real village camera.
## Selecting another companion or closing the roster releases the viewport.
signal ready_model
const LOADER=preload("res://scripts/strategy/hero_preview_loader.gd")
const MODEL=LOADER.MODEL
const R=preload("res://scripts/strategy/royal_window.gd")
const SHOWROOM=preload("res://scripts/strategy/hero_showroom.gd")
const EMBLEM=preload("res://assets/castle/icons/heroes.png")
var holder:SubViewportContainer
var viewport:SubViewport
var preview_instance:Node3D
var preview_player:AnimationPlayer
var loop_clip:StringName=&""
var fallback:TextureRect
var loader:Node
var ready_for_display:=false
var requested:=false
var language:="ar"
var caption:Label
var display_camera:Camera3D
var showroom:Node3D
var display_yaw:=atan2(4.4,5.1)
var display_radius:=6.735725641436
var display_height:=2.8
var target_height:=1.35
var on_foot:=false

func _ready()->void:
	name="HeroModelPreview"
	custom_minimum_size=Vector2(0,360)
	mouse_filter=Control.MOUSE_FILTER_STOP
	size_flags_horizontal=Control.SIZE_EXPAND_FILL
	size_flags_vertical=Control.SIZE_EXPAND_FILL
	fallback=R.icon(EMBLEM,220)
	add_child(fallback)
	fallback.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

func has_asset()->bool:return ResourceLoader.exists(MODEL)

func open_model(lang:String)->void:
	language=lang
	if ready_for_display or requested or not has_asset():return
	requested=true
	call_deferred("_register_load")

func _register_load()->void:
	if not requested or not is_inside_tree():return
	var host:=get_tree().root
	loader=host.get_node_or_null(LOADER.NAME)
	if not is_instance_valid(loader) or loader.is_queued_for_deletion():
		loader=LOADER.new()
		host.add_child(loader)
	loader.watch(self)

func _receive_loaded_model(res:PackedScene)->void:
	loader=null
	if not requested or not is_inside_tree():return
	requested=false
	if res==null:return
	preview_instance=res.instantiate() as Node3D
	if not is_instance_valid(preview_instance):return
	var players:=preview_instance.find_children("*","AnimationPlayer",true,false)
	var skeletons:=preview_instance.find_children("*","Skeleton3D",true,false)
	var mounted_bones:=false
	if skeletons.size()==1:
		# Godot joins the two glTF skins when the rider root is attached to a
		# horse bone. It retains all 195 original bones plus one mount node.
		var sk:=skeletons[0] as Skeleton3D
		mounted_bones=sk.get_bone_count()==196 and sk.find_bone("Head")>=0 and sk.find_bone("head")>=0 and sk.find_bone("wrist.L")>=0
		on_foot=sk.get_bone_count()==53 and sk.find_bone("head")>=0 and sk.find_bone("wrist.L")>=0 and sk.find_bone("foot.L")>=0 and sk.find_bone("cape.C.1")>=0 and sk.find_bone("finger4.R.tip")>=0
	elif skeletons.size()==2:
		var counts:Array[int]=[]
		for node in skeletons:counts.append((node as Skeleton3D).get_bone_count())
		counts.sort()
		mounted_bones=counts==[32,163]
	if players.size()<1 or not (mounted_bones or on_foot):
		preview_instance.free()
		preview_instance=null
		return
	for p in players:
		var a:=p as AnimationPlayer
		if a.has_animation("HeroIdle" if on_foot else "MountedIdle"):preview_player=a;break
		for clip in a.get_animation_list():
			if str(clip).contains("HeroIdle" if on_foot else "MountedIdle"):
				preview_player=a
				break
		if is_instance_valid(preview_player):break
	if not is_instance_valid(preview_player):
		preview_instance.free()
		preview_instance=null
		return
	_build_preview_world()
	ready_for_display=true
	fallback.hide()
	ready_model.emit()

func _build_preview_world()->void:
	holder=SubViewportContainer.new()
	holder.name="IsolatedHeroViewport"
	holder.stretch=true
	holder.mouse_filter=Control.MOUSE_FILTER_IGNORE
	add_child(holder)
	holder.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	viewport=SubViewport.new()
	viewport.own_world_3d=true
	viewport.transparent_bg=false
	viewport.render_target_update_mode=SubViewport.UPDATE_WHEN_VISIBLE
	viewport.msaa_3d=Viewport.MSAA_2X
	holder.add_child(viewport)
	var stage:=Node3D.new()
	viewport.add_child(stage)
	stage.add_child(preview_instance)
	if not on_foot:_tint_display_horse()
	var env:=WorldEnvironment.new()
	env.environment=Environment.new()
	env.environment.background_mode=Environment.BG_COLOR
	env.environment.background_color=Color.TRANSPARENT
	env.environment.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR
	env.environment.ambient_light_color=Color("#c6b6a5")
	env.environment.ambient_light_energy=.29
	# Isolated preview atmospheric depth only; no fog or lighting is shared
	# with the actual village/estate viewport.
	env.environment.fog_enabled=true
	env.environment.fog_mode=Environment.FOG_MODE_DEPTH
	env.environment.fog_light_color=Color("#786871")
	env.environment.fog_density=.12
	env.environment.fog_depth_begin=5.60
	env.environment.fog_depth_end=9.50
	env.environment.fog_depth_curve=1.30
	stage.add_child(env)
	# The owner-approved historical hall is an actual batched 3D scene
	# inside this viewport alone, never a pasted background or village edit.
	showroom=SHOWROOM.build(stage,on_foot,display_yaw,float(size.x)/maxf(size.y,1.0))
	var key:=DirectionalLight3D.new()
	key.light_color=Color("#ffe2bc")
	key.light_energy=.91
	key.shadow_enabled=true
	key.rotation_degrees=Vector3(-42,-32,0)
	stage.add_child(key)
	var fill:=DirectionalLight3D.new()
	fill.light_color=Color("#a7b8d2")
	fill.light_energy=.24
	fill.rotation_degrees=Vector3(-27,147,0)
	stage.add_child(fill)
	display_camera=Camera3D.new()
	display_camera.projection=Camera3D.PROJECTION_ORTHOGONAL
	display_camera.keep_aspect=Camera3D.KEEP_HEIGHT
	var aspect:=float(size.x)/maxf(size.y,1.0)
	# Keep the approved hall, framing, and controls fixed. Only the wider new
	# hero receives a responsive fit so both hands clear the side buttons.
	if on_foot and aspect<.65:
		var narrow_weight:=1.0-clampf((aspect-.56)/.09,0.0,1.0)
		preview_instance.scale*=lerpf(1.0,.92,narrow_weight)
		preview_instance.position.x-=.038*narrow_weight
	# Use the exact reference framing on 9:16; preserve cape/feet on taller phones.
	display_camera.size=maxf(2.13,1.30/maxf(aspect,.45)) if on_foot else 3.95
	display_camera.h_offset=-.032 if on_foot else 0.0
	display_radius=4.3 if on_foot else 6.735725641436
	display_height=1.38 if on_foot else 2.8
	target_height=.87 if on_foot else 1.35
	stage.add_child(display_camera)
	display_yaw=deg_to_rad(-18.0) if on_foot else atan2(4.4,5.1)
	_rotate_display(0.)
	display_camera.make_current()
	var animation_name:=StringName("HeroIdle" if on_foot else "MountedIdle")
	if not preview_player.has_animation(animation_name):
		for clip in preview_player.get_animation_list():
			if str(clip).contains("HeroIdle" if on_foot else "MountedIdle"):animation_name=clip;break
	loop_clip=animation_name
	preview_player.play(loop_clip)
	preview_player.animation_finished.connect(_on_animation_finished)

func _rotate_display(delta:float)->void:
	if not is_instance_valid(display_camera):return
	display_yaw=wrapf(display_yaw+delta,-PI,PI)
	display_camera.position=Vector3(sin(display_yaw)*display_radius,display_height,cos(display_yaw)*display_radius)
	display_camera.look_at(Vector3(0,target_height,0),Vector3.UP)
	if is_instance_valid(showroom):showroom.rotation.y=display_yaw

func _gui_input(event:InputEvent)->void:
	# Rotate only the studio camera watching this imported 3D model.
	# Never change camera angle, shadow or input of the real village.
	if not ready_for_display:return
	if event is InputEventScreenDrag:
		_rotate_display(-event.relative.x*.006)
		accept_event()
	elif event is InputEventMouseMotion and (event.button_mask&MOUSE_BUTTON_MASK_LEFT)!=0:
		_rotate_display(-event.relative.x*.006)
		accept_event()

func supports_walk()->bool:
	if not is_instance_valid(preview_player):return false
	for clip in preview_player.get_animation_list():
		if str(clip).contains("HeroWalk" if on_foot else "MountedWalk"):return true
	return false

func toggle_walk()->bool:
	# The animation runs in the isolated studio, not in the actual village.
	if not ready_for_display or not supports_walk():return false
	var want_walk:=not str(loop_clip).contains("Walk")
	var target:=("HeroWalk" if want_walk else "HeroIdle") if on_foot else ("MountedWalk" if want_walk else "MountedIdle")
	for clip in preview_player.get_animation_list():
		if str(clip).contains(target):
			loop_clip=clip
			preview_player.play(clip,.14)
			return want_walk
	return false

func _on_animation_finished(finished:StringName)->void:
	if ready_for_display and is_instance_valid(preview_player) and finished==loop_clip:preview_player.play(loop_clip)

func _tint_display_horse()->void:
	# Original licensed horse textures are near-white and use a multiplier.
	# Preserve the real texture/normal maps; only this isolated display's
	# duplicated materials receive the bay coat and dark mane multiplier.
	for node in preview_instance.find_children("*","MeshInstance3D",true,false):
		var mesh:=node as MeshInstance3D
		if not str(mesh.name).contains("Bay_Horse") or mesh.mesh==null:continue
		for i in mesh.mesh.get_surface_count():
			var original:=mesh.mesh.surface_get_material(i) as StandardMaterial3D
			if original==null or original.resource_name not in ["Coat","Hair"]:continue
			var local:=original.duplicate() as StandardMaterial3D
			local.albedo_color=Color("#79472f") if original.resource_name=="Coat" else Color("#292524")
			mesh.set_surface_override_material(i,local)
func release()->void:
	requested=false
	if is_instance_valid(loader):loader.unwatch(self)
	loader=null
	if is_instance_valid(viewport):viewport.render_target_update_mode=SubViewport.UPDATE_DISABLED
	# Stop and disconnect playback before unbinding skinned mesh instances.
	# Clearing only instance-specific animation libraries and bone caches
	# leaves all imported shared resources immutable for the next preview.
	if is_instance_valid(preview_player):
		if preview_player.animation_finished.is_connected(_on_animation_finished):
			preview_player.animation_finished.disconnect(_on_animation_finished)
		preview_player.stop()
		preview_player.clear_caches()
		for lib in preview_player.get_animation_library_list():preview_player.remove_animation_library(lib)
	loop_clip=&""
	if is_instance_valid(preview_instance):
		for child in preview_instance.find_children("*","MeshInstance3D",true,false):
			var mesh:=child as MeshInstance3D
			mesh.skeleton=NodePath("")
			mesh.skin=null
			mesh.material_override=null
			if mesh.mesh!=null:
				for surface in mesh.mesh.get_surface_count():mesh.set_surface_override_material(surface,null)
			mesh.mesh=null
		for child in preview_instance.find_children("*","Skeleton3D",true,false):
			(child as Skeleton3D).clear_bones()
	if is_instance_valid(holder):
		if holder.get_parent()==self:remove_child(holder)
		holder.queue_free()
	holder=null
	viewport=null
	display_camera=null
	showroom=null
	preview_instance=null
	preview_player=null
	ready_for_display=false
	on_foot=false
	if is_instance_valid(fallback):fallback.show()

