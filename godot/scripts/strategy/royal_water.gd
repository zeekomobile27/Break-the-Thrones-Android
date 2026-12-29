extends Node3D
## Low-cost animated water in the public palace gardens, not economy or
## gameplay state. All coordinates are in the public central corridor.
const RIVER_X := -14.03
const RIVER_HALF_WIDTH := 0.87
var surface_material:ShaderMaterial
var jet_material:ShaderMaterial

func build(host:Node3D)->void:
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
	_make_river(host)

func _water_material()->ShaderMaterial:
	var s:=Shader.new()
	s.code="""
shader_type spatial;
render_mode cull_disabled;
varying vec3 wp;
void vertex(){ wp=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz; }
void fragment(){
	vec2 p=wp.xz;
	float slow=sin(p.y*2.6-TIME*1.9+sin(p.x*2.3)*1.1);
	float fine=sin(p.y*12.0-TIME*5.1+p.x*6.2);
	float crest=pow(max(0.0,slow*.6+fine*.4),9.0);
	float glint=pow(max(0.0,sin(p.y*7.5-TIME*3.1+sin(p.x*10.0)*1.3)),14.0);
	float rim=smoothstep(.40,.49,abs(UV.x-.5));
	vec3 deep=vec3(.024,.24,.31);
	vec3 shallow=vec3(.08,.40,.44);
	ALBEDO=mix(deep,shallow,.48+slow*.15+rim*.15)+crest*vec3(.11,.15,.16)+glint*vec3(.065,.10,.10);
	ROUGHNESS=.28;
	SPECULAR=.65;
	METALLIC=.05;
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
	ALBEDO=mix(vec3(.20,.54,.65),vec3(.78,.96,1.),pow(ripple,4.0));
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
	_emit_mesh("RipplingFountainBasin",st,surface_material)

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
	m.albedo_color=Color(.51,.86,.95)
	m.roughness=.23
	m.metallic=.07
	drop.material=m
	spray.mesh=drop
	spray.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(spray)
	spray.emitting=true

func _river_center(z:float)->float:
	# A narrow valley stream fits the public avenue; away from the palace
	# walls the stream has a visible natural meander, not a straight canal.
	var near_wall:=1.0-smoothstep(15.0,21.0,absf(z))
	var bend:=sin(z*.19)*.80+sin(z*.39)*.34
	return RIVER_X + (1.0-near_wall)*(.56+clampf(bend,-.22,.80))

func _river_half(z:float)->float:
	var near_wall:=1.0-smoothstep(15.0,21.0,absf(z))
	return RIVER_HALF_WIDTH+(1.0-near_wall)*.10*sin(z*.27)

func _make_river(host:Node3D)->void:
	var points:Array[Vector3]=[]
	var widths:Array[float]=[]
	for i in 107:
		var z:float=-52.0+float(i)*.99
		var taper:=clampf((53.0-absf(z))*.45,.10,1.0)
		points.append(Vector3(_river_center(z),.081,z))
		widths.append(_river_half(z)*taper)
	_strip("FlowingPalaceRiver",points,widths,surface_material)
	# River banks are angled stone-lined strips with continuous geometry.
	var bank:=SurfaceTool.new()
	bank.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in range(points.size()-1):
		var p:=points[i]
		var q:=points[i+1]
		for side in [-1,1]:
			var a:=Vector3(p.x+side*widths[i],.072,p.z)
			var b:=Vector3(p.x+side*(widths[i]+.16),.17,p.z)
			var c:=Vector3(q.x+side*widths[i+1],.072,q.z)
			var d:=Vector3(q.x+side*(widths[i+1]+.16),.17,q.z)
			for pt in [a,c,b,b,c,d] if side>0 else [a,b,c,b,d,c]:
				bank.set_normal(Vector3.UP)
				bank.set_uv(Vector2(pt.x*.65,pt.z*.65))
				bank.add_vertex(pt)
	_emit_mesh("RoyalRiverStoneBanks",bank,host.wall_material)
	# Two real stone causeways keep the front entry and rear avenue open.
	for z in [-18.0,18.2]:
		var x:=_river_center(z)
		var width:float=_river_half(z)*2.0+.58
		host._box(self,Vector3(x,.20,z),Vector3(width,.30,1.57),host.wall_material)
		for dz in [-.69,.69]:
			host._box(self,Vector3(x,.39,z+dz),Vector3(width,.24,.13),host.wall_material)
