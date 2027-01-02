extends Node3D
const EXIT_DIAGNOSTICS=preload("res://scripts/diagnostics/local_exit_diagnostics.gd")
## Real 3D proposal for the approved strategy direction. Deliberately independent
## of the existing 4-member Firebase room. No writes, purchases, or fake players.
const STRATEGY_TERRAIN = preload("res://art/world/referenceterrain.glb")
const NPC_HOME = preload("res://art/world/referencehome1.glb")
# One skin/stage catalog shared with the private courtyard. Model resources
# load on demand and are reused; approval-level exterior silhouette is retained.
const CASTLE_APPEARANCE=preload("res://scripts/strategy/castle_appearance.gd")
const LION_DECORATION=preload("res://scripts/strategy/lion_decoration.gd")
var local_lion_test_seat:=-1
var CASTLE_WALLS:PackedScene
var MOUNTED_CASTLE_WALLS:PackedScene
const PUBLIC_VALLEY_ROADS = preload("res://art/world/public_valley_road_mask.png")
var ROYAL_PALACE:PackedScene
const REFERENCE_TREE = preload("res://art/world/reference_tree.glb")
const REFERENCE_TREE_FAR = preload("res://art/world/reference_tree_far.glb")
const REFERENCE_TREE_OVERVIEW = preload("res://art/world/reference_tree_overview.glb")
# A tree is only ~100 image pixels wide at 20 metres (720px viewport).
# Retain the exact approved full scan for close viewing, the previous far
# scan for medium distance, and a third full 3D scan-derived silhouette
# behind it. All three retain their real volumetric geometry and shadows.
const OLIVE_LOD_DISTANCE := 20.0
const OLIVE_OVERVIEW_DISTANCE := 40.0
const ORCHARD_CELL_SIZE := 16.0
const REFERENCE_SHRUB = preload("res://art/world/reference_shrub.glb")
const REFERENCE_STALL = preload("res://art/world/referencestall.glb")
const CLAY_POT = preload("res://art/world/planter_pot_clay.glb")
var CERAMIC_POT:PackedScene
const WELL = preload("res://art/world/well.glb")
const PALM = preload("res://art/world/palma.glb")
const PALM_LOD = preload("res://art/world/palmalod.glb")
const DATES = preload("res://art/world/marketdates.glb")
const GRAINS = preload("res://art/world/marketgrains.glb")
const POTTERY = preload("res://art/world/marketpottery.glb")
const CLOTH = preload("res://art/world/markettextiles.glb")
const FONT = preload("res://assets/ui/LOTV-UI.ttf")
const RESIDENT = preload("res://scripts/avatar_visual.gd")
# Authoritative seat count and coordinate order are permanently unchanged.
const LOT_COUNT := 100
const RELOCATION_COUNT := 80
const VILLAGE_SITE_COUNT := 200
# Single approved portrait reference: show the front and left face of every
# building from the same oblique angle. The geometry remains fully 3D.
const VILLAGE_YAW := -0.64
const VILLAGE_PITCH := 0.56
const BUILDING_HEADING := 0.0
# The authored system home and market open toward local -Z, unlike the
# keeps and public palace (+Z). Align actual gateways, not numeric yaws.
const NPC_AND_STALL_YAW := BUILDING_HEADING + PI
const KEEP_FRONT_LOCAL := Vector3.BACK
const NPC_FRONT_LOCAL := Vector3.FORWARD
# Match the private estate's 13m close-view frame: front gates and people
# fill the screen, without camera clipping into stone. At maximum overview,
# the central palace spans ~15% of the width and the full village fits.
const ZOOM_MIN := 13.0
const ZOOM_MAX := 260.0
const EYE_HEIGHT_MIN := 1.15
signal landmark_selected(kind: String, index: int, center: Vector3)
@export var visual_review_mode: bool = true
var upgrade_button: Button
var camera: Camera3D
var focus := Vector3(0, 0, 8)
var desired_focus := focus
var yaw := VILLAGE_YAW
var pitch := VILLAGE_PITCH
var camera_yaw := yaw
var camera_pitch := pitch
var distance := 43.0
var desired_distance := distance
var lots: Array[Dictionary] = []
# Separate neutral, future relocation sites. Never indexed as real player
# lots, never part of receipts, ownership, construction or teleport requests.
var relocation_plots:Array[Vector3]=[]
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
var previous_drag_point := Vector2.ZERO
var drag_moved := false
var fingers: Dictionary = {}
var pinch := 0.0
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
var vacant_plot_marker_mesh:BoxMesh
# Exact generated farm surfaces are immutable and shared per village scene.
# Per-lot MultiMesh buffers/positions and receipt ownership remain separate.
var farm_leaf_meshes:Dictionary={}
# Test-only original triangle-stream path; gameplay never changes it.
var legacy_unindexed_repeated_mesh_review:=false
var farm_crop_materials:Dictionary={}
var frontage_plants_mesh: ArrayMesh
var private_leaf_mesh: ArrayMesh
var orchard_tree_meshes: Dictionary = {}
var climbing_blossom_mesh: ArrayMesh
var selection: MeshInstance3D
var royal_palace: Node3D
var root_geometry: Node3D
# Starts false, and becomes eligible only after an accepted authoritative
# occupied-village receipt. The alternate geometry is created lazily only
# in an actual exterior far overview, never when entering the game.
var distant_architecture_allowed:=false
var _mobile_has_renderable_village:=false
var distant_architecture_review:Node3D
const MOBILE_RENDER_CACHE=preload("res://scripts/strategy/mobile_render_cache.gd")
const RESIDENT_BATCHES=preload("res://scripts/strategy/private_resident_batches.gd")
var mobile_render_cache:Resource
const OCCUPIED_PLOT_RENDERER=preload("res://scripts/strategy/occupied_plot_renderer.gd")
var occupied_plot_renderer:Node3D
const DISTANT_ARCHITECTURE_ACTIVATE_DISTANCE:=160.0
# Sparse one-time height envelope from the actual imported DEM mesh; it
# prevents an oblique camera at close/intermediate zoom entering a hillside.
const CAMERA_TERRAIN_CELL:=8.0
var camera_terrain_heights:Dictionary={}

# Owner-approved fixed 80% world resolution. The 2D canvas keeps native
# dimensions and input mapping; retain original MSAA and camera/LOD policy.
const QUALITY_FILE="user://lotv_graphics.cfg"
const WORLD_RENDER_SCALE:=0.8
# Screen-space geometric LOD, not lower rendering resolution. Native
# A/B review measured 14–22% fewer primitives with unchanged textures,
# lighting and MSAA; the private camera tolerates a 3-pixel LOD budget.
const MOBILE_VILLAGE_LOD_PIXELS:=2.0
const MOBILE_COURT_LOD_PIXELS:=3.0
var render_quality_mode:="high"
var _render_quality_preference_path:=QUALITY_FILE
var defer_exterior_build:=false
var exterior_ready:=false
var mobile_runtime_budget:=false
var _mobile_sun:DirectionalLight3D
# Each fixed scene owns its own instancing registry. No global references
# survive scene disposal. The registry updates only on camera movement.
const FIXED_BATCHES=preload("res://scripts/strategy/fixed_render_batches.gd")

func _load_render_quality()->void:
	# Older low settings intentionally migrate to the sole high mode.
	render_quality_mode="high"

func _apply_mobile_render_budget(_force_mobile:bool=false)->void:
	render_quality_mode="high"
	var viewport:=get_viewport()
	viewport.scaling_3d_mode=Viewport.SCALING_3D_MODE_BILINEAR
	viewport.scaling_3d_scale=WORLD_RENDER_SCALE
	viewport.msaa_3d=Viewport.MSAA_2X
	if not (_force_mobile and mobile_runtime_budget and viewport.mesh_lod_threshold==MOBILE_COURT_LOD_PIXELS):
		viewport.mesh_lod_threshold=MOBILE_VILLAGE_LOD_PIXELS if mobile_runtime_budget else 1.0
	if mobile_runtime_budget:
		Engine.max_fps=30
		_apply_mobile_shadow_budget()

func _apply_mobile_shadow_budget()->void:
	# Permanently overcast: the non-shadowing sky-fill never redraws a
	# directional shadow atlas or changes range as the camera pans/zooms.
	if is_instance_valid(_mobile_sun):_mobile_sun.shadow_enabled=false

func _tick_mobile_budget(_delta:float)->void:
	# Compatibility entry point. No repeated sky or light work per frame.
	pass

func _cycle_render_quality(_persist:bool=true)->void:
	# Retained only as an idempotent compatibility entry point for old UI.
	_apply_mobile_render_budget(true)

func _render_quality_caption(lang:String)->String:
	return "الجودة: عالية (80%)" if lang=="ar" else "Graphics: High (80%)"

func _ready() -> void:
	mobile_runtime_budget=mobile_runtime_budget or OS.has_feature("android")
	Engine.max_fps = 30 if mobile_runtime_budget else 60
	if mobile_runtime_budget and ResourceLoader.exists(MOBILE_RENDER_CACHE.PATH):
		mobile_render_cache=load(MOBILE_RENDER_CACHE.PATH)
	_load_render_quality()
	_apply_mobile_render_budget()
	root_geometry = Node3D.new()
	add_child(root_geometry)
	_setup_environment()
	_apply_mobile_shadow_budget()
	_setup_materials()
	if defer_exterior_build:
		_prepare_plot_records()
		_make_selection()
		root_geometry.hide()
		root_geometry.process_mode=Node.PROCESS_MODE_DISABLED
	else:_ensure_exterior()
	camera = Camera3D.new()
	camera.keep_aspect = Camera3D.KEEP_WIDTH
	camera.fov = 53
	camera.near = 0.10
	camera.far = 1650
	add_child(camera)
	camera.make_current()
	_sync_camera(1.0)
	_setup_ui()

# The authoritative seat records exist before the exterior render tree.
# Map geometry is neither needed for private receipts nor private camera.
func _prepare_plot_records()->void:
	if not lots.is_empty():return
	for row in 10:
		for col in 10:
			var x:float=(float(col)-4.5)*13.5+(-14.75 if col<5 else 14.75)
			var z:float=(float(row)-4.5)*14.0
			lots.append({"id":lots.size()+1,"holder":null,"tier":0,"farmTier":0,"expanded":false,"name":"","owned":false,"position":Vector3(x,0,z),"visual":null,"residence":null})

func _ensure_exterior()->void:
	if exterior_ready:return
	EXIT_DIAGNOSTICS.stage(self,"exterior_load")
	CASTLE_WALLS=load("res://art/world/referencecastlewalls.glb")
	MOUNTED_CASTLE_WALLS=load("res://art/world/referencemountedcastlewalls.glb")
	ROYAL_PALACE=load("res://art/world/referencepalace.glb")
	CERAMIC_POT=load("res://art/world/ceramic_pot.glb")
	assert(CASTLE_WALLS!=null and MOUNTED_CASTLE_WALLS!=null and ROYAL_PALACE!=null and CERAMIC_POT!=null)
	_build_village()
	_batch_static_decor(root_geometry)
	for i in npc_homes.size():
		_register_landmark("resident",i,npc_homes[i],npc_home_bounds)
	_setup_life()
	for i in residents.size():
		_register_landmark("person",i,residents[i].node,AABB(Vector3(-.42,0,-.42),Vector3(.84,1.90,.84)))
	_filter_materials(root_geometry)
	if mobile_runtime_budget:FIXED_BATCHES.install(root_geometry)
	exterior_ready=true
	_sync_occupied_plot_renderer()
	EXIT_DIAGNOSTICS.stage(self,"exterior_ready")

# On Android, returning home releases the exterior's unique geometry and
# map-only scene references. Retain the verified logical plots, receipt,
# private scene, camera controls, and all local testing flags.
func _release_exterior()->void:
	if not exterior_ready:return
	EXIT_DIAGNOSTICS.stage(self,"exterior_release")
	if is_instance_valid(occupied_plot_renderer):
		occupied_plot_renderer.invalidate()
		occupied_plot_renderer.free()
		occupied_plot_renderer=null
	if is_instance_valid(distant_architecture_review):
		distant_architecture_review.invalidate()
		distant_architecture_review.free()
		distant_architecture_review=null
	selected_landmark={}
	for lot in lots:
		lot.holder=null
		lot.visual=null
		lot.residence=null
		lot.erase("cosmetic_bounds")
		lot.erase("lion_preview_active")
	npc_homes.clear()
	landmarks.clear()
	residents.clear()
	birds.clear()
	relocation_plots.clear()
	home_bounds_by_tier.clear()
	camera_terrain_heights.clear()
	royal_palace=null
	selection=null
	root_geometry.free()
	root_geometry=Node3D.new()
	add_child(root_geometry)
	root_geometry.hide()
	root_geometry.process_mode=Node.PROCESS_MODE_DISABLED
	_make_selection()
	CASTLE_WALLS=null
	MOUNTED_CASTLE_WALLS=null
	ROYAL_PALACE=null
	CERAMIC_POT=null
	CASTLE_APPEARANCE.release_map_cache()
	exterior_ready=false
	# Flush retired rendering RIDs before the private estate uploads its
	# own architecture. Avoid resident peak of both scenes in the same GL
	# command queue. One transition-only synchronization, never a pan.
	if mobile_runtime_budget:RenderingServer.force_sync()
	EXIT_DIAGNOSTICS.stage(self,"exterior_released")

func _setup_environment() -> void:
	# Owner-approved 1 January weather: a permanent cloud-covered 5 pm
	# sky. This broad, non-shadowing upper-hemisphere fill approximates
	# diffuse skylight for the existing normals/PBR, not a visible sun.
	# Contact and crevice depth are authored offline, with NO real-time
	# sun, directional shadow cascades, SSAO or changing time of day.
	var fill:=DirectionalLight3D.new()
	fill.name="OvercastSkyFill"
	fill.rotation_degrees=Vector3(-66.0,30.0,0.0)
	fill.light_color=Color(.94,.97,1.0)
	fill.light_energy=.45
	fill.light_specular=.20
	fill.shadow_enabled=false
	fill.sky_mode=DirectionalLight3D.SKY_MODE_LIGHT_ONLY
	add_child(fill)
	_mobile_sun=fill
	var sky_material:=PanoramaSkyMaterial.new()
	sky_material.panorama=preload("res://assets/sky/overcast-afternoon.jpg")
	sky_material.energy_multiplier=1.0
	var sky:=Sky.new()
	sky.sky_material=sky_material
	sky.radiance_size=Sky.RADIANCE_SIZE_128
	sky.process_mode=Sky.PROCESS_MODE_QUALITY
	var env:=Environment.new()
	env.background_mode=Environment.BG_SKY
	env.sky=sky
	env.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color=Color(.86,.87,.91)
	env.ambient_light_energy=.67
	env.ambient_light_sky_contribution=0.0
	env.reflected_light_source=Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode=Environment.TONE_MAPPER_ACES
	env.tonemap_exposure=.96
	env.fog_enabled=true
	env.fog_density=.00085
	env.fog_light_color=Color(.75,.77,.81)
	env.fog_sky_affect=0.0
	var node:=WorldEnvironment.new()
	node.name="PermanentOvercastAfternoon"
	node.environment=env
	add_child(node)

func _setup_materials() -> void:
	# Wall material is a lightweight material reference; do not keep the
	# whole exterior keep scene cached during private-first startup.
	var probe_asset:=load("res://art/world/referenceprivatekeep1.glb") as PackedScene
	var probe := probe_asset.instantiate()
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
	# Only these immutable, repeated decorative assets qualify. Never
	# batch residents, actors, tier-changing buildings, or selectable roots.
	if scene==REFERENCE_SHRUB or scene==CLAY_POT or scene==CERAMIC_POT:
		n.set_meta("static_decor",true)
	return n

# Coalesce identical fixed shrubs/pots within small world cells. Their
# imported mesh, per-surface PBR materials, local scale/rotation and real
# directional shadow casting are unchanged. Props remain at their existing
# logical node paths; only redundant draw instances are replaced.
func _batch_static_decor(scope:Node3D)->void:
	var buckets:Dictionary={}
	const CELL:=16.0
	var inverse:=scope.global_transform.affine_inverse()
	for decor in scope.find_children("*","Node3D",true,false):
		if not decor.has_meta("static_decor") or FIXED_BATCHES.is_mutable_plot(decor,scope):continue
		var source_meshes:=decor.find_children("*","MeshInstance3D",true,false)
		if decor is MeshInstance3D:source_meshes.push_front(decor)
		for item in source_meshes:
			var source:MeshInstance3D=item
			if source.mesh==null or not source.visible or source.skin!=null or source.material_override!=null or source.material_overlay!=null:continue
			# The import's original materials must be used verbatim. Skip any
			# future decorated/color-overridden variants rather than lose detail.
			var override_found:=false
			for surf in source.mesh.get_surface_count():
				if source.get_surface_override_material(surf)!=null:
					override_found=true
					break
			if override_found or source.visibility_range_begin!=0.0 or source.visibility_range_end!=0.0:continue
			var local:Transform3D=inverse*source.global_transform
			var x:=floori(local.origin.x/CELL)
			var z:=floori(local.origin.z/CELL)
			var id:="%s:%d:%d:%d:%d:%d:%.4f"%[source.mesh.get_instance_id(),x,z,source.cast_shadow,source.layers,source.gi_mode,source.lod_bias]
			if not buckets.has(id):
				buckets[id]={"center":Vector3((x+.5)*CELL,0,(z+.5)*CELL),"nodes":[],"transforms":[]}
			buckets[id].nodes.append(source)
			buckets[id].transforms.append(local)
	var count:=0
	var combined_surfaces:=0
	var group:=Node3D.new()
	group.name="SharedStaticDecorBatches"
	scope.add_child(group)
	for key_id in buckets:
		var bucket:Dictionary=buckets[key_id]
		if bucket.nodes.size()<2:continue
		var source:MeshInstance3D=bucket.nodes[0]
		var mm:=MultiMesh.new()
		mm.transform_format=MultiMesh.TRANSFORM_3D
		mm.mesh=source.mesh
		mm.instance_count=bucket.nodes.size()
		var center:Vector3=bucket.center
		var batch:=MultiMeshInstance3D.new()
		batch.name="Decor_%03d"%group.get_child_count()
		batch.multimesh=mm
		batch.cast_shadow=source.cast_shadow
		batch.layers=source.layers
		batch.gi_mode=source.gi_mode
		batch.lod_bias=source.lod_bias
		batch.position=center
		batch.set_meta("static_decor_batch",true)
		var transforms:Array[Transform3D]=[]
		for i in mm.instance_count:
			var local:Transform3D=bucket.transforms[i]
			local.origin-=center
			transforms.append(local)
			mm.set_instance_transform(i,local)
			bucket.nodes[i].set_meta("static_decor_source",true)
			bucket.nodes[i].hide()
		batch.set_meta("identical_source_nodes",bucket.nodes)
		batch.set_meta("identical_transforms",transforms)
		group.add_child(batch)
		count+=mm.instance_count-1
		combined_surfaces+=(mm.instance_count-1)*source.mesh.get_surface_count()
	group.set_meta("draw_instances_saved",count)
	group.set_meta("surface_submissions_saved",combined_surfaces)

func _box(parent: Node3D, at: Vector3, size: Vector3, mat: Material) -> MeshInstance3D:
	var n := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	mesh.material = mat
	n.mesh = mesh
	parent.add_child(n)
	n.position = at
	return n

# Shared true 3D orchard species with individual folded leaves, woody branch
# structure, full pinnate date fronds and small fruit. One material/mesh per
# species; no additional textures, cards, billboards or high-cost tree scene.
func _orchard_tree_mesh(kind:int) -> ArrayMesh:
	if orchard_tree_meshes.has(kind):
		return orchard_tree_meshes[kind]
	var cache_key:=kind
	var distant:=kind>=4
	kind=posmod(kind,4)
	var st:=SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var mat:=StandardMaterial3D.new()
	mat.resource_name="ValleyOrchardGeometry_%d"%kind
	mat.vertex_color_use_as_albedo=true
	mat.cull_mode=BaseMaterial3D.CULL_DISABLED
	mat.roughness=.91
	st.set_material(mat)
	var rng:=RandomNumberGenerator.new()
	rng.seed=244812+kind*791
	var bark:=Color(.34,.25,.15)
	var green:=Color(.25,.39,.12) if kind==0 else Color(.12,.26,.055)
	if kind==2:
		# Dense tapering spray layers: far canopy must not disappear into a
		# stick. Short overlapping leaf geometry fills the entire column.
		_orchard_stem(st,Vector3.ZERO,Vector3(0,4.0,0),.12,.025,bark)
		var rings:=16 if distant else 23
		var sprays:=16 if distant else 31
		for ring in rings:
			var t:=float(ring+.5)/rings
			var r:=.70*pow(sin(PI*t),.64)*(1.16-.52*t)
			for i in sprays:
				var a:=i*TAU/sprays+ring*2.39996+rng.randf_range(-.17,.17)
				var d:=Vector3(cos(a),0,sin(a))
				var p:=Vector3.UP*(.32+3.65*t)+d*r*rng.randf_range(.30,.94)
				var len_l:=rng.randf_range(.22,.39)
				var tip:=p+d*len_l+Vector3.UP*rng.randf_range(.09,.33)
				var color:=Color(.082,.18,.043).lerp(Color(.20,.32,.085),rng.randf())
				_orchard_leaf(st,p,tip,rng.randf_range(.10,.17) if distant else rng.randf_range(.075,.13),color)
	elif kind==3:
		# Full date palm: radiating curved pinnate fronds, not needle outlines.
		_orchard_stem(st,Vector3.ZERO,Vector3(.10,3.34,.06),.20,.13,bark)
		for ring in 16:
			var y:=.18+ring*.19
			_orchard_stem(st,Vector3(.10*y/3.34,y,.06*y/3.34),Vector3(.10*y/3.34,y+.05,.06*y/3.34),.202-y*.019,.198-y*.019,bark.lightened(.10))
		for k in (12 if distant else 24):
			var a:=float(k)*2.39996
			var d:=Vector3(cos(a),0,sin(a))
			var side:=Vector3(-d.z,0,d.x)
			var reach:=1.14+.63*float(k%4)/3.0
			var origin:=Vector3(.10,3.34,.06)
			var previous:=origin
			var steps:=8 if distant else 14
			for seg in range(1,steps+1):
				var t:=float(seg)/steps
				var p:=origin+d*reach*t+Vector3.UP*(sin(PI*t)*(.57+.15*(k%3))-.45*t*t)
				_orchard_stem(st,previous,p,.018*(1.0-t)+.004,.009,Color(.46,.43,.17),4)
				for s:float in [-1.0,1.0]:
					var len_leaf:=sin(PI*t)*.39+.045
					var tip:=p+d*.20+side*s*len_leaf-Vector3.UP*.10
					_orchard_leaf(st,p,tip,.042*(1.0-t)+.012,Color(.18,.31,.09).lerp(Color(.48,.57,.19),rng.randf()))
				previous=p
	else:
		# Broad olive/citrus crown: many asymmetric branch sprays. Each leaf
		# has a raised central vein, organic orientation and light variation.
		_orchard_stem(st,Vector3.ZERO,Vector3(.10,1.75,0),.20,.085,bark)
		for b in (8 if distant else 12):
			var a:=b*2.39996
			var d:=Vector3(cos(a),0,sin(a))
			var root:=Vector3(.07,1.1+float(b%4)*.16,0)
			var end:=Vector3.UP*(2.13+rng.randf_range(-.13,.65))+d*rng.randf_range(.65,1.06)
			_orchard_stem(st,root,end,.065,.013,bark)
			for branch in (3 if distant else 5):
				var c:=end+Vector3(rng.randf_range(-.40,.40),rng.randf_range(-.11,.40),rng.randf_range(-.40,.40))
				_orchard_stem(st,end,c,.018,.004,bark,4)
				for leaf in (24 if distant else 35):
					var yaw_l:=rng.randf_range(0,TAU)
					var direction:=Vector3(cos(yaw_l),rng.randf_range(-.55,.60),sin(yaw_l)).normalized()
					var p:=c+Vector3(rng.randf_range(-.30,.30),rng.randf_range(-.27,.27),rng.randf_range(-.30,.30))
					var len_l:=rng.randf_range(.23,.38) if distant else rng.randf_range(.15,.29)
					var color:=green.lerp(Color(.49,.51,.23) if kind==0 else Color(.30,.43,.12),rng.randf())
					_orchard_leaf(st,p,p+direction*len_l,(.070 if distant else .040) if kind==0 else (.112 if distant else .076),color)
					if kind==1 and leaf%10==0:
						_orchard_fruit(st,p,Color(.88,.42,.035),.057)
	st.generate_normals()
	# Index only after all original corner attributes are finalized.
	# No decimation, welding across seams or normal regeneration.
	if not legacy_unindexed_repeated_mesh_review:st.index()
	var mesh:=st.commit()
	orchard_tree_meshes[cache_key]=mesh
	return mesh

func _orchard_stem(st:SurfaceTool,a:Vector3,b:Vector3,r0:float,r1:float,color:Color,sides:int=7)->void:
	var u:Vector3=(b-a).normalized()
	if u.length_squared()<.01:return
	var x:=u.cross(Vector3.RIGHT).normalized()
	if x.length_squared()<.01:x=u.cross(Vector3.FORWARD).normalized()
	var z:=u.cross(x)
	for i in sides:
		var t:=TAU*i/sides
		var s:=TAU*(i+1)/sides
		var d:=x*cos(t)+z*sin(t)
		var e:=x*cos(s)+z*sin(s)
		for p in [a+d*r0,a+e*r0,b+e*r1,a+d*r0,b+e*r1,b+d*r1]:
			st.set_color(color.darkened(.09*float(i%3)))
			st.add_vertex(p)

func _orchard_leaf(st:SurfaceTool,a:Vector3,b:Vector3,width:float,color:Color)->void:
	var d:=(b-a).normalized()
	var side:=d.cross(Vector3.UP).normalized()*width
	if side.length_squared()<.00001:side=Vector3.RIGHT*width
	var mid:=a.lerp(b,.53)+Vector3.UP*width*.24
	var left:=a.lerp(b,.46)+side
	var right:=a.lerp(b,.46)-side
	for v in [a,left,mid,mid,left,b,a,mid,right,mid,b,right]:
		st.set_color(color.lightened(.045) if v==mid else color)
		st.add_vertex(v)

func _orchard_fruit(st:SurfaceTool,p:Vector3,color:Color,r:float)->void:
	# Compact actual octahedral fruit, shaded rather than a screen-space dot.
	for k in 6:
		var a:=TAU*k/6.0
		var b:=TAU*(k+1)/6.0
		var v:=p+Vector3(cos(a),0,sin(a))*r
		var w:=p+Vector3(cos(b),0,sin(b))*r
		for q in [p+Vector3.UP*r,v,w,p-Vector3.UP*r,w,v]:
			st.set_color(color)
			st.add_vertex(q)

func _lush_tree(parent:Node3D,at:Vector3,scale_value:float,angle:float,kind:int)->Node3D:
	var tree:=Node3D.new()
	tree.name=["SilveryOlive","FruitBearingCitrus","MediterraneanCypress","FullDatePalm"][kind]
	tree.set_meta("fixed_tree_candidate",true)
	tree.position=at
	tree.rotation.y=angle
	tree.scale=Vector3.ONE*scale_value
	parent.add_child(tree)
	# Date and olive use the proven textured volumetric foliage that was
	# visibly denser in 243, not the sparse experimental leaf substitute.
	# Godot's imported mesh LODs and low-poly palm preserve the silhouette.
	if kind==3:
		var near_palm:=_module(PALM,tree,Vector3.ZERO,Vector3.ONE*.76)
		var far_palm:=_module(PALM_LOD,tree,Vector3.ZERO,Vector3.ONE*.76)
		for m in near_palm.find_children("*","MeshInstance3D",true,false):
			m.visibility_range_end=41.0
			m.visibility_range_end_margin=2.0
		for m in far_palm.find_children("*","MeshInstance3D",true,false):
			m.visibility_range_begin=41.0
			m.visibility_range_begin_margin=2.0
			m.lod_bias=.55
		return tree
	if kind==0:
		var olive:=_module(REFERENCE_TREE,tree,Vector3.ZERO)
		var far_olive:=_module(REFERENCE_TREE_FAR,tree,Vector3.ZERO)
		var overview_olive:=_module(REFERENCE_TREE_OVERVIEW,tree,Vector3.ZERO)
		for m in olive.find_children("*","MeshInstance3D",true,false):
			m.lod_bias=.55
			m.set_meta("olive_detail",0)
			m.visibility_range_end=OLIVE_LOD_DISTANCE
			m.visibility_range_end_margin=2.0
		for m in far_olive.find_children("*","MeshInstance3D",true,false):
			m.lod_bias=.65
			m.set_meta("olive_detail",1)
			m.visibility_range_begin=OLIVE_LOD_DISTANCE
			m.visibility_range_begin_margin=2.0
			m.visibility_range_end=OLIVE_OVERVIEW_DISTANCE
			m.visibility_range_end_margin=2.0
		for m in overview_olive.find_children("*","MeshInstance3D",true,false):
			m.lod_bias=.65
			m.set_meta("olive_detail",2)
			m.visibility_range_begin=OLIVE_OVERVIEW_DISTANCE
			m.visibility_range_begin_margin=2.0
		return tree
	# Fruit/cypress keep genuine shared folded-leaf geometry, including
	# larger overlapping leaves in the distant mesh to retain a full crown.
	var close:=MeshInstance3D.new()
	close.name="DetailedLeaves"
	close.mesh=_orchard_tree_mesh(kind)
	close.visibility_range_end=41.0
	close.visibility_range_end_margin=2.0
	tree.add_child(close)
	var distant:=MeshInstance3D.new()
	distant.name="DistantLeaves"
	distant.mesh=_orchard_tree_mesh(kind+4)
	distant.visibility_range_begin=41.0
	distant.visibility_range_begin_margin=2.0
	tree.add_child(distant)
	return tree

func _orchard_batch(parent:Node3D,kind:int,placements:Array[Transform3D],shadows:bool=true)->void:
	if placements.is_empty():return
	var group:=Node3D.new()
	group.name="SharedOrchardSpecies_%d"%kind
	group.set_meta("authored_tree_placements",placements)
	group.set_meta("species_kind",kind)
	parent.add_child(group)
	# A MultiMesh uses one AABB for culling and LOD. The 245 batch covered
	# the whole valley, forcing all instances into view if one was visible.
	# Partition by local 16m cells; placement and material remain identical.
	var cells:Dictionary={}
	for placement in placements:
		var key:=Vector2i(floori(placement.origin.x/ORCHARD_CELL_SIZE),floori(placement.origin.z/ORCHARD_CELL_SIZE))
		if not cells.has(key):cells[key]=[]
		cells[key].append(placement)
	for key:Vector2i in cells:
		var cell:=Node3D.new()
		cell.name="OrchardCell_%d_%d"%[key.x,key.y]
		# GeometryInstance visibility ranges use the instance origin on some
		# backends; centre the cell node as well as its actual local AABB.
		var cell_origin:=Vector3((key.x+.5)*ORCHARD_CELL_SIZE,0,(key.y+.5)*ORCHARD_CELL_SIZE)
		cell.position=cell_origin
		var points:Array[Transform3D]=[]
		for authored:Transform3D in cells[key]:
			points.append(Transform3D(authored.basis,authored.origin-cell_origin))
		cell.set_meta("authored_tree_placements",cells[key])
		cell.set_meta("local_tree_placements",points)
		group.add_child(cell)
		if kind==0:
			# Three scan-derived levels, matching the individual trees above.
			# Only the selected distance band casts the real geometry shadow.
			_orchard_import_batch(cell,REFERENCE_TREE,points,1.0,shadows,.30,0.0,OLIVE_LOD_DISTANCE)
			_orchard_import_batch(cell,REFERENCE_TREE_FAR,points,1.0,shadows,.65,OLIVE_LOD_DISTANCE,OLIVE_OVERVIEW_DISTANCE)
			_orchard_import_batch(cell,REFERENCE_TREE_OVERVIEW,points,1.0,shadows,.65,OLIVE_OVERVIEW_DISTANCE,0.0)
		elif kind==3:
			_orchard_import_batch(cell,PALM_LOD,points,.84,shadows,.55,0.0,0.0)
		else:
			_orchard_mesh_batch(cell,_orchard_tree_mesh(kind+4),points,shadows,.55)

func _orchard_import_batch(parent:Node3D,packed:PackedScene,points:Array[Transform3D],size_value:float,shadows:bool,lod_bias_value:float,range_begin:float,range_end:float)->void:
	var probe:Node3D=packed.instantiate()
	var olive_detail:=-1
	if packed==REFERENCE_TREE:olive_detail=0
	elif packed==REFERENCE_TREE_FAR:olive_detail=1
	elif packed==REFERENCE_TREE_OVERVIEW:olive_detail=2
	parent.add_child(probe)
	for source in probe.find_children("*","MeshInstance3D",true,false):
		if source.mesh==null:continue
		var relative:Transform3D=parent.global_transform.affine_inverse()*source.global_transform
		var normalization:=Transform3D(Basis.IDENTITY.scaled(Vector3.ONE*size_value),Vector3.ZERO)
		var transforms:Array[Transform3D]=[]
		for placement in points:
			transforms.append(placement*normalization*relative)
		_orchard_mesh_batch(parent,source.mesh,transforms,shadows,lod_bias_value,range_begin,range_end,olive_detail)
	probe.free()

func _orchard_mesh_batch(parent:Node3D,mesh:Mesh,placements:Array[Transform3D],shadows:bool,lod_bias_value:float,range_begin:float=0.0,range_end:float=0.0,olive_detail:int=-1)->void:
	var mm:=MultiMesh.new()
	mm.transform_format=MultiMesh.TRANSFORM_3D
	mm.mesh=mesh
	mm.instance_count=placements.size()
	for i in placements.size():
		mm.set_instance_transform(i,placements[i])
	var batch:=MultiMeshInstance3D.new()
	batch.name="SharedOrchardCanopy_%d"%parent.get_child_count()
	batch.multimesh=mm
	batch.lod_bias=lod_bias_value
	batch.visibility_range_begin=range_begin
	batch.visibility_range_end=range_end
	if range_begin>0.0:batch.visibility_range_begin_margin=2.0
	if range_end>0.0:batch.visibility_range_end_margin=2.0
	batch.set_meta("authored_placements",placements)
	if olive_detail>=0:batch.set_meta("olive_detail",olive_detail)
	if not shadows:batch.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(batch)

func _garden_patch(parent: Node3D, at: Vector3, radius: Vector2, seed: int, with_flowers:bool=true) -> void:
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
	var rng:=RandomNumberGenerator.new()
	rng.seed=abs(seed)+13241
	var count:=clampi(int(radius.x*radius.y*12.0),10,54)
	var mm:=MultiMesh.new()
	mm.transform_format=MultiMesh.TRANSFORM_3D
	mm.mesh=_frontage_plant_mesh(with_flowers)
	mm.instance_count=count
	var garden_placements:Array[Transform3D]=[]
	for i in count:
		var a:=rng.randf_range(0,TAU)
		var r:=sqrt(rng.randf())*.91
		var size:=rng.randf_range(.82,1.55)
		var pos:=at+Vector3(cos(a)*radius.x*r,.028,sin(a)*radius.y*r)
		var placement:=Transform3D(Basis(Vector3.UP,a).scaled(Vector3.ONE*size),pos)
		garden_placements.append(placement)
		mm.set_instance_transform(i,placement)
	var planting:=MultiMeshInstance3D.new()
	planting.name="GardenMeadowFlowers"
	planting.multimesh=mm
	planting.set_meta("authored_placements",garden_placements)
	planting.visibility_range_end=42.0
	planting.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(planting)

func _disable_terrain_shadow_cast(n: Node) -> void:
	# Measured mountain horizon shadows are baked into per-vertex visibility.
	# A mountain hundreds of metres away entering/leaving a 180m cascaded
	# shadow map produced a huge moving straight black edge across plots.
	# Keep real dynamic building/plant/character shadows, and the stable
	# terrain-derived ravine shading; never put the DEM in the near cascade.
	if n is MeshInstance3D:
		n.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for child in n.get_children():
		_disable_terrain_shadow_cast(child)

func _apply_landscape_material(terrain: Node3D, private_estate:bool=false) -> void:
	# All terrain uses one continuous world-space material. The actual scanned
	# soil, leafy grass, and natural limestone use real photographic detail.
	# Calibrated exposure and neutral-toned macro fractures prevent a washed-
	# out yellow mountain in the mobile-compatible renderer.
	var stone:=_find_material(terrain,"refmountain",Color(.57,.53,.46))
	if floor_material.albedo_texture==null or grass_material.albedo_texture==null or stone.albedo_texture==null:
		return
	var shader:=Shader.new()
	shader.code="""shader_type spatial;
render_mode cull_back, diffuse_burley;
uniform bool private_estate = false;
uniform bool baked_macros = false;
uniform sampler2D terrain_macro_masks : filter_linear, repeat_disable;
uniform bool baked_noise_lattice = true;
// Review-only switch: the production terrain uses the same equations,
// with zero-contribution branches skipped before expensive trig and noise.
uniform bool skip_zero_terrain_work = true;
uniform sampler2D terrain_noise_lattice : filter_linear, repeat_disable;
uniform sampler2D exact_public_road : filter_linear_mipmap, repeat_disable;
uniform sampler2D earth_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D grass_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D rock_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D fractured_rock_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D earth_normal_tex : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D grass_normal_tex : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D rock_normal_tex : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D fractured_rock_normal_tex : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
varying vec3 world_p;
varying vec3 world_n;
varying vec2 terrain_visibility;
float hash2(vec2 p) {
	vec3 q=fract(vec3(p.x,p.y,p.x)*0.1031);
	q+=dot(q,q.yzx+33.33);
	return fract((q.x+q.y)*q.z);
}
float noise2(vec2 p) {
	vec2 i=floor(p);vec2 f=fract(p);
	f=f*f*(3.0-2.0*f);
	// Static integer lattice hashes are baked losslessly enough for the
	// original terrain formula. Bilinear interpolation of split high/low
	// bytes equals the same four smoothstep-weighted values. Every real
	// authored terrain point fits; the exact original function remains as
	// a conservative fallback and native A/B proof.
	// Every actual measured terrain vertex is within ±844m horizontally
	// and 223m vertically; the largest frequency (0.42/m) stays within
	// the integer lattice's ±512 domain. Retain the bounds check for
	// the review-only original shader reference or future larger worlds.
	if (baked_noise_lattice && (skip_zero_terrain_work || (all(greaterThanEqual(i,vec2(-512.0))) && all(lessThan(i,vec2(511.0)))))) {
		vec2 encoded=texture(terrain_noise_lattice,(i+f+vec2(512.5))/1024.0).rg;
		return dot(encoded,vec2(65280.0/65535.0,255.0/65535.0));
	}
	return mix(mix(hash2(i),hash2(i+vec2(1.0,0.0)),f.x),
		mix(hash2(i+vec2(0.0,1.0)),hash2(i+vec2(1.0,1.0)),f.x),f.y);
}
vec2 rotated(vec2 p) { return vec2(0.866*p.x+0.5*p.y,-0.5*p.x+0.866*p.y); }
vec2 unrotated(vec2 p) { return vec2(0.866*p.x-0.5*p.y,0.5*p.x+0.866*p.y); }
// Two genuine rock scans across different scales. Interrupted, rotated
// fractures expose the strata without creating regular orange bands.
vec3 cliff_weights(vec3 n) {
	vec3 w=pow(abs(n),vec3(3.0));
	return w/max(w.x+w.y+w.z,0.0001);
}
vec3 cliff_color(vec3 p,vec3 w) {
	vec3 rock=texture(rock_tex,p.zy/4.4).rgb*w.x
		+texture(rock_tex,p.xz/5.1).rgb*w.y
		+texture(rock_tex,p.xy/4.4).rgb*w.z;
	vec3 coarse=texture(fractured_rock_tex,rotated(p.zy)/16.0).rgb*w.x
		+texture(fractured_rock_tex,rotated(p.xz)/19.0).rgb*w.y
		+texture(fractured_rock_tex,rotated(p.xy)/15.5).rgb*w.z;
	float mineral=noise2(p.xz*0.027+vec2(2.1,8.2));
	float broken=noise2(p.xz*0.083+vec2(p.y*.022,7.1));
	// Natural, locally discontinuous bands emphasize exposed mineral
	// faces at distance without introducing parallel synthetic stripes.
	float strata=noise2(vec2(p.x*.105+p.z*.071,p.y*.51+p.z*.033));
	float weathering=noise2(p.xz*.24+vec2(p.y*.15,-p.y*.11));
	float fractured=smoothstep(.26,.76,strata*.70+weathering*.30);
	vec3 raw=mix(rock,coarse,0.19+broken*.28+fractured*.23);
	float lum=dot(raw,vec3(.2126,.7152,.0722));
	vec3 graded=mix(raw,vec3(lum),.27);
	// Compatibility lighting pushed the previous stone to near-white;
	// this darkens the linear response while preserving scanned detail.
	return graded*(0.49+mineral*.17)*mix(vec3(.75,.81,.88),vec3(1.17,1.12,1.06),fractured)*vec3(.94,.97,1.01);
}
vec3 cliff_normal(vec3 p,vec3 n,vec3 w) {
	vec2 bx=texture(rock_normal_tex,p.zy/4.4).xy*2.0-1.0;
	vec2 by=texture(rock_normal_tex,p.xz/5.1).xy*2.0-1.0;
	vec2 bz=texture(rock_normal_tex,p.xy/4.4).xy*2.0-1.0;
	// Actual coarse cleavage and fractured strata normal map, sampled
	// with the same rotated planes as the photographed macro colour.
	vec2 cx=unrotated(texture(fractured_rock_normal_tex,rotated(p.zy)/16.0).xy*2.0-1.0);
	vec2 cy=unrotated(texture(fractured_rock_normal_tex,rotated(p.xz)/19.0).xy*2.0-1.0);
	vec2 cz=unrotated(texture(fractured_rock_normal_tex,rotated(p.xy)/15.5).xy*2.0-1.0);
	bx=mix(bx,cx,.56);
	by=mix(by,cy,.56);
	bz=mix(bz,cz,.56);
	vec3 bump=vec3(0.0,bx.y,bx.x)*w.x+vec3(by.x,0.0,by.y)*w.y+vec3(bz.x,bz.y,0.0)*w.z;
	return normalize(n+(bump-n*dot(bump,n))*0.54);
}
void vertex() {
	world_p=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz;
	world_n=normalize(MODEL_NORMAL_MATRIX*NORMAL);
	terrain_visibility=COLOR.rg;
}
void fragment() {
	vec2 p=world_p.xz;
	vec3 n=normalize(world_n);
	// Static, low-frequency blends share one linear data sample in the
	// near world. All full-resolution photographic samples remain intact.
	// At the edge blend back to the original exact shader equations.
	vec4 macro=vec4(0.0);
	float macro_edge=max(abs(p.x),abs(p.y));
	bool atlas_macro=baked_macros && macro_edge<126.0;
	if (atlas_macro) {
		macro=texture(terrain_macro_masks,(p+vec2(128.0))/256.0);
	} else {
		macro.r=noise2(p*0.036+vec2(4.1,9.3))*0.70+noise2(p*0.112-vec2(5.0,3.0))*0.30;
	}
	float field=macro.r;
	float steep=clamp(1.0-n.y,0.0,1.0);
	// Exposed rugged crests remain stone, with realistic grass-covered
	// lower foothills instead of an abrupt soil/rock boundary at 25 m.
	float cliff=smoothstep(.095,.34,steep)*smoothstep(1.2,5.2,world_p.y);
	float altitude=smoothstep(17.0,103.0,world_p.y+(field-.50)*24.0);
	float rock=max(altitude,cliff);
	// All flat authored ground has exactly zero exposed rock. Avoid an
	// otherwise wasted lattice sample and smoothstep on each such pixel.
	if (!skip_zero_terrain_work || rock>0.0) {
		float outcrop=noise2(p*.071+vec2(world_p.y*.041,7.7));
		rock*=0.76+0.24*smoothstep(.22,.65,outcrop);
	}

	vec3 result;
	vec3 shade_normal=n;
	if (rock>0.985) {
		vec3 weights=cliff_weights(n);
		result=cliff_color(world_p,weights);
		shade_normal=cliff_normal(world_p,n,weights);
	} else {
		// A pure rock fragment never uses these fields, road masks or
		// photos. Keep the original terrain equations on mixed ground.
		if (!atlas_macro) {
			macro.gba=vec3(noise2(p*.42+vec2(8.0)),noise2(p*.087+vec2(6.8,-1.2)),noise2(p*.015+vec2(9.2,2.7)));
		}
		float edge=max(abs(p.x)/95.0,abs(p.y)/93.0);
		// The survey stays level, but no artificial rectangular green belt.
		// Several scales of irregular drainage and dry patches break up the
		// repeated photo tiles and soften the transition to the dry footslopes.
		float broad=macro.a;
		float boundary=smoothstep(0.64,1.20,edge+(broad-.5)*.44);
		// The approved rocky terrain geometry and camera never change. A
		// greener valley like the new photographic references is achieved by
		// weathered meadow, dry hollows and rock masks on those same triangles.
		float meadow=mix(.71,.99,smoothstep(.19,.80,field));
		float mottling=macro.g;
		float dry=macro.b;
		float greenery=clamp(meadow*(.79+.14*mottling+.07*dry)+.06*boundary,0.0,.98);
		// A main winding dirt avenue and narrow worn connector trails follow
		// the gaps between the real parcels, rather than running under houses.
		// Off the village survey, a softly meandering track leads uphill.
		// Compute only the terrain paths actually present in this world.
		// The former private branch discarded the public avenue/connectors
		// after calculating their mod/sin/noise on every visible terrain pixel.
		float distant_track=0.0;
		// Outside these intervals the original smoothstep products are
		// identically zero. Avoid per-fragment pow/sin on the entire valley.
		if (!skip_zero_terrain_work || (p.y>89.0 && p.y<275.0 && p.x>-1.51 && p.x<82.0)) {
			float uphill=abs(p.x-23.0-22.0*sin((p.y-100.0)*.014)-.008*pow(max(0.0,p.y-96.0),1.6));
			distant_track=(1.0-smoothstep(.95,2.5,uphill))*smoothstep(89.0,112.0,p.y)*(1.0-smoothstep(240.0,275.0,p.y));
		}
		float worn;
		if (private_estate) {
			float back_trail=0.0;
			if (!skip_zero_terrain_work || (p.y<-31.0 && p.y>-155.0 && abs(p.x-(17.0+.0021*p.y*p.y))<11.81)) {
				float hinterland=abs(p.x-(17.0+10.0*sin(p.y*.026)+.0021*p.y*p.y));
				back_trail=(1.0-smoothstep(.65,1.8,hinterland))*smoothstep(31.0,53.0,-p.y)*(1.0-smoothstep(111.0,155.0,-p.y));
			}
			worn=max(back_trail,distant_track);
		} else {
			float avenue_mask=0.0;
			if (!skip_zero_terrain_work || (abs(p.y)<162.0 && abs(p.x)<5.96)) {
				float avenue=abs(p.x-1.7*sin(p.y*.045)-.55*sin(p.y*.16));
				avenue_mask=(1.0-smoothstep(2.0,3.7,avenue))*(1.0-smoothstep(120.0,162.0,abs(p.y)));
			}
			float connectors=0.0;
			if (!skip_zero_terrain_work || (abs(p.x)>13.8 && abs(p.x)<84.0 && abs(p.y)<73.0)) {
				float lane_z=abs(mod(p.y+77.0+.38*sin(p.x*.30),14.0)-7.0);
				float lane_x=abs(mod(abs(p.x)-14.75+6.75+.17*sin(p.y*.34),13.5)-6.75);
				float parcel_extent=(1.0-smoothstep(76.0,84.0,abs(p.x)))*(1.0-smoothstep(65.0,73.0,abs(p.y)));
				float lane=max((1.0-smoothstep(.36,1.22,lane_z)),(1.0-smoothstep(.20,.58,lane_x)));
				if (!skip_zero_terrain_work || lane>0.0) {
					float path_wear=smoothstep(.18,.65,noise2(p*.058+vec2(7.1,4.4)));
					connectors=lane*parcel_extent*smoothstep(13.8,15.4,abs(p.x))*(.40+.60*path_wear);
				}
			}
			worn=max(max(avenue_mask,connectors),distant_track);
		}
		if (!private_estate && abs(p.x)<100.0 && abs(p.y)<100.0) { worn=max(worn, texture(exact_public_road,(p+vec2(100.0))/200.0).r); }
		greenery*=1.0-worn*(.94+.05*mottling);
		greenery*=1.0-smoothstep(.12,.43,steep)*.74;
		// Two actual metre-scale photographs break the visible blurred
		// macro texture. Near details: real dust, stones, leaf litter, grass.
		vec2 rotated_p=rotated(p);
		vec3 e1=texture(earth_tex,p/1.65).rgb;
		vec3 e2=texture(earth_tex,rotated_p/4.7+vec2(0.31,0.64)).rgb;
		vec3 earth=mix(e1,e2,0.21+0.32*field)*(0.76+0.15*field)*vec3(1.0,.96,.89);
		vec3 g1=texture(grass_tex,p/1.78).rgb;
		vec3 g2=texture(grass_tex,rotated_p/4.3+vec2(0.61,0.22)).rgb;
		// Leaf scan naturally contains dry soil. A gentle green grade brings
		// living vegetation back without painting a flat artificial color.
		// Existing CC0 leafy-grass scan already has real leaves, soil and
		// litter; retain every fine photographic variation while correcting
		// its dry red cast. Variable green/brown ratio avoids neon uniformity.
		vec3 raw_grass=mix(g1,g2,.20+.35*mottling);
		float leafness=smoothstep(-.12,.07,raw_grass.g-raw_grass.r);
		vec3 vegetation=raw_grass*mix(vec3(.59,.75,.46),vec3(.42,.78,.32),leafness);
		vec3 grass=mix(vegetation,earth,.04+.08*dry);
		result=mix(earth,grass,greenery);
		vec2 soil=texture(earth_normal_tex,p/1.65).xy*2.0-1.0;
		vec2 leaves=texture(grass_normal_tex,p/1.78).xy*2.0-1.0;
		vec2 relief=mix(soil*0.26,leaves*0.43,greenery);
		vec3 bump=vec3(relief.x,0.0,relief.y);
		shade_normal=normalize(n+bump-n*dot(bump,n));
		if (rock>0.015) {
			vec3 weights=cliff_weights(n);
			result=mix(result,cliff_color(world_p,weights),rock);
			shade_normal=normalize(mix(shade_normal,cliff_normal(world_p,n,weights),rock));
		}
	}
	// Baked ambient horizon occlusion retains natural ravines. The
	// green channel was old direct-sun visibility; ignore it now.
	float visibility=clamp(terrain_visibility.x,.56,1.0);
	ALBEDO=result*mix(1.0,visibility,rock*.92);
	NORMAL=normalize(mat3(VIEW_MATRIX)*shade_normal);
	ROUGHNESS=mix(0.96,0.90,rock);
	SPECULAR=0.15;
}
"""
	var mat:=ShaderMaterial.new()
	mat.resource_name="ContinuousValleyTerrain"
	mat.shader=shader
	mat.set_shader_parameter("private_estate",private_estate)
	mat.set_shader_parameter("baked_macros",mobile_runtime_budget)
	mat.set_shader_parameter("terrain_macro_masks",preload("res://art/world/terrain_macro_masks.png"))
	mat.set_shader_parameter("terrain_noise_lattice",preload("res://art/world/terrain_noise_lattice.png"))
	mat.set_shader_parameter("baked_noise_lattice",true)
	mat.set_shader_parameter("exact_public_road",PUBLIC_VALLEY_ROADS)
	mat.set_shader_parameter("earth_tex",floor_material.albedo_texture)
	mat.set_shader_parameter("grass_tex",grass_material.albedo_texture)
	mat.set_shader_parameter("rock_tex",stone.albedo_texture)
	mat.set_shader_parameter("fractured_rock_tex",preload("res://art/world/shared_textures/5c6858541108fc34e5726ecf4d8d942d6301155c489e7341619260f2909570c5.jpg"))
	mat.set_shader_parameter("earth_normal_tex",floor_material.normal_texture)
	mat.set_shader_parameter("grass_normal_tex",grass_material.normal_texture)
	mat.set_shader_parameter("rock_normal_tex",stone.normal_texture)
	mat.set_shader_parameter("fractured_rock_normal_tex",preload("res://art/world/shared_textures/28583860810a7d6d8ffddeaaff463408fc580338fd5a92c67b058207e75375a3.jpg"))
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
	if mobile_render_cache!=null and mobile_render_cache.terrain_heights.size()>100:
		camera_terrain_heights=mobile_render_cache.terrain_heights.duplicate()
	else:
		_cache_camera_terrain(terrain_instance)
	# A market square splits four neighborhoods. Every reserved plot has a unique
	# ID and non-overlapping footprint; none represents an authenticated account.
	_prepare_plot_records()
	for plot_id in lots.size():
		var holder:=Node3D.new()
		holder.name="Plot_%03d"%(plot_id+1)
		root_geometry.add_child(holder)
		holder.position=lots[plot_id].position
		lots[plot_id].holder=holder
		_build_plot(plot_id)
	# Twenty system households, deliberately far apart and outside player
	# parcels: four on each side and four independent central avenue sites.
	var positions: Array[Vector3] = []
	for edge in [-1,1]:
		for z in [-49.0,-21.0,21.0,49.0]:
			positions.append(Vector3(edge*87.0,0,z))
	for edge in [-1,1]:
		for x in [-57.0,-28.0,28.0,57.0]:
			positions.append(Vector3(x,0,edge*79.0))
	positions.append_array([Vector3(-5.1,0,-65),Vector3(5.1,0,-49),Vector3(-5.1,0,57),Vector3(5.1,0,70)])
	for i in positions.size():
		var at := positions[i]
		var heading := NPC_AND_STALL_YAW
		var home := _module(NPC_HOME,root_geometry,at,Vector3.ONE*(0.87+float(i%3)*0.045),heading)
		home.name="SystemResidentHome_%02d"%(i+1)
		npc_homes.append(home)
		if i==0:
			npc_home_bounds=_model_local_bounds(home)
		_garden_patch(home,Vector3(2.8,0,-2.5),Vector2(1.08,1.18),i)
		_module(CLAY_POT,home,Vector3(-2.7,0,-1.7),Vector3.ONE*.9)
		if i%2==0:
			_lush_tree(home,Vector3(3.15,0,-2.5),.94,float(i)*1.13,0 if i%4==0 else 1)
		else:
			_lush_tree(home,Vector3(3.1,0,-2.4),.85,float(i),2 if i%5==1 else 3)
		if i%3==0:
			_module(REFERENCE_SHRUB,home,Vector3(0.4,0,-3.0),Vector3.ONE*.55,0.2)
	_build_relocation_plots()
	# The shade trees are genuine branch/leaves geometry with one shared resource.
	for i in 8:
		var z := 27.5+float(i/2)*7.6
		var x := -11.2 if i%2==0 else 11.2
		_lush_tree(root_geometry,Vector3(x,0,z),1.12+float(i%3)*.12,float(i)*.62,i%3)
	for i in 9:
		var x := -86.0+i*21.5
		_lush_tree(root_geometry,Vector3(x,0,91.2),1.0+float(i%4)*.12,float(i),i%4)
	_build_public_market()
	_module(WELL,root_geometry,Vector3(0,0,37),Vector3.ONE*1.12)
	for i in 6:
		_lush_tree(root_geometry,Vector3(-11.3 if i%2==0 else 11.3,0,-53+float(i/2)*8.5),1.03,float(i)*1.13,3 if i%2==0 else 2)
	_build_green_margins()
	# Royal seat at the exact centre of the village. It occupies public
	# ground only: all 100 reserved player parcel IDs and NPC homes survive.
	royal_palace = _module(ROYAL_PALACE, root_geometry, Vector3.ZERO)
	royal_palace.name = "RoyalVillagePalace"
	_build_royal_marble_plaza()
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
	_make_selection()

func _make_selection()->void:
	if is_instance_valid(selection):return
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

func _public_tile(tool:SurfaceTool,a:Vector3,b:Vector3,c:Vector3,d:Vector3,tint:Color,offset:Vector2,uv_scale:float) -> void:
	# One real upward-facing stone slab (clockwise faces in Godot).
	# Independent UV offsets keep the scanned veins from repeating identically.
	for pos in [a,b,c,a,c,d]:
		tool.set_normal(Vector3.UP)
		tool.set_color(tint)
		tool.set_uv(Vector2(pos.x,pos.z)*uv_scale+offset)
		tool.add_vertex(pos)

func _public_paving(parent:Node3D,name_text:String,area:Rect2,columns:int,rows:int,source_material:StandardMaterial3D,royal:bool) -> MeshInstance3D:
	# Paving is one batched mesh with shared CC0 photo albedo, normal and
	# roughness maps. No mesh per tile, imported texture copies or new assets.
	var material:=source_material.duplicate() as StandardMaterial3D
	material.resource_name="LOTV_PublicPolishedMarble" if royal else "LOTV_PublicMarketStone"
	material.vertex_color_use_as_albedo=true
	material.albedo_color=Color(0.98,0.97,0.94) if royal else Color(0.83,0.79,0.70)
	material.roughness=.48 if royal else .96
	material.normal_scale=.15 if royal else .20
	var tool:=SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	tool.set_material(material)
	var w:=area.size.x/float(columns)
	var d:=area.size.y/float(rows)
	var top:=.032 if royal else .019
	var gap:=.012 if royal else .025
	for j in rows:
		for i in columns:
			var x:=area.position.x+float(i)*w
			var z:=area.position.y+float(j)*d
			var edge:=mini(mini(i,columns-1-i),mini(j,rows-1-j))
			var variance:=.93+float(posmod(i*13+j*29,11))*.006
			var tint:=Color(variance,variance,variance*.99)
			if royal:
				# Broad creamy marble infill and a dark, double-lined
				# inlaid frame. The main entrance is an axial promenade.
				if edge==0:tint=Color(.49,.43,.35)
				elif edge==1:tint=Color(.84,.76,.64)
				elif j>=rows-5 and absf(x+w*.5)<3.2:
					tint=Color(.98,.95,.87) if (i+j)%2==0 else Color(.88,.82,.69)
			elif edge==0:
				tint=Color(.70,.65,.57)
			_public_tile(tool,Vector3(x+gap,top,z+gap),Vector3(x+w-gap,top,z+gap),Vector3(x+w-gap,top,z+d-gap),Vector3(x+gap,top,z+d-gap),tint,Vector2(float(i%5)*.27,float(j%7)*.19),.70 if royal else 1.14)
	tool.generate_tangents()
	var paving:=MeshInstance3D.new()
	paving.name=name_text
	paving.mesh=tool.commit()
	# The level ground receives dynamic shadows; it does not introduce a
	# second large shadow caster or a change to the approved sun.
	paving.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(paving)
	return paving

func _build_royal_marble_plaza() -> void:
	# Keep the exact existing palace asset, bounds, water, and transform.
	# The separate wider marble apron fits in the public corridor only:
	# nearest parcel begins at |x|=15.3m; market pavement starts at z=26m.
	var marble:=_lookup_material(royal_palace,"refmarble")
	assert(marble!=null and marble.albedo_texture!=null)
	var plaza:=Node3D.new()
	plaza.name="RoyalMarblePublicPlaza"
	root_geometry.add_child(plaza)
	var area:=Rect2(-14.85,-35.0,29.7,60.0)
	var grout:=_box(plaza,Vector3(area.get_center().x,-.020,area.get_center().y),Vector3(area.size.x,.040,area.size.y),wall_material)
	grout.name="RoyalMarbleGroutBed"
	grout.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_public_paving(plaza,"RoyalMarbleInlaidSlabs",area,25,50,marble,true)

func _market_fabric(roof:StandardMaterial3D,tint:Color) -> StandardMaterial3D:
	var cloth:=roof.duplicate() as StandardMaterial3D
	cloth.resource_name="LOTV_MarketWovenFabric"
	cloth.albedo_color=tint
	cloth.vertex_color_use_as_albedo=true
	cloth.cull_mode=BaseMaterial3D.CULL_DISABLED
	cloth.roughness=.98
	return cloth

func _market_cloth(tool:SurfaceTool,a:Vector3,b:Vector3,c:Vector3,d:Vector3,tint:Color) -> void:
	var uv:=[Vector2(0,0),Vector2(1,0),Vector2(1,1),Vector2(0,1)]
	var points:=[a,b,c,d]
	for i in [0,1,2,0,2,3]:
		tool.set_color(tint)
		tool.set_uv(uv[i])
		tool.add_vertex(points[i])

func _market_valance(stall:Node3D,roof:StandardMaterial3D,color:Color,kind:int) -> void:
	# Actual softly folded textile surfaces with visible hem panels;
	# varied stall frontages rather than six identical flat awnings.
	var material:=_market_fabric(roof,color)
	var trimmed:=Color(.95,.87,.72)
	var dark:=Color(.79,.72,.61)
	var tool:=SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	tool.set_material(material)
	for side in [-1,1]:
		# Valance height stays above merchant and walking routes.
		for j in 24:
			var x0:=-1.57+3.14*float(j)/24.0
			var x1:=-1.57+3.14*float(j+1)/24.0
			var y0:=2.10-.17*sin(PI*float(j)/24.0)
			var y1:=2.10-.17*sin(PI*float(j+1)/24.0)
			var z0:=float(side)*(1.235+.022*sin(j*PI*.5))
			var z1:=float(side)*(1.235+.022*sin((j+1)*PI*.5))
			var drop:=.17+float(kind%3)*.035
			var q0:=y0-drop
			var q1:=y1-drop
			var tint:=trimmed if j%6<2 else Color.WHITE
			_market_cloth(tool,Vector3(x0,y0,z0),Vector3(x1,y1,z1),Vector3(x1,q1,z1),Vector3(x0,q0,z0),tint)
			_market_cloth(tool,Vector3(x0,q0,z0),Vector3(x1,q1,z1),Vector3(x1,q1-.035,z1),Vector3(x0,q0-.035,z0),dark)
	# Textile merchants show long folded drapes at the protected rear
	# of the booth, while grain and pottery merchants stay open.
	if kind==3 or kind==5:
		for panel in 2:
			for j in 10:
				var lo:=-1.34+float(panel)*1.63
				var x0:=lo+.10*float(j)
				var x1:=x0+.10
				var z0:=1.095+.047*sin(j*1.8)
				var z1:=1.095+.047*sin((j+1)*1.8)
				var tint:=Color.WHITE if (j/2)%2==0 else trimmed
				_market_cloth(tool,Vector3(x0,1.97,z0),Vector3(x1,1.97,z1),Vector3(x1,.66+.035*cos(j),z1),Vector3(x0,.66+.035*cos(j-1),z0),tint)
	tool.generate_normals()
	tool.generate_tangents()
	var decorated:=MeshInstance3D.new()
	decorated.name="FoldedWovenValance"
	decorated.mesh=tool.commit()
	stall.add_child(decorated)

func _build_public_market() -> void:
	# A historically grounded, walkable six-booth souq arranged on a
	# consistent stone market avenue. All original landmark IDs retained;
	# the tree-lined outside lanes and well remain clear of market furniture.
	var market:=Node3D.new()
	market.name="VillageHistoricalSouq"
	root_geometry.add_child(market)
	var area:=Rect2(-9.7,26.0,19.4,25.5)
	var bed:=_box(market,Vector3(0,-.025,area.get_center().y),Vector3(area.size.x,.035,area.size.y),floor_material)
	bed.name="StoneMarketJointBed"
	bed.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_public_paving(market,"SharedWeatheredMarketStone",area,22,29,wall_material,false)
	var kinds:=[DATES,GRAINS,POTTERY,CLOTH,GRAINS,CLOTH]
	var names:=["DatesAndFruit","GrainAndSpice","PotteryAndCopper","DyedTextile","GrainSacks","WovenFabrics"]
	var shades:=[Color(.77,.40,.24),Color(.47,.57,.67),Color(.41,.58,.48),Color(.64,.28,.31),Color(.89,.74,.49),Color(.36,.48,.64)]
	for i in 6:
		var z:=28.8+float(i/2)*8.7
		var x:=-5.1 if i%2==0 else 5.1
		# Width/depth/height vary mildly by merchant function. Leave at
		# least a 1m clear walking lane beside the two rows at |x|=8.
		var scale_by:=Vector3(1.16,1.12+float(i%3)*.035,1.14)
		var stall:=_module(REFERENCE_STALL,market,Vector3(x,.02,z),scale_by,NPC_AND_STALL_YAW)
		stall.name="Souq_%d_%s"%[i,names[i]]
		_register_landmark("market",i,stall,AABB(Vector3(-2.35,-.02,-1.75),Vector3(4.7,3.0,3.5)))
		var roof:=_lookup_material(stall,"refcanvas")
		assert(roof!=null and roof.albedo_texture!=null)
		for child in stall.find_children("*","MeshInstance3D",true,false):
			for surface in child.mesh.get_surface_count():
				if child.get_active_material(surface)==roof:
					child.set_surface_override_material(surface,_market_fabric(roof,shades[i]))
		_market_valance(stall,roof,shades[i],i)
		# The imported goods' bottom is y=1m, the timber tabletop
		# is exactly .945m high. Set them on it, not hovering above.
		_module(kinds[i],stall,Vector3(0,-.055,0))
		_module(CLAY_POT,stall,Vector3(1.66,0,.73),Vector3.ONE*(1.7+.15*(i%2)))
		if i in [0,2,4]:
			_module(CERAMIC_POT,stall,Vector3(-1.48,0,.67),Vector3.ONE*.95)
		if i in [2,3,5]:
			var acacia:=_lookup_material(stall,"aged_acacia")
			var side_table:=_box(stall,Vector3(-1.47,.39,.50),Vector3(.65,.12,.65),acacia)
			side_table.name="WoodenSideDisplay"
			for leg_x in [-1.7,-1.24]:
				for leg_z in [.28,.72]:
					_box(stall,Vector3(leg_x,.17,leg_z),Vector3(.08,.34,.08),acacia)
			_module(CLAY_POT,stall,Vector3(-1.47,.45,.48),Vector3.ONE*1.53)

func _build_relocation_plots() -> void:
	# 40 eastern/western + 40 northern/southern future land sites. They
	# surround the existing exactly preserved 100 seat plots and 20 NPC homes.
	# Each has the same 12.4 x 11m envelope and generous vacant access gaps.
	relocation_plots.clear()
	for side in [-1,1]:
		for x in [105.,119.]:
			for row in 10:
				relocation_plots.append(Vector3(float(side)*x,0,(float(row)-4.5)*14.0))
	for side in [-1,1]:
		for z in [101.,115.]:
			for col in 10:
				var x:float=(float(col)-4.5)*13.5+(-14.75 if col<5 else 14.75)
				relocation_plots.append(Vector3(x,0,float(side)*z))
	assert(relocation_plots.size()==RELOCATION_COUNT)
	var parent:=Node3D.new()
	parent.name="FutureRelocationVacantSites"
	root_geometry.add_child(parent)
	# Low paired stone boundary markers identify genuinely empty land;
	# one shared instanced mesh, no houses, resources or fake ownership.
	var marker_mesh:=BoxMesh.new()
	marker_mesh.size=Vector3.ONE
	marker_mesh.material=wall_material
	var markers:=MultiMesh.new()
	markers.transform_format=MultiMesh.TRANSFORM_3D
	markers.mesh=marker_mesh
	markers.instance_count=RELOCATION_COUNT*8
	var written:int=0
	for i in relocation_plots.size():
		var at:Vector3=relocation_plots[i]
		var anchor:=Node3D.new()
		anchor.name="Reserve_%03d"%(i+1)
		parent.add_child(anchor)
		anchor.position=at
		# Picking is explicitly informational. It cannot select a player
		# seat and only opens a native read-only landmark description.
		_register_landmark("relocation",i,anchor,AABB(Vector3(-6.2,0,-5.5),Vector3(12.4,.20,11.0)))
		for sx in [-1,1]:
			for sz in [-1,1]:
				var x:=float(sx)*5.9
				var z:=float(sz)*5.2
				markers.set_instance_transform(written,Transform3D(Basis.IDENTITY.scaled(Vector3(1.1,.18,.24)),at+Vector3(x-float(sx)*.43,.09,z)))
				written+=1
				markers.set_instance_transform(written,Transform3D(Basis.IDENTITY.scaled(Vector3(.24,.18,1.1)),at+Vector3(x,.09,z-float(sz)*.43)))
				written+=1
	var instance:=MultiMeshInstance3D.new()
	instance.name="SharedVacantRelocationBoundaryStones"
	instance.multimesh=markers
	instance.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(instance)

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
		for reserve in relocation_plots:
			if absf(reserve.x-p.x)<6.5 and absf(reserve.z-p.z)<5.9:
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
	# Small irregular windbreak groves on clear perimeter land only. Reuse
	# the already validated points; widen clearance to avoid reserving plots.
	var grove:=Node3D.new()
	grove.name="ValleyGreenWindbreaks"
	root_geometry.add_child(grove)
	var chosen:Array[Vector3]=[]
	# Reserve the entire measured palace practice road network, not just
	# parcel footprints. Trees are decorative, but their trunks and lower
	# foliage must never intersect the continuous hero travel corridor.
	var practice_segments:=_palace_road_segments()
	for kind in 4:
		var tree_placements:Array[Transform3D]=[]
		for n in placements.size():
			var p:Vector3=placements[(n*37+kind*61)%placements.size()].origin
			if not _palace_road_tree_clear(p,practice_segments):
				continue
			var clear:=true
			for at in chosen:
				if p.distance_to(at)<6.6:
					clear=false
					break
			if not clear:continue
			for home in npc_homes:
				if absf(home.position.x-p.x)<8.4 and absf(home.position.z-p.z)<8.4:
					clear=false
					break
			if not clear:continue
			for lot in lots:
				if absf(lot.position.x-p.x)<8.2 and absf(lot.position.z-p.z)<7.8:
					clear=false
					break
			if not clear:continue
			for reserve in relocation_plots:
				if absf(reserve.x-p.x)<8.2 and absf(reserve.z-p.z)<7.8:
					clear=false
					break
			if not clear:continue
			chosen.append(p)
			var scale_value:=rng.randf_range(.86,1.26)
			tree_placements.append(Transform3D(Basis(Vector3.UP,rng.randf_range(0,TAU)).scaled(Vector3.ONE*scale_value),p))
			if tree_placements.size()>=7:break
		_orchard_batch(grove,kind,tree_placements,false)

# The packaged local practice routes follow the real dirt overlay. Deduplicate
# shared line segments once; no per-frame path scans or extra rendering nodes.
func _palace_road_segments()->Array[Vector4]:
	var data:Variant=JSON.parse_string(FileAccess.get_file_as_string("res://art/world/palace_practice_routes.json"))
	var segments:Array[Vector4]=[]
	if not data is Dictionary:return segments
	var seen:Dictionary={}
	for road in data.get("routes",[]):
		for i in range(1,road.size()):
			var a:=Vector2(float(road[i-1][0]),float(road[i-1][1]))
			var b:=Vector2(float(road[i][0]),float(road[i][1]))
			var key:=Vector4(a.x,a.y,b.x,b.y)
			var reverse:=Vector4(b.x,b.y,a.x,a.y)
			if seen.has(key) or seen.has(reverse):continue
			seen[key]=true
			segments.append(key)
	return segments

func _palace_road_tree_clear(point:Vector3,segments:Array[Vector4])->bool:
	var p:=Vector2(point.x,point.z)
	# Actual previous road envelope is .979 m; a broad 3 m setback
	# protects the additional low branches, trunk and corner lean of all
	# four windbreak tree species even at their largest authored scale.
	for line in segments:
		var a:=Vector2(line.x,line.y)
		var b:=Vector2(line.z,line.w)
		if p.x<minf(a.x,b.x)-3.0 or p.x>maxf(a.x,b.x)+3.0 or p.y<minf(a.y,b.y)-3.0 or p.y>maxf(a.y,b.y)+3.0:continue
		if p.distance_squared_to(Geometry2D.get_closest_point_to_segment(p,a,b))<9.0:return false
	return true

func _frontage_plant_mesh(with_flowers:bool=true) -> ArrayMesh:
	# Procedural foliage is a tiny shared real mesh, not a photo or sprite.
	# Blades form curved silhouettes; five small petals are separate surfaces
	# on each bloom. One batched material and no additional texture memory.
	if with_flowers and frontage_plants_mesh!=null:
		return frontage_plants_mesh
	if not with_flowers and private_leaf_mesh!=null:
		return private_leaf_mesh
	var tool:=SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	var material:=StandardMaterial3D.new()
	material.resource_name="LOTV_WildMeadowLeavesAndBlossoms" if with_flowers else "LOTV_PrivateMeadowLeaves"
	material.vertex_color_use_as_albedo=true
	material.cull_mode=BaseMaterial3D.CULL_DISABLED
	material.roughness=.94
	tool.set_material(material)
	for k in 12:
		var a:=float(k)*2.39996
		var direction:=Vector3(cos(a),0,sin(a))
		var side:=Vector3(-direction.z,0,direction.x)
		var h:=.16+.032*float(k%4)
		var middle:=direction*.046+Vector3.UP*h*.58
		var tip:=direction*(.08+.015*float(k%3))+Vector3.UP*h
		for v in [Vector3.ZERO,middle-side*.020,middle+side*.020,middle-side*.020,tip,middle+side*.020]:
			tool.set_color(Color(.21,.32,.075).lerp(Color(.43,.56,.16),clampf(v.y/.25,0.0,1.0)))
			tool.add_vertex(v)
	if with_flowers:
		for k in 3:
			var pivot:=Vector3(-.055+.055*k,.17+.045*k,.04-.04*k)
			var center:=Vector3(pivot.x,pivot.y+.006,pivot.z)
			for petal in 5:
				var a:=TAU*float(petal)/5.0
				var d:=Vector3(cos(a),0,sin(a))
				var side:=Vector3(-d.z,0,d.x)
				var outer:=pivot+d*.028+Vector3.UP*.005
				for v in [center,outer-side*.012,outer+d*.009,center,outer+d*.009,outer+side*.012]:
					tool.set_color([Color(.96,.76,.21),Color(.94,.89,.77),Color(.86,.14,.31)][k])
					tool.add_vertex(v)
			for v in [Vector3(pivot.x-.004,0,pivot.z),Vector3(pivot.x+.004,0,pivot.z),center]:
				tool.set_color(Color(.25,.38,.10))
				tool.add_vertex(v)
	tool.generate_normals()
	if not legacy_unindexed_repeated_mesh_review:tool.index()
	var result:=tool.commit()
	if with_flowers:frontage_plants_mesh=result
	else:private_leaf_mesh=result
	return result

func _wall_climber_mesh()->ArrayMesh:
	# Bougainvillea growing from a visible stem at the base of the walls.
	# Leaves and magenta bracts have distinct geometry and subtle shading.
	if climbing_blossom_mesh!=null:return climbing_blossom_mesh
	var st:=SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var mat:=StandardMaterial3D.new()
	mat.resource_name="ValleyBougainvillea"
	mat.vertex_color_use_as_albedo=true
	mat.cull_mode=BaseMaterial3D.CULL_DISABLED
	mat.roughness=.88
	st.set_material(mat)
	var rng:=RandomNumberGenerator.new()
	rng.seed=244913
	for i in 9:
		var a:=Vector3.ZERO
		for j in 6:
			var t:=float(j+1)/6.0
			var b:=Vector3(sin(t*2.3+i)*t*.55,t*(1.06+.32*sin(i*1.3)),.045+.07*sin(t*2.8+i))
			_orchard_stem(st,a,b,.015,.006,Color(.31,.22,.12),4)
			for k in 6:
				var p:=a.lerp(b,rng.randf())+Vector3(rng.randf_range(-.065,.065),0,.04)
				var dx:=rng.randf_range(-.13,.13)
				var tip:=p+Vector3(dx,rng.randf_range(.035,.14),rng.randf_range(.03,.12))
				_orchard_leaf(st,p,tip,.042,Color(.21,.37,.09).lerp(Color(.37,.47,.14),rng.randf()))
				if (i+j+k)%3==0:
					for bloom in 3:
						var ang:=TAU*bloom/3.0
						var end:=tip+Vector3(cos(ang)*.075,sin(ang)*.075,.026)
						_orchard_leaf(st,tip,end,.031,Color(.71,.035,.18).lerp(Color(.96,.23,.40),rng.randf()))
			a=b
	st.generate_normals()
	if not legacy_unindexed_repeated_mesh_review:st.index()
	climbing_blossom_mesh=st.commit()
	return climbing_blossom_mesh

func _decorate_castle_frontage(parent:Node3D,index:int,tier:int)->void:
	# Thin strips at both sides of the actual +Z gate. No foliage in its
	# entrance, no changes to plot envelopes/authority and no growth outside
	# occupied plots. Distance culling keeps these details off the overview.
	var rng:=RandomNumberGenerator.new()
	rng.seed=78651+index*1129
	var placements:Array[Transform3D]=[]
	for side in [-1.0,1.0]:
		for row in 2:
			for k in 13:
				var x:float=side*(1.82+float(k)*.197+rng.randf_range(-.035,.035))*(1.02+.018*float(tier))
				var z:float=4.92+float(row)*.16+rng.randf_range(-.025,.025)
				var scale_value:=rng.randf_range(.72,1.24)
				placements.append(Transform3D(Basis(Vector3.UP,rng.randf_range(0,TAU)).scaled(Vector3.ONE*scale_value),Vector3(x,.085,z)))
	var mm:=MultiMesh.new()
	mm.transform_format=MultiMesh.TRANSFORM_3D
	mm.mesh=_frontage_plant_mesh()
	mm.instance_count=placements.size()
	for i in placements.size():
		mm.set_instance_transform(i,placements[i])
	var flowers:=MultiMeshInstance3D.new()
	flowers.name="SharedCastleFrontageMeadow"
	flowers.multimesh=mm
	flowers.set_meta("authored_placements",placements)
	flowers.visibility_range_end=43.0
	flowers.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(flowers)
	# The facade vines stay on the two wall panels, away from the gate.
	var vines:=MultiMesh.new()
	vines.transform_format=MultiMesh.TRANSFORM_3D
	vines.mesh=_wall_climber_mesh()
	vines.instance_count=2
	var vine_placements:Array[Transform3D]=[]
	for i in 2:
		var x:float=(-2.65 if i==0 else 2.65)*(1.02+.018*tier)
		var placement:=Transform3D(Basis.IDENTITY,Vector3(x,.04,4.34))
		vine_placements.append(placement)
		vines.set_instance_transform(i,placement)
	var creepers:=MultiMeshInstance3D.new()
	creepers.name="FloweringFacadeVines"
	creepers.multimesh=vines
	creepers.set_meta("authored_placements",vine_placements)
	creepers.visibility_range_end=38.0
	creepers.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(creepers)

# Accepted membership only. In mobile villages even a solo account
# shares immutable stock houses and parcel markers with the whole valley.
func configure_distant_architecture(member_count:int)->void:
	distant_architecture_allowed=member_count>=2
	_mobile_has_renderable_village=member_count>0
	_sync_occupied_plot_renderer()
	if not distant_architecture_allowed and is_instance_valid(distant_architecture_review):
		distant_architecture_review.invalidate()
		distant_architecture_review.free()
		distant_architecture_review=null

# Lazily created by an eligible exterior far camera, or explicitly by
# the offline same-camera rendering A/B fixture.
func _sync_occupied_plot_renderer()->void:
	if not mobile_runtime_budget or not exterior_ready:return
	if not _mobile_has_renderable_village:
		if is_instance_valid(occupied_plot_renderer):
			occupied_plot_renderer.invalidate()
			occupied_plot_renderer.free()
			occupied_plot_renderer=null
		return
	if not is_instance_valid(occupied_plot_renderer):
		occupied_plot_renderer=OCCUPIED_PLOT_RENDERER.new()
		root_geometry.add_child(occupied_plot_renderer)
		occupied_plot_renderer.configure(self)
	if occupied_plot_renderer.dirty:
		occupied_plot_renderer.sync_camera(true)

func enable_distant_architecture_review()->Node3D:
	if is_instance_valid(distant_architecture_review):return distant_architecture_review
	var review_script:=load("res://scripts/strategy/distant_plot_batches.gd") as Script
	assert(review_script!=null and is_instance_valid(root_geometry))
	distant_architecture_review=review_script.new()
	root_geometry.add_child(distant_architecture_review)
	distant_architecture_review.configure(self)
	return distant_architecture_review

func _build_plot(index: int) -> void:
	# A changed authoritative receipt must never leave an old batched castle
	# visible while the original source is freed/replaced.
	if is_instance_valid(distant_architecture_review):distant_architecture_review.invalidate()
	if is_instance_valid(occupied_plot_renderer):occupied_plot_renderer.invalidate()
	var lot: Dictionary = lots[index]
	if is_instance_valid(lot.visual):
		lot.visual.free()
	var parent := Node3D.new()
	lot.holder.add_child(parent)
	lot.visual = parent
	lot["residence"]=null
	lot.erase("cosmetic_bounds")
	lot.erase("lion_preview_active")
	lots[index] = lot
	var t := int(lot.tier)
	# Vacant land still has no castle. An assigned but undeveloped holding
	# receives only a perimeter; the receipt's level must be >0 for the keep.
	if t==0 and str(lot.get("name","")).is_empty():
		# Four unchanged stone markers, one submission per vacant plot.
		# Keeping each batch local maintains precise frustum culling and
		# occupancy transitions still free the entire visual as before.
		if vacant_plot_marker_mesh==null:
			vacant_plot_marker_mesh=BoxMesh.new()
			vacant_plot_marker_mesh.size=Vector3(.24,.12,.24)
			vacant_plot_marker_mesh.material=wall_material
		var mm:=MultiMesh.new()
		mm.transform_format=MultiMesh.TRANSFORM_3D
		mm.mesh=vacant_plot_marker_mesh
		mm.instance_count=4
		var transforms:Array[Transform3D]=[]
		for x in [-5.9,5.9]:
			for z in [-5.2,5.2]:
				var marker:=Transform3D(Basis.IDENTITY,Vector3(x,.06,z))
				mm.set_instance_transform(transforms.size(),marker)
				transforms.append(marker)
		var batch:=MultiMeshInstance3D.new()
		batch.name="VacantPlotMarkers"
		batch.multimesh=mm
		batch.set_meta("vacant_marker_transforms",transforms)
		parent.add_child(batch)
		return
	var heading := BUILDING_HEADING
	var residence := Node3D.new()
	parent.add_child(residence)
	residence.rotation.y=heading
	# Compact symmetric stepped keep and square outer enclosure, including
	# the flanking garden beds, fit the original parcel exactly. The plot
	# width remains under 12.4m and spacing stays 13.5m.
	var walls:=_module(MOUNTED_CASTLE_WALLS if t>=2 else CASTLE_WALLS,residence,Vector3.ZERO,Vector3(1.11,1.0,1.0))
	walls.set_meta("distant_architecture_kind","walls")
	# This one temporary decoration is visual, local to the authenticated
	# owner seat. All other plot architecture and tiers are unchanged.
	if index==local_lion_test_seat and bool(lot.get("owned",false)):
		var lion:=LION_DECORATION.create(residence,8.6,VILLAGE_YAW)
		if lion!=null:
			lion.position=Vector3(-.35,LION_DECORATION.MARBLE_TOP,-.25)
			var marble:=LION_DECORATION.marble_floor(residence)
			if marble==null:
				lion.free()
				lion=null
		if lion!=null:
			lot["residence"]=residence
			lot["lion_preview_active"]=true
			var box:AABB=lion.transform*lion.bounds
			lot["cosmetic_bounds"]=box.merge(walls.transform*_model_local_bounds(walls))
			lots[index]=lot
			if bool(lot.get("expanded",false)):_build_farm_strip(parent,int(lot.get("farmTier",0)))
			return
	if t>0:
		# Uniform map representation keeps the real staircase, arch, towers
		# and carved marble of the private keep. All copies share mesh/material
		# resources and Godot's automatic mesh LOD, rather than simpler lookalikes.
		var keep_scene:=CASTLE_APPEARANCE.scene_for(t,false)
		assert(keep_scene!=null)
		# Level-one resident house includes a second low courtyard gate;
		# align it with the exterior arch rather than clipping running heroes.
		var keep:=_module(keep_scene,residence,Vector3(0.0 if t==1 else -.50,.08,-.35),CASTLE_APPEARANCE.local_scale(t,false),CASTLE_APPEARANCE.local_yaw(t))
		keep.name="ReceiptCastleAppearance"
		keep.set_meta("distant_architecture_kind","keep")
		keep.set_meta("appearance_stage",CASTLE_APPEARANCE.stage_for(t))
		keep.set_meta("appearance_skin",CASTLE_APPEARANCE.FREE_SKIN)
		for model:MeshInstance3D in keep.find_children("*","MeshInstance3D",true,false):
			model.lod_bias=.85
		_decorate_castle_frontage(residence,index,5)
	lot["residence"]=residence
	lots[index]=lot
	if not home_bounds_by_tier.has(t):
		home_bounds_by_tier[t]=_model_local_bounds(residence)
	# Outside silhouette matches the inner courtyard keep and gate. Details
	# are scaled to the map's compact footprint, leaving the side strip free.
	_module(CLAY_POT,residence,Vector3(-3.8,0,3.05),Vector3.ONE*.7)
	_lush_tree(residence,Vector3(-3.9,0,2.8),.78,float(index),3)
	_lush_tree(residence,Vector3(3.9,0,2.2),.70,float(index)*.53,1)
	_garden_patch(residence,Vector3(-3.75,0,3.2),Vector2(.62,.65),index)
	if bool(lot.get("expanded",false)):
		_set_frontage_meadow(residence,false)
		_build_farm_strip(parent, int(lot.get("farmTier",0)))

# Reuse the exact authored farm geometry, independent of the plot owner.
# All seven branch positions, UVs and material properties are unchanged.
func _farm_leaf_mesh(farm_tier:int)->ArrayMesh:
	if farm_leaf_meshes.has(farm_tier):return farm_leaf_meshes[farm_tier] as ArrayMesh
	var material_tier:=1 if farm_tier==1 else 2
	if not farm_crop_materials.has(material_tier):
		var crop_mat:=StandardMaterial3D.new()
		crop_mat.albedo_color=Color(.23,.39,.12) if farm_tier==1 else Color(.30,.46,.16)
		crop_mat.cull_mode=BaseMaterial3D.CULL_DISABLED
		farm_crop_materials[material_tier]=crop_mat
	var plant:=SurfaceTool.new()
	plant.begin(Mesh.PRIMITIVE_TRIANGLES)
	plant.set_material(farm_crop_materials[material_tier])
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
	if not legacy_unindexed_repeated_mesh_review:plant.index()
	var leaf:=plant.commit()
	farm_leaf_meshes[farm_tier]=leaf
	return leaf

# Farm-only receipts have no effect on the architecture source meshes.
# Retain the original keep/walls, foliage, picking roots and any active
# overview batches. The exact original farm generator still owns visuals.
func _refresh_plot_farm(index:int)->void:
	if is_instance_valid(occupied_plot_renderer):occupied_plot_renderer.invalidate()
	var lot:Dictionary=lots[index]
	if not is_instance_valid(lot.visual) or not is_instance_valid(lot.residence):return
	var old:=lot.visual.get_node_or_null("ReceiptFarmStrip") as Node3D
	if is_instance_valid(old):old.free()
	var expanded:=bool(lot.get("expanded",false))
	_set_frontage_meadow(lot.residence,not expanded)
	if expanded:
		_build_farm_strip(lot.visual,int(lot.get("farmTier",0)))
		_filter_materials(lot.visual.get_node("ReceiptFarmStrip"))

func _set_frontage_meadow(residence:Node3D,visible_now:bool)->void:
	var meadow:=residence.get_node_or_null("SharedCastleFrontageMeadow") as GeometryInstance3D
	if is_instance_valid(meadow):meadow.visible=visible_now

func _build_farm_strip(parent: Node3D, farm_tier: int) -> void:
	# Fill the existing paired stone planters with the exact same crop mesh
	# and instance count. No soil or border protrudes through the central
	# gate or into the shared road, and production stays server-authoritative.
	var holder:=Node3D.new()
	holder.name="ReceiptFarmStrip"
	parent.add_child(holder)
	if farm_tier<=0:return
	var mm:=MultiMesh.new()
	mm.transform_format=MultiMesh.TRANSFORM_3D
	mm.mesh=_farm_leaf_mesh(farm_tier)
	mm.instance_count=22+farm_tier*10
	var farm_placements:Array[Transform3D]=[]
	var columns:=ceili(mm.instance_count/4.0)
	for i in mm.instance_count:
		var side:float=-1.0 if i%2==0 else 1.0
		var index:int=i/2
		var col:int=index/2
		var row:int=index%2
		var p:=Vector3(side*lerpf(2.05,4.64,float(col)/maxi(1,columns-1)),.14,4.90+float(row)*.26)
		var placement:=Transform3D(Basis(Vector3.UP,float(i)*.77),p)
		farm_placements.append(placement)
		mm.set_instance_transform(i,placement)
	var veg:=MultiMeshInstance3D.new()
	veg.name="FarmStripCrops"
	veg.multimesh=mm
	veg.set_meta("authored_placements",farm_placements)
	holder.add_child(veg)

func _filter_materials(node: Node) -> void:
	# Reuse imported material resources and mipmap-filtered scanned surfaces.
	# This reduces far-view grain without duplicating geometry or textures.
	if node is MeshInstance3D and node.mesh:
		for i in node.mesh.get_surface_count():
			var m: Material = node.get_active_material(i)
			if m is StandardMaterial3D:
				if m.texture_filter!=BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC:
					m.texture_filter=BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
				if "lotv_ref" in m.resource_name.to_lower() and m.normal_scale>.20:
					m.normal_scale=.20
	for child in node.get_children():
		_filter_materials(child)

func _setup_life() -> void:
	var wardrobe:=RESIDENT_BATCHES.new()
	if mobile_render_cache!=null:wardrobe.offline_prepared=mobile_render_cache.wardrobe_meshes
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
		person.enable_ambient_culling()
		if mobile_runtime_budget:wardrobe.install(person)
		residents.append({"node":person,"route":routes[i],"target":1 if routes[i].size()>1 else 0})
	# Shared detailed volumetric doves with articulated feathers and glide.
	for i in 7:
		var b := preload("res://scripts/strategy/village_bird.gd").new()
		root_geometry.add_child(b)
		b.configure(i)
		birds.append(b)

func _cache_camera_terrain(terrain:Node3D)->void:
	# Build just a small conservative 8m-cell envelope around the camera's
	# possible positions, not a second terrain mesh or physics object.
	camera_terrain_heights.clear()
	for item in terrain.find_children("*","MeshInstance3D",true,false):
		var mesh_node:MeshInstance3D=item
		var transform:=mesh_node.global_transform
		for i in mesh_node.mesh.get_surface_count():
			var arrays:Array=mesh_node.mesh.surface_get_arrays(i)
			var vertices:PackedVector3Array=arrays[Mesh.ARRAY_VERTEX]
			for local in vertices:
				var p:Vector3=transform*local
				if absf(p.x)>345.0 or absf(p.z)>345.0:continue
				var cell:=Vector2i(floori(p.x/CAMERA_TERRAIN_CELL),floori(p.z/CAMERA_TERRAIN_CELL))
				camera_terrain_heights[cell]=maxf(float(camera_terrain_heights.get(cell,-.035)),p.y)

func _camera_ground_envelope(at:Vector3)->float:
	var cell:=Vector2i(floori(at.x/CAMERA_TERRAIN_CELL),floori(at.z/CAMERA_TERRAIN_CELL))
	var highest:float=-.035
	# Original DEM grid is ~6.2m apart here, so the 3x3 cell neighborhood
	# contains the triangle vertices around each candidate camera position.
	for dy in [-1,0,1]:
		for dx in [-1,0,1]:
			highest=maxf(highest,float(camera_terrain_heights.get(cell+Vector2i(dx,dy),-.035)))
	return highest

func _camera_above_terrain(at:Vector3,zoom:float)->bool:
	var dir:=Vector3(sin(VILLAGE_YAW)*cos(VILLAGE_PITCH),sin(VILLAGE_PITCH),cos(VILLAGE_YAW)*cos(VILLAGE_PITCH))
	var p:=at+Vector3(0,.65,0)+dir*clampf(zoom,ZOOM_MIN,ZOOM_MAX)
	return p.y>=_camera_ground_envelope(p)+1.5

func _terrain_safe_focus(at:Vector3,zoom:float)->Vector3:
	if _camera_above_terrain(at,zoom):return at
	# If a drag points the fixed-angle camera into a steep measured hillside,
	# stop at the nearest safe place on that drag toward the open village.
	# Zoom and viewing angle are unchanged; usual flat-space panning is free.
	var low:float=0.0
	for i in range(1,17):
		var high:=float(i)/16.0
		if _camera_above_terrain(at.lerp(Vector3.ZERO,high),zoom):
			for _j in 9:
				var mid:float=(low+high)*.5
				if _camera_above_terrain(at.lerp(Vector3.ZERO,mid),zoom):high=mid
				else:low=mid
			return at.lerp(Vector3.ZERO,high)
		low=high
	return Vector3.ZERO

func _sync_camera(blend: float) -> void:
	# Also clamp old callers, landmarks and direct restoration of camera state.
	desired_distance=clampf(desired_distance,ZOOM_MIN,ZOOM_MAX)
	desired_focus=_terrain_safe_focus(desired_focus,desired_distance)
	distance = exp(lerpf(log(clampf(distance,ZOOM_MIN,ZOOM_MAX)),log(desired_distance),blend))
	focus = _terrain_safe_focus(focus.lerp(desired_focus,blend),distance)
	# State cannot be rotated by input, landmark shortcuts or old callers.
	yaw=VILLAGE_YAW
	pitch=VILLAGE_PITCH
	camera_yaw=VILLAGE_YAW
	camera_pitch=VILLAGE_PITCH
	camera.transform=_camera_pose(focus,distance,VILLAGE_YAW,VILLAGE_PITCH)

func _camera_pose(at: Vector3, zoom: float, _heading: float, _elevation: float) -> Transform3D:
	var dir:=Vector3(sin(VILLAGE_YAW)*cos(VILLAGE_PITCH),sin(VILLAGE_PITCH),cos(VILLAGE_YAW)*cos(VILLAGE_PITCH))
	var target:=_terrain_safe_focus(at,zoom)+Vector3(0,0.65,0)
	var camera_position:=target+dir*clampf(zoom,ZOOM_MIN,ZOOM_MAX)
	# Move strictly along this viewing ray when the camera would end inside
	# a palace storey. Never change the basis even to avoid a solid volume.
	for landmark in landmarks:
		if landmark.kind!="palace":
			continue
		var palace:Node3D=landmark.node
		if not is_instance_valid(palace) or not palace.is_visible_in_tree():
			continue
		var boxes:Array=landmark.get("collision_bounds",[])
		var safe_zoom:=clampf(zoom,ZOOM_MIN,ZOOM_MAX)
		for attempt in 100:
			if not _inside_palace_mass(palace.to_local(camera_position),boxes):break
			safe_zoom+=.5
			camera_position=target+dir*safe_zoom
	return Transform3D(Basis.looking_at(-dir,Vector3.UP),camera_position)

func _inside_palace_mass(point:Vector3,boxes:Array)->bool:
	for box:AABB in boxes:
		if box.grow(.22).has_point(point):return true
	return false

func _desired_pose() -> Transform3D:
	return _camera_pose(desired_focus,desired_distance,VILLAGE_YAW,VILLAGE_PITCH)

func _ground_at(screen: Vector2,pose: Transform3D) -> Vector3:
	# The real camera uses KEEP_WIDTH. Match its perspective so the terrain
	# point underneath the fingers stays there during a pinch or map drag.
	var rect:=get_viewport().get_visible_rect()
	var width:=maxf(rect.size.x,1.0)
	var xy:=(screen-rect.get_center())*(2.0*tan(deg_to_rad(camera.fov)*0.5)/width)
	var direction:Vector3=(pose.basis*Vector3(xy.x,-xy.y,-1)).normalized()
	if direction.y>-.26:
		return Vector3.INF
	var t:=(.65-pose.origin.y)/direction.y
	if t<=0 or t>desired_distance*6.0+30.0:
		return Vector3.INF
	return pose.origin+direction*t

func _clamp_focus() -> void:
	desired_focus.x=clampf(desired_focus.x,-130,130)
	desired_focus.y=0.0
	desired_focus.z=clampf(desired_focus.z,-128,128)
	desired_focus=_terrain_safe_focus(desired_focus,desired_distance)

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
	if DisplayServer.get_name()!="headless":_tick_mobile_budget(delta)
	clock += delta
	if camera and camera.current:
		_update_gesture()
		_update_pan_glide(delta)
		# Tighter tracking during contact, softer settle once released.
		# Don't repeatedly solve terrain clearance and palace collision
		# with an unchanged camera, particularly behind the estate.
		var remaining:=focus.distance_to(desired_focus)+absf(distance-desired_distance)
		if remaining>.001:
			var responsiveness:=27.0 if not fingers.is_empty() or mouse_down or mouse_orbit else 14.0
			_sync_camera(1.0-exp(-responsiveness*delta))
		elif remaining>0.0:
			_sync_camera(1.0)
		# Rendering-only policy based on actual settled/transitioning zoom.
		# Original perspective, input, shadow/light and camera math untouched.
		if not mobile_runtime_budget and distant_architecture_allowed and not is_instance_valid(distant_architecture_review) and distance>=(64.0 if mobile_runtime_budget else DISTANT_ARCHITECTURE_ACTIVATE_DISTANCE):
			enable_distant_architecture_review()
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

func _camera_pan_delta(relative:Vector2,zoom:float,view_width:float=0.0)->Vector3:
	# Stable focal-plane Jacobian. The former fallback reversed vertical
	# direction as a finger crossed the horizon, and exact horizon rays
	# could send the camera hundreds of metres in a single drag. Use the
	# same continuous camera-relative mapping indoors and outdoors.
	var horizontal:=Vector3(cos(VILLAGE_YAW),0,-sin(VILLAGE_YAW))
	var toward_camera:=Vector3(sin(VILLAGE_YAW),0,cos(VILLAGE_YAW))
	var width:=view_width if view_width>0.0 else maxf(get_viewport().get_visible_rect().size.x,1.0)
	var units:=2.0*tan(deg_to_rad(camera.fov)*.5)*zoom/width
	return (-horizontal*relative.x-toward_camera*relative.y/sin(VILLAGE_PITCH))*units

func _pan(relative: Vector2, _screen: Vector2=Vector2.INF) -> void:
	desired_focus+=_camera_pan_delta(relative,desired_distance)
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
	yaw=VILLAGE_YAW
	pitch=VILLAGE_PITCH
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

func _reset_gesture() -> void:
	gesture_active=false
	pinch=0
	if fingers.size()==2:
		var points:=fingers.values()
		var a:Vector2=points[0]
		var b:Vector2=points[1]
		var axis:=b-a
		pinch=axis.length()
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
	var ratio:=pinch/span
	var shift:=center-gesture_center
	# The two-finger midpoint translates the map; only separation controls
	# scale. A twist alone never changes the camera or building orientation.
	var anchor:=_ground_at(gesture_center,_desired_pose())
	_zoom(clampf(ratio,.48,2.10))
	if not _anchor_shift(anchor,center):
		_pan(shift)
	pinch=span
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
		if not is_instance_valid(residence) or (not lot.has("cosmetic_bounds") and not home_bounds_by_tier.has(tier)):
			continue
		var box:AABB=lot.get("cosmetic_bounds",home_bounds_by_tier.get(tier,AABB()))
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
	elif selected_landmark.kind=="resident":
		desired_distance=13.0
	else:
		desired_distance=ZOOM_MIN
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
				previous_drag_point=event.position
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
			if fingers.size()==1:
				pan_sample_usec=Time.get_ticks_usec()
				previous_drag_point=fingers.values()[0]
			_reset_gesture()
	elif event is InputEventScreenDrag:
		if not fingers.has(event.index):
			return
		fingers[event.index]=event.position
		var movement:Vector2=event.position-previous_drag_point
		if not drag_moved and event.position.distance_to(drag_start)>10:
			drag_moved=true
			movement=event.position-drag_start
		if fingers.size()==1 and drag_moved:
			_drag_pan(movement,event.position)
		previous_drag_point=event.position
	elif event is InputEventMouseButton and fingers.is_empty() and event.device!=InputEvent.DEVICE_ID_EMULATION:
		if event.button_index==MOUSE_BUTTON_WHEEL_UP:
			_stop_camera_motion()
			_zoom(.85,event.position)
		elif event.button_index==MOUSE_BUTTON_WHEEL_DOWN:
			_stop_camera_motion()
			_zoom(1.18,event.position)
		elif event.button_index==MOUSE_BUTTON_RIGHT:
			# No rotation, including desktop testing.
			_stop_camera_motion()
			mouse_orbit=false
		elif event.button_index==MOUSE_BUTTON_LEFT:
			if event.pressed:
				_begin_pan()
				mouse_down=true
				drag_start=event.position
				previous_drag_point=event.position
				drag_moved=false
			else:
				if mouse_down and not drag_moved:
					_stop_camera_motion()
					_pick(event.position)
				elif mouse_down:
					_end_pan(drag_moved)
				mouse_down=false
	elif event is InputEventMouseMotion and event.device!=InputEvent.DEVICE_ID_EMULATION and fingers.is_empty():
		if mouse_down:
			var movement:Vector2=event.position-previous_drag_point
			if not drag_moved and event.position.distance_to(drag_start)>10:
				drag_moved=true
				movement=event.position-drag_start
			if drag_moved:
				_drag_pan(movement,event.position)
			previous_drag_point=event.position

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
	desired_distance=ZOOM_MAX
	desired_focus=Vector3.ZERO

func _focus_market() -> void:
	_stop_camera_motion()
	desired_distance=ZOOM_MIN
	desired_focus=Vector3(0,0,38)

func _focus_palace() -> void:
	_stop_camera_motion()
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
	lots[selected].tier=mini(int(lots[selected].tier)+1,10)
	_build_plot(selected)
	_update_info()

func _update_info() -> void:
	gesture_hint.text=_t("اسحب للتحريك • قرّب وبعّد بإصبعين","Drag to pan • Pinch to zoom")
	for entry in translated_buttons:
		entry.button.text = _t(entry.ar,entry.en)
	title_label.text=_t("رايات الممالك: حرب القلاع | 200 موقع\n100 لاعب • 20 ساكنًا • 80 احتياط","Kingdom Banners: Castle War | 200 sites\n100 player plots • 20 residents • 80 reserve")
	upgrade_button.visible=selected>=0
	landmark_focus_button.visible=not selected_landmark.is_empty() and str(selected_landmark.get("kind",""))!="person"
	if not selected_landmark.is_empty():
		match str(selected_landmark.kind):
			"palace":info.text=_t("قصر القرية الملكي\nمقر الحكم والتنافس على سيادة الوادي مستقبلاً","Royal village palace\nFuture seat of government and competition")
			"market":info.text=_t("سوق القرية | المتجر %d" % (selected_landmark.index+1),"Village market | Stall %d" % (selected_landmark.index+1))
			"resident":info.text=_t("منزل أحد سكان القرية | %d" % (selected_landmark.index+1),"Village resident's home | %d" % (selected_landmark.index+1))
			"relocation":info.text=_t("أرض احتياطية %d | فارغة للمستقبل\nالنقل غير متاح حاليًا؛ لا بناء أو حجز","Reserve site %d | Vacant for the future\nRelocation not available yet; no building or allocation")%(selected_landmark.index+1)
			"person":info.text=_t("أحد سكان القرية","Village resident")
			_:info.text=_t("معلم القرية","Village landmark")
	elif selected>=0:
		info.text=_t("الأرض %d | مستوى المبنى %d\nمعاينة شكلية، دون شراء أو حفظ"%[selected+1,lots[selected].tier],"Plot %d | Building level %d\nVisual review only; no purchase or save"%[selected+1,lots[selected].tier])

