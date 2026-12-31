extends Node3D
## Original lightweight, fully volumetric dove model. Shared meshes, articulated
## shoulders and wrists; no sprites, billboards, geometric "V" or cone wings.
static var _body_mesh: ArrayMesh
static var _inner_meshes: Array[ArrayMesh] = []
static var _outer_meshes: Array[ArrayMesh] = []
static var _plumage: StandardMaterial3D
static var legacy_unindexed_mesh_review:=false

var _shoulders: Array[Node3D] = []
var _wrists: Array[Node3D] = []
var _index := 0
var _radius := 28.0
var _height := 12.0
var _heading_offset := 0.0

func configure(index: int) -> void:
	_index = index
	_radius = 28.0 + float(index % 3) * 3.0
	_height = 12.5 + float(index % 4) * 1.2
	_heading_offset = float(index) * .68
	name = "Dove%02d" % index
	if _body_mesh == null:
		_create_models()
	_add_mesh(self, _body_mesh, "FeatheredBody")
	for side in [-1, 1]:
		var shoulder := Node3D.new()
		shoulder.name = "WingLeft" if side < 0 else "WingRight"
		shoulder.position = Vector3(side*.062, .028, -.012)
		add_child(shoulder)
		_shoulders.append(shoulder)
		var i: int = 0 if side < 0 else 1
		_add_mesh(shoulder, _inner_meshes[i], "SecondaryFeathers")
		var wrist := Node3D.new()
		wrist.name = "Wrist"
		wrist.position = Vector3(side*.182, -.008, -.011)
		shoulder.add_child(wrist)
		_wrists.append(wrist)
		_add_mesh(wrist, _outer_meshes[i], "PrimaryFeathers")
	# Modest size variation, true dove-sized animals in real metres.
	scale = Vector3.ONE * (.79 + float(index % 4) * .035)
	flight_at(0.0)

static func _add_mesh(parent: Node3D, mesh: ArrayMesh, node_name: String) -> void:
	var model := MeshInstance3D.new()
	model.name = node_name
	model.mesh = mesh
	# Tiny birds at altitude don't cast useful mobile shadow-map geometry.
	model.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(model)

func flight_at(time: float) -> void:
	if _shoulders.size() != 2:
		return
	# Individual, gently varying circuits through open air. A small flock
	# changes spacing, altitude and relative heading instead of rigid formation.
	var a := time * (.255 + float(_index % 3)*.012) + _heading_offset
	var wave := a*2.0 + _heading_offset
	var vx := _radius*cos(a)*(.255 + float(_index%3)*.012)
	var vz := -(_radius*.76)*sin(a)*(.255 + float(_index%3)*.012)
	var vy := .75*cos(wave)*2.0*(.255 + float(_index%3)*.012)
	position = Vector3(_radius*sin(a),_height + .75*sin(wave), 45.0+_radius*.76*cos(a))
	var velocity := Vector3(vx,vy,vz)
	# Godot's -Z points down the beak. Roll into the turn, pitch with ascent.
	rotation = Vector3(asin(clampf(velocity.normalized().y,-.35,.35)), atan2(-vx,-vz), -.21+.065*sin(wave))
	# Periodic bursts of 3.4 Hz flaps, then soaring. Smooth transitions mean
	# the feathers relax into extended, slightly upturned wings before gliding.
	var burst := fposmod(time + float(_index)*.53, 4.2)
	var effort := smoothstep(.1,.54,burst) * (1.0-smoothstep(2.55,3.02,burst))
	var phase := time*TAU*3.4 + float(_index)*.89
	var stroke := sin(phase)
	var elbow := sin(phase-.7)
	for i in 2:
		var side: float = -1.0 if i == 0 else 1.0
		_shoulders[i].rotation = Vector3(.03*effort*cos(phase), side*(.055+.12*effort*(.5+.5*stroke)), side*(.11+.61*effort*stroke))
		_wrists[i].rotation = Vector3(.05*effort*elbow, side*(.05+.20*effort*(.5+.5*stroke)), side*(.07+.43*effort*elbow))

static func _tool() -> SurfaceTool:
	if _plumage == null:
		_plumage = StandardMaterial3D.new()
		_plumage.vertex_color_use_as_albedo = true
		_plumage.roughness = .83
		_plumage.cull_mode = BaseMaterial3D.CULL_BACK
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.set_material(_plumage)
	return st

static func _vertex(st: SurfaceTool, pos: Vector3, col: Color, normal: Vector3) -> void:
	st.set_color(col)
	st.set_normal(normal.normalized())
	st.add_vertex(pos)

## Build a closed, softly rounded loft from a tapered central spine. Every
## point in the cross-section is actual geometry, with analytic normals.
## The feather tips remain rounded; no planar planes or billboard silhouettes.
static func _loft(st: SurfaceTool, start: Vector3, finish: Vector3, half_width: float, half_thickness: float, col: Color, tip: Color, rings: int=8, sides: int=10, feather: bool=false) -> void:
	var axis := (finish-start).normalized()
	var across := axis.cross(Vector3.UP).normalized()
	if across.length_squared() < .1:
		across = Vector3.RIGHT
	var up := across.cross(axis).normalized()
	var vertices: Array[Vector3] = []
	var normals: Array[Vector3] = []
	var colors: Array[Color] = []
	for r in range(rings+1):
		var t := float(r)/float(rings)
		var envelope:float = pow(maxf(0.0,sin(PI*t)),.66)
		if feather:
			# broad rounded vane with the narrow quill that widens near root,
			# then tapers organically towards the primary feather tip.
			envelope *= lerpf(1.29,.62,t)
		for j in sides:
			var angle := TAU*float(j)/float(sides)
			var u := cos(angle)
			var v := sin(angle)
			var arch := sin(PI*t)*(.006 if feather else .002)
			vertices.append(start.lerp(finish,t) + across*u*half_width*envelope + up*(v*half_thickness*envelope+arch))
			var n := across*u/maxf(half_width,.001)+up*v/maxf(half_thickness,.001)
			n += axis*(-cos(PI*t))*3.0
			normals.append(n.normalized())
			# darker dorsal plumage, light belly and feather edge.
			var shade := .94+.08*(-v)+.08*absf(u)
			var colour := col.lerp(tip,smoothstep(.45,1.0,t))*shade
			colour.a=1.0
			colors.append(colour)
	for r in rings:
		for j in sides:
			var i0:=r*sides+j
			var i1:=r*sides+(j+1)%sides
			var i2:=(r+1)*sides+j
			var i3:=(r+1)*sides+(j+1)%sides
			for ix in [i0,i1,i2,i1,i3,i2]:
				_vertex(st,vertices[ix],colors[ix],normals[ix])

static func _build_body() -> ArrayMesh:
	var st := _tool()
	var ash:=Color(.48,.50,.52)
	var cream:=Color(.62,.63,.60)
	var neck:=Color(.32,.39,.41)
	var dark:=Color(.25,.27,.29)
	# Volumetric tapered breast, neck and rounded head, aligned along -Z.
	_loft(st,Vector3(0,.006,-.108),Vector3(0,-.004,.153),.073,.079,ash,cream,12,16)
	_loft(st,Vector3(0,.021,-.035),Vector3(0,.078,-.152),.052,.053,ash,neck,10,14)
	_loft(st,Vector3(0,.080,-.106),Vector3(0,.085,-.199),.045,.042,neck,ash,10,16)
	_loft(st,Vector3(0,.076,-.19),Vector3(0,.075,-.234),.013,.011,Color(.30,.28,.25),dark,6,10)
	# Cere and small copper eyes. Eye volumes, not printed dots.
	_loft(st,Vector3(0,.086,-.18),Vector3(0,.089,-.201),.013,.010,cream,cream,5,10)
	for side in [-1,1]:
		var eye_pos := Vector3(side*.038,.098,-.173)
		_loft(st,eye_pos+Vector3(-.006,0,0),eye_pos+Vector3(.006,0,0),.008,.009,Color(.28,.14,.065),Color(.46,.27,.10),5,10)
		_loft(st,eye_pos+Vector3(side*.004,0,-.001),eye_pos+Vector3(side*.009,0,-.001),.004,.005,Color(.035,.026,.02),Color(.035,.026,.02),5,8)
		# Folded feet beneath breast in flight, held tight to the body.
		_loft(st,Vector3(side*.028,-.059,.03),Vector3(side*.034,-.062,.086),.008,.007,Color(.43,.25,.22),Color(.26,.20,.18),6,8)
	# Layered fanned tail with overlapping steering feathers.
	for i in 7:
		var fan := float(i-3)/3.0
		_loft(st,Vector3(fan*.019,.001,.09),Vector3(fan*.060,-.016,.235-absf(fan)*.031),.018,.005,ash,dark,5,8,true)
	if not legacy_unindexed_mesh_review:st.index()
	return st.commit()

static func _build_inner(side: float) -> ArrayMesh:
	var st := _tool()
	var ash:=Color(.45,.48,.51)
	var pale:=Color(.58,.60,.60)
	var band:=Color(.26,.29,.31)
	# Sculpted upper arm and elbow. The wing chord is not cylindrical;
	# leading edge convex, then scalloped trailing edge via secondary vanes.
	_loft(st,Vector3.ZERO,Vector3(side*.192,-.005,-.012),.052,.023,ash,pale,9,12)
	for i in 8:
		var f:=float(i)/7.0
		var x:=.009+f*.173
		var z:=.008+f*.017
		var endpoint:=Vector3(side*(x+.022),-.011,z+.098-f*.018)
		_loft(st,Vector3(side*x,-.003,z-.020),endpoint,.019,.006,ash,band,5,6,true)
	# Rows of coverts form a subtle dark wing bar and conceal the quills.
	for i in 7:
		var f:=float(i)/6.0
		var x:=.013+f*.171
		_loft(st,Vector3(side*x,.014,-.023),Vector3(side*(x+.019),.010,.035+.009*f),.017,.006,pale,band,4,6,true)
	if not legacy_unindexed_mesh_review:st.index()
	return st.commit()

static func _build_outer(side: float) -> ArrayMesh:
	var st := _tool()
	var ash:=Color(.42,.45,.48)
	var dark:=Color(.22,.25,.27)
	var pale:=Color(.54,.56,.57)
	# Actual pointed, staggered primary feather tips (dove-like planform).
	_loft(st,Vector3.ZERO,Vector3(side*.122,0,.007),.038,.014,ash,pale,8,10)
	for i in 10:
		var f:=float(i)/9.0
		var x:=f*.128
		var tip_x:=.055+f*.186
		var trailing:=.101-f*.045
		_loft(st,Vector3(side*x,.0,-.015+f*.005),Vector3(side*tip_x,-.008,trailing),.017,.005,ash,dark,5,6,true)
	for i in 8:
		var f:=float(i)/7.0
		_loft(st,Vector3(side*f*.119,.009,-.024),Vector3(side*(.024+f*.145),.007,.038-f*.008),.014,.004,pale,ash,4,6,true)
	if not legacy_unindexed_mesh_review:st.index()
	return st.commit()

static func _create_models() -> void:
	_body_mesh = _build_body()
	for side in [-1.0,1.0]:
		_inner_meshes.append(_build_inner(side))
		_outer_meshes.append(_build_outer(side))
