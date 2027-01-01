extends Node3D
## Original ornamental fantasy-game prop, never a functional weapon mesh.
## Local +Y is the decorative blade axis. A rigid wrist attachment drives it.
var tip:Marker3D
var guard:Marker3D
var grip:Marker3D

func _ready()->void:
	name="RoadCompanionFireSword"
	var bronze:=_mat(Color("#b57722"),.73,.36)
	var gold:=_mat(Color("#e9b958"),.74,.27)
	var etched:=_mat(Color("#73411c"),.66,.43)
	var ruby:=_mat(Color("#7d1723"),.36,.22)
	var leather:=_mat(Color("#40231d"),.10,.78)
	# Slender convex engraved fantasy blade. Preserve a dark engraved
	# interior and a warm detailed golden outline beneath the flame.
	var mesh:=ArrayMesh.new()
	var blade:=SurfaceTool.new()
	blade.begin(Mesh.PRIMITIVE_TRIANGLES)
	var edges:=SurfaceTool.new()
	edges.begin(Mesh.PRIMITIVE_TRIANGLES)
	var engrave:=SurfaceTool.new()
	engrave.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in 25:
		var u:=float(i)/25.0
		var v:=float(i+1)/25.0
		_section(blade,u,v,0.0,.82,-1.0)
		_section(blade,u,v,0.0,.82,1.0)
		_section(edges,u,v,.80,1.0,-1.0)
		_section(edges,u,v,.80,1.0,1.0)
		if i<23 and i%3!=2:
			var t:=u+.008
			var q:=minf(v-.008,.96)
			_rune(engrave,t,q)
	blade.generate_normals()
	blade.set_material(bronze)
	blade.commit(mesh)
	edges.generate_normals()
	edges.set_material(gold)
	edges.commit(mesh)
	engrave.generate_normals()
	engrave.set_material(etched)
	engrave.commit(mesh)
	_node(mesh,"GoldCurvedBlade")
	_lathe("LeatherWrappedGrip",Vector3.ZERO,.025,.17,leather,12)
	for i in 6:
		_lathe("OrnamentalGripWrap",Vector3(0,-.063+float(i)*.025,0),.026,.006,bronze,12)
	_lathe("DecorativeGuardCollar",Vector3(0,.090,0),.038,.038,gold,18)
	_lathe("DecorativePommelCollar",Vector3(0,-.093,0),.032,.025,gold,18)
	_ball("RubyPommel",Vector3(0,-.112,0),.035,ruby)
	for side:float in [-1.0,1.0]:
		var points:PackedVector3Array=[]
		for i in 11:
			var t:=float(i)/10.0
			points.append(Vector3(side*(.028+.139*t),.10+.032*sin(PI*t)+.038*t*t,0))
		_tube("CurledGoldenGuard",points,.014,gold)
		_ball("GuardFinial",points[-1],.019,gold)
	_ball("GuardJewel",Vector3(0,.105,.018),.025,ruby)
	_flame()
	grip=Marker3D.new(); grip.name="TrialGrip"; add_child(grip)
	guard=Marker3D.new();guard.name="TrialGuard";guard.position=Vector3(0,.112,0);add_child(guard)
	tip=Marker3D.new();tip.name="TrialTip";tip.position=_point(1.0);add_child(tip)

static func _mat(color:Color,metal:float,rough:float)->StandardMaterial3D:
	var m:=StandardMaterial3D.new()
	m.albedo_color=color;m.metallic=metal;m.roughness=rough
	return m

func _node(mesh:Mesh,label:String)->MeshInstance3D:
	var node:=MeshInstance3D.new()
	node.name=label;node.mesh=mesh;add_child(node);return node

func _lathe(label:String,position_:Vector3,r:float,h:float,mat:Material,sides:int)->void:
	var m:=CylinderMesh.new()
	m.top_radius=r;m.bottom_radius=r;m.height=h;m.radial_segments=sides;m.rings=1;m.material=mat
	var n:=_node(m,label);n.position=position_

func _ball(label:String,position_:Vector3,r:float,mat:Material)->void:
	var m:=SphereMesh.new()
	m.radius=r;m.height=r*2.0;m.radial_segments=12;m.rings=6;m.material=mat
	var n:=_node(m,label);n.position=position_

func _point(t:float)->Vector3:
	return Vector3(.127*t*t,.112+.66*t,0)

func _width(t:float)->float:
	return (.047+.008*sin(PI*t))*(1.0-pow(t,7.0))+.001

func _face(t:float,s:float,side:float)->Vector3:
	var p:=_point(t)
	p.x+=_width(t)*s
	p.z=side*(.004+.012*(1.0-absf(s)))*(1.0-.80*pow(t,5))
	return p

func _quad(st:SurfaceTool,a:Vector3,b:Vector3,c:Vector3,d:Vector3,flip:=false)->void:
	for p in ([a,c,b,a,d,c] if flip else [a,b,c,a,c,d]):st.add_vertex(p)

func _section(st:SurfaceTool,u:float,v:float,a:float,b:float,side:float)->void:
	for k:float in [-1.0,1.0]:
		_quad(st,_face(u,a*k,side),_face(v,a*k,side),_face(v,b*k,side),_face(u,b*k,side),side*k<0.0)

func _rune(st:SurfaceTool,u:float,v:float)->void:
	for side:float in [-1.0,1.0]:
		for k:float in [-1.0,1.0]:
			var a:=_face(u,.20*k,side)+Vector3(0,0,.0007*side)
			var b:=_face(v,.42*k,side)+Vector3(0,0,.0007*side)
			var w:=Vector3(.0023,0,0)
			_quad(st,a-w,b-w,b+w,a+w,side<0)

func _tube(label:String,pts:PackedVector3Array,r:float,mat:Material)->void:
	var st:=SurfaceTool.new();st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in pts.size()-1:
		var direction:Vector3=(pts[i+1]-pts[i]).normalized()
		var side:=direction.cross(Vector3.BACK).normalized()
		for j in 8:
			var a:=TAU*float(j)/8.0
			var b:=TAU*float(j+1)/8.0
			var a_side:Vector3=(side*cos(a)+Vector3.BACK*sin(a))*r
			var b_side:Vector3=(side*cos(b)+Vector3.BACK*sin(b))*r
			_quad(st,pts[i]+a_side,pts[i+1]+a_side,pts[i+1]+b_side,pts[i]+b_side)
	st.generate_normals();st.set_material(mat);_node(st.commit(),label)

func _flame()->void:
	# Two crossed transparent strips with an independently moving turbulent
	# flame silhouette. Bounded one material pass, no scene illumination.
	var shader:=Shader.new()
	shader.code="""shader_type spatial;
render_mode unshaded, cull_disabled, blend_add, depth_draw_never, shadows_disabled;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p);vec2 f=fract(p);vec2 u=f*f*(3.0-2.0*f);return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y);}
void fragment(){
	float t=TIME;
	float a=UV.x;
	float x=abs(UV.y*2.0-1.0);
	float swirl=.62+.22*n(vec2(a*16.0-t*3.7,UV.y*4.0+t*2.1))+.16*n(vec2(a*39.0-t*7.2,UV.y*9.0));
	float envelope=(.68+.25*swirl)*smoothstep(0.0,.08,a)*(1.0-smoothstep(.86,1.0,a));
	float hot=clamp(1.0-x/(envelope+.001),0.0,1.0);
	float tongues=smoothstep(.02,.25,hot)*(.60+.4*n(vec2(a*31.0-t*5.0,x*4.0+t*2.8)));
	ALBEDO=mix(vec3(1.0,.09,.005),mix(vec3(1.0,.48,.025),vec3(1.0,.92,.55),smoothstep(.40,.85,hot)),smoothstep(.05,.67,hot));
	ALPHA=tongues*.68;
}"""
	var mat:=ShaderMaterial.new();mat.shader=shader
	var st:=SurfaceTool.new();st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for axis:Vector3 in [Vector3.RIGHT,Vector3.BACK]:
		for i in 24:
			var u:=float(i)/24.0
			var v:=float(i+1)/24.0
			var w1:Vector3=axis*(.084+.028*sin(PI*u))
			var w2:Vector3=axis*(.084+.028*sin(PI*v))
			var vertices:Array[Vector3]=[_point(u)-w1,_point(v)-w2,_point(v)+w2,_point(u)-w1,_point(v)+w2,_point(u)+w1]
			var uvs:Array[Vector2]=[Vector2(u,0),Vector2(v,0),Vector2(v,1),Vector2(u,0),Vector2(v,1),Vector2(u,1)]
			for j in 6:
				st.set_uv(uvs[j]);st.add_vertex(vertices[j])
	st.generate_normals();st.set_material(mat)
	var n:=_node(st.commit(),"AnimatedFireTongues")
	n.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
