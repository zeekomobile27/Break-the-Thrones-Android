extends Node3D
## Purely visual fantasy-game equipment and animation. No damage, hits,
## network traffic, inventory or real-world weapon simulation.
static var _bow_meshes:Dictionary={}
static var _arrow_meshes:Dictionary={}
static var _quiver_meshes:Dictionary={}
static var _string_mesh:CylinderMesh
var bow:MeshInstance3D
var string_top:MeshInstance3D
var string_bottom:MeshInstance3D
var arrow:MeshInstance3D
var quiver:MeshInstance3D
var equipped_weight:=0.0
var upper_tip:Marker3D
var lower_tip:Marker3D
var grip:Marker3D
var last_time:=-1.0
var launch:=Vector3.ZERO
var previous_nock:=Vector3.ZERO
var previous_had_nock:=false
var shot_count:=0
var _slot:=0
var _bow_forward:=Vector3.BACK
const DRAW_READY:=0.32
const RELEASE:=1.18
const TRAVEL_END:=1.60
const BOW_HALF:=.49

func setup(which:int)->void:
	_slot=which
	name="LocalHeroArcheryVisual"
	if not _bow_meshes.has(which):_bow_meshes[which]=_make_bow(which)
	if not _arrow_meshes.has(which):_arrow_meshes[which]=_make_arrow(which)
	if not _quiver_meshes.has(which):_quiver_meshes[which]=_make_quiver(which)
	quiver=_instance(_quiver_meshes[which],"OrnateBackQuiver")
	bow=_instance(_bow_meshes[which],"OrnateHeroBow")
	grip=Marker3D.new()
	grip.name="BowGrip"
	bow.add_child(grip)
	upper_tip=Marker3D.new()
	upper_tip.name="BowUpperTip"
	bow.add_child(upper_tip)
	upper_tip.position=_bow_point(1.0)
	lower_tip=Marker3D.new()
	lower_tip.name="BowLowerTip"
	bow.add_child(lower_tip)
	lower_tip.position=_bow_point(-1.0)
	if _string_mesh==null:
		_string_mesh=CylinderMesh.new()
		_string_mesh.top_radius=.0025
		_string_mesh.bottom_radius=.0025
		_string_mesh.height=1.0
		_string_mesh.radial_segments=5
		_string_mesh.rings=1
		_string_mesh.material=_mat(Color("#d6c5aa"),false)
	string_top=_instance(_string_mesh,"UpperVisualBowstring")
	string_bottom=_instance(_string_mesh,"LowerVisualBowstring")
	arrow=_instance(_arrow_meshes[which],"LocalDecorativeArrow")
	arrow.hide()

func _instance(mesh:Mesh,label:String)->MeshInstance3D:
	var obj:=MeshInstance3D.new()
	obj.name=label
	obj.mesh=mesh
	obj.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(obj)
	return obj

static func _mat(tint:Color,glow:bool)->StandardMaterial3D:
	var m:=StandardMaterial3D.new()
	m.albedo_color=tint
	m.roughness=.72
	if glow:
		m.emission_enabled=true
		m.emission=tint
		m.emission_energy_multiplier=1.15
	return m

static func _palette(which:int)->Array[Color]:
	match which:
		0:return [Color("#3b241e"),Color("#c79b4e"),Color("#ff8d29")]
		1:return [Color("#352a45"),Color("#b99a57"),Color("#ab589d")]
		2:return [Color("#3f464f"),Color("#b1b7c0"),Color("#67bfff")]
		_:return [Color("#214e56"),Color("#caa45f"),Color("#55c8cf")]

static func _bow_point(t:float)->Vector3:
	# Exaggerated ornamental silhouette for readability at the village zoom.
	var u:=absf(t)
	return Vector3(0,t*BOW_HALF,-.24*sin(u*PI*.65)*sin(u*PI*.65)+.045*pow(u,8.0))

static func _make_bow(which:int)->ArrayMesh:
	var colors:=_palette(which)
	var mesh:=ArrayMesh.new()
	var wood:=SurfaceTool.new()
	var metal:=SurfaceTool.new()
	wood.begin(Mesh.PRIMITIVE_TRIANGLES)
	metal.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in 40:
		var a:float=float(i)/20.0-1.0
		var b:float=float(i+1)/20.0-1.0
		var pa:=_bow_point(a)
		var pb:=_bow_point(b)
		var th_a:float=.016+.012*(1.0-absf(a))
		var th_b:float=.016+.012*(1.0-absf(b))
		var band:=absf(a)<.16 or i%8==0 or i%8==1 or absf(a)>.9
		var st:SurfaceTool=metal if band else wood
		var tint:Color=colors[1] if band else colors[0]
		for j in 8:
			var p:=TAU*float(j)/8.0
			var q:=TAU*float(j+1)/8.0
			var ra:=Vector3(cos(p),0,sin(p))
			var rb:=Vector3(cos(q),0,sin(q))
			_quad(st,pa+ra*th_a,pb+ra*th_b,pb+rb*th_b,pa+rb*th_a,tint)
	wood.generate_normals()
	wood.set_material(_mat(colors[0],false))
	wood.commit(mesh)
	metal.generate_normals()
	var trim:=_mat(colors[1],false)
	trim.metallic=.36
	trim.roughness=.40
	metal.set_material(trim)
	metal.commit(mesh)
	# Distinct jewel in the grip, small and original; no added texture loads.
	var jewel:=SurfaceTool.new()
	var c:=colors[2]
	jewel.begin(Mesh.PRIMITIVE_TRIANGLES)
	var corners:=[Vector3(.035,0,0),Vector3(0,.055,0),Vector3(-.035,0,0),Vector3(0,-.055,0)]
	for i in 4:
		for p in [corners[i],corners[(i+1)%4],Vector3(0,0,.047)]:
			jewel.add_vertex(p)
	jewel.generate_normals()
	jewel.set_material(_mat(c,which in [0,2]))
	jewel.commit(mesh)
	return mesh

static func _quad(st:SurfaceTool,a:Vector3,b:Vector3,c:Vector3,d:Vector3,tint:Color)->void:
	for p in [a,b,c,a,c,d]:
		st.set_color(tint)
		st.add_vertex(p)

static func _make_quiver(which:int)->ArrayMesh:
	# Small ornate painted equipment silhouette. One shared mesh and two
	# materials, no particles, lights, physics or separate arrow actors.
	var colors:=_palette(which)
	var mesh:=ArrayMesh.new()
	var leather:=SurfaceTool.new()
	var trim:=SurfaceTool.new()
	leather.begin(Mesh.PRIMITIVE_TRIANGLES)
	trim.begin(Mesh.PRIMITIVE_TRIANGLES)
	for j in 12:
		var a:=TAU*float(j)/12.0
		var b:=TAU*float(j+1)/12.0
		var va:=Vector3(cos(a),0,sin(a))
		var vb:=Vector3(cos(b),0,sin(b))
		_quad(leather,va*.058-Vector3.UP*.26,vb*.058-Vector3.UP*.26,vb*.078+Vector3.UP*.23,va*.078+Vector3.UP*.23,colors[0])
		for y in [-.24,-.17,.19,.23]:
			var r:=.081 if y>.0 else .062
			_quad(trim,va*r+Vector3.UP*y,vb*r+Vector3.UP*y,vb*r+Vector3.UP*(y+.020),va*r+Vector3.UP*(y+.020),colors[1])
	# A few stylized protruding feather silhouettes read as arrows on a
	# distant map. Their bases remain entirely inside the decorative case.
	for q in 4:
		var x:=.035*cos(float(q)*TAU/4.0)
		var z:=.035*sin(float(q)*TAU/4.0)
		var p:=Vector3(x,.15,z)
		var top:=p+Vector3.UP*(.34+.019*float(q%2))
		for side in [Vector3.RIGHT,Vector3.FORWARD]:
			_quad(trim,p-side*.006,top-side*.006,top+side*.006,p+side*.006,colors[1])
			_quad(leather,top-Vector3.UP*.12,top-Vector3.UP*.035+side*.031,top-side*.006,top-Vector3.UP*.12-side*.006,colors[0])
	leather.generate_normals()
	var leather_mat:=_mat(colors[0].lightened(.08),false)
	leather_mat.cull_mode=BaseMaterial3D.CULL_DISABLED
	leather.set_material(leather_mat)
	leather.commit(mesh)
	trim.generate_normals()
	var trim_mat:=_mat(colors[1],false)
	trim_mat.cull_mode=BaseMaterial3D.CULL_DISABLED
	trim.set_material(trim_mat)
	trim.commit(mesh)
	return mesh

static func _make_arrow(which:int)->ArrayMesh:
	var colors:=_palette(which)
	var mesh:=ArrayMesh.new()
	var st:=SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var material:=StandardMaterial3D.new()
	material.vertex_color_use_as_albedo=true
	material.albedo_color=colors[1].lightened(.25)
	material.roughness=.58
	material.cull_mode=BaseMaterial3D.CULL_DISABLED
	for i in 6:
		var a:=TAU*float(i)/6.0
		var b:=TAU*float(i+1)/6.0
		var r:=Vector3(cos(a),sin(a),0)*.009
		var s:=Vector3(cos(b),sin(b),0)*.009
		_quad(st,r,r+Vector3.BACK*.66,s+Vector3.BACK*.66,s,colors[1])
	# Gold, silver or amber illustrated arrowhead and feather silhouette.
	for i in 3:
		var a:=TAU*float(i)/3.0
		var b:=TAU*float(i+1)/3.0
		var r:=Vector3(cos(a),sin(a),0)*.033
		var s:=Vector3(cos(b),sin(b),0)*.033
		for p in [Vector3.BACK*.79,r+Vector3.BACK*.64,s+Vector3.BACK*.64]:
			st.set_color(colors[1]);st.add_vertex(p)
		var u:=r.normalized()
		_quad(st,u*.009+Vector3.BACK*.035,u*.046+Vector3.BACK*.085,u*.035+Vector3.BACK*.20,u*.009+Vector3.BACK*.23,colors[2])
	st.generate_normals()
	st.set_material(material)
	st.commit(mesh)
	if which in [0,2]:
		# A luminous accent belongs to this decorative arrow only, not a
		# costly light or particle system.
		var fx:=SurfaceTool.new()
		fx.begin(Mesh.PRIMITIVE_TRIANGLES)
		for side in [-1.0,1.0]:
			for p in [Vector3(side*.012,0,.12),Vector3(side*.012,0,.71),Vector3(0,0,.77)]:
				fx.add_vertex(p)
		fx.set_material(_mat(colors[2],true))
		fx.generate_normals()
		fx.commit(mesh)
	return mesh

func _segment(obj:MeshInstance3D,a:Vector3,b:Vector3)->void:
	var diff:=b-a
	var length:=maxf(diff.length(),.0001)
	var q:=Quaternion(Vector3.UP,diff/length)
	obj.global_transform=Transform3D(Basis(q)*Basis.from_scale(Vector3(1,length,1)),(a+b)*.5)

func _orient(heading:Vector3,up:Vector3)->Basis:
	var z:=heading.normalized()
	var y:=(up-z*up.dot(z)).normalized()
	if y.length_squared()<.01:y=Vector3.UP
	var x:=y.cross(z).normalized()
	return Basis(x,y,z).orthonormalized()

func sync(bow_hand:Vector3,draw_hand:Vector3,heading:Vector3,aiming:bool,time_:float,target:Vector3,back_pose:Transform3D,quiver_pose:Transform3D,weight:float)->void:
	# Attach the bow to a chest-following back pose during travel, and to
	# the measured skinned palm when equipped. The quiver is never in hand.
	equipped_weight=clampf(weight,0.0,1.0)
	quiver.global_transform=quiver_pose
	_bow_forward=heading.normalized()
	var ready:=aiming and time_>=DRAW_READY and time_<RELEASE
	var lift:=smoothstep(.08,.36,time_)*(1.0-smoothstep(1.57,2.07,time_)) if aiming else 0.0
	var up:=Vector3.UP.lerp((Vector3.UP*.72+_bow_forward*.69).normalized(),1.0-lift)
	var hand_pose:=Transform3D(_orient(_bow_forward,up),bow_hand)
	bow.global_transform=back_pose.interpolate_with(hand_pose,equipped_weight)
	var idle_nock:=bow.to_global(Vector3(0,0,_bow_point(1.0).z))
	var nock:=draw_hand if ready else idle_nock
	_segment(string_top,upper_tip.global_position,nock)
	_segment(string_bottom,lower_tip.global_position,nock)
	if not aiming:
		arrow.hide()
		last_time=-1.0
		previous_had_nock=false
		return
	if time_<last_time:
		previous_had_nock=false
		last_time=-1.0
	if ready:
		var direction:Vector3=(bow_hand-nock).normalized()
		if direction.length_squared()<.01:direction=_bow_forward
		arrow.global_transform=Transform3D(_orient(direction,Vector3.UP),nock)
		arrow.show()
		previous_nock=nock
		previous_had_nock=true
	elif time_>=RELEASE and time_<=TRAVEL_END:
		if last_time<RELEASE:
			launch=previous_nock if previous_had_nock else bow_hand-_bow_forward*.32
			shot_count+=1
		var t:=clampf((time_-RELEASE)/(TRAVEL_END-RELEASE),0.0,1.0)
		var endpoint:=target if target.is_finite() else bow_hand+_bow_forward*2.5
		var p:=launch.lerp(endpoint,t)+Vector3.UP*(.20*sin(t*PI))
		var dir:Vector3=(endpoint-launch).normalized()
		if dir.length_squared()<.01:dir=_bow_forward
		arrow.global_transform=Transform3D(_orient(dir,Vector3.UP),p)
		arrow.show()
	else:
		arrow.hide()
	last_time=time_
