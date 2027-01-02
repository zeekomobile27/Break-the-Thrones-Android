extends Node3D
## Purely local fire over broken masonry. Two primary batched particle
## meshes, drifting glowing embers and one small unshadowed flicker.
var flames:CPUParticles3D
var smoke:CPUParticles3D
var light:OmniLight3D
var embers:CPUParticles3D
static var shared_fire:ImageTexture
static var shared_smoke:ImageTexture
var age:=0.0
var fire_texture:ImageTexture
var smoke_texture:ImageTexture

func _texture(is_fire:bool)->ImageTexture:
	var sx:=64
	var sy:=96 if is_fire else 64
	var image:=Image.create(sx,sy,false,Image.FORMAT_RGBA8)
	var noise:=FastNoiseLite.new()
	noise.seed=58231 if is_fire else 2207
	noise.frequency=.075
	for y in sy:
		for x in sx:
			var uv:=Vector2(float(x)/float(sx-1),float(y)/float(sy-1))
			var n:=noise.get_noise_2d(float(x),float(y))
			if is_fire:
				# Vertical tongues with tapered, ragged tips; hot white-gold
				# interior, orange/red outside. Texture edge fades naturally.
				var h:=1.0-uv.y
				var twist:=sin(h*10.5)*.13+n*.18+sin(h*23.0)*.025
				var width:=.39*pow(maxf(.015,1.0-h),.60)*(1.0+.10*sin(h*32.0))
				var side:=absf(uv.x-.50+twist)/maxf(.02,width)
				var alpha:float=(1.0-smoothstep(.62,1.06,side))*smoothstep(.0,.10,h)*(1.0-smoothstep(.78,1.0,h))
				alpha*=clampf(.75+n*.58,0.0,1.0)
				var hot:=Color(1.0,.99,.70).lerp(Color(1.0,.24,.008),clampf(smoothstep(.14,.88,side)*.83+h*.28,0.0,1.0))
				image.set_pixel(x,y,Color(hot.r,hot.g,hot.b,alpha))
			else:
				var radius:float=(uv-Vector2(.5,.5)).length()*2.0
				var n2:=noise.get_noise_2d(float(x)*2.8+52.0,float(y)*2.8)
				var al:float=(1.0-smoothstep(.24,1.0,radius+n*.23+n2*.10))*clampf(.70+n*.36+n2*.25,0.0,1.0)
				var shade:=clampf(.16+n*.075+n2*.025,0.045,.29)
				image.set_pixel(x,y,Color(shade,shade*.98,shade*.96,al))
	image.generate_mipmaps()
	return ImageTexture.create_from_image(image)

func _gradient(colors:Array[Color],offsets:PackedFloat32Array)->Gradient:
	var g:=Gradient.new()
	g.colors=PackedColorArray(colors)
	g.offsets=offsets
	return g

func _particle_mesh(tex:Texture2D,size:Vector2)->QuadMesh:
	var mat:=StandardMaterial3D.new()
	mat.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.albedo_texture=tex
	mat.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.billboard_mode=BaseMaterial3D.BILLBOARD_PARTICLES
	mat.vertex_color_use_as_albedo=true
	mat.cull_mode=BaseMaterial3D.CULL_DISABLED
	mat.texture_filter=BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	var mesh:=QuadMesh.new()
	mesh.size=size
	mesh.material=mat
	return mesh

func begin(bounds:AABB,royal:bool=false,ignite_now:bool=true)->void:
	position=Vector3(bounds.get_center().x,bounds.position.y,bounds.get_center().z)
	name="LocalHouseDestructionFX"
	if shared_fire==null:shared_fire=_texture(true)
	if shared_smoke==null:shared_smoke=_texture(false)
	fire_texture=shared_fire
	smoke_texture=shared_smoke
	var w:=bounds.size.x
	var d:=bounds.size.z
	var h:=bounds.size.y
	var points:=PackedVector3Array()
	for x:float in [-.34,0.0,.34]:
		for z:float in [-.32,.08,.32]:
			# Multiple flames climb from the roof and upper windows, but
			# remain a single shared particle draw batch, not 9 emitters.
			points.append(Vector3(w*x,maxf(.20,h*.26),d*z))
			points.append(Vector3(w*x*.68,h*.48,d*z*.68))
	flames=CPUParticles3D.new()
	flames.name="BatchedRoofAndWindowFire"
	flames.emitting=false
	flames.amount=72
	flames.lifetime=1.15
	flames.preprocess=.5
	flames.emission_shape=CPUParticles3D.EMISSION_SHAPE_POINTS
	flames.emission_points=points
	flames.direction=Vector3(.08,1.0,.025)
	flames.spread=12.0
	flames.gravity=Vector3(.13,1.50,.10)
	flames.initial_velocity_min=.65 if not royal else 1.2
	flames.initial_velocity_max=1.9 if not royal else 3.2
	flames.scale_amount_min=.52
	flames.scale_amount_max=1.11
	flames.color_ramp=_gradient([Color(1,1,1,0),Color(1,1,.82,.98),Color(1,.75,.32,.96),Color(.84,.30,.15,.50),Color(.30,.12,.07,0)],PackedFloat32Array([0.0,.10,.46,.78,1.0]))
	flames.mesh=_particle_mesh(fire_texture,Vector2(.64,1.35)*(1.9 if royal else 1.0))
	flames.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(flames)
	smoke=CPUParticles3D.new()
	smoke.name="BatchedRollingBlackSmoke"
	smoke.emitting=false
	smoke.amount=56
	smoke.lifetime=3.3
	smoke.preprocess=.85
	smoke.emission_shape=CPUParticles3D.EMISSION_SHAPE_POINTS
	var smoke_pts:=PackedVector3Array()
	for x:float in [-.25,0.0,.25]:
		for z:float in [-.24,.0,.24]:
			smoke_pts.append(Vector3(w*x,h*.62,d*z))
	smoke.emission_points=smoke_pts
	smoke.direction=Vector3(.34,1.0,.16)
	smoke.spread=21.0
	smoke.gravity=Vector3(.34,.51,.12)
	smoke.initial_velocity_min=.72 if not royal else 1.7
	smoke.initial_velocity_max=1.46 if not royal else 2.55
	smoke.angular_velocity_min=-30.0
	smoke.angular_velocity_max=30.0
	smoke.scale_amount_min=.75
	smoke.scale_amount_max=1.5
	var curve:=Curve.new()
	curve.add_point(Vector2(0,.40));curve.add_point(Vector2(.4,.93));curve.add_point(Vector2(1,1.0))
	smoke.scale_amount_curve=curve
	smoke.color_ramp=_gradient([Color(.65,.61,.56,0),Color(.46,.43,.40,.62),Color(.58,.56,.53,.62),Color(.76,.74,.71,.26),Color(1,1,1,0)],PackedFloat32Array([0.0,.12,.38,.78,1.0]))
	smoke.mesh=_particle_mesh(smoke_texture,Vector2(1.9,1.9)*(2.1 if royal else 1.0))
	smoke.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(smoke)
	# Fine hot drifting embers, one shared draw call; no extra light per spark.
	embers=CPUParticles3D.new()
	embers.name="BatchedRisingEmbers"
	embers.amount=30
	embers.lifetime=1.8
	embers.emission_shape=CPUParticles3D.EMISSION_SHAPE_POINTS
	embers.emission_points=points
	embers.direction=Vector3(.22,1.0,.11)
	embers.spread=27.0
	embers.gravity=Vector3(.3,.6,.2)
	embers.initial_velocity_min=1.2
	embers.initial_velocity_max=2.5 if not royal else 4.0
	embers.scale_amount_min=.4
	embers.scale_amount_max=1.5
	embers.color_ramp=_gradient([Color(1,1,.62,0),Color(1,.83,.22,1),Color(1,.26,.02,.83),Color(.6,.12,.02,0)],PackedFloat32Array([0.0,.08,.54,1.0]))
	var ember_mat:=StandardMaterial3D.new()
	ember_mat.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
	ember_mat.vertex_color_use_as_albedo=true
	ember_mat.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA
	ember_mat.billboard_mode=BaseMaterial3D.BILLBOARD_PARTICLES
	var ember_mesh:=QuadMesh.new()
	ember_mesh.size=Vector2(.027,.070)*(1.6 if royal else 1.0)
	ember_mesh.material=ember_mat
	embers.mesh=ember_mesh
	embers.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(embers)
	light=OmniLight3D.new()
	light.name="LocalFireWarmth"
	light.position=Vector3(0,h*.7,0)
	light.light_color=Color(1.0,.27,.035)
	light.omni_range=6.0 if not royal else 12.0
	light.light_energy=.48
	light.shadow_enabled=false
	add_child(light)
	embers.emitting=false
	light.hide()
	set_process(false)
	if ignite_now:ignite()

func ignite()->void:
	light.show()
	flames.emitting=true
	smoke.emitting=true
	embers.emitting=true
	set_process(true)

func _process(delta:float)->void:
	age+=delta
	if is_instance_valid(light):
		light.light_energy=.480+.19*sin(age*12.3)+.14*sin(age*19.1)+.08*sin(age*31.7)
