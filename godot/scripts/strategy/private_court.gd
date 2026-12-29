extends Node3D
## The private courtyard is purely a detailed scene of the authoritative land
## receipt. Its geometry and ambient inhabitants never create resources or
## override server ownership. The same five keep meshes also appear on the map.
const WATER=preload("res://scripts/strategy/royal_water.gd")
var court_residents:Array[Dictionary]=[]
const COURT=preload("res://art/world/referenceprivatecourt.glb")
var village: Node3D
var regions: Dictionary={}
var labels:Array[Dictionary]=[]
var keep_root: Node3D
var crop_root: Node3D
var loaded_tier:=-1
var loaded_farm:=-1
var loaded_expanded:=false
var water:MeshInstance3D
var keep_box:=AABB(Vector3(-4,0,-14),Vector3(8,9,8))

func setup(host:Node3D) -> void:
	village=host
	name="PrivateCastleCourtyard"
	var terrain:Node3D=village._module(village.STRATEGY_TERRAIN,self,Vector3.ZERO)
	village._disable_terrain_shadow_cast(terrain)
	village._apply_landscape_material(terrain)
	village._module(COURT,self,Vector3.ZERO)
	# Garden/orchard is landscape decoration only. Low crop models are built
	# separately and exclusively follow the farm tier acknowledged by server.
	for x in [-10.5,-5.3]:
		for z in [-10.6,-5.9]:
			village._module(village.REFERENCE_TREE,self,Vector3(x,0,z),Vector3.ONE*.65,(x+z)*.18)
			village._module(village.REFERENCE_SHRUB,self,Vector3(x+1.0,0,z+1),Vector3.ONE*.43,z*.2)
	for x in [-11.2,11.1]:
		for z in [-12.5,12.6]:
			village._module(village.PALM_LOD,self,Vector3(x,0,z),Vector3.ONE*.8,z*.24)
	for at in [Vector3(-5.8,0,-2.5),Vector3(5.9,0,-2.9),Vector3(7.0,0,10)]:
		village._module(village.CLAY_POT,self,at,Vector3.ONE*1.15)
	village._module(village.WELL,self,Vector3(4.15,0,1.2),Vector3.ONE*.8)
	village._module(village.DATES,self,Vector3(-6.0,0,-.65),Vector3.ONE*.54)
	village._module(village.GRAINS,self,Vector3(6.45,0,8.4),Vector3.ONE*.58)
	_make_river()
	_make_gardens()
	_make_fountain()

	keep_root=Node3D.new()
	keep_root.name="ReceiptCastleKeep"
	keep_root.position=Vector3(0,.26,-9.7)
	add_child(keep_root)
	crop_root=Node3D.new()
	crop_root.name="ReceiptFarmCrops"
	add_child(crop_root)
	regions={
		"keep":keep_box,
		"farm":AABB(Vector3(-11.2,0,1.4),Vector3(6.6,.9,11.7)),
		"orchard":AABB(Vector3(-12.5,0,-12.8),Vector3(9.7,4.7,10.1)),
		"mine":AABB(Vector3(5.15,0,-12.25),Vector3(6.5,3.3,7.5)),
		"fountain":AABB(Vector3(-1.9,0,5.4),Vector3(3.8,2.2,3.8)),
		"gate":AABB(Vector3(-3.4,0,14.4),Vector3(6.8,4.7,1.5)),
	}
	_add_label("farm","المزارع","Farms",Vector3(-8.1,1.35,9.5))
	_add_label("orchard","البستان","Orchard",Vector3(-8.0,3.8,-6.0))
	_add_label("mine","منجم الذهب","Gold mine",Vector3(8.15,3.0,-7.1))
	_add_label("keep","القلعة","Castle",Vector3(0,3.35,-9.7))
	# Dedicated roles, never shared paths through props. The west farm
	# worker occupies a bare aisle between crop rows; the east pedestrian
	# has an isolated strip entirely clear of fountain, pots and stalls.
	_add_resident("walk",Vector3(2.75,.12,4.0),PI,0)
	_add_resident("farm",Vector3(-8.70,.20,7.2),PI*.5,1)
	_add_resident("orchard",Vector3(-9.45,.12,-6.25),-PI*.5,2)
	_add_resident("sort",Vector3(6.48,.12,5.80),PI*.5,0)
	_make_sorting_station()
	village._filter_materials(self)

func _add_resident(role:String,at:Vector3,heading:float,appearance:int)->void:
	var person:Node3D=village.RESIDENT.new()
	person.model_path="res://art/character/reference_resident.glb"
	if not person.load_character({"face":"face%02d"%(appearance+1),"clothing":"robe%02d"%(appearance+1)}):
		person.free()
		return
	person.name="EstateResident_"+role
	add_child(person)
	person.position=at
	person.rotation.y=heading
	var record:Dictionary={"node":person,"role":role,"clock":float(appearance)*.62,"speed":0.0}
	if role=="walk":
		record.route=[at,Vector3(2.75,.12,10.9)]
		record.target=1
		record.speed=1.03
		record.pause=0.0
	else:
		var sk:=person.find_children("*","Skeleton3D",true,false)[0] as Skeleton3D
		# Sample a real idle pose once, then procedurally pose actual rig
		# joints. Nothing spins the full mesh or fakes a sprite.
		person._animation.seek(.25,true)
		person._animation.stop(true)
		sk.force_update_all_bone_transforms()
		var base:Dictionary={}
		for i in sk.get_bone_count():base[i] = sk.get_bone_pose(i)
		record.skeleton=sk
		record.base=base
		record.affected=[]
		for name in ["root","spine05","spine04","spine03","spine02","neck01","upperleg01.L","upperleg01.R","lowerleg01.L","lowerleg01.R","foot.L","foot.R","upperarm01.L","upperarm01.R","lowerarm01.L","lowerarm01.R"]:
			record.affected.append(sk.find_bone(name))
		record.pose_tick=0.0
		record.feet={}
		for side in ["L","R"]:
			var foot:=sk.find_bone("foot."+side)
			record.feet[side]=sk.get_bone_global_pose(foot)
		record.work_enabled=role!="farm"
	court_residents.append(record)

func _process(delta:float)->void:
	if not is_visible_in_tree():return
	for r in court_residents:
		r.clock+=delta
		var person:Node3D=r.node
		if r.role!="walk":
			if r.work_enabled:
				r.pose_tick+=delta
				if r.pose_tick>=1.0/30.0:
					r.pose_tick=0.0
					_work_pose(r)
			continue
		var destination:Vector3=r.route[r.target]
		var d:=destination-person.position
		if d.length()<.025:
			r.target=(int(r.target)+1)%r.route.size()
			r.pause=.58
			person.set_motion(0)
			continue
		if r.pause>0.0:
			r.pause=maxf(0.0,float(r.pause)-delta)
			person.rotation.y=lerp_angle(person.rotation.y,atan2(d.x,d.z),1.0-exp(-8.0*delta))
			person.set_motion(0)
			continue
		var speed:=minf(float(r.speed),maxf(.18,d.length()*2.6))
		person.rotation.y=lerp_angle(person.rotation.y,atan2(d.x,d.z),1.0-exp(-7.0*delta))
		person.position+=d.normalized()*minf(speed*delta,d.length())
		person.set_motion(speed)

func _reset_work_pose(r:Dictionary)->void:
	var sk:Skeleton3D=r.skeleton
	for i in r.affected:
		var t:Transform3D=r.base[i]
		sk.set_bone_pose_position(i,t.origin)
		sk.set_bone_pose_rotation(i,t.basis.get_rotation_quaternion())
		sk.set_bone_pose_scale(i,t.basis.get_scale())
	sk.force_update_all_bone_transforms()

func _rotate_global(sk:Skeleton3D,bone:int,rotation:Quaternion)->void:
	var parent:=sk.get_bone_parent(bone)
	var parent_q:=Quaternion.IDENTITY if parent<0 else sk.get_bone_global_pose(parent).basis.orthonormalized().get_rotation_quaternion()
	sk.set_bone_pose_rotation(bone,(parent_q.inverse()*rotation*parent_q*sk.get_bone_pose_rotation(bone)).normalized())
	sk.force_update_all_bone_transforms()

func _aim_joint(sk:Skeleton3D,bone:int,next:int,want:Vector3)->void:
	var from:=sk.get_bone_global_pose(bone).origin
	var original:=sk.get_bone_global_pose(next).origin-from
	var direction:=want-from
	if original.length_squared()<.00001 or direction.length_squared()<.00001:return
	_rotate_global(sk,bone,Quaternion(original.normalized(),direction.normalized()))

func _limb_ik(sk:Skeleton3D,upper:int,lower:int,end:int,target:Vector3,pole:Vector3)->void:
	var start:=sk.get_bone_global_pose(upper).origin
	var a:=sk.get_bone_global_pose(lower).origin.distance_to(start)
	var b:=sk.get_bone_global_pose(end).origin.distance_to(sk.get_bone_global_pose(lower).origin)
	var v:=target-start
	if v.length_squared()<.00001:return
	var axis:=v.normalized()
	var length:=clampf(v.length(),absf(a-b)+.015,a+b-.015)
	var bend:Vector3=(pole-axis*pole.dot(axis)).normalized()
	if bend.length_squared()<.1:bend=axis.cross(Vector3.RIGHT).normalized()
	var along:float=(a*a+length*length-b*b)/(2.0*length)
	var side:=sqrt(maxf(.0001,a*a-along*along))
	var midpoint:=start+axis*along+bend*side
	_aim_joint(sk,upper,lower,midpoint)
	_aim_joint(sk,lower,end,start+axis*length)

func _work_pose(r:Dictionary)->void:
	var sk:Skeleton3D=r.skeleton
	_reset_work_pose(r)
	var t:float=r.clock
	if not r.work_enabled:
		# Untilled farms visibly remain empty; the caretaker waits beside
		# the bare land instead of repeating a pretend planting operation.
		return
	var crouch:=0.0
	var bend:=0.0
	var reach:=.5+.5*sin(t*1.7)
	if r.role=="farm":
		var phase:=fposmod(t,5.5)/5.5
		crouch=.23+.77*sin(PI*clampf(phase*1.13,0.0,1.0))
		bend=.40+.48*crouch
	elif r.role=="sort":
		bend=.14+.13*reach
	else:
		bend=.035+.045*reach
	var root_id:=sk.find_bone("root")
	var root_pose:Transform3D=r.base[root_id]
	sk.set_bone_pose_position(root_id,root_pose.origin+Vector3(0,-.49*crouch,-.075*crouch))
	sk.force_update_all_bone_transforms()
	for name in ["spine05","spine04","spine03","spine02"]:
		_rotate_global(sk,sk.find_bone(name),Quaternion(Vector3.RIGHT,bend*.25))
	# Feet stay anchored against the ground through the squat instead of
	# sliding down, and knees flex through the real rig.
	if crouch>0.0:
		for side in ["L","R"]:
			var foot_pose:Transform3D=r.feet[side]
			var foot:=sk.find_bone("foot."+side)
			_limb_ik(sk,sk.find_bone("upperleg01."+side),sk.find_bone("lowerleg01."+side),foot,foot_pose.origin,Vector3.FORWARD*-1.0)
			var now:=sk.get_bone_global_pose(foot).basis.orthonormalized().get_rotation_quaternion()
			_rotate_global(sk,foot,foot_pose.basis.orthonormalized().get_rotation_quaternion()*now.inverse())
	for side in ["L","R"]:
		var sgn:=1.0 if side=="L" else -1.0
		var hand_target:Vector3
		if r.role=="farm":
			# Alternating hands reach toward the real adjacent cultivated row.
			var local_reach:=.5+.5*sin(t*2.4+sgn*.9)
			hand_target=Vector3(sgn*.12,.88-.68*crouch+.045*local_reach,.36+.15*crouch+.08*local_reach)
		elif r.role=="sort":
			hand_target=Vector3(sgn*.18,.92+.10*sin(t*1.9+sgn),.43+.09*reach)
		else:
			hand_target=Vector3(sgn*.21,1.02+.28*reach,.37+.09*sin(t*1.3+sgn))
		_limb_ik(sk,sk.find_bone("upperarm01."+side),sk.find_bone("lowerarm01."+side),sk.find_bone("wrist."+side),hand_target,Vector3(sgn*.65,-.7,-.2))
	_rotate_global(sk,sk.find_bone("neck01"),Quaternion(Vector3.RIGHT,.10+.20*crouch))

func _make_sorting_station()->void:
	# Actual low timber table under the reused baskets. The merchant's
	# hands reach the tabletop rather than waving in empty air.
	var wood:StandardMaterial3D=StandardMaterial3D.new()
	wood.albedo_color=Color(.34,.20,.10)
	wood.roughness=.91
	var probe:Node3D=village.REFERENCE_STALL.instantiate()
	for mesh in probe.find_children("*","MeshInstance3D",true,false):
		for i in mesh.mesh.get_surface_count():
			var material:Material=mesh.get_active_material(i)
			if material is StandardMaterial3D and "acacia" in material.resource_name.to_lower():
				wood=material
				break
	probe.free()
	var center:=Vector3(7.23,.81,5.80)
	village._box(self,center,Vector3(.79,.12,1.13),wood)
	for x in [-.30,.30]:
		for z in [-.45,.45]:
			village._box(self,Vector3(center.x+x,.45,center.z+z),Vector3(.12,.65,.12),wood)
	village._module(village.GRAINS,self,Vector3(7.30,.24,5.80),Vector3.ONE*.64,PI*.5)

func _peripheral_tree(at:Vector3,scale_value:float,angle:float,seed:int)->void:
	var tree:Node3D
	if posmod(seed,3)!=0:
		tree=village._module(village.PALM_LOD,self,at,Vector3.ONE*scale_value,angle)
	else:
		tree=village._module(village.REFERENCE_TREE,self,at,Vector3.ONE*scale_value,angle)
	for mesh in tree.find_children("*","MeshInstance3D",true,false):
		mesh.lod_bias=.35

func _make_gardens()->void:
	# Levelled terraces, richly planted edges, storage pavilion cargo and
	# reused high-detail foliage models rather than camera-facing images.
	for side in [-1,1]:
		for z in [-18.0,-13.5,-9.0,-4.0,1.5,7.0,13.0,18.5]:
			var x:=float(side)*14.3
			village._garden_patch(self,Vector3(x,0,z),Vector2(2.0,2.1),int(z*7))
			_peripheral_tree(Vector3(x,0,z),.72,z*.33,int(z*2+float(side)*5))
			for n in 2:
				village._module(village.REFERENCE_SHRUB,self,Vector3(x+side*.8*n,0,z+1.2),Vector3.ONE*.48,n*z)
		for z in [-1.7,2.4,12.6]:
			var p:=Vector3(side*2.1,0,z)
			village._module(village.CLAY_POT,self,p,Vector3.ONE*.82,z)
		for x in [7.1,9.3,10.7]:
			village._module(village.PALM_LOD,self,Vector3(x*side,0,-16.3),Vector3.ONE*.9,x)
	# A compact arbor and artisan stalls complete the east courtyard.
	for at in [Vector3(9.1,0,3.2)]:
		village._module(village.REFERENCE_STALL,self,at,Vector3.ONE*.7,PI*.5)
	village._module(village.POTTERY,self,Vector3(8.6,0,2.9),Vector3.ONE*.68)
	village._module(village.CLOTH,self,Vector3(10.9,0,4.8),Vector3.ONE*.65)
	# Distinct actual working buildings: farmhouse, mine workshop and
	# storehouse. They are local architectural scenery, not new balances.
	village._module(village.NPC_HOME,self,Vector3(-8.65,0,-1.8),Vector3.ONE*.46,0)
	village._module(village.NPC_HOME,self,Vector3(8.65,0,-3.5),Vector3.ONE*.43,PI*.50)
	village._module(village.NPC_HOME,self,Vector3(9.15,0,8.6),Vector3.ONE*.46,-PI*.50)
	# Living planted forecourt, keeping the pedestrian's isolated walking
	# corridor clear, and lush outskirts rather than blank surrounding dirt.
	for at in [Vector3(-3.95,0,1.65),Vector3(5.7,0,-.75),Vector3(5.45,0,12.9),Vector3(-4.2,0,14.0),Vector3(10.3,0,12.9)]:
		village._garden_patch(self,at,Vector2(1.15,1.4),int(at.x*31))
		village._module(village.REFERENCE_SHRUB,self,at,Vector3.ONE*.65,at.z)
		village._module(village.CLAY_POT,self,at+Vector3(.6,0,.55),Vector3.ONE*.64)
	for x in [-21.5,-14.8,14.8,21.5]:
		for z in [-22,-17,14,20,25]:
			var at:=Vector3(x,0,z)
			village._garden_patch(self,at,Vector2(2.7,2.15),int(x*z))
			_peripheral_tree(at,.55,z*.17,int(x+z))
			village._module(village.REFERENCE_SHRUB,self,at+Vector3(1.4,0,1.1),Vector3.ONE*.51)
	for x in [-10.2,-5.7,5.7,10.2]:
		village._module(village.PALM_LOD,self,Vector3(x,0,18.6),Vector3.ONE*.8,x*.19)
	for x in [-10.0,-6.7,6.7,10.0]:
		village._module(village.REFERENCE_SHRUB,self,Vector3(x,0,14.2),Vector3.ONE*.55)
	# Marble fountain enclosure, columns and true water geometry.
func _make_fountain()->void:
	var basin:=WATER.new()
	add_child(basin)
	basin.name="PrivateFountain"
	basin.surface_material=basin._water_material()
	basin._make_basin()
	basin._make_fountain()
	var mat:=StandardMaterial3D.new()
	mat.albedo_color=Color(.76,.68,.53)
	mat.roughness=.55
	for j in 32:
		var a:=TAU*j/32.0
		var edge:MeshInstance3D=village._box(basin,Vector3(cos(a)*1.68,.30,7.30+sin(a)*1.68),Vector3(.38,.55,.36),village.wall_material)
		edge.rotation.y=-a
		var cap:MeshInstance3D=village._box(basin,Vector3(cos(a)*1.68,.62,7.30+sin(a)*1.68),Vector3(.46,.14,.40),mat)
		cap.rotation.y=-a
	var shaft:=MeshInstance3D.new()
	var mesh:=CylinderMesh.new()
	mesh.top_radius=.13
	mesh.bottom_radius=.27
	mesh.height=1.26
	mesh.material=mat
	shaft.mesh=mesh
	basin.add_child(shaft)
	shaft.position=Vector3(0,.93,7.30)

func _add_label(key:String,ar:String,en:String,at:Vector3) -> void:
	var l:=Label3D.new()
	l.name="Label_"+key
	l.font=village.FONT
	l.font_size=46
	l.pixel_size=.011
	l.outline_size=9
	l.modulate=Color(1,.93,.74)
	l.outline_modulate=Color(.19,.10,.047)
	l.billboard=BaseMaterial3D.BILLBOARD_ENABLED
	l.no_depth_test=false
	l.hide()
	add_child(l)
	l.position=at
	labels.append({"key":key,"ar":ar,"en":en,"node":l})

func language_changed(lang:String) -> void:
	for d in labels:
		d.node.text=d.ar if lang=="ar" else d.en

func apply_receipt(tier:int,farm:int,expanded:bool) -> void:
	if tier!=loaded_tier:
		for c in keep_root.get_children():c.free()
		if tier>0:
			var keep:Node3D=village._module(village.HOME_LEVELS[tier-1],keep_root,Vector3.ZERO,Vector3.ONE)
			keep_box=village._model_local_bounds(keep_root)
			keep_box.position+=keep_root.position
		else:
			# Level zero is a visible bare stone foundation, not a completed
			# castle claiming an upgrade that the server has not granted.
			keep_box=AABB(Vector3(-5.0,0,-14.2),Vector3(10,1,9.0))
		regions["keep"]=keep_box
		for l in labels:
			if l.key=="keep":
				l.node.position.y=maxf(1.5,keep_box.end.y+.5)
		loaded_tier=tier
	if farm!=loaded_farm or expanded!=loaded_expanded:
		for c in crop_root.get_children():c.free()
		if expanded:
			# A confirmed extension lays out the second cultivated strip.
			for z in [5.8,9.8]:
				village._box(crop_root,Vector3(-4.02,.095,z),Vector3(1.65,.12,3.7),village.floor_material)
				for dz in [-1.8,1.8]:
					village._box(crop_root,Vector3(-4.02,.19,z+dz),Vector3(1.65,.23,.17),village.wall_material)
		if farm>0:_plant(farm,expanded)
		loaded_farm=farm
		loaded_expanded=expanded
		for r in court_residents:
			if r.role=="farm":
				r.work_enabled=farm>0
				if not r.work_enabled:_reset_work_pose(r)
	village._filter_materials(self)

func _plant(tier:int,expanded:bool) -> void:
	# Efficient real 3D leaves (single shared mesh over the three irrigated
	# beds); only the confirmed farm tier determines the number/height.
	var m:=StandardMaterial3D.new()
	m.albedo_color=Color(.23,.43,.10)
	m.roughness=.92
	m.cull_mode=BaseMaterial3D.CULL_DISABLED
	var st:=SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.set_material(m)
	for i in 7:
		var a:=TAU*i/7.0
		var d:=Vector3(cos(a),0,sin(a))
		var cross:=Vector3(-d.z,0,d.x)*.055
		var mid:=d*.16+Vector3(0,.27,0)
		var tip:=d*.28+Vector3(0,.42,0)
		for pt in [Vector3.ZERO,mid-cross,mid+cross,mid-cross,tip,mid+cross]:
			st.add_vertex(pt)
	st.generate_normals()
	var mm:=MultiMesh.new()
	mm.transform_format=MultiMesh.TRANSFORM_3D
	mm.mesh=st.commit()
	var count:=tier*12+15
	mm.instance_count=count*3+(18 if expanded else 0)
	for bed in range(3):
		for i in count:
			var x:float=-10.1+float(i%3)*2.05
			var z:float=2.05+bed*4.0+float(i/3)*2.22/float((count+2)/3)
			var s:=.73+float(tier)*.16
			var basis:=Basis(Vector3.UP,i*.71).scaled(Vector3.ONE*s)
			mm.set_instance_transform(bed*count+i,Transform3D(basis,Vector3(x,.24,z)))
	if expanded:
		for j in 18:
			var x:float=-4.38+float(j%2)*.63
			var z:float=4.28+float(j/2)*.76
			mm.set_instance_transform(count*3+j,Transform3D(Basis(Vector3.UP,j*.71),Vector3(x,.23,z)))
	var mesh:=MultiMeshInstance3D.new()
	mesh.name="ServerFarmGrowth"
	mesh.multimesh=mm
	crop_root.add_child(mesh)

func _river_x(z:float)->float:
	return -17.9+1.15*sin(z*.16)+.65*sin(z*.34)

func _make_river()->void:
	# Continuous meandering 3D surface with animated world-space flow.
	var st:=SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var shader:=Shader.new()
	shader.code="""
shader_type spatial;
render_mode cull_disabled;
varying vec3 world_pos;
void vertex() { world_pos=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz; }
void fragment(){
	vec2 p=world_pos.xz;
	float wave=sin(p.y*5.2-TIME*4.1+sin(p.x*2.2+TIME*.4)*1.7);
	float wave2=sin(p.y*10.0-TIME*5.8+p.x*4.0);
	float ripple=pow(max(0.0,wave*.68+wave2*.32),6.0);
	float flow=sin(p.y*.93-TIME*1.4+sin(p.x*1.6))*0.5+0.5;
	ALBEDO=mix(vec3(.025,.22,.33),vec3(.045,.40,.54),flow)+ripple*vec3(.26,.29,.30);
	ROUGHNESS=.26;
	SPECULAR=.7;
	METALLIC=.16;
}
"""
	var material:=ShaderMaterial.new()
	material.shader=shader
	st.set_material(material)
	for i in 72:
		var z:float=-49.0+i*1.38
		var nz:=z+1.38
		var x:=_river_x(z)
		var nx:=_river_x(nz)
		var w:=2.0+.28*cos(z*.15)
		var nw:=2.0+.28*cos(nz*.15)
		for p in [Vector3(x-w,.105,z),Vector3(nx-nw,.105,nz),Vector3(x+w,.105,z),Vector3(x+w,.105,z),Vector3(nx-nw,.105,nz),Vector3(nx+nw,.105,nz)]:
			st.set_normal(Vector3.UP)
			st.add_vertex(p)
		# Rustic irregular banks of stone, one simple mesh per visible segment.
		if i%3==0:
			for sign_v in [-1,1]:
				village._garden_patch(self,Vector3(x+sign_v*(w+.65),0,z),Vector2(.95,2.3),i)
	water=MeshInstance3D.new()
	water.name="FlowingRiver"
	water.mesh=st.commit()
	add_child(water)
	water.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var bridge_z:=10.4
	var bx:=_river_x(bridge_z)
	for i in 8:
		village._box(self,Vector3(bx-2.8+i*.8,.30,bridge_z),Vector3(.83,.40,2.15),village.wall_material)
	for s in [-1,1]:
		village._box(self,Vector3(bx,.61,bridge_z+s*.98),Vector3(6.25,.27,.20),village.wall_material)
