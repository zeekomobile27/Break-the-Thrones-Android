extends Node3D
## Real 3D proposal for the approved strategy direction. Deliberately independent
## of the existing 4-member Firebase room. No writes, purchases, or fake players.
const STRATEGY_TERRAIN = preload("res://art/world/referenceterrain.glb")
const NPC_HOME = preload("res://art/world/referencehome1.glb")
# The same five detailed PackedScenes are instanced in both the private
# estate and the shared village. Import-generated mesh LODs preserve the
# identical architectural silhouette as the player zooms out.
const HOME_LEVELS = [preload("res://art/world/referenceprivatekeep1.glb"),preload("res://art/world/referenceprivatekeep2.glb"),preload("res://art/world/referenceprivatekeep3.glb"),preload("res://art/world/referenceprivatekeep4.glb"),preload("res://art/world/referenceprivatekeep5.glb")]
const CASTLE_WALLS = preload("res://art/world/referencecastlewalls.glb")
const ROYAL_PALACE = preload("res://art/world/referencepalace.glb")
const REFERENCE_TREE = preload("res://art/world/reference_tree.glb")
const REFERENCE_SHRUB = preload("res://art/world/reference_shrub.glb")
const REFERENCE_STALL = preload("res://art/world/referencestall.glb")
const CLAY_POT = preload("res://art/world/planter_pot_clay.glb")
const CERAMIC_POT = preload("res://art/world/ceramic_pot.glb")
const WELL = preload("res://art/world/well.glb")
const PALM = preload("res://art/world/palma.glb")
const PALM_LOD = preload("res://art/world/palmalod.glb")
const DATES = preload("res://art/world/marketdates.glb")
const GRAINS = preload("res://art/world/marketgrains.glb")
const POTTERY = preload("res://art/world/marketpottery.glb")
const CLOTH = preload("res://art/world/markettextiles.glb")
const FONT = preload("res://assets/ui/LOTV-UI.ttf")
const RESIDENT = preload("res://scripts/avatar_visual.gd")
const LOT_COUNT := 100
const PITCH_MIN := 0.08
const PITCH_MAX := 1.565
const ZOOM_MIN := 3.0
const ZOOM_MAX := 310.0
const EYE_HEIGHT_MIN := 1.15
signal landmark_selected(kind: String, index: int, center: Vector3)
@export var visual_review_mode: bool = true
var upgrade_button: Button
var camera: Camera3D
var focus := Vector3(0, 0, 8)
var desired_focus := focus
var yaw := 0.37
var pitch := 0.85
var camera_yaw := yaw
var camera_pitch := pitch
var distance := 43.0
var desired_distance := distance
var lots: Array[Dictionary] = []
var npc_homes: Array[Node3D] = []
var landmarks: Array[Dictionary] = []
var selected_landmark: Dictionary = {}
var home_bounds_by_tier: Dictionary = {}
var npc_home_bounds := AABB(Vector3(-4.2,0,-4.7),Vector3(8.4,4.4,9.4))
var landmark_focus_button: Button
var residents: Array[Dictionary] = []
var birds: Array[Node3D] = []
var clock := 0.0
var selected := -1
var panel: PanelContainer
var info: Label
var title_label: Label
var translated_buttons: Array[Dictionary] = []
var language := "ar"
var drag_start := Vector2.ZERO
var drag_moved := false
var fingers: Dictionary = {}
var pinch := 0.0
var gesture_angle := 0.0
var gesture_center := Vector2.ZERO
var gesture_active := false
var mouse_orbit := false
var gesture_hint:Label
var pan_velocity:=Vector3.ZERO
var pan_sample_usec:=0
var last_pan_drag_usec:=0
var pan_gliding:=false
var mouse_down := false
var floor_material: StandardMaterial3D
var grass_material: StandardMaterial3D
var wall_material: StandardMaterial3D
var selection: MeshInstance3D
var royal_palace: Node3D
var root_geometry: Node3D

func _ready() -> void:
	Engine.max_fps = 45
	root_geometry = Node3D.new()
	add_child(root_geometry)
	_setup_environment()
	_setup_materials()
	_build_village()
	for i in npc_homes.size():
		_register_landmark("resident",i,npc_homes[i],npc_home_bounds)
	_setup_life()
	for i in residents.size():
		_register_landmark("person",i,residents[i].node,AABB(Vector3(-.42,0,-.42),Vector3(.84,1.90,.84)))
	_filter_materials(root_geometry)
	camera = Camera3D.new()
	camera.keep_aspect = Camera3D.KEEP_WIDTH
	camera.fov = 53
	camera.near = 0.10
	camera.far = 670
	add_child(camera)
	camera.make_current()
	_sync_camera(1.0)
	_setup_ui()

func _setup_environment() -> void:
	var s := DirectionalLight3D.new()
	s.rotation_degrees = Vector3(-45, -35, 0)
	s.light_color = Color(1.0, 0.96, 0.90)
	s.light_energy = 0.91
	s.shadow_enabled = true
	s.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	s.directional_shadow_max_distance = 180.0
	s.shadow_normal_bias = 0.55
	s.shadow_bias = 0.35
	s.shadow_blur = 0.42
	add_child(s)
	var sky_material := PanoramaSkyMaterial.new()
	sky_material.panorama = load("res://art/world/daylight.hdr")
	sky_material.energy_multiplier = 1.05
	var sky := Sky.new()
	sky.sky_material = sky_material
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.83,0.85,0.91)
	env.ambient_light_energy = 0.54
	env.ambient_light_sky_contribution = 0.0
	env.reflected_light_source = 1
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 0.89
	env.fog_enabled = true
	env.fog_density = 0.00085
	env.fog_light_color = Color(0.74,0.74,0.70)
	env.fog_sky_affect = 0.0
	var node := WorldEnvironment.new()
	node.environment = env
	add_child(node)

func _setup_materials() -> void:
	var probe := HOME_LEVELS[1].instantiate()
	wall_material = _find_material(probe, "refstone", Color(0.67,0.49,0.32))
	probe.free()
	var terrain := STRATEGY_TERRAIN.instantiate()
	floor_material = _find_material(terrain, "refearth", Color(0.73,0.60,0.42))
	grass_material = _find_material(terrain, "refgrass", Color(0.29,0.39,0.14)).duplicate() as StandardMaterial3D
	grass_material.albedo_color=Color(.50,.75,.31)
	terrain.free()

func _find_material(n: Node, key: String, fallback: Color) -> StandardMaterial3D:
	var found := _lookup_material(n, key)
	if found != null:
		return found
	var m := StandardMaterial3D.new()
	m.albedo_color = fallback
	m.roughness = 0.98
	return m

func _lookup_material(n: Node, key: String) -> StandardMaterial3D:
	if n is MeshInstance3D and n.mesh:
		for i in n.mesh.get_surface_count():
			var mat: Material = n.get_active_material(i)
			if mat is StandardMaterial3D and key in mat.resource_name.to_lower():
				return mat
	for c in n.get_children():
		var mat := _lookup_material(c, key)
		if mat != null:
			return mat
	return null

func _module(scene: PackedScene, parent: Node3D, at: Vector3, scale_by: Vector3 = Vector3.ONE, angle: float = 0.0) -> Node3D:
	var n := scene.instantiate() as Node3D
	parent.add_child(n)
	n.position = at
	n.scale = scale_by
	n.rotation.y = angle
	return n

func _box(parent: Node3D, at: Vector3, size: Vector3, mat: Material) -> MeshInstance3D:
	var n := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	mesh.material = mat
	n.mesh = mesh
	parent.add_child(n)
	n.position = at
	return n

func _garden_patch(parent: Node3D, at: Vector3, radius: Vector2, seed: int) -> void:
	# Irregular earthen garden margin, within the system home or player yard only.
	# Real terrain surface with shared photographic greenery, not a flat tree image.
	var surface:=SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	surface.set_material(grass_material)
	for i in range(16):
		var a:=TAU*float(i)/16.0
		var b:=TAU*float(i+1)/16.0
		var ra:=0.92+0.075*sin(a*5.0+seed)
		var rb:=0.92+0.075*sin(b*5.0+seed)
		var v:=Vector3(cos(a)*radius.x*ra,0,sin(a)*radius.y*ra)
		var w:=Vector3(cos(b)*radius.x*rb,0,sin(b)*radius.y*rb)
		for pos in [Vector3.ZERO,w,v]:
			surface.set_normal(Vector3.UP)
			surface.set_uv(Vector2(pos.x,pos.z)*0.75)
			surface.add_vertex(pos)
	var patch:=MeshInstance3D.new()
	patch.mesh=surface.commit()
	parent.add_child(patch)
	patch.position=at+Vector3(0,0.025,0)
	patch.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

func _disable_terrain_shadow_cast(n: Node) -> void:
	# Flat land must receive house shadows, not cast a shadow onto itself.
	# This prevents the distance-dependent staircase/dotted shadow-map pattern.
	if n is GeometryInstance3D:
		n.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for child in n.get_children():
		_disable_terrain_shadow_cast(child)

func _apply_landscape_material(terrain: Node3D) -> void:
	# All terrain surfaces use one continuous world-space material so the
	# authored earth/grass/rock mesh boundaries never show as square patches.
	# Existing scanned textures are reused; nothing new in the APK.
	var stone:=_find_material(terrain,"refmountain",Color(.55,.43,.32))
	if floor_material.albedo_texture==null or grass_material.albedo_texture==null or stone.albedo_texture==null:
		return
	var shader:=Shader.new()
	shader.code="""shader_type spatial;
render_mode cull_back, diffuse_burley;
uniform sampler2D earth_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D grass_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D rock_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D rock_normal_tex : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
varying vec3 world_p;
varying vec3 world_n;
float hash2(vec2 p) {
	vec3 q=fract(vec3(p.x,p.y,p.x)*0.1031);
	q+=dot(q,q.yzx+33.33);
	return fract((q.x+q.y)*q.z);
}
float noise2(vec2 p) {
	vec2 i=floor(p); vec2 f=fract(p);
	f=f*f*(3.0-2.0*f);
	return mix(mix(hash2(i),hash2(i+vec2(1.0,0.0)),f.x),
		mix(hash2(i+vec2(0.0,1.0)),hash2(i+vec2(1.0,1.0)),f.x),f.y);
}
vec2 rotated(vec2 p) {
	return vec2(0.866*p.x+0.5*p.y,-0.5*p.x+0.866*p.y);
}
// Triplanar scanned limestone; hue and bedded layers continue across
// faces and ridges in world space. No camera-facing image or texture seams.
vec3 cliff_color(vec3 p,vec3 n) {
	vec3 w=pow(abs(n),vec3(4.0));
	w/=max(w.x+w.y+w.z,0.0001);
	vec3 rocky=texture(rock_tex,p.zy/5.6).rgb*w.x
		+texture(rock_tex,p.xz/7.5).rgb*w.y
		+texture(rock_tex,p.xy/5.6).rgb*w.z;
	float beds=p.y*0.25+p.x*0.044+p.z*0.031+noise2(p.xz*0.032)*0.90;
	float layer=smoothstep(-0.36,0.66,sin(beds*3.14159));
	float seams=pow(1.0-abs(sin(beds*3.14159)),14.0);
	float patch=noise2(p.xz*0.019+vec2(9.2));
	float exposed=clamp(1.0-n.y,0.0,1.0);
	vec3 mineral=mix(vec3(0.73,0.78,0.83),vec3(1.10,0.99,0.87),patch);
	// Warm exposed strata below, subtly cooler distant higher ridges.
	float cool=smoothstep(32.0,90.0,p.y);
	mineral=mix(mineral,vec3(0.75,0.83,0.94),cool*0.53);
	return rocky*mineral*(0.79+0.27*layer-0.13*seams*exposed);
}
vec3 cliff_normal(vec3 p,vec3 n) {
	vec3 w=pow(abs(n),vec3(4.0));
	w/=max(w.x+w.y+w.z,0.0001);
	vec2 bx=texture(rock_normal_tex,p.zy/5.6).xy*2.0-1.0;
	vec2 by=texture(rock_normal_tex,p.xz/7.5).xy*2.0-1.0;
	vec2 bz=texture(rock_normal_tex,p.xy/5.6).xy*2.0-1.0;
	vec3 bump=vec3(0.0,bx.y,bx.x)*w.x
		+vec3(by.x,0.0,by.y)*w.y+vec3(bz.x,bz.y,0.0)*w.z;
	return normalize(n+(bump-n*dot(bump,n))*0.28);
}
void vertex() {
	world_p=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz;
	world_n=normalize(MODEL_NORMAL_MATRIX*NORMAL);
}
void fragment() {
	vec2 p=world_p.xz;
	vec3 n=normalize(world_n);
	float field=noise2(p*0.023+vec2(4.1,9.3))*0.66+noise2(p*0.069-vec2(5.0,3.0))*0.34;
	float edge=max(abs(p.x)/95.0,abs(p.y)/93.0);
	float margin=smoothstep(0.75,1.05,edge+(field-0.5)*0.25);
	float meadow=smoothstep(0.52,0.76,field)*0.87;
	float mottling=noise2(p*0.21+vec2(8.0));
	float greenery=max(margin,meadow)*(0.69+0.31*mottling);
	// Worn central market lane, with a broad irregular transition.
	greenery*=mix(0.24,1.0,smoothstep(4.0,11.0,abs(p.x)));
	// Low valleys and sheltered approaches retain earth/olive meadow;
	// fractured steep slopes and the higher ridges are exposed limestone.
	float steep=clamp(1.0-n.y,0.0,1.0);
	float rock=max(smoothstep(8.0,27.0,world_p.y),
		smoothstep(0.12,0.48,steep)*smoothstep(0.5,4.2,world_p.y));
	rock=max(rock,smoothstep(3.8,11.5,world_p.y)*field*0.64);
	greenery*=1.0-smoothstep(0.1,0.55,steep)*0.78;
	vec3 result;
	if (rock>0.985) {
		result=cliff_color(world_p,n);
	} else {
		// Cross-fade two rotated texture scales; no obvious repeated tile grid.
		vec3 e1=texture(earth_tex,p/3.4).rgb;
		vec3 e2=texture(earth_tex,rotated(p)/7.8+vec2(0.31,0.64)).rgb;
		vec3 earth=mix(e1,e2,0.31+0.29*field)*(0.83+0.24*field);
		vec3 g1=texture(grass_tex,p/3.7).rgb;
		vec3 g2=texture(grass_tex,rotated(p)/7.1+vec2(0.61,0.22)).rgb;
		float leaf=dot(mix(g1,g2,0.43),vec3(0.299,0.587,0.114));
		// The original dry grass scan is yellow; remap its natural variation
		// onto a restrained olive/green palette rather than neon or yellow.
		vec3 grass=mix(vec3(0.027,0.083,0.012),vec3(0.14,0.29,0.055),clamp(leaf*1.85+field*0.18,0.0,1.0));
		grass*=0.88+0.22*mottling;
		result=mix(earth,grass,clamp(greenery,0.0,1.0));
		if (rock>0.015) {
			result=mix(result,cliff_color(world_p,n),rock);
		}
	}
	ALBEDO=result;
	// Genuine scanned rock relief catches the same scene sunlight on all
	// sides. Avoid spending extra normal samples for flat village paths.
	if (rock>0.1) {
		vec3 bumped=cliff_normal(world_p,n);
		NORMAL=normalize(mat3(VIEW_MATRIX)*mix(n,bumped,rock));
	}
	ROUGHNESS=mix(0.96,0.86,rock);
	SPECULAR=mix(0.15,0.23,rock);
}
"""
	var mat:=ShaderMaterial.new()
	mat.resource_name="ContinuousValleyTerrain"
	mat.shader=shader
	mat.set_shader_parameter("earth_tex",floor_material.albedo_texture)
	mat.set_shader_parameter("grass_tex",grass_material.albedo_texture)
	mat.set_shader_parameter("rock_tex",stone.albedo_texture)
	mat.set_shader_parameter("rock_normal_tex",stone.normal_texture)
	_override_terrain_material(terrain,mat)

func _override_terrain_material(node: Node,mat: ShaderMaterial) -> void:
	if node is MeshInstance3D:
		node.material_override=mat
	for child in node.get_children():
		_override_terrain_material(child,mat)

func _build_village() -> void:
	# Continuous metre-scale valley surface, with naturally blended worn-earth
	# lanes and eroded mountains. No overlapping flat terrain tiles.
	var terrain_instance := _module(STRATEGY_TERRAIN,root_geometry,Vector3.ZERO)
	_disable_terrain_shadow_cast(terrain_instance)
	_apply_landscape_material(terrain_instance)
	# A market square splits four neighborhoods. Every reserved plot has a unique
	# ID and non-overlapping footprint; none represents an authenticated account.
	var plot_id := 0
	for row in 10:
		for col in 10:
			var x := (float(col) - 4.5) * 13.5 + (-14.75 if col < 5 else 14.75)
			var z := (float(row) - 4.5) * 14.0
			var p := Vector3(x,0,z)
			var holder := Node3D.new()
			holder.name = "Plot_%03d" % (plot_id+1)
			root_geometry.add_child(holder)
			holder.position = p
			# Reserved player land starts empty. A real player construction will
			# eventually be a server-authoritative state change; never fake occupied slots.
			var tier := 0
			lots.append({"id":plot_id+1,"holder":holder,"tier":tier,"farmTier":0,"expanded":false,"name":"","owned":false,"position":p,"visual":null})
			_build_plot(plot_id)
			plot_id += 1
	# Twenty system households, deliberately far apart and outside player
	# parcels: four on each side and four independent central avenue sites.
	var positions: Array[Vector3] = []
	for edge in [-1,1]:
		for z in [-52.0,-18.0,18.0,52.0]:
			positions.append(Vector3(edge*87.0,0,z))
	for edge in [-1,1]:
		for x in [-57.0,-28.0,28.0,57.0]:
			positions.append(Vector3(x,0,edge*79.0))
	positions.append_array([Vector3(-5.1,0,-65),Vector3(5.1,0,-52),Vector3(-5.1,0,57),Vector3(5.1,0,70)])
	for i in positions.size():
		var at := positions[i]
		var heading := -PI/2 if at.x<0 else PI/2
		if absf(at.z)>76:
			heading=PI if at.z<0 else 0.0
		var home := _module(NPC_HOME,root_geometry,at,Vector3.ONE*(0.87+float(i%3)*0.045),heading)
		home.name="SystemResidentHome_%02d"%(i+1)
		npc_homes.append(home)
		if i==0:
			npc_home_bounds=_model_local_bounds(home)
		_garden_patch(home,Vector3(2.8,0,-2.5),Vector2(1.08,1.18),i)
		_module(CLAY_POT,home,Vector3(-2.7,0,-1.7),Vector3.ONE*.9)
		if i%2==0:
			_module(REFERENCE_TREE,home,Vector3(3.15,0,-2.5),Vector3.ONE*.78,float(i)*1.13)
		else:
			_module(PALM_LOD,home,Vector3(3.1,0,-2.4),Vector3.ONE*.76,float(i))
		if i%3==0:
			_module(REFERENCE_SHRUB,home,Vector3(0.4,0,-3.0),Vector3.ONE*.55,0.2)
	# The shade trees are genuine branch/leaves geometry with one shared resource.
	for i in 8:
		var z := 22.0+float(i/2)*7.6
		var x := -11.2 if i%2==0 else 11.2
		_module(REFERENCE_TREE,root_geometry,Vector3(x,0,z),Vector3.ONE*(.88+float(i%3)*.10),float(i)*.62)
	for i in 9:
		var x := -86.0+i*21.5
		_module(PALM_LOD,root_geometry,Vector3(x,0,91.2),Vector3.ONE*(.88+float(i%4)*.07),float(i))
	for i in 6:
		var z := 23.0 + float(i/2)*9.0
		var x := -5.1 if i%2==0 else 5.1
		var stall := _module(REFERENCE_STALL,root_geometry,Vector3(x,0,z),Vector3.ONE*(0.94+0.035*(i%3)),PI*float(i%2)+0.07*sin(i))
		_register_landmark("market",i,stall,AABB(Vector3(-2.5,0,-2.0),Vector3(5.0,3.5,4.0)))
		_module([DATES,GRAINS,POTTERY,CLOTH][i%4],stall,Vector3.ZERO)
		_module(CLAY_POT,stall,Vector3(1.8,0,0.7),Vector3.ONE*(1.2+0.12*(i%2)))
		if i%2==1:
			_module(CERAMIC_POT,stall,Vector3(1.42,0,0.15),Vector3.ONE*.92)
	_module(WELL,root_geometry,Vector3(0,0,31),Vector3.ONE*1.12)
	for i in 6:
		_module(PALM,root_geometry,Vector3(-11.3 if i%2==0 else 11.3,0,-53+float(i/2)*12),Vector3.ONE*0.96,float(i)*1.13)
	_build_green_margins()
	# Royal seat at the exact centre of the village. It occupies public
	# ground only: all 100 reserved player parcel IDs and NPC homes survive.
	royal_palace = _module(ROYAL_PALACE, root_geometry, Vector3.ZERO)
	royal_palace.name = "RoyalVillagePalace"
	_register_landmark("palace",0,royal_palace,AABB(Vector3(-13.05,-.06,-14.85),Vector3(26.1,17.80,29.7)),[
		AABB(Vector3(-6.30,.90,-10.58),Vector3(12.60,5.60,10.65)),
		AABB(Vector3(-5.30,6.60,-9.90),Vector3(10.60,3.90,8.48)),
		AABB(Vector3(-5.65,10.48,-9.60),Vector3(11.3,7.22,7.30)),
		AABB(Vector3(-9.98,.83,-11.23),Vector3(3.84,8.90,11.68)),
		AABB(Vector3(6.14,.83,-11.23),Vector3(3.84,8.90,11.68))])
	var royal_water:Node3D=preload("res://scripts/strategy/royal_water.gd").new()
	root_geometry.add_child(royal_water)
	royal_water.build(self)
	for side in [-1,1]:
		for z in [5.3,10.5]:
			_module(REFERENCE_SHRUB,royal_palace,Vector3(side*8.7,.79,z),Vector3.ONE*.67,float(side)+z)
	var mesh := BoxMesh.new()
	mesh.size = Vector3(12.4,0.035,11.0)
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(0.81,0.59,0.25,0.26)
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mesh.material = m
	selection = MeshInstance3D.new()
	selection.mesh = mesh
	root_geometry.add_child(selection)
	selection.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	selection.hide()

func _build_green_margins() -> void:
	# Small shared real 3D leaves, clustered along the open perimeter. No per-
	# plant assets, no obstruction of parcels, roads, farm strips or NPC houses.
	var rng := RandomNumberGenerator.new()
	rng.seed=4701
	var groundcover := SurfaceTool.new()
	groundcover.begin(Mesh.PRIMITIVE_TRIANGLES)
	var foliage := StandardMaterial3D.new()
	foliage.vertex_color_use_as_albedo=true
	foliage.cull_mode=BaseMaterial3D.CULL_DISABLED
	foliage.roughness=.96
	groundcover.set_material(foliage)
	for i in range(7):
		var angle:=TAU*float(i)/7.0+.2
		var side:=Vector3(cos(angle),0,sin(angle))
		var across:=Vector3(-side.z,0,side.x)
		var point:=Vector3.ZERO
		var mid:=side*.12+Vector3(0,.14+float(i%3)*.03,0)
		var tip:=side*.25+Vector3(0,.23+float(i%2)*.08,0)
		var w:=across*.021
		for v in [point,mid-w,mid+w,mid-w,tip,mid+w]:
			groundcover.set_color(Color(.34,.47,.15).lerp(Color(.51,.64,.24),clampf(v.y/.32,0.0,1.0)))
			groundcover.add_vertex(v)
	groundcover.generate_normals()
	var mesh:=groundcover.commit()
	var placements:Array[Transform3D]=[]
	for i in range(960):
		var side:=i%4
		var x:=rng.randf_range(-92.5,92.5)
		var z:=rng.randf_range(-90.5,90.5)
		if side<2:
			x=rng.randf_range(85.5,94.2)*(1.0 if side==0 else -1.0)
		else:
			z=rng.randf_range(83.5,92.2)*(1.0 if side==2 else -1.0)
		var p:=Vector3(x,0,z)
		var clear:=true
		for home in npc_homes:
			if absf(home.position.x-p.x)<6.4 and absf(home.position.z-p.z)<6.4:
				clear=false
				break
		if not clear:
			continue
		for lot in lots:
			if absf(lot.position.x-p.x)<6.5 and absf(lot.position.z-p.z)<5.9:
				clear=false
				break
		if not clear or sin(x*.18+z*.13)+cos(z*.23-x*.07)<-.31:
			continue
		var scale_by:=rng.randf_range(.69,1.28)
		placements.append(Transform3D(Basis(Vector3.UP,rng.randf_range(0,TAU)).scaled(Vector3.ONE*scale_by),p))
		if placements.size()>=480:
			break
	var mm:=MultiMesh.new()
	mm.transform_format=MultiMesh.TRANSFORM_3D
	mm.mesh=mesh
	mm.instance_count=placements.size()
	for i in placements.size():
		mm.set_instance_transform(i,placements[i])
	var instance:=MultiMeshInstance3D.new()
	instance.name="SharedLowCostValleyGroundcover"
	instance.multimesh=mm
	instance.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root_geometry.add_child(instance)

func _build_plot(index: int) -> void:
	var lot: Dictionary = lots[index]
	if is_instance_valid(lot.visual):
		lot.visual.free()
	var parent := Node3D.new()
	lot.holder.add_child(parent)
	lot.visual = parent
	lot["residence"]=null
	lots[index] = lot
	var t := int(lot.tier)
	# Vacant land still has no castle. An assigned but undeveloped holding
	# receives only a perimeter; the receipt's level must be >0 for the keep.
	if t==0 and str(lot.get("name","")).is_empty():
		for x in [-5.9,5.9]:
			for z in [-5.2,5.2]:
				_box(parent,Vector3(x,0.06,z),Vector3(.24,.12,.24),wall_material)
		return
	var heading := -PI/2 if float(lot.position.x)<0 else PI/2
	var residence := Node3D.new()
	parent.add_child(residence)
	residence.rotation.y=heading
	var spread:=.76+float(t)*.048
	_module(CASTLE_WALLS,residence,Vector3.ZERO,Vector3(.90*spread,1.0,spread))
	if t>0:
		# Uniform map representation keeps the real staircase, arch, towers
		# and carved marble of the private keep. All copies share mesh/material
		# resources and Godot's automatic mesh LOD, rather than simpler lookalikes.
		var keep:=_module(HOME_LEVELS[t-1],residence,Vector3(0,.08,-.75),Vector3.ONE*.62)
		for model:MeshInstance3D in keep.find_children("*","MeshInstance3D",true,false):
			model.lod_bias=.85
	lot["residence"]=residence
	lots[index]=lot
	if not home_bounds_by_tier.has(t):
		home_bounds_by_tier[t]=_model_local_bounds(residence)
	# Outside silhouette matches the inner courtyard keep and gate. Details
	# are scaled to the map's compact footprint, leaving the side strip free.
	_module(CLAY_POT,residence,Vector3(-2.55,0,.85),Vector3.ONE*.7)
	_module(PALM_LOD,residence,Vector3(2.7,0,1.85),Vector3.ONE*.58,float(index))
	_garden_patch(residence,Vector3(2.5,0,1.6),Vector2(.75,1.05),index)
	if bool(lot.get("expanded",false)):
		_build_farm_strip(parent, int(lot.get("farmTier",0)), heading)

func _build_farm_strip(parent: Node3D, farm_tier: int, heading: float) -> void:
	# A reserved side strip INSIDE this player's parcel; never appropriates
	# another player's plot or an NPC residence. A private farm takes real land.
	var strip_side := 1.0 if heading>0 else -1.0
	var x := strip_side*5.42
	var soil_mesh := PlaneMesh.new()
	soil_mesh.size=Vector2(1.38,6.3)
	var soil_res := floor_material.duplicate() as StandardMaterial3D
	soil_res.albedo_color = Color(.49,.38,.23)
	soil_res.uv1_scale=Vector3(1.0,3.2,1)
	soil_mesh.material=soil_res
	var soil := MeshInstance3D.new()
	soil.mesh=soil_mesh
	parent.add_child(soil)
	soil.position=Vector3(x,0.03,0)
	for z in [-3.16,3.16]:
		_box(parent,Vector3(x,.16,z),Vector3(1.38,.30,.20),wall_material)
	if farm_tier>0:
		# Reusable genuine leaf geometry grouped with MultiMesh, not sprites.
		var crop_mat:=StandardMaterial3D.new()
		crop_mat.albedo_color=Color(.23,.39,.12) if farm_tier==1 else Color(.30,.46,.16)
		crop_mat.cull_mode=BaseMaterial3D.CULL_DISABLED
		var plant:=SurfaceTool.new()
		plant.begin(Mesh.PRIMITIVE_TRIANGLES)
		plant.set_material(crop_mat)
		for branch in range(7):
			var a:=TAU*float(branch)/7.0
			var direction:=Vector3(cos(a),0,sin(a))
			var across:=Vector3(-sin(a),0,cos(a))*.025
			var height:=.24+farm_tier*.10+float(branch%3)*.025
			var tip:=direction*.16+Vector3(0,height,0)
			var middle:=direction*.06+Vector3(0,height*.62,0)
			var vein:=Vector3(0,.025,0)
			for pos in [vein,middle-across,middle+across,middle-across,tip,middle+across]:
				plant.set_uv(Vector2(pos.x*2.0,pos.y*2.0))
				plant.add_vertex(pos)
		plant.generate_normals()
		var leaf:=plant.commit()
		var mm:=MultiMesh.new()
		mm.transform_format=MultiMesh.TRANSFORM_3D
		mm.mesh=leaf
		mm.instance_count=22+farm_tier*10
		for i in mm.instance_count:
			var row:=i/3
			var p:=Vector3(x-.45+float(i%3)*.45,.20+farm_tier*.05,-2.9+float(row)*5.8/float((mm.instance_count+2)/3))
			mm.set_instance_transform(i,Transform3D(Basis(Vector3.UP,float(i)*.77),p))
		var veg:=MultiMeshInstance3D.new()
		veg.multimesh=mm
		parent.add_child(veg)

func _filter_materials(node: Node) -> void:
	# Reuse imported material resources and mipmap-filtered scanned surfaces.
	# This reduces far-view grain without duplicating geometry or textures.
	if node is MeshInstance3D and node.mesh:
		for i in node.mesh.get_surface_count():
			var m: Material = node.get_active_material(i)
			if m is StandardMaterial3D:
				m.texture_filter=BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
				if "lotv_ref" in m.resource_name.to_lower():
					m.normal_scale=minf(m.normal_scale,.20)
	for child in node.get_children():
		_filter_materials(child)

func _setup_life() -> void:
	# Visible residents are local ambient inhabitants, not online player avatars.
	var routes := [[Vector3(-1.8,0,21),Vector3(-1.8,0,43)], [Vector3(2.05,0,41),Vector3(2.05,0,20)], [Vector3(-8.0,0,24),Vector3(-8.0,0,39)], [Vector3(7.8,0,26)], [Vector3(-7.5,0,29)], [Vector3(-2.6,0,37)], [Vector3(2.9,0,34)]]
	for i in routes.size():
		var person := RESIDENT.new()
		person.model_path="res://art/character/reference_resident.glb"
		if not person.load_character({"face":"face%02d"%(i%3+1),"clothing":"robe%02d"%(i%3+1)}):
			person.free()
			continue
		root_geometry.add_child(person)
		person.position = routes[i][0]
		residents.append({"node":person,"route":routes[i],"target":1 if routes[i].size()>1 else 0})
	# Shared detailed volumetric doves with articulated feathers and glide.
	for i in 7:
		var b := preload("res://scripts/strategy/village_bird.gd").new()
		root_geometry.add_child(b)
		b.configure(i)
		birds.append(b)

func _sync_camera(blend: float) -> void:
	focus = focus.lerp(desired_focus, blend)
	distance = exp(lerpf(log(maxf(distance,.01)),log(maxf(desired_distance,.01)),blend))
	camera_yaw = lerp_angle(camera_yaw, yaw, blend)
	camera_pitch = lerpf(camera_pitch,clampf(pitch,PITCH_MIN,PITCH_MAX),blend)
	camera.transform=_camera_pose(focus,distance,camera_yaw,camera_pitch)

func _camera_pose(at: Vector3, zoom: float, heading: float, elevation: float) -> Transform3D:
	var dir:=Vector3(sin(heading)*cos(elevation),sin(elevation),cos(heading)*cos(elevation))
	var target:=at+Vector3(0,0.65,0)
	var camera_position:=target+dir*zoom
	camera_position.y=maxf(camera_position.y,EYE_HEIGHT_MIN)
	for landmark in landmarks:
		if landmark.kind!="palace":
			continue
		var palace:Node3D=landmark.node
		if not is_instance_valid(palace) or not palace.is_visible_in_tree():
			continue
		var local_target:=palace.to_local(target)
		var local:=palace.to_local(camera_position)
		var boxes:Array=landmark.get("collision_bounds",[])
		local=_resolve_palace_camera(local_target,local,boxes,palace.to_local(Vector3(0,EYE_HEIGHT_MIN,0)).y)
		camera_position=palace.to_global(local)
	camera_position.y=maxf(camera_position.y,EYE_HEIGHT_MIN)
	if camera_position.distance_squared_to(target)<.04:
		camera_position=target+Vector3(0,EYE_HEIGHT_MIN,.6)
	var aim:=target-camera_position
	var up:=Vector3.FORWARD if absf(aim.normalized().dot(Vector3.UP))>.9999 else Vector3.UP
	return Transform3D(Basis.looking_at(aim,up),camera_position)

func _inside_palace_mass(point:Vector3,boxes:Array)->bool:
	for box:AABB in boxes:
		if box.grow(.22).has_point(point):return true
	return false

func _resolve_palace_camera(aim:Vector3,desired:Vector3,boxes:Array,eye_floor:float)->Vector3:
	# Resolve against the UNION of the solid storeys, not by pushing
	# sequentially through intersecting boxes. A floor-clamped ray hit
	# otherwise moves straight back into the next solid storey.
	desired.y=maxf(eye_floor,desired.y)
	if not _inside_palace_mass(desired,boxes):return desired
	var ray:=desired-aim
	if ray.length_squared()>.001 and not _inside_palace_mass(aim,boxes):
		var distance_to_hit:=INF
		var before_hit:=desired
		for box:AABB in boxes:
			var hit:Variant=box.intersects_ray(aim,ray.normalized())
			if hit is Vector3:
				var d:float=aim.distance_squared_to(hit)
				if d<distance_to_hit and d<ray.length_squared():
					distance_to_hit=d
					before_hit=hit-ray.normalized()*.45
		before_hit.y=maxf(eye_floor,before_hit.y)
		if distance_to_hit<INF and before_hit.distance_squared_to(aim)>.04 and not _inside_palace_mass(before_hit,boxes):
			return before_hit
	# The aim can be underneath/inside the keep. Pick the nearest exit
	# face which is clear of ALL solid volumes after applying eye height.
	var merged:AABB=boxes[0]
	for box:AABB in boxes:merged=merged.merge(box)
	var candidates:Array[Vector3]=[]
	var bounds:Array=boxes.duplicate()
	bounds.append(merged)
	for box:AABB in bounds:
		candidates.append_array([
			Vector3(box.position.x-.45,desired.y,desired.z),
			Vector3(box.end.x+.45,desired.y,desired.z),
			Vector3(desired.x,desired.y,box.position.z-.45),
			Vector3(desired.x,desired.y,box.end.z+.45),
			Vector3(desired.x,box.end.y+.45,desired.z),
			Vector3(desired.x,maxf(eye_floor,box.position.y-.45),desired.z)])
	var best:=Vector3(desired.x,merged.end.y+.45,desired.z)
	var best_distance:=INF
	for c:Vector3 in candidates:
		if c.distance_squared_to(aim)<=.04 or _inside_palace_mass(c,boxes):continue
		var length:=desired.distance_squared_to(c)
		if length<best_distance:
			best_distance=length
			best=c
	return best

func _desired_pose() -> Transform3D:
	return _camera_pose(desired_focus,desired_distance,yaw,pitch)

func _ground_at(screen: Vector2,pose: Transform3D) -> Vector3:
	# The real camera uses KEEP_WIDTH. Match its perspective so the terrain
	# point underneath the fingers stays there during a pinch or map drag.
	var rect:=get_viewport().get_visible_rect()
	var width:=maxf(rect.size.x,1.0)
	var xy:=(screen-rect.get_center())*(2.0*tan(deg_to_rad(camera.fov)*0.5)/width)
	var direction:Vector3=(pose.basis*Vector3(xy.x,-xy.y,-1)).normalized()
	if direction.y>-.06:
		return Vector3.INF
	var t:=(.65-pose.origin.y)/direction.y
	if t<=0 or t>desired_distance*6.0+30.0:
		return Vector3.INF
	return pose.origin+direction*t

func _clamp_focus() -> void:
	desired_focus.x=clampf(desired_focus.x,-130,130)
	desired_focus.y=0.0
	desired_focus.z=clampf(desired_focus.z,-128,128)

func _anchor_shift(anchor: Vector3,screen: Vector2) -> bool:
	var after:=_ground_at(screen,_desired_pose())
	if not anchor.is_finite() or not after.is_finite():
		return false
	var shift:=anchor-after
	shift.y=0.0
	if shift.length()>desired_distance*2.5+10.0:
		return false
	desired_focus+=shift
	_clamp_focus()
	return true

func _process(delta: float) -> void:
	clock += delta
	if camera:
		_update_gesture()
		_update_pan_glide(delta)
		# Tighter tracking during contact, softer settle once released.
		var responsiveness:=27.0 if not fingers.is_empty() or mouse_down or mouse_orbit else 14.0
		_sync_camera(1.0-exp(-responsiveness*delta))
	for r in residents:
		var person: ValleyAvatarVisual = r.node
		if not person.is_visible_in_tree():
			continue
		var route: Array = r.route
		if route.size() < 2:
			person.set_motion(0)
			continue
		var v: Vector3 = route[r.target] - person.position
		if v.length() < 0.1:
			r.target = (int(r.target)+1)%route.size()
		else:
			person.position += v.normalized()*minf(delta*0.9,v.length())
			person.rotation.y = atan2(v.x,v.z)
			person.set_motion(0.9)
	for b in birds:
		if b.is_visible_in_tree():
			b.flight_at(clock)

func _camera_zoom_max()->float:
	return ZOOM_MAX

func _zoom(factor: float, anchor_screen: Vector2=Vector2.INF) -> void:
	if not is_finite(factor) or factor<=0:
		return
	var anchor:=Vector3.INF
	if anchor_screen.is_finite():
		anchor=_ground_at(anchor_screen,_desired_pose())
	desired_distance=clampf(desired_distance*factor,ZOOM_MIN,_camera_zoom_max())
	if anchor.is_finite():
		_anchor_shift(anchor,anchor_screen)

func _pan(relative: Vector2, screen: Vector2=Vector2.INF) -> void:
	# Translate the focus, not just orbit around the original location.
	# Ground projection is exact for normal views; near the horizon use a
	# bounded camera-relative drag to avoid large jumps or lost controls.
	if screen.is_finite():
		var anchor:=_ground_at(screen-relative,_desired_pose())
		if _anchor_shift(anchor,screen):
			return
	var horizontal:=Vector3(cos(yaw),0,-sin(yaw))
	var forward:=Vector3(sin(yaw),0,cos(yaw))
	var width:=maxf(get_viewport().get_visible_rect().size.x,1.0)
	var units:=2.0*tan(deg_to_rad(camera.fov)*.5)*desired_distance/width
	desired_focus+=(-horizontal*relative.x+forward*relative.y/maxf(.48,sin(pitch)))*units
	_clamp_focus()

func _stop_camera_motion()->void:
	pan_velocity=Vector3.ZERO
	pan_sample_usec=0
	last_pan_drag_usec=0
	pan_gliding=false

func _begin_pan()->void:
	_stop_camera_motion()
	# Catch the camera at the position actually visible on touch-down;
	# residual interpolation cannot cause a tap or new swipe to drift.
	desired_focus=focus
	desired_distance=distance
	yaw=camera_yaw
	pitch=camera_pitch
	pan_sample_usec=Time.get_ticks_usec()

func _drag_pan(relative:Vector2,screen:Vector2)->void:
	var before:=desired_focus
	_pan(relative,screen)
	var now:=Time.get_ticks_usec()
	var dt:=clampf(float(now-pan_sample_usec)*.000001,.012,.085)
	var velocity:Vector3=(desired_focus-before)/dt
	# Bounded world-space momentum scales naturally with camera distance.
	# A street-level swipe settles in metres, a distant swipe in map tiles.
	velocity=velocity.limit_length(maxf(3.0,desired_distance*1.35))
	if last_pan_drag_usec==0 or now-last_pan_drag_usec>120000:
		pan_velocity=velocity
	else:
		pan_velocity=pan_velocity.lerp(velocity,.68)
	pan_sample_usec=now
	last_pan_drag_usec=now

func _end_pan(allow_glide:bool)->void:
	var recent:=last_pan_drag_usec!=0 and Time.get_ticks_usec()-last_pan_drag_usec<100000
	pan_gliding=allow_glide and recent and pan_velocity.length_squared()>.12
	if not pan_gliding:
		_stop_camera_motion()

func _update_pan_glide(delta:float)->void:
	if not pan_gliding or not fingers.is_empty() or mouse_down or mouse_orbit:
		return
	# Analytic exponential decay makes the coast independent of frame rate.
	var decay:=exp(-10.5*delta)
	var wanted:=pan_velocity*((1.0-decay)/10.5)
	var before:=desired_focus
	desired_focus+=wanted
	_clamp_focus()
	var applied:=desired_focus-before
	# At a map edge, remove only the blocked component (no springback).
	if absf(applied.x-wanted.x)>.001:pan_velocity.x=0.0
	if absf(applied.z-wanted.z)>.001:pan_velocity.z=0.0
	pan_velocity*=decay
	if pan_velocity.length_squared()<.025:
		_stop_camera_motion()

func _orbit(relative: Vector2) -> void:
	var view:=get_viewport().get_visible_rect().size
	yaw=wrapf(yaw-relative.x/maxf(1.0,view.x)*TAU,-PI,PI)
	pitch=clampf(pitch-relative.y/maxf(1.0,view.y)*2.4,PITCH_MIN,PITCH_MAX)

func _reset_gesture() -> void:
	gesture_active=false
	pinch=0
	if fingers.size()==2:
		var points:=fingers.values()
		var a:Vector2=points[0]
		var b:Vector2=points[1]
		var axis:=b-a
		pinch=axis.length()
		gesture_angle=axis.angle()
		gesture_center=(a+b)*.5
		gesture_active=pinch>12

func _update_gesture() -> void:
	# Aggregate both fingers once per rendered frame. Updates no longer depend
	# on which Android pointer event happened to arrive first.
	if fingers.size()!=2:
		gesture_active=false
		return
	if not gesture_active:
		_reset_gesture()
		return
	var points:=fingers.values()
	var a:Vector2=points[0]
	var b:Vector2=points[1]
	var axis:=b-a
	var span:=axis.length()
	var center:=(a+b)*.5
	if span<12:
		_reset_gesture()
		return
	var rotation:=angle_difference(gesture_angle,axis.angle())
	var ratio:=pinch/span
	var shift:=center-gesture_center
	var parallel:=absf(log(ratio))<.055 and absf(rotation)<.10
	var tilt:=parallel and absf(shift.y)>maxf(.10,absf(shift.x)*1.35)
	var anchor:=_ground_at(gesture_center,_desired_pose())
	if tilt:
		# Parallel vertical two-finger drag elevates/lowers the camera around
		# the ground beneath the pinch, without an orbit/pan mode switch.
		pitch=clampf(pitch-shift.y/maxf(get_viewport().get_visible_rect().size.y,1.0)*3.4,PITCH_MIN,PITCH_MAX)
		_anchor_shift(anchor,gesture_center)
	else:
		_zoom(clampf(ratio,.48,2.10))
		yaw=wrapf(yaw-rotation,-PI,PI)
		if not _anchor_shift(anchor,center):
			_pan(shift)
	pinch=span
	gesture_angle=axis.angle()
	gesture_center=center

func _model_local_bounds(model: Node3D) -> AABB:
	var bounds:=AABB()
	var found:=false
	var local_transform:=model.global_transform.affine_inverse()
	for child in model.find_children("*","MeshInstance3D",true,false):
		var mesh := child as MeshInstance3D
		if mesh.mesh==null:
			continue
		var box:AABB=(local_transform*mesh.global_transform)*mesh.get_aabb()
		bounds=bounds.merge(box) if found else box
		found=true
	return bounds if found else AABB(Vector3(-4,0,-4),Vector3(8,4,8))

func _ray_box_distance(origin: Vector3,direction: Vector3,node: Node3D,box: AABB) -> float:
	var local_transform:=node.global_transform.affine_inverse()
	var local_origin:Vector3=local_transform*origin
	if box.has_point(local_origin):
		return INF
	var hit:Variant=box.intersects_ray(local_origin,local_transform.basis*direction)
	return origin.distance_to(node.global_transform*hit) if hit is Vector3 else INF

func _register_landmark(kind: String,index: int,node: Node3D,local_bounds: AABB,collision_bounds:Array[AABB]=[]) -> void:
	landmarks.append({"kind":kind,"index":index,"node":node,"bounds":local_bounds,"collision_bounds":collision_bounds})

func _pick(screen: Vector2) -> void:
	var origin:=camera.project_ray_origin(screen)
	var direction:=camera.project_ray_normal(screen)
	var nearest:=-1
	var nearest_landmark:Dictionary={}
	var best:=INF
	# Cast against the occupied volume first; tapping a tall stone tower should
	# select its own parcel instead of the ground projected behind the house.
	for i in lots.size():
		var lot:Dictionary=lots[i]
		var tier:=int(lot.tier)
		var residence:Node3D=lot.get("residence")
		if not is_instance_valid(residence) or not home_bounds_by_tier.has(tier):
			continue
		var box:AABB=home_bounds_by_tier[tier]
		var d:=_ray_box_distance(origin,direction,residence,box)
		if d<best:
			best=d
			nearest=i
	for landmark in landmarks:
		var node:Node3D=landmark.node
		if not is_instance_valid(node) or not node.is_visible_in_tree():
			continue
		# Transform the ray into landmark-local space rather than inflating
		# rotated narrow buildings into a misleading world bounding box.
		var box:AABB=landmark.bounds
		var d:=_ray_box_distance(origin,direction,node,box)
		if landmark.kind=="palace" and box.has_point(node.to_local(origin)):
			# An observer in the open courtyard must not select the entire
			# palace on every tap. Pick its visible core/wing volumes instead.
			for mass:AABB in landmark.get("collision_bounds",[]):
				d=minf(d,_ray_box_distance(origin,direction,node,mass))
		if d<best:
			best=d
			nearest=-1
			nearest_landmark=landmark
	if absf(direction.y)>.0001:
		var t:=(.05-origin.y)/direction.y
		if t>=0 and t<best:
			var p:=origin+direction*t
			for i in lots.size():
				var center:Vector3=lots[i].position
				if absf(center.x-p.x)<=6.20 and absf(center.z-p.z)<=5.5:
					nearest=i
					nearest_landmark={}
					break
	if nearest>=0:
		_select(nearest)
	elif not nearest_landmark.is_empty():
		_select_landmark(nearest_landmark)

func _select_landmark(landmark: Dictionary) -> void:
	selected=-1
	selected_landmark=landmark
	selection.hide()
	panel.show()
	_update_info()
	landmark_selected.emit(landmark.kind,landmark.index,landmark.node.global_position)

func _focus_landmark() -> void:
	if selected_landmark.is_empty() or not is_instance_valid(selected_landmark.node):
		return
	_stop_camera_motion()
	desired_focus=selected_landmark.node.global_position
	desired_focus.y=0
	if selected_landmark.kind=="palace":
		desired_distance=45.0
		pitch=.72
	elif selected_landmark.kind=="resident":
		desired_distance=13.0
		pitch=.60
	else:
		desired_distance=6.5
		pitch=.33
	_clamp_focus()
	panel.hide()

func _select(index: int) -> void:
	selected_landmark={}
	selected=index
	selection.position=lots[index].position+Vector3(0,0.02,0)
	selection.show()
	panel.show()
	_update_info()

func _input(event: InputEvent) -> void:
	# A world gesture that began outside the UI owns that pointer all the way
	# through release, even if a finger crosses an overlay temporarily.
	if event is InputEventScreenDrag and fingers.has(event.index):
		_unhandled_input(event)
		get_viewport().set_input_as_handled()
	elif event is InputEventScreenTouch and event.pressed and not fingers.is_empty():
		# A second pointer joining a world gesture must not trigger an
		# unrelated HUD action when it lands on an overlay.
		_unhandled_input(event)
		get_viewport().set_input_as_handled()
	elif event is InputEventScreenTouch and not event.pressed and fingers.has(event.index):
		_unhandled_input(event)
		get_viewport().set_input_as_handled()
	elif event.device!=InputEvent.DEVICE_ID_EMULATION and fingers.is_empty():
		if event is InputEventMouseMotion and (mouse_down or mouse_orbit):
			_unhandled_input(event)
			get_viewport().set_input_as_handled()
		elif event is InputEventMouseButton and not event.pressed and ((event.button_index==MOUSE_BUTTON_LEFT and mouse_down) or (event.button_index==MOUSE_BUTTON_RIGHT and mouse_orbit)):
			_unhandled_input(event)
			get_viewport().set_input_as_handled()

func _release_world_touch(index:int) -> void:
	if fingers.has(index):
		fingers.erase(index)
		drag_moved=true
		_stop_camera_motion()
		_reset_gesture()

func _release_world_mouse() -> void:
	mouse_down=false
	mouse_orbit=false

func _notification(what: int) -> void:
	if what==NOTIFICATION_APPLICATION_FOCUS_OUT:
		fingers.clear()
		_stop_camera_motion()
		_reset_gesture()
		_release_world_mouse()

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		if event.pressed:
			fingers[event.index]=event.position
			if fingers.size()==1:
				_begin_pan()
				drag_start=event.position
				drag_moved=false
			else:
				_stop_camera_motion()
				drag_moved=true
			_reset_gesture()
		elif fingers.has(event.index):
			if fingers.size()==2:
				# Process the final two-pointer positions even if release occurs
				# between rendered frames; never turn a pinch into a click.
				_update_gesture()
			if fingers.size()==1:
				if not drag_moved and not event.is_canceled():
					_stop_camera_motion()
					_pick(event.position)
				else:
					_end_pan(drag_moved and not event.is_canceled())
			else:
				_stop_camera_motion()
			fingers.erase(event.index)
			if fingers.size()==1:pan_sample_usec=Time.get_ticks_usec()
			_reset_gesture()
	elif event is InputEventScreenDrag:
		if not fingers.has(event.index):
			return
		fingers[event.index]=event.position
		if event.position.distance_to(drag_start)>10:
			drag_moved=true
		if fingers.size()==1 and drag_moved:
			_drag_pan(event.relative,event.position)
	elif event is InputEventMouseButton and fingers.is_empty() and event.device!=InputEvent.DEVICE_ID_EMULATION:
		if event.button_index==MOUSE_BUTTON_WHEEL_UP:
			_stop_camera_motion()
			_zoom(.85,event.position)
		elif event.button_index==MOUSE_BUTTON_WHEEL_DOWN:
			_stop_camera_motion()
			_zoom(1.18,event.position)
		elif event.button_index==MOUSE_BUTTON_RIGHT:
			_stop_camera_motion()
			mouse_orbit=event.pressed
		elif event.button_index==MOUSE_BUTTON_LEFT:
			if event.pressed:
				_begin_pan()
				mouse_down=true
				drag_start=event.position
				drag_moved=false
			else:
				if mouse_down and not drag_moved:
					_stop_camera_motion()
					_pick(event.position)
				elif mouse_down:
					_end_pan(drag_moved)
				mouse_down=false
	elif event is InputEventMouseMotion and event.device!=InputEvent.DEVICE_ID_EMULATION and fingers.is_empty():
		if mouse_orbit:
			_orbit(event.relative)
		elif mouse_down:
			if event.position.distance_to(drag_start)>10:
				drag_moved=true
			if drag_moved:
				_drag_pan(event.relative,event.position)

func _t(ar: String,en: String) -> String:
	return ar if language=="ar" else en

func _button(text: String, action: Callable) -> Button:
	var b := Button.new()
	b.text=text
	b.custom_minimum_size=Vector2(0,48)
	b.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	b.pressed.connect(action)
	return b

func _localized_button(ar: String,en: String,action: Callable) -> Button:
	var b := _button(_t(ar,en),action)
	translated_buttons.append({"button":b,"ar":ar,"en":en})
	return b

func _focus_top() -> void:
	_stop_camera_motion()
	pitch=1.55
	desired_distance=280.0
	desired_focus=Vector3.ZERO

func _focus_market() -> void:
	_stop_camera_motion()
	pitch=.36
	desired_distance=12
	desired_focus=Vector3(0,0,32)

func _focus_palace() -> void:
	_stop_camera_motion()
	pitch=.72
	desired_distance=45
	desired_focus=Vector3.ZERO

func _setup_ui() -> void:
	var canvas := CanvasLayer.new()
	add_child(canvas)
	var holder := Control.new()
	canvas.add_child(holder)
	holder.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	holder.mouse_filter=Control.MOUSE_FILTER_IGNORE
	var theme := Theme.new()
	theme.default_font=FONT
	theme.default_font_size=23
	var bg := StyleBoxFlat.new()
	bg.bg_color=Color(0.14,0.085,0.046,0.93)
	bg.border_color=Color(0.68,0.45,0.18)
	bg.set_border_width_all(2)
	bg.set_corner_radius_all(9)
	bg.content_margin_left=12
	bg.content_margin_right=12
	bg.content_margin_top=10
	bg.content_margin_bottom=10
	theme.set_stylebox("panel","PanelContainer",bg)
	var normal := bg.duplicate() as StyleBoxFlat
	normal.bg_color=Color(0.29,0.17,0.085,0.93)
	for state in ["normal","hover","pressed","focus"]:
		theme.set_stylebox(state,"Button",normal)
	theme.set_color("font_color","Label",Color(1.0,0.88,0.67))
	theme.set_color("font_color","Button",Color(1.0,0.88,0.67))
	holder.theme=theme
	var header := PanelContainer.new()
	holder.add_child(header)
	header.set_anchors_preset(Control.PRESET_TOP_WIDE)
	header.offset_left=14
	header.offset_right=-14
	header.offset_top=32
	var v := VBoxContainer.new()
	header.add_child(v)
	title_label=Label.new()
	title_label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(title_label)
	var row := HBoxContainer.new()
	v.add_child(row)
	# Continuous touch gestures replace every camera-control button.
	gesture_hint=Label.new()
	gesture_hint.name="TouchGestureHint"
	gesture_hint.add_theme_font_size_override("font_size",18)
	gesture_hint.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	gesture_hint.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	gesture_hint.vertical_alignment=VERTICAL_ALIGNMENT_CENTER
	gesture_hint.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	gesture_hint.mouse_filter=Control.MOUSE_FILTER_IGNORE
	row.add_child(gesture_hint)
	var lang_switch:=_button("AR/EN",func():
		language="en" if language=="ar" else "ar"
		_update_info())
	lang_switch.custom_minimum_size.x=100
	lang_switch.size_flags_horizontal=Control.SIZE_SHRINK_END
	row.add_child(lang_switch)
	var lower := PanelContainer.new()
	holder.add_child(lower)
	lower.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	lower.offset_left=14
	lower.offset_right=-14
	lower.offset_top=-102
	lower.offset_bottom=-32
	var l := HBoxContainer.new()
	lower.add_child(l)
	l.add_child(_localized_button("السوق","Market",_focus_market))
	l.add_child(_localized_button("القصر","Palace",_focus_palace))
	panel=PanelContainer.new()
	holder.add_child(panel)
	panel.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	panel.offset_left=14
	panel.offset_right=-14
	panel.offset_top=-285
	panel.offset_bottom=-115
	var actions := VBoxContainer.new()
	panel.add_child(actions)
	info=Label.new()
	info.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	info.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	actions.add_child(info)
	var controls := HBoxContainer.new()
	actions.add_child(controls)
	upgrade_button=_localized_button("ترقية","Upgrade",_request_upgrade)
	controls.add_child(upgrade_button)
	landmark_focus_button=_localized_button("زيارة الموقع","Visit site",_focus_landmark)
	controls.add_child(landmark_focus_button)
	controls.add_child(_localized_button("إغلاق","Close",func():
		panel.hide()
		selection.hide()
		selected=-1
		selected_landmark={}
		_update_info()))
	panel.hide()
	_update_info()

func _request_upgrade() -> void:
	# Only the dedicated visual-review scene may exercise a local model level.
	# The production subclass overrides this with the authoritative request.
	if not visual_review_mode or selected<0:
		return
	lots[selected].tier=mini(int(lots[selected].tier)+1,5)
	_build_plot(selected)
	_update_info()

func _update_info() -> void:
	gesture_hint.text=_t("اسحب • بإصبعين: تقريب، دوران، إمالة","Drag • Pinch, twist or tilt with two fingers")
	for entry in translated_buttons:
		entry.button.text = _t(entry.ar,entry.en)
	title_label.text=_t("سادة الوادي | 100 أرض • 20 منزلًا للسكان","Lords of the Valley | 100 plots • 20 system homes")
	upgrade_button.visible=selected>=0
	landmark_focus_button.visible=not selected_landmark.is_empty() and str(selected_landmark.get("kind",""))!="person"
	if not selected_landmark.is_empty():
		match str(selected_landmark.kind):
			"palace":info.text=_t("قصر القرية الملكي\nمقر الحكم والتنافس على سيادة الوادي مستقبلاً","Royal village palace\nFuture seat of government and competition")
			"market":info.text=_t("سوق القرية | المتجر %d" % (selected_landmark.index+1),"Village market | Stall %d" % (selected_landmark.index+1))
			"resident":info.text=_t("منزل أحد سكان القرية | %d" % (selected_landmark.index+1),"Village resident's home | %d" % (selected_landmark.index+1))
			"person":info.text=_t("أحد سكان القرية","Village resident")
			_:info.text=_t("معلم القرية","Village landmark")
	elif selected>=0:
		info.text=_t("الأرض %d | مستوى المبنى %d\nمعاينة شكلية، دون شراء أو حفظ"%[selected+1,lots[selected].tier],"Plot %d | Building level %d\nVisual review only; no purchase or save"%[selected+1,lots[selected].tier])

