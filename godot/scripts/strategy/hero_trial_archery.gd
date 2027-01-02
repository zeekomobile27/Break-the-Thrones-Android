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
var hanger:Array[MeshInstance3D]=[]
var equipped_weight:=0.0
var upper_tip:Marker3D
var lower_tip:Marker3D
var grip:Marker3D
var last_time:=-1.0
var launch:=Vector3.ZERO
var previous_nock:=Vector3.ZERO
var previous_had_nock:=false
var shot_count:=0
var impact_count:=0
var roof_mode:=false
var fire_trail:CPUParticles3D
var smoke_trail:CPUParticles3D
static var _trail_meshes:Array[QuadMesh]=[]
var _slot:=0
var _bow_forward:=Vector3.BACK
var _split_string:=true
const DRAW_READY:=0.32
const RELEASE:=1.18
const TRAVEL_END:=1.60
const BOW_HALF:=.49

func setup(which:int,roof_fire:bool=false)->void:
	roof_mode=roof_fire
	_slot=which
	name="LocalHeroArcheryVisual"
	if not _bow_meshes.has(which):_bow_meshes[which]=_make_bow(which)
	if not _arrow_meshes.has(which):_arrow_meshes[which]=_make_arrow(which)
	if not _quiver_meshes.has(which):_quiver_meshes[which]=_make_quiver(which)
	quiver=_instance(_quiver_meshes[which],"OrnateBeltQuiver")
	bow=_instance(_bow_meshes[which],"OrnateHeroBow")
	# A small actual leather sling, not an unattached floating bow. No
	# physics, light, shader effects or separate material per frame.
	var leather:=BoxMesh.new()
	leather.size=Vector3(.042,1.0,.018)
	leather.material=_mat(_palette(which)[0].lerp(Color("#201a15"),.2),false)
	for segment in 2:
		var strap:=_instance(leather,"ShoulderBowHanger_%d"%segment)
		hanger.append(strap)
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
	string_top.reparent(bow,false)
	string_bottom.reparent(bow,false)
	_set_string(false,Vector3.ZERO)
	arrow=_instance(_arrow_meshes[which],"LocalDecorativeArrow")
	arrow.hide()
	if roof_mode:_prepare_trails()

func _prepare_trails()->void:
	if _trail_meshes.is_empty():
		var factory:=preload("res://scripts/strategy/house_practice_fire.gd").new()
		var fire_texture:Texture2D=factory._texture(true)
		var smoke_texture:Texture2D=factory._texture(false)
		_trail_meshes.append(factory._particle_mesh(fire_texture,Vector2(.20,.46)))
		_trail_meshes.append(factory._particle_mesh(smoke_texture,Vector2(.38,.38)))
		factory.free()
	for i in 2:
		var p:=CPUParticles3D.new()
		p.name="FlyingEmberTrail" if i==0 else "FlyingBlackSmokeTrail"
		p.amount=10 if i==0 else 12
		p.lifetime=.25 if i==0 else .55
		p.local_coords=false
		p.emitting=false
		p.direction=Vector3.UP
		p.spread=28
		p.gravity=Vector3(0,.55,0)
		p.initial_velocity_min=.18
		p.initial_velocity_max=.6
		p.scale_amount_min=.65
		p.scale_amount_max=1.15
		var grad:=Gradient.new()
		grad.colors=PackedColorArray([Color(1,1,1,.9),Color(1,1,1,.64),Color(1,1,1,0)]) if i==0 else PackedColorArray([Color(.48,.45,.43,.65),Color(.55,.52,.49,.48),Color(1,1,1,0)])
		grad.offsets=PackedFloat32Array([0,.34,1])
		p.color_ramp=grad
		p.mesh=_trail_meshes[i]
		p.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(p)
		if i==0:fire_trail=p
		else:smoke_trail=p

func _trails(active:bool,at:Vector3=Vector3.ZERO)->void:
	if not roof_mode:return
	for p in [fire_trail,smoke_trail]:
		if active:p.global_position=at
		if p.emitting!=active:p.emitting=active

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
	# Belt loops and two narrow leather hangers integrated into the
	# same mesh surface. The collar is attached to the hip anchor.
	for side in [-1.0,1.0]:
		var sign_x:float=side
		_quad(leather,Vector3(sign_x*.052,.10,-.055),Vector3(sign_x*.132,.17,-.055),Vector3(sign_x*.132,.20,.035),Vector3(sign_x*.052,.13,.035),colors[0])
		_quad(trim,Vector3(sign_x*.105,.15,-.057),Vector3(sign_x*.124,.17,-.057),Vector3(sign_x*.124,.20,.037),Vector3(sign_x*.105,.18,.037),colors[1])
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

func _string_span(a:Vector3,b:Vector3)->Transform3D:
	var diff:=b-a
	var length:=maxf(diff.length(),.0001)
	var q:=Quaternion(Vector3.UP,diff/length)
	return Transform3D(Basis(q)*Basis.from_scale(Vector3(1,length,1)),(a+b)*.5)

func _set_string(tensioned:bool,nock:Vector3)->void:
	if tensioned!=_split_string:
		_split_string=tensioned
		string_bottom.visible=tensioned
		if not tensioned:
			# At rest both halves are collinear. The bow carries one
			# fixed cylinder with the same endpoints and radius.
			string_top.transform=_string_span(lower_tip.position,upper_tip.position)
	if tensioned:
		var local_nock:=bow.to_local(nock)
		string_top.transform=_string_span(upper_tip.position,local_nock)
		string_bottom.transform=_string_span(lower_tip.position,local_nock)

func sync_hanger(shoulder:Vector3,opposite:Vector3,heading:Vector3)->void:
	if hanger.size()!=2:return
	# Connect the actual bent upper limb of the bow to the near shoulder
	# and the grip to the far garment anchor; nothing floats off the hero.
	var visible_now:=equipped_weight<.15
	for strap in hanger:strap.visible=visible_now
	if not visible_now:return
	var a:=bow.to_global(_bow_point(.47))
	var b:=bow.to_global(_bow_point(-.10))
	for i in 2:
		var start:=shoulder if i==0 else opposite
		var end:=a if i==0 else b
		var d:=end-start
		var y:=d.normalized()
		var x:=y.cross(heading).normalized()
		if x.length_squared()<.1:x=y.cross(Vector3.RIGHT).normalized()
		var z:=x.cross(y).normalized()
		hanger[i].global_transform=Transform3D(Basis(x,y*d.length(),z),(start+end)*.5)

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
	if roof_mode and aiming:_bow_forward=(_bow_forward+Vector3.UP*.46).normalized()
	var flight_end:=1.94 if roof_mode else TRAVEL_END
	var ready:=aiming and time_>=DRAW_READY and time_<RELEASE
	var lift:=smoothstep(.08,.36,time_)*(1.0-smoothstep(1.57,2.07,time_)) if aiming else 0.0
	var up:=Vector3.UP.lerp((Vector3.UP*.72+_bow_forward*.69).normalized(),1.0-lift)
	var hand_pose:=Transform3D(_orient(_bow_forward,up),bow_hand)
	bow.global_transform=back_pose.interpolate_with(hand_pose,equipped_weight)
	var nock:=draw_hand
	_set_string(ready,nock)
	if not aiming:
		_trails(false)
		arrow.hide()
		last_time=-1.0
		previous_had_nock=false
		return
	if last_time>=RELEASE and last_time<flight_end and (time_>=flight_end or time_<last_time):
		impact_count+=1
	if time_<last_time:
		previous_had_nock=false
		last_time=-1.0
	if ready:
		_trails(false)
		var direction:Vector3=(bow_hand-nock).normalized()
		if direction.length_squared()<.01:direction=_bow_forward
		arrow.global_transform=Transform3D(_orient(direction,Vector3.UP),nock)
		arrow.show()
		previous_nock=nock
		previous_had_nock=true
	elif time_>=RELEASE and time_<=flight_end:
		if last_time<RELEASE:
			launch=previous_nock if previous_had_nock else bow_hand-_bow_forward*.32
			if roof_mode:launch+=arrow.global_transform.basis.z.normalized()*.79 if previous_had_nock else _bow_forward*.79
			shot_count+=1
		var t:=clampf((time_-RELEASE)/(flight_end-RELEASE),0.0,1.0)
		var endpoint:=target if target.is_finite() else bow_hand+_bow_forward*2.5
		var arc:=maxf(2.3,endpoint.distance_to(launch)*.30) if roof_mode else .20
		var p:=launch.lerp(endpoint,t)+Vector3.UP*(arc*sin(t*PI))
		var dir:Vector3=(endpoint-launch+Vector3.UP*(arc*PI*cos(t*PI))).normalized() if roof_mode else (endpoint-launch).normalized()
		if dir.length_squared()<.01:dir=_bow_forward
		arrow.global_transform=Transform3D(_orient(dir,Vector3.UP),p-dir*.79 if roof_mode else p)
		arrow.show()
		_trails(true,p)
	else:
		_trails(false)
		arrow.hide()
	last_time=time_
