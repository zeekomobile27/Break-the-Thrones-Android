extends Node3D
## Visual-only fracture/collapse for a disposable simulated player castle.
## Source architecture and materials are not edited. A temporary overlay shows
## cracks while striking; the original is hidden only once the ruin is ready.
## The replacement reuses actual lower masonry/yard triangles and PBR materials.
## No account, parcel, network, reward or receipt state is read or written.
const CRACK_SHADER=preload("res://scripts/strategy/practice_wall_cracks.gdshader")
const FIRE_PATH="res://scripts/strategy/house_practice_fire.gd"
static var _crack_texture:ImageTexture
var source:MeshInstance3D
var source_visible:=true
var source_overlay:Material
var crack_material:ShaderMaterial
var ruin:MeshInstance3D
var prepared_ruin:ArrayMesh
var stock_vertices:=0
var standing_vertices:=0
var rubble:MultiMeshInstance3D
var broken_core:MeshInstance3D
var rubble_settled:Array[Transform3D]=[]
var rubble_initial:Array[Transform3D]=[]
var fire_fx:Node3D
var dust:CPUParticles3D
var state:="prepared"
var collapse_age:=0.0
var _warm_layers:Dictionary={}
var stock_triangles:=0
var standing_triangles:=0

func prepare(target:Node3D,is_palace:bool=false)->bool:
	# The royal palace and live/system structures can never be destroyed.
	if is_palace or not is_instance_valid(target) or not target.get_meta("local_simulated_player_castle",false):return false
	name="LocalPracticeBuildingDamage"
	var wanted:="ReferenceHome1"
	if target is MeshInstance3D and str(target.name)==wanted:source=target
	else:
		for child in target.find_children("*","MeshInstance3D",true,false):
			if str(child.name)==wanted:
				source=child
				break
	if not is_instance_valid(source) or source.mesh==null:return false
	# The exact authored system structures are never combined in a sector
	# containing another structure. Guard against any future batching change
	# rather than hiding an unrelated building.
	if source.has_meta("sector_instance_source") or not source.visible:
		push_warning("Local damage target must own its independent architecture mesh")
		source=null
		return false
	source_visible=source.visible
	source_overlay=source.material_overlay
	if _crack_texture==null:_crack_texture=_make_crack_texture()
	crack_material=ShaderMaterial.new()
	crack_material.shader=CRACK_SHADER
	crack_material.set_shader_parameter("fracture_map",_crack_texture)
	crack_material.set_shader_parameter("scale_m",2.2)
	crack_material.set_shader_parameter("crack_progress",0.0)
	global_transform=source.global_transform
	# Prepare during action setup, not at impact; no CPU mesh reconstruction
	# on the impact frame.
	prepared_ruin=_build_ruin()
	if prepared_ruin.get_surface_count()==0 or standing_triangles<=0 or standing_triangles>=stock_triangles:return false
	# Allocate and prepare the full destruction presentation before launch. The impact frame only reveals existing objects and starts FX.
	ruin=MeshInstance3D.new()
	ruin.name="OriginalMasonryRuin"
	ruin.mesh=prepared_ruin
	ruin.cast_shadow=source.cast_shadow
	ruin.layers=source.layers
	ruin.gi_mode=source.gi_mode
	ruin.lod_bias=source.lod_bias
	ruin.material_overlay=crack_material
	add_child(ruin)
	ruin.hide()
	_make_broken_core()
	broken_core.hide()
	_make_rubble()
	rubble.hide()
	_make_dust()
	dust.emitting=false
	var fire_factory:=load(FIRE_PATH) as Script
	if fire_factory!=null:
		fire_fx=fire_factory.new()
		add_child(fire_fx)
		fire_fx.begin(AABB(Vector3(-2.28,0,-.38),Vector3(4.56,1.7,4.12)),false,false)
	set_process(false)
	return true

# The hidden nodes prepared earlier have never submitted their materials to
# the GPU. Warm their actual render variants in an isolated offscreen view,
# not on the last arrow impact. No changes to the real resident house.
func begin_render_warmup(layer_mask:int)->void:
	if state!="prepared":return
	for instance in [source,ruin,broken_core,rubble,dust]:
		_warm_layers[instance]=instance.layers
		instance.layers=layer_mask
	if is_instance_valid(fire_fx):
		for emitter in [fire_fx.flames,fire_fx.smoke,fire_fx.embers]:
			_warm_layers[emitter]=emitter.layers
			emitter.layers=layer_mask
	source.material_overlay=crack_material
	ruin.show()
	broken_core.show()
	rubble.show()
	dust.emitting=true
	if is_instance_valid(fire_fx):fire_fx.ignite()

func end_render_warmup()->void:
	if state!="prepared":return
	for instance in _warm_layers:
		if is_instance_valid(instance):instance.layers=_warm_layers[instance]
	_warm_layers.clear()
	source.material_overlay=source_overlay
	ruin.hide()
	broken_core.hide()
	rubble.hide()
	dust.restart()
	dust.emitting=false
	if is_instance_valid(fire_fx):fire_fx.stop_preview()

func start_strike()->void:
	if not is_instance_valid(source) or state!="prepared":return
	source.material_overlay=crack_material
	state="cracking"

func set_strike_progress(value:float)->void:
	if state=="cracking" and is_instance_valid(crack_material):
		crack_material.set_shader_parameter("crack_progress",clampf(value,0.0,1.0))

# Physical damage is local to the central building, not the perimeter,
# gardens, plaza or gate. Uneven load-bearing wall remains preserve the
# recognizable footprint rather than replacing it with generic blocks.
func _cut_height(p:Vector3)->float:
	if absf(p.x)>2.73 or p.z< -.81 or p.z>4.06:return 8.0
	# Surviving back wall/corners; collapsed roof and front facing the yard.
	# A little of the original higher side wall is retained on each edge.
	var back:=smoothstep(.1,3.75,p.z)
	return .62+back*.90+absf(p.x)*.26+sin(p.x*3.7+p.z*2.2)*.22+sin(p.z*4.1-p.x*8.1)*.09

func _build_ruin()->ArrayMesh:
	var mesh:=ArrayMesh.new()
	stock_triangles=0
	standing_triangles=0
	stock_vertices=0
	standing_vertices=0
	for surface in source.mesh.get_surface_count():
		if source.mesh.surface_get_primitive_type(surface)!=Mesh.PRIMITIVE_TRIANGLES:continue
		var arr:Array=source.mesh.surface_get_arrays(surface)
		var vertices:PackedVector3Array=arr[Mesh.ARRAY_VERTEX]
		var indices:PackedInt32Array=arr[Mesh.ARRAY_INDEX]
		stock_vertices+=vertices.size()
		if indices.is_empty():
			indices.resize(vertices.size())
			for i in vertices.size():indices[i]=i
		stock_triangles+=indices.size()/3
		# Test every vertex just once. Whole original triangles are kept,
		# including their UVs, normals, tangents and photographic materials.
		var retained:=PackedByteArray()
		retained.resize(vertices.size())
		for i in vertices.size():
			var v:=vertices[i]
			retained[i]=1 if v.y<=_cut_height(v) else 0
		var kept:=PackedInt32Array()
		kept.resize(indices.size())
		var used:=0
		for t in range(0,indices.size()-2,3):
			var a:=indices[t]
			var b:=indices[t+1]
			var c:=indices[t+2]
			if retained[a] and retained[b] and retained[c]:
				kept[used]=a
				kept[used+1]=b
				kept[used+2]=c
				used+=3
		if used==0:continue
		kept.resize(used)
		standing_triangles+=used/3
		var compact:=_compact_surface(arr,kept)
		standing_vertices+=compact[Mesh.ARRAY_VERTEX].size()
		mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,compact)
		mesh.surface_set_material(mesh.get_surface_count()-1,source.get_active_material(surface))
	return mesh

# Copy only referenced original vertices so the local ruin does not retain
# video memory for removed upper floors. Original normal/tangent/UV/colour
# values remain exact; imported source meshes contain no bones/custom data.
func _compact_surface(arr:Array,kept:PackedInt32Array)->Array:
	var vertices:PackedVector3Array=arr[Mesh.ARRAY_VERTEX]
	var remap:=PackedInt32Array()
	remap.resize(vertices.size())
	remap.fill(-1)
	var referenced:=PackedInt32Array()
	var remapped:=PackedInt32Array()
	remapped.resize(kept.size())
	for i in kept.size():
		var old:=kept[i]
		if remap[old]==-1:
			remap[old]=referenced.size()
			referenced.append(old)
		remapped[i]=remap[old]
	var packed:Array=[]
	packed.resize(Mesh.ARRAY_MAX)
	for channel in [Mesh.ARRAY_VERTEX,Mesh.ARRAY_NORMAL]:
		if arr[channel]==null:continue
		var in_v:PackedVector3Array=arr[channel]
		var out_v:=PackedVector3Array()
		out_v.resize(referenced.size())
		for i in referenced.size():out_v[i]=in_v[referenced[i]]
		packed[channel]=out_v
	for channel in [Mesh.ARRAY_TEX_UV,Mesh.ARRAY_TEX_UV2]:
		if arr[channel]==null:continue
		var in_uv:PackedVector2Array=arr[channel]
		var out_uv:=PackedVector2Array()
		out_uv.resize(referenced.size())
		for i in referenced.size():out_uv[i]=in_uv[referenced[i]]
		packed[channel]=out_uv
	if arr[Mesh.ARRAY_COLOR]!=null:
		var in_color:PackedColorArray=arr[Mesh.ARRAY_COLOR]
		var out_color:=PackedColorArray()
		out_color.resize(referenced.size())
		for i in referenced.size():out_color[i]=in_color[referenced[i]]
		packed[Mesh.ARRAY_COLOR]=out_color
	if arr[Mesh.ARRAY_TANGENT]!=null:
		var in_tan:PackedFloat32Array=arr[Mesh.ARRAY_TANGENT]
		var out_tan:=PackedFloat32Array()
		out_tan.resize(referenced.size()*4)
		for i in referenced.size():
			var old:=referenced[i]*4
			var dest:=i*4
			for j in 4:out_tan[dest+j]=in_tan[old+j]
		packed[Mesh.ARRAY_TANGENT]=out_tan
	packed[Mesh.ARRAY_INDEX]=remapped
	return packed

func _masonry_material()->StandardMaterial3D:
	for i in source.mesh.get_surface_count():
		var mat:=source.get_active_material(i)
		if mat is StandardMaterial3D and "refstone" in mat.resource_name.to_lower():
			var local:=mat.duplicate() as StandardMaterial3D
			local.albedo_color=local.albedo_color*Color(.76,.69,.60,1.0)
			local.vertex_color_use_as_albedo=true
			local.roughness=1.0
			return local
	var fallback:=StandardMaterial3D.new()
	fallback.albedo_color=Color(.60,.47,.33)
	fallback.vertex_color_use_as_albedo=true
	return fallback

func _stone_mesh()->ArrayMesh:
	# Beveled angular limestone fragment, not a billboard or generic cube.
	# Same photographed stone material as the actual target.
	var st:=SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var outer:=PackedVector3Array([Vector3(-.49,0,-.29),Vector3(-.33,0,-.48),Vector3(.27,0,-.48),Vector3(.46,0,-.24),Vector3(.50,0,.28),Vector3(.22,0,.49),Vector3(-.32,0,.40),Vector3(-.49,0,.13)])
	var lower:=PackedVector3Array()
	var upper:=PackedVector3Array()
	for i in outer.size():
		var v:=outer[i]
		lower.append(v+Vector3(0,-.38+.04*sin(i*2.3),0))
		upper.append(v*.78+Vector3(.05,.44+.12*sin(i*2.8),-.02))
	var c_top:=Vector3(.06,.47,-.03)
	var c_bottom:=Vector3(0,-.38,0)
	for i in outer.size():
		var j:=(i+1)%outer.size()
		_add_tri(st,lower[i],upper[j],upper[i])
		_add_tri(st,lower[i],lower[j],upper[j])
		_add_tri(st,c_top,upper[i],upper[j])
		_add_tri(st,c_bottom,lower[j],lower[i])
	st.generate_normals()
	st.generate_tangents()
	var out:=st.commit()
	out.surface_set_material(0,_masonry_material())
	return out

func _add_tri(st:SurfaceTool,a:Vector3,b:Vector3,c:Vector3)->void:
	var n:=(b-a).cross(c-a).normalized()
	for p in [a,b,c]:
		st.set_color(Color.WHITE)
		st.set_uv(Vector2(p.x,p.z) if absf(n.y)>.45 else Vector2(p.x+p.z,p.y))
		st.add_vertex(p)

# Solid fractured mortar cores behind the surviving real brick faces.
# They occupy the original wall centres with a broken upper edge and genuine
# side/top faces, so there are no paper-thin unsupported fragments.
func _wall_core(st:SurfaceTool,a:Vector2,b:Vector2,thickness:float,base_steps:int)->void:
	var direction:=(b-a).normalized()
	var sideways:=Vector2(-direction.y,direction.x)*thickness*.5
	for i in base_steps:
		var u:=a.lerp(b,float(i)/base_steps)
		var v:=a.lerp(b,float(i+1)/base_steps)
		var uh:=maxf(.18,_cut_height(Vector3(u.x,0,u.y))-.17)
		var vh:=maxf(.18,_cut_height(Vector3(v.x,0,v.y))-.17)
		var lo:=Vector3(u.x+sideways.x,.04,u.y+sideways.y)
		var li:=Vector3(u.x-sideways.x,.04,u.y-sideways.y)
		var ro:=Vector3(v.x+sideways.x,.04,v.y+sideways.y)
		var ri:=Vector3(v.x-sideways.x,.04,v.y-sideways.y)
		var ulo:=Vector3(lo.x,uh,lo.z)
		var uli:=Vector3(li.x,uh,li.z)
		var uro:=Vector3(ro.x,vh,ro.z)
		var uri:=Vector3(ri.x,vh,ri.z)
		_add_tri(st,lo,ulo,uro)
		_add_tri(st,lo,uro,ro)
		_add_tri(st,li,ri,uri)
		_add_tri(st,li,uri,uli)
		_add_tri(st,ulo,uli,uri)
		_add_tri(st,ulo,uri,uro)
		if i==0:
			_add_tri(st,li,uli,ulo)
			_add_tri(st,li,ulo,lo)
		if i==base_steps-1:
			_add_tri(st,ro,uro,uri)
			_add_tri(st,ro,uri,ri)

func _make_broken_core()->void:
	var st:=SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	_wall_core(st,Vector2(-2.45,-.46),Vector2(-1.55,-.46),.24,6)
	_wall_core(st,Vector2(-.41,-.46),Vector2(2.45,-.46),.24,16)
	_wall_core(st,Vector2(2.45,-.46),Vector2(2.45,3.85),.24,24)
	_wall_core(st,Vector2(2.45,3.85),Vector2(-2.45,3.85),.24,27)
	_wall_core(st,Vector2(-2.45,3.85),Vector2(-2.45,-.46),.24,24)
	st.generate_normals()
	st.generate_tangents()
	var solid:=st.commit()
	solid.surface_set_material(0,_masonry_material())
	broken_core=MeshInstance3D.new()
	broken_core.name="FracturedSolidWallCores"
	broken_core.mesh=solid
	broken_core.cast_shadow=source.cast_shadow
	add_child(broken_core)

func _make_rubble()->void:
	var rng:=RandomNumberGenerator.new()
	rng.seed=28431
	rubble=MultiMeshInstance3D.new()
	rubble.name="BatchedMasonryDebris"
	var mm:=MultiMesh.new()
	mm.transform_format=MultiMesh.TRANSFORM_3D
	mm.use_colors=true
	mm.mesh=_stone_mesh()
	mm.instance_count=68
	# The stones settle inside the original structure or directly along its
	# broken threshold, never across the gate or approach lane.
	for i in mm.instance_count:
		var x:=rng.randf_range(-2.27,2.27)
		var z:=rng.randf_range(-.33,3.6)
		var s:=rng.randf_range(.20,.65)
		var layers:=1.0 if i%4==0 else .0
		var y:=.22+s*.43+layers*s*.44
		var final_origin:=Vector3(x,y,z)
		var final_basis:=Basis.from_euler(Vector3(rng.randf_range(-.74,.74),rng.randf_range(-PI,PI),rng.randf_range(-.65,.65))).scaled(Vector3(s*rng.randf_range(.83,1.35),s*.65,s*rng.randf_range(.7,1.3)))
		var start_origin:=final_origin+Vector3(rng.randf_range(-.45,.45),rng.randf_range(1.4,2.35),rng.randf_range(-.38,.38))
		rubble_settled.append(Transform3D(final_basis,final_origin))
		rubble_initial.append(Transform3D(final_basis.rotated(Vector3.RIGHT,rng.randf_range(-1.5,1.5)),start_origin))
		mm.set_instance_transform(i,rubble_initial[i])
		var shade:=rng.randf_range(.70,1.08)
		mm.set_instance_color(i,Color(shade,shade*.96,shade*.91,1.0))
	rubble.multimesh=mm
	# Exact static bounds include the airborne settling stones.
	mm.custom_aabb=AABB(Vector3(-3,0,-1),Vector3(6,4,6))
	rubble.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(rubble)

func _make_dust()->void:
	dust=CPUParticles3D.new()
	dust.name="BatchedCollapseDust"
	dust.amount=24
	dust.lifetime=2.0
	dust.one_shot=true
	dust.explosiveness=.85
	dust.emitting=false
	dust.position=Vector3(0,.55,1.55)
	dust.emission_shape=CPUParticles3D.EMISSION_SHAPE_BOX
	dust.emission_box_extents=Vector3(2.1,.2,1.7)
	dust.direction=Vector3(0,1,0)
	dust.spread=75
	dust.gravity=Vector3(0,-.25,0)
	dust.initial_velocity_min=.5
	dust.initial_velocity_max=1.6
	dust.scale_amount_min=.65
	dust.scale_amount_max=1.35
	var tex:=GradientTexture2D.new()
	var grad:=Gradient.new()
	grad.colors=PackedColorArray([Color(1,1,1,.8),Color(1,1,1,.44),Color(1,1,1,0)])
	grad.offsets=PackedFloat32Array([0,.50,1])
	tex.gradient=grad
	tex.fill=GradientTexture2D.FILL_RADIAL
	tex.fill_from=Vector2(.5,.5)
	tex.fill_to=Vector2(1,.5)
	tex.width=64
	tex.height=64
	var mat:=StandardMaterial3D.new()
	mat.albedo_texture=tex
	mat.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.billboard_mode=BaseMaterial3D.BILLBOARD_PARTICLES
	mat.vertex_color_use_as_albedo=true
	var quad:=QuadMesh.new()
	quad.size=Vector2.ONE*1.6
	quad.material=mat
	dust.mesh=quad
	var ramp:=Gradient.new()
	ramp.colors=PackedColorArray([Color(.38,.27,.16,0),Color(.52,.39,.22,.54),Color(.55,.43,.28,.30),Color(.62,.51,.35,0)])
	ramp.offsets=PackedFloat32Array([0,.10,.57,1])
	dust.color_ramp=ramp
	dust.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(dust)

func destroy()->bool:
	if not is_instance_valid(source) or state!="cracking" or not is_instance_valid(ruin):return false
	prepared_ruin=null
	source.material_overlay=source_overlay
	source.hide()
	ruin.show()
	broken_core.show()
	rubble.show()
	dust.emitting=true
	state="collapsing"
	collapse_age=0.0
	if is_instance_valid(fire_fx):fire_fx.ignite()
	set_process(true)
	return true

func _process(delta:float)->void:
	if state!="collapsing":return
	collapse_age+=delta
	var done:=true
	var mm:=rubble.multimesh
	for i in mm.instance_count:
		var t:=clampf((collapse_age-float(i%7)*.035)/.90,0.0,1.0)
		done=done and t>=1.0
		# Accelerate down as a real fall, with minor settling bounce.
		var fall:=t*t
		var xf:=rubble_initial[i].interpolate_with(rubble_settled[i],fall)
		if t>.78 and t<1.0:xf.origin.y+=sin((t-.78)/.22*PI)*.07
		mm.set_instance_transform(i,xf)
	if done:
		state="ruined"
		set_process(false)

func restore()->void:
	set_process(false)
	if is_instance_valid(source):
		source.material_overlay=source_overlay
		source.visible=source_visible
	source=null

func _exit_tree()->void:
	restore()

static func _paint_segment(image:Image,a:Vector2,b:Vector2,width:float,activation:float)->void:
	var minx:=maxi(0,floori(minf(a.x,b.x)-width*3))
	var miny:=maxi(0,floori(minf(a.y,b.y)-width*3))
	var maxx:=mini(image.get_width()-1,ceili(maxf(a.x,b.x)+width*3))
	var maxy:=mini(image.get_height()-1,ceili(maxf(a.y,b.y)+width*3))
	for y in range(miny,maxy+1):
		for x in range(minx,maxx+1):
			var p:=Vector2(x,y)
			var d:=p.distance_to(Geometry2D.get_closest_point_to_segment(p,a,b))
			var core:=1.0-smoothstep(width*.40,width*1.05,d)
			var edge:=1.0-smoothstep(width*.66,width*2.4,d)
			var prev:=image.get_pixel(x,y)
			if edge<=.001:continue
			image.set_pixel(x,y,Color(maxf(prev.r,core),maxf(prev.g,edge),activation if edge>prev.g else prev.b,1))

static func _make_crack_texture()->ImageTexture:
	var img:=Image.create(256,256,false,Image.FORMAT_RGBA8)
	img.fill(Color(0,0,1,1))
	var rng:=RandomNumberGenerator.new()
	rng.seed=294031
	for col in 3:
		var origin:=Vector2(42+float(col)*83,20+float(col%2)*29)
		var prev:=origin
		for i in 10:
			var next:=prev+Vector2(rng.randf_range(-17,17),rng.randf_range(12,23))
			next.x=clampf(next.x,8,248)
			next.y=minf(next.y,247)
			var activation:=.08+float(i)*.073+float(col)*.06
			_paint_segment(img,prev,next,2.0-rng.randf_range(.0,.7),activation)
			if i%2==1:
				var branch:=next
				var direction:=1.0 if rng.randf()>.5 else -1.0
				for k in 3:
					var tip:=branch+Vector2(direction*rng.randf_range(9,21),rng.randf_range(-11,12))
					_paint_segment(img,branch,tip,1.0-float(k)*.24,activation+.10+float(k)*.06)
					branch=tip
			prev=next
	img.generate_mipmaps()
	return ImageTexture.create_from_image(img)
