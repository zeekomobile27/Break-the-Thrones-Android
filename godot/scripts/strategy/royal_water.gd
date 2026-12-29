extends Node3D
## Low-cost animated water in the public palace gardens, not economy or
## gameplay state. All coordinates are inside the royal palace courtyard.
var surface_material:ShaderMaterial
var jet_material:ShaderMaterial

func build(_host:Node3D)->void:
	name="RoyalWaterGardens"
	surface_material=_water_material()
	# Twin raised marble-lined rills inside the palace. Both have the
	# same east-west layout as the actual carved garden art.
	for side in [-1,1]:
		var points:Array[Vector3]=[]
		var widths:Array[float]=[]
		for k in 26:
			points.append(Vector3(side*5.65,.435,2.23+float(k)*.395))
			widths.append(.525)
		_strip("PalaceRillWest" if side<0 else "PalaceRillEast",points,widths,surface_material)
	_make_basin()
	_make_fountain()

func _water_material()->ShaderMaterial:
	var s:=Shader.new()
	s.code="""
shader_type spatial;
render_mode cull_disabled;
uniform bool circular_basin = false;
varying vec3 wp;
void vertex(){ wp=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz; }
void fragment(){
	// Analytical travelling waves perturb the real lighting normal, not
	// painted bright stripes. No screen copy, reflection pass or new textures.
	vec2 p=wp.xz;
	float t=TIME;
	float a=dot(p,vec2(3.1,6.3))-t*2.1;
	float b=dot(p,vec2(-7.2,3.7))-t*3.8;
	float c=dot(p,vec2(13.5,8.4))-t*6.2;
	vec2 slope=cos(a)*vec2(3.1,6.3)*.009+cos(b)*vec2(-7.2,3.7)*.005+cos(c)*vec2(13.5,8.4)*.0018;
	float ripple=(sin(a)+sin(b)*.55+sin(c)*.25)*.5;
	float rim=smoothstep(.37,.49,abs(UV.x-.5));
	float spray=0.0;
	if (circular_basin) {
		vec2 d=UV-vec2(.5);
		float radial=length(d);
		rim=smoothstep(.37,.49,radial);
		float wave=radial*74.0-t*6.0;
		slope+=normalize(d+vec2(.0001))*cos(wave)*.085;
		spray=pow(max(0.0,sin(wave)),9.0)*smoothstep(.25,.31,radial)*(1.0-smoothstep(.43,.49,radial));
	}
	vec3 water_normal=normalize(mat3(VIEW_MATRIX)*vec3(-slope.x,1.0,-slope.y));
	NORMAL=water_normal;
	float fresnel=pow(1.0-clamp(dot(normalize(VIEW),water_normal),0.0,1.0),4.0);
	vec3 deep=vec3(.040,.155,.168);
	vec3 shallows=vec3(.13,.29,.25);
	vec3 base=mix(deep,shallows,clamp(.28+rim*.62+ripple*.09,0.0,1.0));
	ALBEDO=mix(base,vec3(.25,.35,.37),fresnel*.32)+spray*vec3(.072,.085,.084);
	ROUGHNESS=.18+rim*.10+spray*.21;
	SPECULAR=.72;
	METALLIC=0.0;
}
"""
	var m:=ShaderMaterial.new()
	m.shader=s
	return m

func _jet_material()->ShaderMaterial:
	var s:=Shader.new()
	s.code="""
shader_type spatial;
render_mode cull_disabled;
void vertex(){
	VERTEX.y += sin(UV.y*22.0-TIME*12.0)*.012*sin(UV.y*3.14159);
}
void fragment(){
	float ripple=.5+.5*sin(UV.y*35.0-TIME*17.0);
	ALBEDO=mix(vec3(.43,.55,.56),vec3(.88,.95,.94),pow(ripple,4.0));
	ROUGHNESS=.21;
	SPECULAR=.75;
}
"""
	var m:=ShaderMaterial.new()
	m.shader=s
	return m

func _emit_mesh(label:String,st:SurfaceTool,mat:Material)->MeshInstance3D:
	var mesh:=MeshInstance3D.new()
	mesh.name=label
	mesh.mesh=st.commit()
	mesh.material_override=mat
	mesh.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mesh)
	return mesh

func _strip(label:String,points:Array[Vector3],half_widths:Array[float],mat:Material)->MeshInstance3D:
	var st:=SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in range(points.size()-1):
		var p:=points[i]
		var q:=points[i+1]
		var a:=p+Vector3(-half_widths[i],0,0)
		var b:=p+Vector3(half_widths[i],0,0)
		var c:=q+Vector3(-half_widths[i+1],0,0)
		var d:=q+Vector3(half_widths[i+1],0,0)
		for entry in [[a,Vector2(0,float(i))],[c,Vector2(0,float(i+1))],[b,Vector2(1,float(i))],[b,Vector2(1,float(i))],[c,Vector2(0,float(i+1))],[d,Vector2(1,float(i+1))]]:
			st.set_uv(entry[1])
			st.set_normal(Vector3.UP)
			st.add_vertex(entry[0])
	return _emit_mesh(label,st,mat)

func _make_basin()->void:
	var st:=SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var center:=Vector3(0,.402,7.30)
	for i in 48:
		var a:=TAU*float(i)/48.0
		var b:=TAU*float(i+1)/48.0
		var v:=center+1.56*Vector3(cos(a),0,sin(a))
		var w:=center+1.56*Vector3(cos(b),0,sin(b))
		for p in [center,w,v]:
			st.set_normal(Vector3.UP)
			st.set_uv(Vector2((p.x+1.56)/3.12,(p.z-7.3+1.56)/3.12))
			st.add_vertex(p)
	var basin_material:ShaderMaterial=surface_material.duplicate()
	basin_material.set_shader_parameter("circular_basin",true)
	_emit_mesh("RipplingFountainBasin",st,basin_material)

func _jet_at(angle:float,t:float)->Vector3:
	var r:=.10+1.18*t
	return Vector3(cos(angle)*r,1.62+.26*sin(PI*t)-1.21*t*t,7.30+sin(angle)*r)

func _make_fountain()->void:
	jet_material=_jet_material()
	var st:=SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	# Twelve continuous thin curved water jets; vertex and shading
	# animations flow outward, so even their silhouette moves naturally.
	for i in 12:
		var a:=TAU*float(i)/12.0
		for j in 18:
			var t0:=float(j)/18.0
			var t1:=float(j+1)/18.0
			var p:=_jet_at(a,t0)
			var q:=_jet_at(a,t1)
			var tangent:Vector3=(q-p).normalized()
			var side:=Vector3(-sin(a),0,cos(a))
			var up:=tangent.cross(side).normalized()
			for k in 5:
				var k0:=TAU*float(k)/5.0
				var k1:=TAU*float(k+1)/5.0
				var v:=side*cos(k0)+up*sin(k0)
				var w:=side*cos(k1)+up*sin(k1)
				for entry in [[p+v*.018,v,Vector2(0,t0)],[p+w*.018,w,Vector2(1,t0)],[q+v*.015,v,Vector2(0,t1)],[p+w*.018,w,Vector2(1,t0)],[q+w*.015,w,Vector2(1,t1)],[q+v*.015,v,Vector2(0,t1)]]:
					st.set_normal(entry[1])
					st.set_uv(entry[2])
					st.add_vertex(entry[0])
	_emit_mesh("MovingRoyalFountainJets",st,jet_material)
	# Real animated spray, capped to a small fixed CPU particle budget for
	# Android Compatibility mode. No expensive screen-space reflection.
	var spray:=CPUParticles3D.new()
	spray.name="FountainSpray"
	spray.emitting=false
	spray.amount=56
	spray.lifetime=.80
	spray.lifetime_randomness=.14
	spray.preprocess=.80
	spray.direction=Vector3.UP
	spray.spread=40
	spray.gravity=Vector3(0,-7.8,0)
	spray.initial_velocity_min=1.2
	spray.initial_velocity_max=2.1
	spray.scale_amount_min=.58
	spray.scale_amount_max=1.17
	spray.position=Vector3(0,1.62,7.30)
	var drop:=SphereMesh.new()
	drop.radius=.034
	drop.height=.068
	drop.radial_segments=6
	drop.rings=3
	var m:=StandardMaterial3D.new()
	m.albedo_color=Color(.71,.81,.82)
	m.roughness=.23
	m.metallic=.07
	drop.material=m
	spray.mesh=drop
	spray.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(spray)
	spray.emitting=true
