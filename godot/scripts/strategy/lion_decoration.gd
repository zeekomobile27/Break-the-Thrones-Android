extends Node3D
## Real separate imported base and ornate floating palace. This scene is
## intentionally cosmetic, instantiated only in the preview or local lot.
## No fake geometry stands in for a missing authored model.
const ASSETS=preload("res://scripts/strategy/overnight_assets.gd")
const LIGHTNING=preload("res://scripts/strategy/lion_storm.gd")
# The existing licensed CC0 Poly Haven marble scan used by the approved
# estate, pinned by the original world asset generator (no new art source).
const MARBLE_DIFF="res://art/world/shared_textures/b10dabea976d68baa976a0d4e8dac58789df8d26a1b50697f320106f1b00a229.jpg"
const MARBLE_NORMAL="res://art/world/shared_textures/77c2a9b549a6a408659f8197be91945aeb0abc33e697f1dd2ce24ee8dc7c2bc0.jpg"
const MARBLE_ROUGH="res://art/world/shared_textures/a3e9f373d22aebc449af73f6a18c9817e2146f17e567a083609ba8fbb62a72f5.jpg"
var base:Node3D
var palace:Node3D
var floating:Node3D
var lightning:Node3D
var dust:CPUParticles3D
var thunder:AudioStreamPlayer3D
var next_thunder:=2.2
static var rumble_sample:AudioStreamWAV
static var dust_texture:ImageTexture
var float_center:=0.0
var bob_height:=.12
var elapsed:=0.0
var footprint:=0.0
var height:=0.0
var bounds:=AABB()

static func create(host:Node3D,span:float,facing:=0.0)->Node3D:
	if not ASSETS.lion_available():return null
	var a:=ResourceLoader.load(ASSETS.LION_BASE) as PackedScene
	var b:=ResourceLoader.load(ASSETS.LION_PALACE) as PackedScene
	if a==null or b==null:return null
	var result=load("res://scripts/strategy/lion_decoration.gd").new()
	host.add_child(result)
	if not result._setup(a,b,span,facing):
		result.free()
		return null
	return result

func _setup(base_scene:PackedScene,palace_scene:PackedScene,span:float,facing:float)->bool:
	name="FloatingLionDecoration"
	base=base_scene.instantiate() as Node3D
	palace=palace_scene.instantiate() as Node3D
	if base==null or palace==null:
		if base!=null:base.free()
		if palace!=null:palace.free()
		return false
	base.name="FixedLionBase"
	add_child(base)
	floating=Node3D.new()
	floating.name="LevitationPivot"
	add_child(floating)
	palace.name="GoldenLionPalace"
	floating.add_child(palace)
	var ab:=ASSETS.mesh_bounds(base)
	var bb:=ASSETS.mesh_bounds(palace)
	var source_width:=maxf(maxf(ab.size.x,ab.size.z),maxf(bb.size.x,bb.size.z))
	if source_width<.001 or ab.size.y<.001 or bb.size.y<.001:return false
	# Preserve the owner's reference three-quarter silhouette by orienting
	# only the cosmetic, never the locked world camera. Fit the rotated
	# horizontal AABBs to the same parcel while retaining ONE uniform scale.
	var rotation_transform:=Transform3D(Basis(Vector3.UP,facing),Vector3.ZERO)
	var centered_base:=AABB(Vector3(-ab.size.x*.5,0,-ab.size.z*.5),ab.size)
	var centered_palace:=AABB(Vector3(-bb.size.x*.5,0,-bb.size.z*.5),bb.size)
	var ra:AABB=rotation_transform*centered_base
	var rb:AABB=rotation_transform*centered_palace
	var rotated_span:=maxf(maxf(ra.size.x,ra.size.z),maxf(rb.size.x,rb.size.z))
	if rotated_span<.001:return false
	var s:=span/rotated_span
	rotation.y=facing
	base.scale*=s
	base.position-=Vector3((ab.position.x+ab.size.x*.5)*s,ab.position.y*s,(ab.position.z+ab.size.z*.5)*s)
	palace.scale*=s
	palace.position-=Vector3((bb.position.x+bb.size.x*.5)*s,bb.position.y*s,(bb.position.z+bb.size.z*.5)*s)
	footprint=source_width*s
	float_center=ab.size.y*s+footprint*.085
	bob_height=footprint*.022
	floating.position.y=float_center
	height=float_center+bb.size.y*s+bob_height
	var x:=maxf(ab.size.x,bb.size.x)*s
	var z:=maxf(ab.size.z,bb.size.z)*s
	bounds=AABB(Vector3(-x*.51,0,-z*.51),Vector3(x*1.02,height,z*1.02))
	_add_electric(ab.size.y*s,bb.size.y*s)
	_add_dust(ab.size.y*s)
	_add_thunder()
	visibility_changed.connect(_sync_visibility)
	return true

func _anchor(parent:Node3D,at:Vector3,marker_name:String)->Node3D:
	var n:=Node3D.new()
	n.name=marker_name
	parent.add_child(n)
	n.position=at
	return n

func _add_electric(base_top:float,body_height:float)->void:
	lightning=LIGHTNING.new()
	lightning.name="LionElectricStorm"
	lightning.amplitude=footprint*.035
	lightning.max_camera_distance=footprint*12.0
	add_child(lightning)
	# Three moving branches bridge the actual air gap from the fixed disc
	# to rocky underside; one gently moving arc above, never through face.
	for i in 3:
		var theta:=TAU*i/3.0
		var point:=Vector3(cos(theta),0,sin(theta))*footprint*.13
		lightning.starts.append(_anchor(self,point+Vector3(0,base_top,0),"BaseArc%d"%i))
		lightning.ends.append(_anchor(floating,point*.70+Vector3(0,footprint*.04,0),"RockArc%d"%i))
	var crown_start:=palace.find_child("LionCrownArcStart",true,false) as Node3D
	var crown_end:=palace.find_child("LionCrownArcEnd",true,false) as Node3D
	if crown_start==null or crown_end==null:
		crown_start=_anchor(floating,Vector3(-footprint*.16,body_height+footprint*.02,footprint*.24),"CrownArcStart")
		crown_end=_anchor(floating,Vector3(footprint*.14,body_height+footprint*.13,footprint*.27),"CrownArcEnd")
	lightning.starts.append(crown_start)
	lightning.ends.append(crown_end)

static func _soft_dust_texture()->ImageTexture:
	# Original procedural transparent dust, shared by all preview/lot copies.
	# The soft fractal alpha fades to fully transparent well before the edges,
	# avoiding the visible hard square billboards of build 268.
	if dust_texture!=null:return dust_texture
	const SIDE:=64
	var img:=Image.create(SIDE,SIDE,false,Image.FORMAT_RGBA8)
	var noise:=FastNoiseLite.new()
	noise.seed=723041
	noise.frequency=.085
	noise.fractal_octaves=3
	for y in SIDE:
		for x in SIDE:
			var xy:=Vector2((float(x)+.5)/SIDE,(float(y)+.5)/SIDE)*2.0-Vector2.ONE
			var radius:=xy.length()
			var cloud:=.52+.48*noise.get_noise_2d(float(x),float(y))
			var edge:=1.0-smoothstep(.28,.88,radius)
			var opacity:=clampf(cloud*edge*.90,0.0,1.0)
			img.set_pixel(x,y,Color(1.0,1.0,1.0,opacity))
	dust_texture=ImageTexture.create_from_image(img)
	return dust_texture

func _add_dust(base_top:float)->void:
	dust=CPUParticles3D.new()
	dust.name="LowRockDust"
	# Same particle count, now softly textured wisps from a narrow annulus.
	# Restrained sizes and alpha keep the ornate gold and lightning legible.
	dust.amount=20
	dust.lifetime=1.7
	dust.one_shot=false
	dust.local_coords=true
	dust.direction=Vector3.UP
	dust.spread=47.0
	dust.gravity=Vector3(0,-footprint*.020,0)
	dust.initial_velocity_min=footprint*.014
	dust.initial_velocity_max=footprint*.040
	dust.tangential_accel_min=footprint*.026
	dust.tangential_accel_max=footprint*.068
	dust.radial_accel_min=-footprint*.015
	dust.radial_accel_max=footprint*.002
	dust.angle_min=-180.0
	dust.angle_max=180.0
	dust.angular_velocity_min=-34.0
	dust.angular_velocity_max=41.0
	dust.scale_amount_min=.64
	dust.scale_amount_max=1.15
	var growth:=Curve.new()
	growth.add_point(Vector2(0.0,.45))
	growth.add_point(Vector2(.45,.92))
	growth.add_point(Vector2(1.0,1.0))
	dust.scale_amount_curve=growth
	dust.emission_shape=CPUParticles3D.EMISSION_SHAPE_RING
	dust.emission_ring_axis=Vector3.UP
	dust.emission_ring_height=footprint*.018
	dust.emission_ring_radius=footprint*.17
	dust.emission_ring_inner_radius=footprint*.08
	var gradient:=Gradient.new()
	gradient.colors=PackedColorArray([Color(.61,.51,.37,.0),Color(.69,.56,.39,.31),Color(.58,.47,.36,.21),Color(.48,.41,.34,.0)])
	gradient.offsets=PackedFloat32Array([0.0,.20,.62,1.0])
	dust.color_ramp=gradient
	var m:=StandardMaterial3D.new()
	m.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA
	m.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
	m.billboard_mode=BaseMaterial3D.BILLBOARD_PARTICLES
	m.vertex_color_use_as_albedo=true
	m.albedo_texture=_soft_dust_texture()
	var quad:=QuadMesh.new()
	quad.size=Vector2.ONE*footprint*.052
	quad.material=m
	dust.mesh=quad
	dust.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(dust)
	dust.position.y=base_top+footprint*.018

static func _original_rumble()->AudioStreamWAV:
	# Original synthesized low thunder, not music, speech, a sample from a
	# commercial work, or a remote recording. Seeded low-pass noise and an
	# asymmetric 1.8s envelope give a gentle localized atmospheric roll.
	if rumble_sample!=null:return rumble_sample
	const RATE:=16000
	var count:=int(RATE*1.8)
	var bytes:=PackedByteArray()
	bytes.resize(count*2)
	var rng:=RandomNumberGenerator.new()
	rng.seed=270104
	var deep:=0.0
	var grit:=0.0
	for i in count:
		var t:=float(i)/RATE
		var noise:=rng.randf_range(-1.0,1.0)
		deep=lerpf(deep,noise,.027)
		grit=lerpf(grit,noise,.14)
		var envelope:=minf(t/.055,1.0)*exp(-2.4*t)*maxf(0.0,1.0-t/1.8)
		var roll:=.67+.23*sin(TAU*3.1*t)+.10*sin(TAU*7.3*t)
		var amplitude:=clampf((deep*2.4+grit*.34)*envelope*roll,-.7,.7)
		bytes.encode_s16(i*2,roundi(amplitude*32767.0))
	rumble_sample=AudioStreamWAV.new()
	rumble_sample.format=AudioStreamWAV.FORMAT_16_BITS
	rumble_sample.mix_rate=RATE
	rumble_sample.stereo=false
	rumble_sample.data=bytes
	return rumble_sample

func _add_thunder()->void:
	thunder=AudioStreamPlayer3D.new()
	thunder.name="QuietLocalizedThunder"
	thunder.stream=_original_rumble()
	thunder.volume_db=-24.0
	thunder.unit_size=footprint*.9
	thunder.max_distance=footprint*4.0
	thunder.position.y=float_center*.7
	add_child(thunder)

func _sync_visibility()->void:
	if not is_visible_in_tree():
		if is_instance_valid(thunder):thunder.stop()
		if is_instance_valid(dust):dust.emitting=false

func _process(delta:float)->void:
	if not is_instance_valid(floating):return
	if not is_visible_in_tree() or get_viewport().disable_3d:
		if is_instance_valid(thunder):thunder.stop()
		if is_instance_valid(dust):dust.emitting=false
		return
	elapsed+=delta
	# One full levitation cycle every 7.8s, modest vertical displacement.
	floating.position.y=float_center+sin(elapsed*TAU/7.8)*bob_height
	var camera:=get_viewport().get_camera_3d()
	if is_instance_valid(dust):
		var dust_near:=not is_instance_valid(camera) or camera.global_position.distance_squared_to(global_position)<pow(footprint*8.0,2.0)
		dust.visible=dust_near
		dust.emitting=dust_near
	if is_instance_valid(thunder) and elapsed>=next_thunder:
		next_thunder=elapsed+8.2+1.8*sin(elapsed*1.1)
		if DisplayServer.get_name()!="headless" and is_instance_valid(camera) and camera.global_position.distance_to(global_position)<footprint*3.3:thunder.play()

static func marble_available()->bool:
	return ResourceLoader.exists(MARBLE_DIFF) and ResourceLoader.exists(MARBLE_NORMAL) and ResourceLoader.exists(MARBLE_ROUGH)

static func _quad(st:SurfaceTool,a:Vector3,b:Vector3,c:Vector3,d:Vector3,uv0:Vector2,uv1:Vector2)->void:
	# Clockwise winding viewed from above (Godot convention), genuine seams.
	var uv_b:=Vector2(uv1.x,uv0.y)
	var uv_d:=Vector2(uv0.x,uv1.y)
	for pair in [[a,uv0],[b,uv_b],[c,uv1],[a,uv0],[c,uv1],[d,uv_d]]:
		st.set_normal(Vector3.UP)
		st.set_uv(pair[1])
		st.add_vertex(pair[0])

const MARBLE_TOP:=.125

static func marble_floor(host:Node3D)->MeshInstance3D:
	# One real tiled mesh, two materials, using the exact photographic
	# diffuse/normal/roughness maps already licensed in the existing world.
	# Refuse incomplete tile inputs rather than substituting painted sand.
	if not marble_available():return null
	var stone:=StandardMaterial3D.new()
	stone.resource_name="LocalLionPhotographicMarble"
	stone.albedo_texture=ResourceLoader.load(MARBLE_DIFF) as Texture2D
	stone.normal_enabled=true
	stone.normal_texture=ResourceLoader.load(MARBLE_NORMAL) as Texture2D
	stone.normal_scale=.18
	stone.roughness_texture=ResourceLoader.load(MARBLE_ROUGH) as Texture2D
	stone.roughness=.60
	stone.metallic=.02
	stone.texture_filter=BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	if stone.albedo_texture==null or stone.normal_texture==null or stone.roughness_texture==null:return null
	var grout:=StandardMaterial3D.new()
	grout.albedo_color=Color("#8b8270")
	grout.roughness=.92
	var back:=SurfaceTool.new()
	back.begin(Mesh.PRIMITIVE_TRIANGLES)
	back.set_material(grout)
	_quad(back,Vector3(-5.4,MARBLE_TOP-.011,-4.55),Vector3(5.4,MARBLE_TOP-.011,-4.55),Vector3(5.4,MARBLE_TOP-.011,4.55),Vector3(-5.4,MARBLE_TOP-.011,4.55),Vector2.ZERO,Vector2.ONE)
	var geometry:=back.commit()
	var tiles:=SurfaceTool.new()
	tiles.begin(Mesh.PRIMITIVE_TRIANGLES)
	tiles.set_material(stone)
	var dx:=10.8/11.0
	var dz:=9.1/9.0
	const SEAM:=.013
	for row in 9:
		for col in 11:
			var x:=-5.4+col*dx
			var z:=-4.55+row*dz
			var uv:=Vector2(float(col%3)*.22,float(row%3)*.21)
			_quad(tiles,Vector3(x+SEAM,MARBLE_TOP,z+SEAM),Vector3(x+dx-SEAM,MARBLE_TOP,z+SEAM),Vector3(x+dx-SEAM,MARBLE_TOP,z+dz-SEAM),Vector3(x+SEAM,MARBLE_TOP,z+dz-SEAM),uv,uv+Vector2(.68,.69))
	tiles.generate_tangents()
	tiles.index()
	tiles.commit(geometry)
	var mesh:=MeshInstance3D.new()
	mesh.name="LionMarbleCourtyard"
	mesh.mesh=geometry
	host.add_child(mesh)
	return mesh
