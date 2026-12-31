extends RefCounted
## Original isolated 3D historical hall. No village access, no gameplay state,
## no additional Viewport, camera or imported environment. All architecture is
## batched procedural meshes with real depth; decorative textures are originals.
# Original owner-approved environment-only reference, rectified UV material
# atlas and central distant opening. No hero/UI pixels or full hall bitmap.
const REFERENCE_ATLAS_PATH="res://assets/ui/showroom/reference-hall-atlas.jpg"
const DISTANT_OPENING_PATH="res://assets/ui/showroom/reference-hall-distant.jpg"
const UV_REGIONS={
	"arch_carved":Rect2(.003418,.003418,.493164,.118164),
	"arch_lower":Rect2(.003418,.128418,.493164,.118164),
	"shaft":Rect2(.503418,.003418,.243164,.243164),
	"capital":Rect2(.753418,.003418,.243164,.118164),
	"lantern":Rect2(.753418,.128418,.243164,.118164),
	"dais_top":Rect2(.003418,.253418,.368164,.368164),
	"banner":Rect2(.378418,.253418,.243164,.368164),
	"floor":Rect2(.628418,.253418,.368164,.243164),
	"dais_band":Rect2(.628418,.503418,.368164,.118164),
	"dark_stone":Rect2(.003418,.628418,.243164,.243164)
}
const UV_ALIASES={
	"stone": ["stone","shaft"], "dark":["dark","dark_stone"],
	"floor":["floor","floor"],"platform":["platform","dark_stone"],
	"platform_top":["platform","dais_top"],"inlay":["inlay","arch_carved"],
	"arch_lower_ref":["inlay","arch_lower"],"capital_ref":["inlay","capital"],
	"dais_band":["inlay","dais_band"],"silk":["silk","banner"],
	"light":["light","lantern"]
}
# The camera's approved standing view: vertical orthographic 2.32, aspect
# measured 692/1183. These define local projection UV on curved depth mesh
# and actual distant palace/palm faces, never on the foreground hero.
const VIEW_TARGET=Vector3(0,.91,0)
const VIEW_UP=Vector3(0,.988,-.154)
const VIEW_FORWARD=Vector3(0,-.154,-.988)
const VIEW_H=2.32
const VIEW_W=1.357
const OPEN_LEFT=.055
const OPEN_TOP=.015
const OPEN_WIDTH=.89
const OPEN_HEIGHT=.86
var batches:Dictionary={}
var materials:Dictionary={}
var root:Node3D
var ring_scale:=1.0
var reference_atlas:Texture2D
var distant_opening:Texture2D

static func build(parent:Node3D,on_foot:bool,yaw:float)->Node3D:
	var hall=load("res://scripts/strategy/hero_showroom.gd").new()
	hall._build(parent,on_foot,yaw)
	return hall.root

func _material(key:String,color:Color,texture:Texture2D=null,metal:=0.0,rough:=.7)->void:
	var m:=StandardMaterial3D.new()
	m.albedo_color=color
	m.albedo_texture=texture
	m.metallic=metal
	m.roughness=rough
	m.cull_mode=BaseMaterial3D.CULL_DISABLED
	m.texture_filter=BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	materials[key]=m

func _build(parent:Node3D,on_foot:bool,yaw:float)->void:
	# Keep both source-derived textures out of startup/world preloading.
	reference_atlas=ResourceLoader.load(REFERENCE_ATLAS_PATH) as Texture2D
	distant_opening=ResourceLoader.load(DISTANT_OPENING_PATH) as Texture2D
	root=Node3D.new()
	root.name="IsolatedRoyalShowroom"
	parent.add_child(root)
	root.rotation.y=yaw
	root.scale=Vector3.ONE if on_foot else Vector3(1.40,1.45,1.65)
	_material("stone",Color("#f2e3ce"),reference_atlas,.04,.67)
	_material("dark",Color("#e9ceb2"),reference_atlas,.02,.72)
	_material("floor",Color("#e1d1bd"),reference_atlas,.10,.39)
	_material("bronze",Color("#946039"),null,.64,.40)
	_material("gold",Color("#dbb579"),null,.60,.38)
	_material("inlay",Color.WHITE,reference_atlas,.20,.54)
	_material("silk",Color.WHITE,reference_atlas,.02,.81)
	_material("distance",Color("#f1e9e3"),distant_opening,0.0,.95)
	_material("distant_gold",Color("#fff8ef"),distant_opening,0.0,.95)
	_material("light",Color.WHITE,reference_atlas,0.0,.72)
	for key in ["distance","distant_gold"]:
		var distant:StandardMaterial3D=materials[key]
		distant.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
		_disable_local_fog(distant)
	var glow:StandardMaterial3D=materials.light
	glow.emission_enabled=true
	glow.emission=Color("#ffb45a")
	glow.emission_texture=reference_atlas
	glow.emission_energy_multiplier=.52
	_platform_material()
	_build_dais()
	_build_floor()
	_build_architecture()
	_city_and_palms()
	for side in [-1.0,1.0]:
		_lantern(Vector3(side*.52,-.135,-.29))
	_build_sky()
	_build_distant_projection()
	for key in batches:
		var tool:SurfaceTool=batches[key]
		tool.index()
		var node:=MeshInstance3D.new()
		node.name="Hall_"+key
		node.mesh=tool.commit()
		node.material_override=materials[key]
		node.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF if key in ["light","distance","distant_gold","silk"] else GeometryInstance3D.SHADOW_CASTING_SETTING_ON
		root.add_child(node)
	batches.clear()

func _platform_material()->void:
	_material("platform",Color("#cfbba4"),reference_atlas,.13,.56)

func _batch(key:String)->SurfaceTool:
	if not batches.has(key):
		var st:=SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		batches[key]=st
	return batches[key]

func _tri(key:String,a:Vector3,b:Vector3,c:Vector3,ua:=Vector2.ZERO,ub:=Vector2.RIGHT,uc:=Vector2.ONE,normal:=Vector3.ZERO)->void:
	var n:=normal if normal.length_squared()>.00001 else (c-a).cross(b-a).normalized()
	if n.length_squared()<.00001:return
	# Godot uses clockwise front faces. Explicit normals must agree with
	# winding, including mixed top/arch/cylinder faces exported to glTF.
	var bb:=b
	var cc:=c
	var uvb:=ub
	var uvc:=uc
	if (c-a).cross(b-a).dot(n)<0.0:
		bb=c
		cc=b
		uvb=uc
		uvc=ub
	var canonical:=str(UV_ALIASES[key][0]) if UV_ALIASES.has(key) else key
	var st:=_batch(canonical)
	for pair in [[a,ua],[bb,uvb],[cc,uvc]]:
		st.set_normal(n)
		var tex_uv:Vector2=pair[1]
		if key in ["distance","distant_gold"]:
			tex_uv=_project_opening_uv(pair[0])
		elif UV_ALIASES.has(key):
			var region:Rect2=UV_REGIONS[UV_ALIASES[key][1]]
			tex_uv=region.position+tex_uv.clamp(Vector2.ZERO,Vector2.ONE)*region.size
		st.set_uv(tex_uv)
		st.add_vertex(pair[0])

func _quad(key:String,a:Vector3,b:Vector3,c:Vector3,d:Vector3,uv_a:=Vector2(0,0),uv_b:=Vector2(1,0),uv_c:=Vector2(1,1),uv_d:=Vector2(0,1),normal:=Vector3.ZERO)->void:
	_tri(key,a,b,c,uv_a,uv_b,uv_c,normal)
	_tri(key,a,c,d,uv_a,uv_c,uv_d,normal)

func _ring_pt(c:Vector3,r:float,y:float,theta:float)->Vector3:
	return c+Vector3(cos(theta)*r*ring_scale,y,sin(theta)*r*ring_scale)

func _lathe(key:String,c:Vector3,profile:Array,segments:=40,uv_repeat:=1.0)->void:
	for j in range(profile.size()-1):
		var a:Vector2=profile[j]
		var b:Vector2=profile[j+1]
		for i in segments:
			var f:=float(i)/segments
			var g:=float(i+1)/segments
			var theta:=f*TAU
			var next:=g*TAU
			var p0:=_ring_pt(c,a.x,a.y,theta)
			var p1:=_ring_pt(c,a.x,a.y,next)
			var p2:=_ring_pt(c,b.x,b.y,next)
			var p3:=_ring_pt(c,b.x,b.y,theta)
			var mid:=(theta+next)*.5
			var dx:=b.x-a.x
			var dy:=b.y-a.y
			var normal:=Vector3(cos(mid)*dy,-dx,sin(mid)*dy).normalized()
			_quad(key,p0,p1,p2,p3,Vector2(f*uv_repeat,1.0-float(j)/(profile.size()-1)),Vector2(g*uv_repeat,1.0-float(j)/(profile.size()-1)),Vector2(g*uv_repeat,1.0-float(j+1)/(profile.size()-1)),Vector2(f*uv_repeat,1.0-float(j+1)/(profile.size()-1)),normal)

func _annulus(key:String,c:Vector3,inner:float,outer:float,y:float,segments:=64)->void:
	for i in segments:
		var t:=TAU*i/segments
		var u:=TAU*(i+1)/segments
		var a:=_ring_pt(c,inner,y,t)
		var b:=_ring_pt(c,outer,y,t)
		var cc:=_ring_pt(c,outer,y,u)
		var d:=_ring_pt(c,inner,y,u)
		_quad(key,a,b,cc,d,Vector2((a.x-c.x)/(2*outer)+.5,(a.z-c.z)/(2*outer)+.5),Vector2((b.x-c.x)/(2*outer)+.5,(b.z-c.z)/(2*outer)+.5),Vector2((cc.x-c.x)/(2*outer)+.5,(cc.z-c.z)/(2*outer)+.5),Vector2((d.x-c.x)/(2*outer)+.5,(d.z-c.z)/(2*outer)+.5),Vector3.UP)

func _line_top(key:String,a:Vector3,b:Vector3,width:float)->void:
	var side:=(b-a).cross(Vector3.UP).normalized()*width*.5
	_quad(key,a-side,a+side,b+side,b-side,Vector2.ZERO,Vector2.RIGHT,Vector2.ONE,Vector2.DOWN,Vector3.UP)

func _build_dais()->void:
	# True bevelled cylindrical stone base, engraved band, brass trims, and
	# raised circular filigree. Hero's feet at y=0 stay above the top surface.
	var c:=Vector3.ZERO
	ring_scale=.72
	_lathe("platform",c,[Vector2(.0,-.175),Vector2(.79,-.175),Vector2(.86,-.145),Vector2(.88,-.115),Vector2(.88,-.036),Vector2(.85,-.008),Vector2(.82,-.004),Vector2(0,-.004)],64)
	_lathe("dais_band",c,[Vector2(.883,-.123),Vector2(.883,-.049)],64,1.0)
	_lathe("bronze",c,[Vector2(.887,-.138),Vector2(.89,-.133),Vector2(.89,-.124),Vector2(.887,-.12)],64)
	_lathe("gold",c,[Vector2(.87,-.050),Vector2(.884,-.046),Vector2(.885,-.038),Vector2(.863,-.035)],64)
	_annulus("platform_top",c,.0,.82,-.003)
	_annulus("gold",c,.795,.803,.001)
	_annulus("bronze",c,.752,.758,.001)
	_annulus("gold",c,.71,.716,.001)
	_annulus("gold",c,.57,.575,.001)
	# Original rectified rosette is mapped to the real disc. Engraved
	# raised physical rings remain, without overlaying a conflicting pattern.
	ring_scale=1.0

func _box(key:String,center:Vector3,sz:Vector3)->void:
	var h:=sz*.5
	var p:=[]
	for z in [-1.0,1.0]:
		for y in [-1.0,1.0]:
			for x in [-1.0,1.0]:p.append(center+Vector3(x*h.x,y*h.y,z*h.z))
	for face in [[0,1,3,2,Vector3.FORWARD],[4,6,7,5,Vector3.BACK],[0,2,6,4,Vector3.LEFT],[1,5,7,3,Vector3.RIGHT],[2,3,7,6,Vector3.UP],[0,4,5,1,Vector3.DOWN]]:
		_quad(key,p[face[0]],p[face[1]],p[face[2]],p[face[3]],Vector2.ZERO,Vector2.RIGHT,Vector2.ONE,Vector2.DOWN,face[4])

func _build_floor()->void:
	# Individually modelled long stone tiles/seams, gathered into one material.
	for z in range(-10,5):
		for x in range(-5,5):
			var cx:=float(x)*.39+(.195 if z%2==0 else .0)
			var cz:=float(z)*.37
			_quad("floor",Vector3(cx-.191,-.179,cz-.181),Vector3(cx+.191,-.179,cz-.181),Vector3(cx+.191,-.179,cz+.181),Vector3(cx-.191,-.179,cz+.181),Vector2.ZERO,Vector2.RIGHT,Vector2.ONE,Vector2.DOWN,Vector3.UP)
	# Shallow rear stone steps really recede in depth.
	_box("dark",Vector3(0,-.165,-1.36),Vector3(3.2,.11,.32))
	_box("stone",Vector3(0,-.105,-1.60),Vector3(3.2,.12,.24))
	_box("bronze",Vector3(0,-.04,-1.49),Vector3(3.2,.012,.035))

func _column(x:float,z:float,scale:float=1.0,rear:=false)->void:
	var segments:=16 if rear else 32
	var center:=Vector3(x,-.18,z)
	var p:Array=[Vector2(.115,0),Vector2(.125,.025),Vector2(.125,.07),Vector2(.11,.09),Vector2(.095,.12),Vector2(.092,.17),Vector2(.078,.20),Vector2(.071,.28),Vector2(.066,1.42),Vector2(.079,1.53),Vector2(.089,1.58),Vector2(.12,1.63),Vector2(.14,1.70),Vector2(.14,1.74)]
	for i in p.size():p[i]=p[i]*scale
	_lathe("stone",center,p,segments)
	for profile in [
		[Vector2(.125,.043),Vector2(.129,.055),Vector2(.126,.072)],
		[Vector2(.099,.137),Vector2(.10,.154),Vector2(.092,.17)],
		[Vector2(.076,1.48),Vector2(.081,1.49),Vector2(.084,1.515)],
		[Vector2(.115,1.62),Vector2(.125,1.633),Vector2(.129,1.65)],
		[Vector2(.143,1.70),Vector2(.144,1.719),Vector2(.14,1.74)]
	]:
		var q:Array=[]
		for v in profile:q.append(v*scale)
		_lathe("gold",center,q,segments)
	_lathe("capital_ref",center,[Vector2(.119,1.65)*scale,Vector2(.145,1.70)*scale],segments)
	# Cut fluting relief and capitals, actual raised geometry instead of painted grid.
	var divisions:=6 if rear else 12
	for i in divisions:
		var theta:=TAU*i/float(divisions)
		var tangent:=Vector3(-sin(theta),0,cos(theta))
		var radial:=Vector3(cos(theta),0,sin(theta))
		var low:=center+radial*.072*scale+Vector3.UP*.32*scale
		var high:=center+radial*.068*scale+Vector3.UP*1.41*scale
		var ridge:=low+radial*.004
		var crest:=high+radial*.004
		_quad("dark",low-tangent*.006,ridge,crest,high-tangent*.006)
		_quad("stone",ridge,low+tangent*.006,high+tangent*.006,crest)
		var leaf_base:=center+radial*.101*scale+Vector3.UP*1.56*scale
		var leaf_tip:=center+radial*.145*scale+Vector3.UP*1.704*scale
		var mid:=center+radial*.13*scale+Vector3.UP*1.64*scale
		_quad("bronze",leaf_base-tangent*.011*scale,mid-tangent*.018*scale,leaf_tip,mid+tangent*.018*scale)
		_tri("gold",leaf_base,mid+tangent*.004*scale,leaf_tip)
		_tri("gold",leaf_base,leaf_tip,mid-tangent*.004*scale)

func _arch_point(t:float,rx:float,ry:float,base:float,w:float,z:float)->Vector3:
	var lobed:=.028*cos(6.0*t)*sin(t)
	var curve:=pow(maxf(0.0,sin(t)),.88)*.62+(1.0-pow(absf(cos(t)),.64))*.38
	return Vector3((rx+w+lobed)*cos(t),base+(ry+w+lobed)*curve,z)

func _arch_ribbon(key:String,rx:float,ry:float,base:float,z:float,inner:float,outer:float,depth:float)->void:
	var steps:=64
	for i in steps:
		var t:=PI*i/steps
		var t2:=PI*(i+1)/steps
		var a:=_arch_point(t,rx,ry,base,inner,z)
		var b:=_arch_point(t,rx,ry,base,outer,z)
		var c:=_arch_point(t2,rx,ry,base,outer,z)
		var d:=_arch_point(t2,rx,ry,base,inner,z)
		_quad(key,a,b,c,d,Vector2(float(i)/steps,0),Vector2(float(i)/steps,1),Vector2(float(i+1)/steps,1),Vector2(float(i+1)/steps,0),Vector3.BACK)
		if depth>0.:
			var q:=Vector3(0,0,-depth)
			_quad(key,a,d,d+q,a+q)
			_quad(key,b,b+q,c+q,c)
			_quad(key,a+q,d+q,c+q,b+q)

func _build_architecture()->void:
	for side in [-1.0,1.0]:
		_column(side*.52,-.94,.84)
		_column(side*.80,-1.15,1.06)
		_column(side*.61,-1.61,.96,true)
		_column(side*.46,-2.02,.72,true)
		_box("dark",Vector3(side*1.12,1.08,-1.12),Vector3(.44,2.55,.22))
		_box("dark",Vector3(side*.87,1.95,-1.14),Vector3(.42,.98,.18))
		_box("stone",Vector3(side*1.02,.40,-.81),Vector3(.28,1.08,.19))
		_box("bronze",Vector3(side*.76,1.33,-.88),Vector3(.29,.038,.11))
		_banner(side*.59,-.79)
	# Main genuinely curved, lobed and extruded horseshoe arch.
	_arch_ribbon("dark",.495,.60,1.28,-.99,0.0,.26,.19)
	_arch_ribbon("stone",.495,.60,1.28,-.965,.045,.21,.13)
	_arch_ribbon("bronze",.495,.60,1.28,-.943,.012,.04,.025)
	_arch_ribbon("gold",.495,.60,1.28,-.94,.017,.027,.01)
	_arch_ribbon("inlay",.495,.60,1.28,-.938,.055,.175,.02)
	_arch_ribbon("bronze",.495,.60,1.28,-.937,.151,.162,.014)
	_arch_ribbon("gold",.495,.60,1.28,-.936,.207,.216,.01)
	_arch_ribbon("dark",.495,.60,1.28,-.924,.232,.254,.018)
	_arch_ribbon("bronze",.495,.60,1.28,-.920,.224,.232,.012)
	_arch_ribbon("gold",.495,.60,1.28,-.918,.226,.229,.008)
	# A second receding opening provides genuine perspective and parallax.
	_arch_ribbon("dark",.76,.84,1.39,-1.91,.0,.10,.16)
	_arch_ribbon("arch_lower_ref",.76,.84,1.39,-1.88,.025,.075,.012)
	_arch_ribbon("bronze",.76,.84,1.39,-1.875,.015,.029,.01)
	# Side-wall panels and jambs outside the real arch opening.
	for side in [-1.,1.]:
		_box("dark",Vector3(side*1.39,1.06,-1.94),Vector3(.45,2.6,.16))
		_box("stone",Vector3(side*.95,1.04,-1.92),Vector3(.09,1.64,.20))

func _banner(x:float,z:float)->void:
	var w:=.14
	var h:=.67
	var top:=1.93
	var cols:=8
	var rows:=14
	for j in rows:
		for i in cols:
			var uv0:=Vector2(float(i)/cols,float(j)/rows)
			var uv1:=Vector2(float(i+1)/cols,float(j)/rows)
			var uv2:=Vector2(float(i+1)/cols,float(j+1)/rows)
			var uv3:=Vector2(float(i)/cols,float(j+1)/rows)
			var verts:Array[Vector3]=[]
			for uv in [uv0,uv1,uv2,uv3]:
				var taper:=maxf(0.,(uv.y-.82)/.18)
				var xx:float=(uv.x-.5)*w*(1.0-taper*.93)
				var yy:float=top-uv.y*h
				var zz:=z+.012*sin(uv.x*TAU*2.0)+.008*sin(uv.y*PI)*sin(uv.x*TAU)
				verts.append(Vector3(x+xx,yy,zz))
			_quad("silk",verts[0],verts[1],verts[2],verts[3],uv0,uv1,uv2,uv3)
	_box("bronze",Vector3(x,top+.015,z),Vector3(w+.035,.018,.022))
	_lathe("gold",Vector3(x,top-h-.05,z),[Vector2(.012,0),Vector2(.014,.018),Vector2(.008,.04),Vector2(.006,.066)],12)

func _lantern(c:Vector3)->void:
	_lathe("bronze",c,[Vector2(.0,0),Vector2(.085,0),Vector2(.098,.018),Vector2(.08,.038),Vector2(.052,.07),Vector2(.049,.125),Vector2(.071,.14),Vector2(.077,.154)],28)
	_lathe("gold",c,[Vector2(.07,.14),Vector2(.08,.15),Vector2(.08,.165)],28)
	_lathe("light",c,[Vector2(.052,.163),Vector2(.06,.235),Vector2(.055,.315)],24)
	_lathe("bronze",c,[Vector2(.08,.32),Vector2(.082,.335),Vector2(.072,.35),Vector2(.051,.38),Vector2(.025,.40),Vector2(.027,.417),Vector2(.013,.438),Vector2(0,.455)],28)
	_lathe("gold",c,[Vector2(.082,.329),Vector2(.084,.337),Vector2(.079,.345)],28)
	for i in 8:
		var t:=TAU*i/8.0
		var p:=c+Vector3(cos(t)*.071,.242,sin(t)*.071)
		_box("bronze",p,Vector3(.011,.176,.011))
		var a:=c+Vector3(cos(t)*.072,.185,sin(t)*.072)
		var b:=c+Vector3(cos(t+.39)*.072,.239,sin(t+.39)*.072)
		var cc:=c+Vector3(cos(t+.785)*.072,.185,sin(t+.785)*.072)
		var d:=c+Vector3(cos(t+.39)*.072,.291,sin(t+.39)*.072)
		for pair in [[a,b],[b,cc],[cc,d],[d,a]]:
			var first:Vector3=pair[0]
			var last:Vector3=pair[1]
			_quad("gold",first-Vector3.UP*.003,first+Vector3.UP*.003,last+Vector3.UP*.003,last-Vector3.UP*.003)
	var light:=OmniLight3D.new()
	light.name="LanternAmber"
	light.light_color=Color("#ffb45f")
	light.light_energy=.83
	light.omni_range=1.18
	light.shadow_enabled=false
	light.position=c+Vector3.UP*.235
	root.add_child(light)

func _city_and_palms()->void:
	# Distant silhouettes are actual mosque-inspired architectural volumes,
	# built on separate rear depth planes. No flat panorama or artwork.
	for i in 9:
		var x:=float(i-4)*.20
		var h:=.25+.06*cos(i*1.5)
		var y:=-.18+h*.5
		var z:=-3.7-.15*(i%3)
		_box("distance",Vector3(x,y,z),Vector3(.23,h,.28))
		if i%3==1:
			var top:=y+h*.5
			_lathe("distant_gold",Vector3(x,top,z),[Vector2(.13,0),Vector2(.14,.025),Vector2(.12,.075),Vector2(.08,.15),Vector2(.035,.19),Vector2(.0,.21)],20)
			_lathe("distance",Vector3(x,top+.20,z),[Vector2(.013,0),Vector2(.012,.06),Vector2(.0,.08)],12)
		else:
			for j in 3:
				_box("distance",Vector3(x+float(j-1)*.08,y+h*.5+.015,z-.10),Vector3(.04,.06,.04))
	for side in [-1.0,1.0]:
		var x:float=side*.43
		_lathe("distance",Vector3(x,-.18,-3.5),[Vector2(.047,0),Vector2(.041,.57),Vector2(.062,.59),Vector2(.063,.62),Vector2(.038,.63),Vector2(.032,.78),Vector2(.045,.79),Vector2(.042,.82),Vector2(.028,.85),Vector2(.008,.87),Vector2(0,.89)],18)
		var c:=Vector3(side*.64,-.18,-2.82)
		_lathe("distance",c,[Vector2(.022,0),Vector2(.019,.30),Vector2(.014,.56)],12)
		for k in 7:
			var theta:=TAU*k/7.0
			var v:=Vector3(cos(theta),0,sin(theta))
			var perp:=Vector3(-v.z,0,v.x)
			var tip:=c+Vector3.UP*.56+v*.25+Vector3.DOWN*.01
			var mid:=c+Vector3.UP*.66+v*.13
			var base:=c+Vector3.UP*.55
			_tri("distance",base,mid+perp*.033,tip)
			_tri("distance",base,tip,mid-perp*.033)
			for f in [0.35,.58,.76]:
				var leaf:=(base.lerp(mid,f) if f<.5 else mid.lerp(tip,(f-.5)*2.))
				_tri("distance",leaf,leaf+v*.055+perp*.05+Vector3.DOWN*.025,leaf+v*.035)
				_tri("distance",leaf,leaf+v*.035,leaf+v*.055-perp*.05+Vector3.DOWN*.025)

func _disable_local_fog(m:Material)->void:
	# The reference opening is already atmospheric. Avoid double haze if
	# this renderer supports the material-local fog flag.
	for p in m.get_property_list():
		if p.name=="disable_fog":
			m.set("disable_fog",true)
			return

func _project_opening_uv(p:Vector3)->Vector2:
	var sx:=.5+p.x/VIEW_W
	var sy:=.5-(p-VIEW_TARGET).dot(VIEW_UP)/VIEW_H
	return Vector2((sx-OPEN_LEFT)/OPEN_WIDTH,(sy-OPEN_TOP)/OPEN_HEIGHT).clamp(Vector2.ZERO,Vector2.ONE)

func _opening_point(uv:Vector2)->Vector3:
	var sx:=OPEN_LEFT+uv.x*OPEN_WIDTH
	var sy:=OPEN_TOP+uv.y*OPEN_HEIGHT
	var depth:=4.35+.75*pow(absf(uv.x-.5)*2.0,2.0)
	# Camera-facing curved distant depth surface, sampled at multiple x
	# and y positions; actual palace / palm meshes sit in front of it.
	return VIEW_TARGET+Vector3.RIGHT*((sx-.5)*VIEW_W)+VIEW_UP*((.5-sy)*VIEW_H)+VIEW_FORWARD*depth

func _build_distant_projection()->void:
	var st:=SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var cols:=20
	var rows:=14
	for j in rows:
		for i in cols:
			var ua:=Vector2(float(i)/cols,float(j)/rows)
			var ub:=Vector2(float(i+1)/cols,float(j)/rows)
			var uc:=Vector2(float(i+1)/cols,float(j+1)/rows)
			var ud:=Vector2(float(i)/cols,float(j+1)/rows)
			for uv in [ua,uc,ub,ua,ud,uc]:
				st.set_uv(uv)
				st.set_normal(-VIEW_FORWARD)
				st.add_vertex(_opening_point(uv))
	st.index()
	var m:=StandardMaterial3D.new()
	m.albedo_texture=distant_opening
	m.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
	m.cull_mode=BaseMaterial3D.CULL_DISABLED
	m.texture_filter=BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	_disable_local_fog(m)
	var mesh:=MeshInstance3D.new()
	mesh.name="CurvedDistantOpening"
	mesh.mesh=st.commit()
	mesh.material_override=m
	mesh.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(mesh)

func _build_sky()->void:
	var sky:=MeshInstance3D.new()
	sky.name="ProceduralSkyVault"
	var sphere:=SphereMesh.new()
	sphere.radius=8.
	sphere.height=16.
	sphere.radial_segments=32
	sphere.rings=16
	sky.mesh=sphere
	sky.position=Vector3(0,.5,-2.0)
	var shader:=Shader.new()
	shader.code="""shader_type spatial;
render_mode unshaded, cull_front, depth_draw_never, fog_disabled;
varying vec3 local_position;
void vertex(){ local_position=VERTEX; }
void fragment(){
vec3 d=normalize(local_position);
float h=smoothstep(-.16,.22,d.y);
vec3 night=vec3(.085,.115,.195);
vec3 dusk=vec3(.42,.23,.16);
vec3 sky=mix(dusk,night,h);
float glow=pow(clamp(dot(d,normalize(vec3(.44,.08,-1.0))),0.0,1.0),20.0);
sky+=glow*vec3(.37,.21,.095);
float cloud_field=sin(d.x*36.0+d.y*47.0+sin(d.z*11.0)*2.0)*sin(d.y*42.0-d.z*19.0);
float haze=smoothstep(.05,.68,cloud_field)*.057*(.40+.6*h);
sky+=haze*vec3(.72,.57,.49);
float ray=pow(max(0.0,sin((d.x-d.y*.77)*46.0+1.8)),7.0)*glow*.042;
sky+=ray*vec3(.8,.57,.28);
ALBEDO=sky;
}"""
	var sm:=ShaderMaterial.new()
	sm.shader=shader
	sky.material_override=sm
	sky.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(sky)
