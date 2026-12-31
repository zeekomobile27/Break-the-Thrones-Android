extends Control
## On-demand isolated 3D preview for the first companion. It does not load
## during login or world navigation and never changes the real village camera.
## Selecting another companion or closing the roster releases the viewport.
signal ready_model
const LOADER=preload("res://scripts/strategy/hero_preview_loader.gd")
const MODEL=LOADER.MODEL
const R=preload("res://scripts/strategy/royal_window.gd")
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

func _ready()->void:
	name="HeroModelPreview"
	custom_minimum_size=Vector2(0,360)
	mouse_filter=Control.MOUSE_FILTER_IGNORE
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
	elif skeletons.size()==2:
		var counts:Array[int]=[]
		for node in skeletons:counts.append((node as Skeleton3D).get_bone_count())
		counts.sort()
		mounted_bones=counts==[32,163]
	if players.size()<1 or not mounted_bones:
		preview_instance.free()
		preview_instance=null
		return
	for p in players:
		var a:=p as AnimationPlayer
		if a.has_animation("MountedIdle"):preview_player=a;break
		for clip in a.get_animation_list():
			if str(clip).contains("MountedIdle"):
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
	viewport.transparent_bg=true
	viewport.render_target_update_mode=SubViewport.UPDATE_WHEN_VISIBLE
	viewport.msaa_3d=Viewport.MSAA_2X
	holder.add_child(viewport)
	var stage:=Node3D.new()
	viewport.add_child(stage)
	stage.add_child(preview_instance)
	_tint_display_horse()
	var env:=WorldEnvironment.new()
	env.environment=Environment.new()
	env.environment.background_mode=Environment.BG_COLOR
	env.environment.background_color=Color.TRANSPARENT
	env.environment.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR
	env.environment.ambient_light_color=Color("#d7c8b0")
	env.environment.ambient_light_energy=.54
	stage.add_child(env)
	# Actual display dais, not a pasted picture of the rider. The original
	# world remains in its own Viewport and does not share these display lights.
	var plinth:=MeshInstance3D.new()
	var stone:=CylinderMesh.new()
	stone.top_radius=1.0
	stone.bottom_radius=1.05
	stone.height=.066
	stone.radial_segments=64
	plinth.mesh=stone
	plinth.position=Vector3(0,-.036,0)
	plinth.scale=Vector3(.80,1,1.45)
	var mat:=StandardMaterial3D.new()
	mat.albedo_color=Color("#62544a")
	mat.roughness=.68
	var grain:=FastNoiseLite.new()
	grain.frequency=.075
	grain.seed=37
	# Generate the same grain synchronously at modest resolution. A
	# NoiseTexture2D worker can outlive a rapidly closed preview or headless
	# test; a completed image has no outstanding background work.
	var surface:=grain.get_seamless_image(128,128)
	surface.convert(Image.FORMAT_RGBA8)
	var dark:=Color("#322a25")
	var pale:=Color("#a69784")
	for y in surface.get_height():
		for x in surface.get_width():
			surface.set_pixel(x,y,dark.lerp(pale,surface.get_pixel(x,y).r))
	mat.albedo_texture=ImageTexture.create_from_image(surface)
	plinth.material_override=mat
	stage.add_child(plinth)
	var rim:=MeshInstance3D.new()
	var ring:=CylinderMesh.new()
	ring.top_radius=1.055
	ring.bottom_radius=1.055
	ring.height=.018
	ring.radial_segments=64
	rim.mesh=ring
	rim.position=Vector3(0,-.075,0)
	rim.scale=Vector3(.80,1,1.45)
	var gold:=StandardMaterial3D.new()
	gold.albedo_color=Color("#b38a49")
	gold.metallic=.45
	gold.roughness=.5
	rim.material_override=gold
	stage.add_child(rim)
	var key:=DirectionalLight3D.new()
	key.light_color=Color("#ffdfb8")
	key.light_energy=.92
	key.shadow_enabled=true
	key.rotation_degrees=Vector3(-42,-32,0)
	stage.add_child(key)
	var fill:=DirectionalLight3D.new()
	fill.light_color=Color("#a7bddc")
	fill.light_energy=.46
	fill.rotation_degrees=Vector3(-27,147,0)
	stage.add_child(fill)
	var camera:=Camera3D.new()
	camera.projection=Camera3D.PROJECTION_ORTHOGONAL
	camera.keep_aspect=Camera3D.KEEP_HEIGHT
	camera.size=3.95
	stage.add_child(camera)
	camera.position=Vector3(4.4,2.8,5.1)
	camera.look_at(Vector3(0,1.35,0),Vector3.UP)
	camera.make_current()
	var animation_name:=StringName("MountedIdle")
	if not preview_player.has_animation(animation_name):
		for clip in preview_player.get_animation_list():
			if str(clip).contains("MountedIdle"):animation_name=clip;break
	loop_clip=animation_name
	preview_player.play(loop_clip)
	preview_player.animation_finished.connect(_on_animation_finished)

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
	preview_instance=null
	preview_player=null
	ready_for_display=false
	if is_instance_valid(fallback):fallback.show()

