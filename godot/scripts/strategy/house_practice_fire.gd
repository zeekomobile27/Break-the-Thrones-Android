extends Node3D
## Purely local destruction effect; no mesh/material edits or scene-state
## mutation. Two shared particle draw batches + one unshadowed flicker.
var flames:CPUParticles3D
var smoke:CPUParticles3D
var light:OmniLight3D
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
				var twist:=sin(h*7.0)*.095+n*.12
				var width:=.41*pow(maxf(.015,1.0-h),.55)
				var side:=absf(uv.x-.50+twist)/maxf(.02,width)
				var alpha:float=(1.0-smoothstep(.62,1.06,side))*smoothstep(.0,.10,h)*(1.0-smoothstep(.78,1.0,h))
				alpha*=clampf(.88+n*.38,0.0,1.0)
				var hot:=Color(1.0,.94,.43).lerp(Color(1.0,.31,.015),smoothstep(.24,.89,side)*.9+h*.25)
				image.set_pixel(x,y,Color(hot.r,hot.g,hot.b,alpha))
			else:
				var radius:float=(uv-Vector2(.5,.5)).length()*2.0
				var al:float=(1.0-smoothstep(.30,1.0,radius+n*.12))*clampf(.78+n*.50,0.0,1.0)
				var shade:=clampf(.21+n*.10,0.09,.34)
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

func begin(bounds:AABB)->void:
	position=Vector3(bounds.get_center().x,bounds.position.y,bounds.get_center().z)
	name="LocalHouseDestructionFX"
	fire_texture=_texture(true)
	smoke_texture=_texture(false)
	var w:=bounds.size.x
	var d:=bounds.size.z
	var h:=bounds.size.y
	var points:=PackedVector3Array()
	for x:float in [-.34,0.0,.34]:
		for z:float in [-.32,.08,.32]:
			# Multiple flames climb from the roof and upper windows, but
			# remain a single shared particle draw batch, not 9 emitters.
			points.append(Vector3(w*x,maxf(.5,h*.50),d*z))
			points.append(Vector3(w*x*.6,h*.78,d*z*.6))
	flames=CPUParticles3D.new()
	flames.name="BatchedRoofAndWindowFire"
	flames.emitting=false
	flames.amount=72
	flames.lifetime=.95
	flames.preprocess=.5
	flames.emission_shape=CPUParticles3D.EMISSION_SHAPE_POINTS
	flames.emission_points=points
	flames.direction=Vector3(.08,1.0,.025)
	flames.spread=17.0
	flames.gravity=Vector3(.25,1.75,.14)
	flames.initial_velocity_min=.85
	flames.initial_velocity_max=2.45
	flames.scale_amount_min=.57
	flames.scale_amount_max=1.2
	flames.color_ramp=_gradient([Color(1,1,1,0),Color(1,1,.82,.98),Color(1,.75,.32,.96),Color(.84,.30,.15,.50),Color(.30,.12,.07,0)],PackedFloat32Array([0.0,.10,.46,.78,1.0]))
	flames.mesh=_particle_mesh(fire_texture,Vector2(.90,1.75)*maxf(.85,h*.30))
	flames.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(flames)
	smoke=CPUParticles3D.new()
	smoke.name="BatchedRollingBlackSmoke"
	smoke.emitting=false
	smoke.amount=56
	smoke.lifetime=3.6
	smoke.preprocess=1.2
	smoke.emission_shape=CPUParticles3D.EMISSION_SHAPE_POINTS
	var smoke_pts:=PackedVector3Array()
	for x:float in [-.25,0.0,.25]:
		for z:float in [-.24,.0,.24]:
			smoke_pts.append(Vector3(w*x,h*.86,d*z))
	smoke.emission_points=smoke_pts
	smoke.direction=Vector3(.25,1.0,.06)
	smoke.spread=21.0
	smoke.gravity=Vector3(.24,.48,.09)
	smoke.initial_velocity_min=.95
	smoke.initial_velocity_max=1.7
	smoke.angular_velocity_min=-30.0
	smoke.angular_velocity_max=30.0
	smoke.scale_amount_min=.75
	smoke.scale_amount_max=1.5
	var curve:=Curve.new()
	curve.add_point(Vector2(0,.40));curve.add_point(Vector2(.4,.93));curve.add_point(Vector2(1,1.0))
	smoke.scale_amount_curve=curve
	smoke.color_ramp=_gradient([Color(.65,.61,.56,0),Color(.45,.43,.41,.78),Color(.62,.60,.56,.82),Color(.85,.83,.81,.33),Color(1,1,1,0)],PackedFloat32Array([0.0,.12,.38,.78,1.0]))
	smoke.mesh=_particle_mesh(smoke_texture,Vector2(3.0,3.0)*maxf(.8,h*.26))
	smoke.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(smoke)
	light=OmniLight3D.new()
	light.name="LocalFireWarmth"
	light.position=Vector3(0,h*.7,0)
	light.light_color=Color(1.0,.27,.035)
	light.omni_range=maxf(5.5,w*1.1)
	light.light_energy=.7
	light.shadow_enabled=false
	add_child(light)
	flames.emitting=true
	smoke.emitting=true
	set_process(true)

func _process(delta:float)->void:
	age+=delta
	if is_instance_valid(light):
		light.light_energy=.70+.19*sin(age*12.3)+.14*sin(age*19.1)+.08*sin(age*31.7)
