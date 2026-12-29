extends Node3D
## The private courtyard is purely a detailed scene of the authoritative land
## receipt. Its geometry and ambient inhabitants never create resources or
## override server ownership. Private detailed keeps are distinct from approved map models.
const WATER=preload("res://scripts/strategy/royal_water.gd")
var court_residents:Array[Dictionary]=[]
const COURT=preload("res://art/world/referenceestatecourt.glb")
const ESTATE_LEVELS=["res://art/world/referenceestatekeep1.glb","res://art/world/referenceestatekeep2.glb","res://art/world/referenceestatekeep3.glb","res://art/world/referenceestatekeep4.glb","res://art/world/referenceestatekeep5.glb"]
var village: Node3D
var regions: Dictionary={}
var labels:Array[Dictionary]=[]
var keep_root: Node3D
var crop_root: Node3D
var loaded_tier:=-1
var loaded_farm:=-1
var loaded_expanded:=false
var keep_box:=AABB(Vector3(-8.0,0,-15),Vector3(12,9,10))
var horse_root:Node3D
var horse_handler:Node3D
var horse_legs:Array[Dictionary]=[]
var horse_tail:Node3D
var lead_rope:MeshInstance3D
var horse_path:PackedVector3Array=[]
var horse_distances:PackedFloat32Array=[]
var horse_progress:=7.0
var horse_clock:=0.0

func setup(host:Node3D) -> void:
	village=host
	name="PrivateCastleCourtyard"
	var terrain:Node3D=village._module(village.STRATEGY_TERRAIN,self,Vector3.ZERO)
	village._disable_terrain_shadow_cast(terrain)
	village._apply_landscape_material(terrain)
	_make_ground_apron()
	village._module(COURT,self,Vector3.ZERO)
	var olive:Node3D=village._module(village.REFERENCE_TREE,self,Vector3(0,.34,1.05),Vector3(1.20,1.32,1.20),-.52)
	olive.name="CentralOliveTree"
	# Garden/orchard is landscape decoration only. Low crop models are built
	# separately and exclusively follow the farm tier acknowledged by server.
	for at in [Vector3(-10.6,.31,-10.2),Vector3(-10.6,.29,-5.9),Vector3(-8.4,.34,-11.6),Vector3(-7.6,.37,-4.7)]:
		village._module(village.REFERENCE_TREE,self,at,Vector3.ONE*.60,(at.x+at.z)*.18)
		village._module(village.REFERENCE_SHRUB,self,at+Vector3(.50,0,.58),Vector3.ONE*.44,at.z*.2)
	for x in [-11.2,11.1]:
		for z in [-12.5,12.6]:
			village._module(village.PALM_LOD,self,Vector3(x,0,z),Vector3.ONE*.8,z*.24)
	for at in [Vector3(-5.8,0,-2.5),Vector3(5.9,0,-2.9),Vector3(7.0,0,10)]:
		village._module(village.CLAY_POT,self,at,Vector3.ONE*1.15)
	village._module(village.WELL,self,Vector3(4.15,0,1.2),Vector3.ONE*.8)
	village._module(village.DATES,self,Vector3(-6.0,0,-.65),Vector3.ONE*.54)
	village._module(village.GRAINS,self,Vector3(6.45,0,8.4),Vector3.ONE*.58)
	_make_gardens()
	_make_fountain()

	keep_root=Node3D.new()
	keep_root.name="ReceiptCastleKeep"
	keep_root.position=Vector3(-2.1,.26,-10.5)
	add_child(keep_root)
	crop_root=Node3D.new()
	crop_root.name="ReceiptFarmCrops"
	add_child(crop_root)
	regions={
		"keep":keep_box,
		"farm":AABB(Vector3(-11.2,0,1.4),Vector3(6.6,.9,11.7)),
		"orchard":AABB(Vector3(-12.5,0,-12.8),Vector3(9.7,4.7,10.1)),
		"mine":AABB(Vector3(7.0,0,-12.6),Vector3(5.25,3.4,6.65)),
		"fountain":AABB(Vector3(-1.9,0,5.4),Vector3(3.8,2.2,3.8)),
		"gate":AABB(Vector3(-3.4,0,14.4),Vector3(6.8,4.7,1.5)),
	}
	_add_label("farm","المزارع","Farms",Vector3(-8.1,1.35,9.5))
	_add_label("orchard","البستان","Orchard",Vector3(-8.0,3.8,-6.0))
	_add_label("mine","منجم الذهب","Gold mine",Vector3(9.15,3.0,-8.2))
	_add_label("keep","القلعة","Castle",Vector3(-2.1,3.35,-10.5))
	# Dedicated roles, never shared paths through props. The west farm
	# worker occupies a bare aisle between crop rows; the east pedestrian
	# has an isolated strip entirely clear of fountain, pots and stalls.
	_add_resident("walk",Vector3(2.75,.12,4.0),PI,0)
	_add_resident("farm",Vector3(-8.70,.20,7.2),PI*.5,1)
	_add_resident("orchard",Vector3(-9.45,.32,-6.25),-PI*.5,2)
	_add_resident("sort",Vector3(6.48,.12,5.80),PI*.5,0)
	_make_sorting_station()
	_make_horse_life()
	village._filter_materials(self)

func _make_ground_apron()->void:
	var ground:=MeshInstance3D.new()
	ground.name="PrivateTerrainEdgeApron"
	var plane:=PlaneMesh.new()
	plane.size=Vector2(420,420)
	var mat:StandardMaterial3D=village.floor_material.duplicate()
	mat.uv1_scale=Vector3(82,82,82)
	mat.roughness=.98
	plane.material=mat
	ground.mesh=plane
	ground.position.y=-.48
	ground.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(ground)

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
	_update_horse_life(delta)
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
	village._module(village.NPC_HOME,self,Vector3(-8.65,0,-1.8),Vector3.ONE*.46,PI)
	village._module(village.NPC_HOME,self,Vector3(9.55,0,-2.25),Vector3.ONE*.36,PI*.50)
	village._module(village.NPC_HOME,self,Vector3(9.15,0,8.6),Vector3.ONE*.46,PI*.50)
	# Living planted forecourt, keeping the pedestrian's isolated walking
	# corridor clear, and lush outskirts rather than blank surrounding dirt.
	for at in [Vector3(-3.95,0,1.65),Vector3(5.7,0,-.75),Vector3(5.65,.35,12.9),Vector3(-4.2,0,14.0),Vector3(10.45,.41,12.95),Vector3(10.4,.34,5.55)]:
		if at.y<.1:village._garden_patch(self,at,Vector2(1.15,1.4),int(at.x*31))
		village._module(village.REFERENCE_SHRUB,self,at,Vector3.ONE*.65,at.z)
		village._module(village.CLAY_POT,self,at+Vector3(.6,0,.55),Vector3.ONE*.64)
	_make_outer_countryside()
	for x in [-10.0,-6.7,6.7,10.0]:
		village._module(village.REFERENCE_SHRUB,self,Vector3(x,.25 if x< -9.0 else 0,14.2),Vector3.ONE*.55)
	# Marble fountain enclosure, columns and true water geometry.
func _make_outer_countryside()->void:
	# Established orchard terraces and a modest stone hamlet around the
	# estate approach. Every home is scenery, not a selectable player parcel.
	var roadside:=Node3D.new()
	roadside.name="HistoricalEstateCountryside"
	add_child(roadside)
	var homes=[
		[Vector3(22.0,0,-10.8),.67,-PI*.48],
		[Vector3(23.0,0,.4),.76,-PI*.48],
		[Vector3(22.1,0,11.2),.67,-PI*.52],
		[Vector3(-7.5,0,26.1),.72,PI*.52],
		[Vector3(8.3,0,25.2),.68,-PI*.48],
		[Vector3(-18.0,0,26.7),.76,PI],
		[Vector3(18.8,0,27.8),.62,PI],
		[Vector3(-7.0,0,34.9),.56,PI*.5],
		[Vector3(7.7,0,34.8),.72,-PI*.5],
	]
	for i in homes.size():
		var at:Vector3=homes[i][0]
		# Authored home fronts face local -Z; the layout headings above use +Z.
		var home:Node3D=village._module(village.NPC_HOME,roadside,at,Vector3.ONE*float(homes[i][1]),float(homes[i][2])+PI)
		home.name="RoadsideStoneHouse_%02d"%i
		for mesh in home.find_children("*","MeshInstance3D",true,false):
			mesh.lod_bias=.5
		var entry:=Vector3(sin(float(homes[i][2])),0,cos(float(homes[i][2])))
		village._module(village.CLAY_POT,roadside,at+entry*2.6+Vector3(.4,0,.4),Vector3.ONE*.72)
	# Each terrace has aligned fruit/palm plantings and small shrubs. Mature
	# outer crowns use the low-detail shared model, with the near focal
	# orchard retaining detailed foliage.
	var terraces=[
		[Vector3(-20.7,.39,-10.5),6.0,7.0],
		[Vector3(-20.7,.53,-1.6),6.0,7.0],
		[Vector3(-20.7,.41,7.4),6.0,7.0],
		[Vector3(-20.7,.34,16.0),6.0,6.3],
		[Vector3(20.9,.47,-21.0),6.4,7.0],
		[Vector3(21.0,.31,20.4),6.6,5.5],
		[Vector3(-11.2,.36,38.6),7.0,6.2],
		[Vector3(12.2,.41,38.0),7.3,6.7],
	]
	for i in terraces.size():
		var c:Vector3=terraces[i][0]
		var w:float=terraces[i][1]
		var d:float=terraces[i][2]
		for dx in [-.26,.26]:
			for dz in [-.25,.25]:
				var p:=c+Vector3(w*dx,0,d*dz)
				_peripheral_tree(p,.60,float(i)*.74+dx,int(i*11+dx*13+dz*17))
		for dz in [-.36,.36]:
			village._module(village.REFERENCE_SHRUB,roadside,c+Vector3(0,0,d*dz),Vector3.ONE*.45,i*.41)
	# Palm-shaded stopping court directly outside the main gate; open center
	# retains a clear avenue and framing toward the castle.
	for side in [-1,1]:
		for z in [19.0,24.0,30.2,42.0]:
			var p:=Vector3(side*(3.7 if z<35 else 4.4),0,z)
			village._garden_patch(roadside,p,Vector2(1.65,1.55),int(z+side))
			village._module(village.PALM_LOD,roadside,p,Vector3.ONE*.7,z*.14)
		for p in [Vector3(side*13.7,0,22.9),Vector3(side*13.8,0,32.7),Vector3(side*17.2,0,-22.0)]:
			village._garden_patch(roadside,p,Vector2(1.9,2.05),int(p.x*p.z))
			_peripheral_tree(p,.65,p.z*.17,int(p.z))
	# A roadside artisan shelter, out of the walking path and away from the
	# resident/farm interactions inside the walls.
	village._module(village.REFERENCE_STALL,roadside,Vector3(5.7,0,19.6),Vector3.ONE*.77,-PI*.5)
	village._module(village.POTTERY,roadside,Vector3(5.32,0,19.6),Vector3.ONE*.75,-PI*.5)
	village._module(village.REFERENCE_STALL,roadside,Vector3(-5.9,0,19.6),Vector3.ONE*.74,PI*.5)
	village._module(village.DATES,roadside,Vector3(-5.60,0,19.6),Vector3.ONE*.72,PI*.5)

func _make_fountain()->void:
	var basin:=WATER.new()
	add_child(basin)
	basin.name="PrivateFountain"
	basin.surface_material=basin._water_material()
	basin._make_basin()
	basin._make_fountain()
	var mat:=StandardMaterial3D.new()
	mat.albedo_color=Color(.57,.54,.46)
	mat.roughness=.86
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
			var keep_scene:=load(ESTATE_LEVELS[tier-1]) as PackedScene
			assert(keep_scene!=null)
			var keep:Node3D=village._module(keep_scene,keep_root,Vector3.ZERO,Vector3.ONE)
			keep_box=village._model_local_bounds(keep_root)
			keep_box.position+=keep_root.position
		else:
			# Level zero is a visible bare stone foundation, not a completed
			# castle claiming an upgrade that the server has not granted.
			keep_box=AABB(Vector3(-8.0,0,-15.1),Vector3(12,1,9.2))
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


func _horse_material(color:Color,roughness:float=.85)->StandardMaterial3D:
	var m:=StandardMaterial3D.new()
	m.albedo_color=color
	m.roughness=roughness
	return m

func _horse_loft(parent:Node3D,label:String,points:Array,radii:Array,mat:Material,sides:int=18)->MeshInstance3D:
	# Organic lofts follow actual anatomical centers and varying cross
	# sections; a horse is never represented as a billboard or a box.
	var st:=SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.set_material(mat)
	var rings:Array[PackedVector3Array]=[]
	for i in points.size():
		var p:Vector3=points[i]
		var tangent:Vector3=(Vector3(points[mini(i+1,points.size()-1)])-Vector3(points[maxi(i-1,0)])).normalized()
		var r:=tangent.cross(Vector3.UP).normalized()
		if r.length_squared()<.01:r=Vector3.RIGHT
		var up:=r.cross(tangent).normalized()
		var cross_section:Vector2=radii[i]
		var ring:=PackedVector3Array()
		for k in sides:
			var a:=TAU*float(k)/sides
			ring.append(p+r*cos(a)*cross_section.x+up*sin(a)*cross_section.y)
		rings.append(ring)
	for i in rings.size()-1:
		for k in sides:
			var j:=(k+1)%sides
			for p in [rings[i][k],rings[i+1][k],rings[i][j],rings[i][j],rings[i+1][k],rings[i+1][j]]:
				st.add_vertex(p)
	for k in sides:
		var j:=(k+1)%sides
		for p in [points[0],rings[0][j],rings[0][k],points[-1],rings[-1][k],rings[-1][j]]:
			st.add_vertex(p)
	st.generate_normals()
	var mesh:=MeshInstance3D.new()
	mesh.name=label
	mesh.mesh=st.commit()
	parent.add_child(mesh)
	return mesh

func _horse_eye(parent:Node3D,at:Vector3,scale_value:Vector3,mat:Material)->void:
	var sphere:=SphereMesh.new()
	sphere.radius=1.0
	sphere.height=2.0
	sphere.radial_segments=10
	sphere.rings=6
	sphere.material=mat
	var m:=MeshInstance3D.new()
	m.mesh=sphere
	parent.add_child(m)
	m.position=at
	m.scale=scale_value

func _make_horse_life()->void:
	horse_root=Node3D.new()
	horse_root.name="EstateLeadHorse"
	add_child(horse_root)
	var coat:=_horse_material(Color(.37,.195,.085))
	var dark:=_horse_material(Color(.14,.070,.036))
	var hair:=_horse_material(Color(.070,.034,.023))
	var muzzle:=_horse_material(Color(.22,.125,.090))
	var eye:=_horse_material(Color(.042,.033,.025),.23)
	var hoof:=_horse_material(Color(.13,.12,.10),.78)
	var leather:=_horse_material(Color(.19,.087,.040))
	# The barrel, muscular withers, chest, tapering hindquarters, neck and
	# muzzle are continuous curved lofts in real metric proportions.
	_horse_loft(horse_root,"BarrelAndHaunch",[
		Vector3(0,1.31,-1.01),Vector3(0,1.34,-.76),Vector3(0,1.34,-.40),Vector3(0,1.34,.04),Vector3(0,1.37,.40),Vector3(0,1.41,.65),Vector3(0,1.42,.77)
	],[Vector2(.09,.12),Vector2(.34,.37),Vector2(.43,.44),Vector2(.40,.42),Vector2(.35,.40),Vector2(.26,.35),Vector2(.10,.17)],coat,24)
	_horse_loft(horse_root,"ArchedNeck",[Vector3(0,1.35,.54),Vector3(0,1.54,.68),Vector3(0,1.77,.86),Vector3(0,1.98,1.05),Vector3(0,2.04,1.17)],[Vector2(.26,.31),Vector2(.23,.30),Vector2(.18,.25),Vector2(.14,.18),Vector2(.12,.13)],coat,20)
	_horse_loft(horse_root,"TaperedHead",[Vector3(0,2.06,1.04),Vector3(0,2.04,1.20),Vector3(0,1.94,1.39),Vector3(0,1.84,1.54),Vector3(0,1.80,1.63)],[Vector2(.14,.18),Vector2(.18,.20),Vector2(.16,.16),Vector2(.14,.13),Vector2(.11,.09)],coat,20)
	_horse_loft(horse_root,"SoftMuzzle",[Vector3(0,1.86,1.49),Vector3(0,1.81,1.60),Vector3(0,1.80,1.65)],[Vector2(.14,.13),Vector2(.15,.115),Vector2(.10,.08)],muzzle,18)
	_horse_loft(horse_root,"Mane",[Vector3(0,1.74,.36),Vector3(0,1.90,.57),Vector3(0,2.05,.79),Vector3(0,2.18,1.04),Vector3(0,2.16,1.18)],[Vector2(.075,.10),Vector2(.085,.12),Vector2(.08,.12),Vector2(.067,.095),Vector2(.035,.04)],hair,12)
	for sx in [-1.0,1.0]:
		_horse_loft(horse_root,"Ear",[Vector3(sx*.11,2.15,1.08),Vector3(sx*.15,2.27,1.06),Vector3(sx*.17,2.36,1.08)],[Vector2(.061,.075),Vector2(.044,.055),Vector2(.009,.013)],coat,12)
		_horse_eye(horse_root,Vector3(sx*.164,2.025,1.25),Vector3(.025,.028,.034),eye)
		_horse_eye(horse_root,Vector3(sx*.133,1.824,1.58),Vector3(.018,.026,.034),eye)
		# Simple leather halter follows the muzzle and cheek, not a rider.
		_horse_loft(horse_root,"CheekStrap",[Vector3(sx*.15,1.85,1.53),Vector3(sx*.165,1.98,1.35),Vector3(sx*.137,2.12,1.10)],[Vector2(.026,.024),Vector2(.025,.022),Vector2(.026,.025)],leather,8)
	_horse_loft(horse_root,"NoseBand",[Vector3(-.15,1.85,1.54),Vector3(-.10,1.95,1.55),Vector3(0,1.975,1.55),Vector3(.10,1.95,1.55),Vector3(.15,1.85,1.54)],[Vector2(.023,.023),Vector2(.023,.023),Vector2(.023,.023),Vector2(.023,.023),Vector2(.023,.023)],leather,8)
	horse_tail=Node3D.new()
	horse_root.add_child(horse_tail)
	horse_tail.position=Vector3(0,1.49,-.96)
	_horse_loft(horse_tail,"Tail",[Vector3.ZERO,Vector3(.01,-.25,-.13),Vector3(.04,-.52,-.18),Vector3(.03,-.81,-.25),Vector3(0,-.94,-.26)],[Vector2(.085,.075),Vector2(.105,.08),Vector2(.083,.068),Vector2(.046,.041),Vector2(.012,.012)],hair,14)
	for sx in [-1.0,1.0]:
		for front in [false,true]:
			var hip:=Vector3(sx*.245,1.23,.49 if front else -.64)
			var upper:=_horse_loft(horse_root,"MuscularUpperLeg",[Vector3.ZERO,Vector3(0,-.14,0),Vector3(0,-.37,0),Vector3(0,-.58,0)],[Vector2(.15,.18),Vector2(.135,.14),Vector2(.092,.10),Vector2(.065,.067)],coat,15)
			var lower:=_horse_loft(horse_root,"TendonLowerLeg",[Vector3.ZERO,Vector3(0,-.12,0),Vector3(0,-.37,0),Vector3(0,-.57,0)],[Vector2(.068,.071),Vector2(.054,.057),Vector2(.045,.048),Vector2(.060,.064)],dark,13)
			var foot:=_horse_loft(horse_root,"Hoof",[Vector3(0,-.01,0),Vector3(0,.05,0),Vector3(0,.14,-.015)],[Vector2(.089,.102),Vector2(.090,.098),Vector2(.073,.080)],hoof,14)
			horse_legs.append({"hip":hip,"upper":upper,"lower":lower,"foot":foot,"offset":(.0 if front else .48)+(.50 if sx>0 else .0),"front":front})
	horse_handler=village.RESIDENT.new()
	horse_handler.model_path="res://art/character/reference_resident.glb"
	if horse_handler.load_character({"face":"face02","clothing":"robe03"}):
		horse_handler.name="EstateHorseHandler"
		add_child(horse_handler)
	else:
		horse_handler.free()
		horse_handler=null
	lead_rope=MeshInstance3D.new()
	lead_rope.name="HorseLeatherLead"
	var rope:=CylinderMesh.new()
	rope.top_radius=.015
	rope.bottom_radius=.015
	rope.height=1.0
	rope.radial_segments=7
	rope.rings=1
	rope.material=leather
	lead_rope.mesh=rope
	add_child(lead_rope)
	# Broad safe forecourt approach: both walk along a continuous loop,
	# sharing a path separated by an actual 2.3m lead distance.
	for i in 65:
		var angle:=TAU*float(i)/64.0
		horse_path.append(Vector3(1.36*sin(angle),.12,24.0+4.80*cos(angle)))
		horse_distances.append(0.0 if i==0 else horse_distances[i-1]+horse_path[i].distance_to(horse_path[i-1]))
	_update_horse_life(0.0)

func _horse_path_at(distance:float)->Vector3:
	var total:=horse_distances[-1]
	var d:=fposmod(distance,total)
	for i in range(1,horse_distances.size()):
		if horse_distances[i]>=d:
			return horse_path[i-1].lerp(horse_path[i],(d-horse_distances[i-1])/maxf(.001,horse_distances[i]-horse_distances[i-1]))
	return horse_path[0]

func _horse_segment(node:MeshInstance3D,a:Vector3,b:Vector3,nominal:float)->void:
	var d:=b-a
	node.position=a
	node.quaternion=Quaternion(Vector3.DOWN,d.normalized())
	node.scale=Vector3(1,d.length()/nominal,1)

func _update_horse_life(delta:float)->void:
	if not is_instance_valid(horse_root) or horse_path.size()<2:return
	horse_clock+=delta
	horse_progress+=.81*delta
	var h:=_horse_path_at(horse_progress-2.32)
	var hd:=(_horse_path_at(horse_progress-2.18)-h).normalized()
	horse_root.position=h
	horse_root.rotation.y=atan2(hd.x,hd.z)
	if is_instance_valid(horse_handler):
		var p:=_horse_path_at(horse_progress)
		var pd:=(_horse_path_at(horse_progress+.15)-p).normalized()
		horse_handler.position=p+Vector3(-pd.z,0,pd.x)*.30
		horse_handler.rotation.y=atan2(pd.x,pd.z)
		horse_handler.set_motion(.81)
	var cycle:=horse_clock*.97
	for leg in horse_legs:
		var phase:=fposmod(cycle+float(leg.offset),1.0)
		var stride:=.77
		var foot_z:float
		var lift:=0.0
		if phase<.60:foot_z=lerpf(stride*.5,-stride*.5,phase/.60)
		else:
			var u:float=(phase-.60)/.40
			foot_z=lerpf(-stride*.5,stride*.5,u)
			lift=.18*sin(PI*u)
		var hip:Vector3=leg.hip
		var foot:=Vector3(hip.x,.075+lift,hip.z+foot_z)
		var axis:Vector3=(foot-hip).normalized()
		var length:=minf((foot-hip).length(),1.145)
		var bend:Vector3=Vector3(0,0,-1.0 if leg.front else 1.0)
		bend=(bend-axis*bend.dot(axis)).normalized()
		var side:=sqrt(maxf(.0001,.58*.58-pow(length*.5,2)))
		var knee:=hip+axis*length*.5+bend*side
		_horse_segment(leg.upper,hip,knee,.58)
		_horse_segment(leg.lower,knee,foot,.57)
		leg.foot.position=foot
	horse_tail.rotation.z=sin(horse_clock*2.4)*.14
	if is_instance_valid(horse_handler):
		var a:=horse_root.to_global(Vector3(.08,1.83,1.58))
		var b:=horse_handler.position+Vector3(0,1.0,0)
		var skeletons:=horse_handler.find_children("*","Skeleton3D",true,false)
		if not skeletons.is_empty():
			var sk:Skeleton3D=skeletons[0]
			var wrist:=sk.find_bone("wrist.R")
			if wrist>=0:b=sk.to_global(sk.get_bone_global_pose(wrist).origin)
		var d:=b-a
		lead_rope.position=(a+b)*.5
		lead_rope.quaternion=Quaternion(Vector3.UP,d.normalized())
		lead_rope.scale=Vector3(1,d.length(),1)
	else:lead_rope.hide()
