extends Node3D
## The private courtyard is purely a detailed scene of the authoritative land
## receipt. Its geometry and ambient inhabitants never create resources or
## override server ownership. Both views share the same receipt-driven stage
## and skin, preserving their approved near/far mesh detail budgets.
const WATER=preload("res://scripts/strategy/royal_water.gd")
const RESIDENT_BATCHES=preload("res://scripts/strategy/private_resident_batches.gd")
var resident_batches:=RESIDENT_BATCHES.new()
# Match immutable structural elevations in tools/private_castle_art.py.
# Only ReceiptCastleKeep and ReceiptFarmCrops receive tier updates; the
# courtyard GLB, upper foundation and all workplaces stay fixed.
const COURT_LEVEL:=2.0
const KEEP_LEVEL:=5.45
const MINE_LEVEL:=2.85
const WORK_LEVEL:=.85
const OLIVE_X:=-10.65
const OLIVE_Z:=7.40
var court_residents:Array[Dictionary]=[]
# Optional weekly intro borrows exactly one ambient actor; its ordinary route
# record stays untouched until the stage restores the original pose.
var story_staged_resident:Node3D
var seated_residents:Array[Dictionary]=[]
## Only authenticated production assignments create these residents.
## No local worker, inventory or production economy is simulated.
var production_workers:Dictionary={}
const PRODUCTION_WORKPLACES={
	"farm":{"at":Vector3(-26.55,WORK_LEVEL+.20,7.2),"heading":PI*.5,"appearance":1},
	"marble":{"at":Vector3(27.5,WORK_LEVEL+.20,-8.80),"heading":PI,"appearance":0},
	"mine":{"at":Vector3(23.6,MINE_LEVEL+.12,-19.6),"heading":PI,"appearance":2},
	"wood":{"at":Vector3(27.5,WORK_LEVEL+.20,24.10),"heading":PI,"appearance":1},
	"stone":{"at":Vector3(28.5,WORK_LEVEL+.20,8.5),"heading":PI,"appearance":2},
}
const CASTLE_APPEARANCE=preload("res://scripts/strategy/castle_appearance.gd")
const LION_DECORATION=preload("res://scripts/strategy/lion_decoration.gd")
var lion_local_enabled:=false
var last_lion_local_enabled:=false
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
var horse_handler_skeleton:Skeleton3D
var horse_handler_wrist:=-1
var lead_rope:MeshInstance3D
var horse_path:PackedVector3Array=[]
var horse_distances:PackedFloat32Array=[]
var horse_progress:=7.0
var horse_clock:=0.0
# Test-only A/B escape hatch. Native dirty-ancestry reads are the normal path.
var legacy_full_pose_refresh_review:=false
# Test-only original component-by-component reset for exact-pose A/B.
var legacy_component_pose_reset_review:=false

func setup(host:Node3D) -> void:
	village=host
	if village.mobile_render_cache!=null:resident_batches.offline_prepared=village.mobile_render_cache.wardrobe_meshes
	name="PrivateCastleCourtyard"
	var terrain:Node3D=village._module(village.STRATEGY_TERRAIN,self,Vector3.ZERO)
	village._disable_terrain_shadow_cast(terrain)
	village._apply_landscape_material(terrain,true)
	_make_ground_apron()
	var court:=load("res://art/world/referenceestatecourt.glb") as PackedScene
	var architecture:Node3D=village._module(court,self,Vector3.ZERO)
	architecture.name="ImmutableTerracedEstateArchitecture"
	_make_gnarled_olive()
	# Garden/orchard is landscape decoration only. Low crop models are built
	# separately and exclusively follow the farm tier acknowledged by server.
	for at in [Vector3(-10.8,COURT_LEVEL+.38,-1.7),Vector3(-10.8,COURT_LEVEL+.34,-5.3),Vector3(-7.8,COURT_LEVEL+.32,-4.5)]:
		village._lush_tree(self,at,.83,(at.x+at.z)*.18,1 if at.z<-4.0 else 0)
		village._module(village.REFERENCE_SHRUB,self,at+Vector3(.50,0,.58),Vector3.ONE*.44,at.z*.2)
	for x in [-13.3,13.25]:
		for z in [2.0,15.6]:
			# Tall palms frame the sandstone terrace rather than the central inlay.
			village._lush_tree(self,Vector3(x,COURT_LEVEL,z),.83,z*.24,3)
	for at in [Vector3(-6.5,COURT_LEVEL,-.75),Vector3(5.9,COURT_LEVEL,-2.9),Vector3(13.05,COURT_LEVEL,10)]:
		village._module(village.CLAY_POT,self,at,Vector3.ONE*1.15)
	var forewell:Node3D=village._module(village.WELL,self,Vector3(-13.55,COURT_LEVEL,13.3),Vector3.ONE*.86,PI*.23)
	forewell.name="ForecourtStoneWell"
	village._module(village.DATES,self,Vector3(-6.0,COURT_LEVEL,-.65),Vector3.ONE*.54)
	village._module(village.GRAINS,self,Vector3(6.45,COURT_LEVEL,-4.65),Vector3.ONE*.58)
	_make_gardens()
	_make_fountain()

	keep_root=Node3D.new()
	keep_root.name="ReceiptCastleKeep"
	keep_root.position=Vector3(-3.6,KEEP_LEVEL,-11.8)
	add_child(keep_root)
	crop_root=Node3D.new()
	crop_root.name="ReceiptFarmCrops"
	crop_root.position=Vector3(-17.85,WORK_LEVEL,0)
	add_child(crop_root)
	regions={
		"keep":keep_box,
		"farm":AABB(Vector3(-32.0,WORK_LEVEL,1.4),Vector3(10.9,.9,11.7)),
		"orchard":AABB(Vector3(-12.5,COURT_LEVEL,-6.50),Vector3(5.6,4.7,6.2)),
		"mine":AABB(Vector3(17.7,MINE_LEVEL,-27.3),Vector3(8.6,6.6,8.1)),
		"fountain":AABB(Vector3(6.3,COURT_LEVEL,2.7),Vector3(3.8,2.2,3.8)),
		"gate":AABB(Vector3(-3.4,COURT_LEVEL,19.45),Vector3(6.8,1.9,1.5)),
		"marble":AABB(Vector3(24.45,WORK_LEVEL,-15.0),Vector3(6.15,3.50,6.6)),
		"stone":AABB(Vector3(25.3,WORK_LEVEL,1.9),Vector3(6.4,3.6,6.6)),
		"wood":AABB(Vector3(24.05,WORK_LEVEL,18.2),Vector3(6.9,3.6,6.3)),
	}
	_add_label("farm","المزارع","Farms",Vector3(-25.9,WORK_LEVEL+1.35,9.5))
	_add_label("orchard","البستان","Orchard",Vector3(-10.6,COURT_LEVEL+3.5,-3.7))
	_add_label("mine","منجم الذهب","Gold mine",Vector3(22.0,MINE_LEVEL+3.0,-21.2))
	_add_label("keep","القلعة","Castle",Vector3(-3.6,KEEP_LEVEL+3.35,-11.8))
	# Ambient village life is separate from hired production workers.
	# No farm, mine or workshop worker appears before a server assignment.
	_add_resident("walk",Vector3(-3.55,COURT_LEVEL+.12,-.45),0,0)
	_add_resident("orchard",Vector3(-9.45,COURT_LEVEL+.32,-2.6),-PI*.5,2)
	_add_seated_chatters()
	_make_horse_life()
	village._batch_static_decor(self)
	village._filter_materials(self)
	if village.mobile_runtime_budget:village.FIXED_BATCHES.install(self,true)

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
	var record:=_resident_record(role,at,heading,appearance)
	if not record.is_empty():court_residents.append(record)

func _resident_record(role:String,at:Vector3,heading:float,appearance:int)->Dictionary:
	var person:Node3D=village.RESIDENT.new()
	person.model_path="res://art/character/reference_resident.glb"
	if not person.load_character({"face":"face%02d"%(appearance+1),"clothing":"robe%02d"%(appearance+1)}):
		person.free()
		return {}
	person.name="EstateResident_"+role
	add_child(person)
	person.position=at
	person.rotation.y=heading
	person.enable_ambient_culling()
	if village.mobile_runtime_budget:resident_batches.install(person)
	var record:Dictionary={"node":person,"role":role,"clock":float(appearance)*.62,"speed":0.0}
	if role=="walk":
		record.route=[at,Vector3(-3.55,COURT_LEVEL+.12,5.6)]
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
		record.work_enabled=role not in PRODUCTION_WORKPLACES
	return record

static func is_production_receipt(production:Dictionary)->bool:
	var sites:Variant=production.get("sites",{})
	var hired:Variant=production.get("hiredWorkers",-1)
	if not sites is Dictionary or typeof(hired) not in [TYPE_INT,TYPE_FLOAT] or float(hired)<0 or float(hired)>5 or not is_equal_approx(float(hired),floorf(float(hired))):return false
	var assigned:=0
	for site in PRODUCTION_WORKPLACES:
		if not sites.has(site) or not sites[site] is Dictionary:return false
		var row:Dictionary=sites[site]
		var count:Variant=row.get("workers",-1)
		if typeof(count) not in [TYPE_INT,TYPE_FLOAT] or count not in [0,0.0,1,1.0]:return false
		if not row.get("active",null) is bool or not row.get("unlocked",null) is bool:return false
		if row.active and (count!=1 or not row.unlocked):return false
		if typeof(row.get("stock",null)) not in [TYPE_INT,TYPE_FLOAT] or typeof(row.get("capacity",null)) not in [TYPE_INT,TYPE_FLOAT]:return false
		if float(row.stock)<0 or float(row.capacity)<1 or float(row.stock)>float(row.capacity):return false
		assigned+=int(count)
	return assigned<=int(hired)

func apply_production(production:Dictionary)->void:
	var sites:Variant=production.get("sites",{})
	var valid:=is_production_receipt(production)
	for site in PRODUCTION_WORKPLACES:
		var row:Dictionary=sites[site] if valid else {}
		var assigned:bool=loaded_tier>0 and row.get("workers",0) in [1,1.0] and row.get("unlocked",false)==true
		if not assigned:
			if production_workers.has(site):
				var old:Dictionary=production_workers[site]
				if is_instance_valid(old.node):old.node.free()
				production_workers.erase(site)
			continue
		var active:bool=row.get("active",false)==true
		# A full store is server-active but cannot produce another unit.
		# Animate the resident resting at the bench rather than pretending
		# to make resources. The server's next receipt resumes motion.
		if row.has("capacity") and row.has("stock"):
			active=active and float(row.stock)<float(row.capacity)
		if not production_workers.has(site):
			var work:Dictionary=PRODUCTION_WORKPLACES[site]
			var created:=_resident_record(site,work.at,work.heading,work.appearance)
			if created.is_empty():continue
			created.node.name="ProductionWorker_"+site
			created.work_enabled=false
			created.node.set_motion(0)
			production_workers[site]=created
			village._filter_materials(created.node)
		var r:Dictionary=production_workers[site]
		if r.work_enabled!=active:
			if active:
				r.node._animation.stop(true)
				_reset_work_pose(r)
				r.clock=0.0
				r.pose_tick=0.0
				r.work_enabled=true
			else:
				r.work_enabled=false
				_reset_work_pose(r)
				r.node.set_motion(0)

func _process(delta:float)->void:
	if not is_visible_in_tree():return
	_update_horse_life(delta)
	for site in production_workers:
		var worker:Dictionary=production_workers[site]
		if worker.work_enabled:
			worker.clock+=delta
			worker.pose_tick+=delta
			if worker.pose_tick>=1.0/30.0 and worker.node.animation_relevant():
				worker.pose_tick=0.0
				_work_pose(worker)
	for seat in seated_residents:
		seat.clock+=delta
		seat.pose_tick+=delta
		if seat.pose_tick>=1.0/24.0 and seat.node.animation_relevant():
			seat.pose_tick=0.0
			_seated_pose(seat)
	for r in court_residents:
		if is_instance_valid(story_staged_resident) and r.node==story_staged_resident:continue
		r.clock+=delta
		var person:Node3D=r.node
		if r.role!="walk":
			if r.work_enabled:
				r.pose_tick+=delta
				if r.pose_tick>=1.0/30.0 and r.node.animation_relevant():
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

func _reset_work_pose(r:Dictionary,inside_pose:bool=false)->void:
	var sk:Skeleton3D=r.skeleton
	for i in r.affected:
		var t:Transform3D=r.base[i]
		if legacy_component_pose_reset_review:
			sk.set_bone_pose_position(i,t.origin)
			sk.set_bone_pose_rotation(i,t.basis.get_rotation_quaternion())
			sk.set_bone_pose_scale(i,t.basis.get_scale())
		else:
			# Identical imported pose; let Godot apply all three components
			# inside one native call rather than three GDScript crossings.
			sk.set_bone_pose(i,t)
	if not inside_pose or legacy_full_pose_refresh_review:sk.force_update_all_bone_transforms()

func _rotate_global(sk:Skeleton3D,bone:int,rotation:Quaternion)->void:
	var parent:=sk.get_bone_parent(bone)
	var parent_q:=Quaternion.IDENTITY if parent<0 else sk.get_bone_global_pose(parent).basis.orthonormalized().get_rotation_quaternion()
	sk.set_bone_pose_rotation(bone,(parent_q.inverse()*rotation*parent_q*sk.get_bone_pose_rotation(bone)).normalized())
	# Godot 4.8 global pose getters refresh the requested dirty ancestry.
	# IK uses those current joints; defer the complete rig flush until the
	# final pose, when skin and attachments need every transformed bone.
	if legacy_full_pose_refresh_review:sk.force_update_all_bone_transforms()

func _aim_joint(sk:Skeleton3D,bone:int,next:int,want:Vector3)->void:
	var from:=sk.get_bone_global_pose(bone).origin
	var original:=sk.get_bone_global_pose(next).origin-from
	var direction:=want-from
	if original.length_squared()<.00001 or direction.length_squared()<.00001:return
	_rotate_global(sk,bone,Quaternion(original.normalized(),direction.normalized()))

func _limb_ik(sk:Skeleton3D,upper:int,lower:int,end:int,target:Vector3,pole:Vector3)->void:
	var start:=sk.get_bone_global_pose(upper).origin
	var lower_origin:=sk.get_bone_global_pose(lower).origin
	var a:=lower_origin.distance_to(start)
	var b:=sk.get_bone_global_pose(end).origin.distance_to(lower_origin)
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
	_reset_work_pose(r,true)
	var t:float=r.clock
	if not r.work_enabled:
		# Untilled farms visibly remain empty; the caretaker waits beside
		# the bare land instead of repeating a pretend planting operation.
		if not legacy_full_pose_refresh_review:sk.force_update_all_bone_transforms()
		return
	var crouch:=0.0
	var bend:=0.0
	var reach:=.5+.5*sin(t*1.7)
	if r.role=="farm":
		var phase:=fposmod(t,5.5)/5.5
		crouch=.23+.77*sin(PI*clampf(phase*1.13,0.0,1.0))
		bend=.40+.48*crouch
	elif r.role=="mine":
		var gather:=.5+.5*sin(t*1.45)
		crouch=.15+.50*gather
		bend=.22+.44*gather
	elif r.role=="stone":
		bend=.13+.22*reach
	elif r.role=="marble":
		bend=.14+.09*reach
	elif r.role=="wood":
		bend=.07+.14*reach
	else:
		bend=.035+.045*reach
	var root_id:=sk.find_bone("root")
	var root_pose:Transform3D=r.base[root_id]
	sk.set_bone_pose_position(root_id,root_pose.origin+Vector3(0,-.49*crouch,-.075*crouch))
	if legacy_full_pose_refresh_review:sk.force_update_all_bone_transforms()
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
		elif r.role=="mine":
			var gather:=.5+.5*sin(t*1.45+sgn*.55)
			hand_target=Vector3(sgn*.19,.74-.40*crouch+.10*gather,.43+.15*gather)
		elif r.role=="marble":
			# Steady left hand; right hand sweeps laterally across the slab.
			var sweep:=sin(t*2.1)
			hand_target=Vector3(.17,.91,.44) if side=="L" else Vector3(-.17+.21*sweep,.88+.035*reach,.50)
		elif r.role=="stone":
			# Inspect and sort stone on the bench; alternate reaching and
			# lifting a hand instead of a synchronized rigid pose.
			var lift:=.5+.5*sin(t*2.5)
			hand_target=Vector3(.20,.88,.43) if side=="L" else Vector3(-.22,.88+.28*lift,.42+.08*(1.0-lift))
		elif r.role=="wood":
			# Hands travel fore/aft together as if positioning a timber piece.
			var travel:=sin(t*2.0)
			hand_target=Vector3(sgn*.20+.065*travel,.91+.12*cos(t*2.0+sgn*.70),.36+.17*travel)
		else:
			hand_target=Vector3(sgn*.21,1.02+.28*reach,.37+.09*sin(t*1.3+sgn))
		_limb_ik(sk,sk.find_bone("upperarm01."+side),sk.find_bone("lowerarm01."+side),sk.find_bone("wrist."+side),hand_target,Vector3(sgn*.65,-.7,-.2))
	_rotate_global(sk,sk.find_bone("neck01"),Quaternion(Vector3.RIGHT,.10+.20*crouch))
	if not legacy_full_pose_refresh_review:sk.force_update_all_bone_transforms()

func _olive_branch(parent:Node3D,points:Array,radii:Array,material:Material)->void:
	var st:=SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.set_material(material)
	var rings:Array[PackedVector3Array]=[]
	var rings_n:=points.size()
	const SIDES:=14
	for i in rings_n:
		var center:Vector3=points[i]
		var tangent:Vector3=(Vector3(points[mini(i+1,rings_n-1)])-Vector3(points[maxi(i-1,0)])).normalized()
		var right:=tangent.cross(Vector3.UP).normalized()
		if right.length_squared()<.01:right=Vector3.RIGHT
		var up:=right.cross(tangent).normalized()
		var ring:=PackedVector3Array()
		for k in SIDES:
			var angle:=TAU*float(k)/SIDES+i*.27
			var r:float=float(radii[i])*(1.0+.18*sin(angle*3.0+i*.9)+.08*sin(angle*7.0-i*.64))
			ring.append(center+right*cos(angle)*r+up*sin(angle)*r)
		rings.append(ring)
	for i in rings_n-1:
		for k in SIDES:
			var j:=(k+1)%SIDES
			var pts:=[rings[i][k],rings[i+1][k],rings[i][j],rings[i][j],rings[i+1][k],rings[i+1][j]]
			var uvs:=[Vector2(float(k)/SIDES,float(i)*.42),Vector2(float(k)/SIDES,float(i+1)*.42),Vector2(float(k+1)/SIDES,float(i)*.42),Vector2(float(k+1)/SIDES,float(i)*.42),Vector2(float(k)/SIDES,float(i+1)*.42),Vector2(float(k+1)/SIDES,float(i+1)*.42)]
			for n in 6:
				st.set_uv(uvs[n])
				st.add_vertex(pts[n])
	st.generate_normals()
	var mesh:=MeshInstance3D.new()
	mesh.mesh=st.commit()
	parent.add_child(mesh)

func _olive_canopy(parent:Node3D)->void:
	# A compact shared twig/leaf mesh, instanced across natural crown clusters.
	# Each olive leaf has its own narrow curved actual geometry, varied silver-
	# green color and angle. No painted crown image or solid low-poly blob.
	var st:=SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var m:=StandardMaterial3D.new()
	m.vertex_color_use_as_albedo=true
	m.cull_mode=BaseMaterial3D.CULL_DISABLED
	m.roughness=.84
	m.subsurf_scatter_enabled=false
	st.set_material(m)
	for leaf in 6:
		var side:float=-1 if leaf%2==0 else 1
		var p:=Vector3(.005,float(leaf/2)*.047,.015*sin(float(leaf)))
		var axis:=Vector3(side*.86,.49,.20*cos(float(leaf))).normalized()
		var width:=Vector3(-axis.y,axis.x,0).normalized()*.016
		var tip:=p+axis*.135+Vector3(0,.015,0)
		var mid:=p+axis*.065+Vector3(0,.014,0)
		var color:=Color(.36,.43,.24).lerp(Color(.57,.62,.42),float(leaf%3)*.30)
		for v in [p,mid+width,mid-width,mid-width,mid+width,tip]:
			st.set_color(color)
			st.add_vertex(v)
	st.generate_normals()
	var mm:=MultiMesh.new()
	mm.transform_format=MultiMesh.TRANSFORM_3D
	mm.mesh=st.commit()
	# Overlapping asymmetric branch-tip clouds form a natural broad umbrella,
	# deliberately leaving openings where sunlight shows the gnarled branches.
	var clusters:Array[Vector3]=[Vector3(-1.35,2.65,.26),Vector3(-.77,2.92,-.64),Vector3(.10,3.18,-.12),Vector3(1.18,2.81,-.19),Vector3(1.62,2.69,-.12),Vector3(-.65,2.86,1.20),Vector3(.50,2.95,1.03),Vector3(-1.60,2.60,.79)]
	var rng:=RandomNumberGenerator.new()
	rng.seed=239235
	const TWIGS_PER_CLUSTER:=160
	mm.instance_count=clusters.size()*TWIGS_PER_CLUSTER
	for c in clusters.size():
		for j in TWIGS_PER_CLUSTER:
			var v:=Vector3(rng.randf_range(-1,1),rng.randf_range(-1,1),rng.randf_range(-1,1))
			while v.length_squared()>1.0:
				v=Vector3(rng.randf_range(-1,1),rng.randf_range(-1,1),rng.randf_range(-1,1))
			var center:=clusters[c]+v*Vector3(.97,.64,.88)
			var rotation:=Basis.from_euler(Vector3(rng.randf_range(-.65,.65),rng.randf_range(0,TAU),rng.randf_range(-1.2,1.2)))
			var scale_value:=rng.randf_range(.78,1.35)
			mm.set_instance_transform(c*TWIGS_PER_CLUSTER+j,Transform3D(rotation.scaled(Vector3.ONE*scale_value),center))
	var canopy:=MultiMeshInstance3D.new()
	canopy.name="GenuineOliveLeafCrown"
	canopy.multimesh=mm
	parent.add_child(canopy)

func _make_gnarled_olive()->void:
	var olive:=Node3D.new()
	olive.name="CentralOliveTree"
	add_child(olive)
	olive.position=Vector3(OLIVE_X,COURT_LEVEL+.34,OLIVE_Z)
	_olive_canopy(olive)
	var trunk:=Node3D.new()
	trunk.name="GnarledOliveTrunk"
	add_child(trunk)
	trunk.position=Vector3(OLIVE_X,COURT_LEVEL+.32,OLIVE_Z)
	var bark_probe:Node3D=village.REFERENCE_TREE.instantiate()
	var bark:Material=village._lookup_material(bark_probe,"island_tree_02")
	bark_probe.free()
	if bark==null:
		var fallback:=StandardMaterial3D.new()
		fallback.albedo_color=Color(.28,.20,.12)
		fallback.roughness=1.0
		bark=fallback
	_olive_branch(trunk,[Vector3.ZERO,Vector3(-.12,.45,.04),Vector3(.05,.89,-.08),Vector3(-.15,1.36,.04),Vector3(.10,1.79,.04),Vector3(.25,2.12,.13)],[.55,.48,.41,.35,.28,.18],bark)
	_olive_branch(trunk,[Vector3(-.13,.76,.04),Vector3(-.46,1.29,.18),Vector3(-.77,1.72,.28),Vector3(-1.21,2.18,.33),Vector3(-1.60,2.61,.59)],[.30,.26,.20,.13,.065],bark)
	_olive_branch(trunk,[Vector3(.10,1.03,-.03),Vector3(.45,1.48,-.25),Vector3(.93,1.91,-.35),Vector3(1.43,2.39,-.31),Vector3(1.72,2.68,-.15)],[.31,.27,.21,.13,.055],bark)
	_olive_branch(trunk,[Vector3(-.05,1.41,.14),Vector3(-.20,1.80,.52),Vector3(-.33,2.34,.97),Vector3(-.60,2.72,1.29)],[.23,.19,.13,.065],bark)
	for i in 5:
		var angle:=TAU*float(i)/5.0+.22
		var d:=Vector3(cos(angle),0,sin(angle))
		_olive_branch(trunk,[Vector3(0,.20,0),d*.44+Vector3(0,.12,0),d*.85+Vector3(0,.05,0),d*1.11],[.23,.15,.10,.035],bark)

func _add_seated_chatters()->void:
	for side in [-1,1]:
		_add_resident("chat",Vector3(OLIVE_X+side*.90,COURT_LEVEL+.04,OLIVE_Z+1.49),side*-.28,1 if side<0 else 2)
		if not court_residents.is_empty() and court_residents[-1].role=="chat":
			var r:Dictionary=court_residents.pop_back()
			r.node.name="OliveConversationLeft" if side<0 else "OliveConversationRight"
			r.clock=0.0 if side<0 else 1.8
			seated_residents.append(r)
			_seated_pose(r)

func _seated_pose(r:Dictionary)->void:
	var sk:Skeleton3D=r.skeleton
	_reset_work_pose(r,true)
	var root_id:=sk.find_bone("root")
	var base:Transform3D=r.base[root_id]
	# Hip is physically on the .58m stone bench, with feet on the court.
	sk.set_bone_pose_position(root_id,base.origin+Vector3(0,-.40,.02))
	if legacy_full_pose_refresh_review:sk.force_update_all_bone_transforms()
	for side in ["L","R"]:
		var sx:=1.0 if side=="L" else -1.0
		var foot:=sk.find_bone("foot."+side)
		_limb_ik(sk,sk.find_bone("upperleg01."+side),sk.find_bone("lowerleg01."+side),foot,Vector3(sx*.15,.065,.49),Vector3.FORWARD*-1.0)
		var original:Transform3D=r.feet[side]
		var now:=sk.get_bone_global_pose(foot).basis.orthonormalized().get_rotation_quaternion()
		_rotate_global(sk,foot,original.basis.orthonormalized().get_rotation_quaternion()*now.inverse())
	# Alternate speaking turns, shoulders/neck and one hand gesture.
	var wave:=.5+.5*sin(float(r.clock)*1.74)
	var speaking:=smoothstep(.16,.72,.5+.5*sin(float(r.clock)*.87))
	_rotate_global(sk,sk.find_bone("spine03"),Quaternion(Vector3.RIGHT,.10+.065*speaking))
	_rotate_global(sk,sk.find_bone("neck01"),Quaternion(Vector3.UP,.12*sin(float(r.clock)*.88)))
	for side in ["L","R"]:
		var sx:=1.0 if side=="L" else -1.0
		var hand:=Vector3(sx*.20,.68,.36)
		if side=="R":hand+=Vector3(-.13*speaking,.31*speaking+.07*wave,.13*speaking)
		_limb_ik(sk,sk.find_bone("upperarm01."+side),sk.find_bone("lowerarm01."+side),sk.find_bone("wrist."+side),hand,Vector3(sx*.55,-.45,-.2))
	if not legacy_full_pose_refresh_review:sk.force_update_all_bone_transforms()

func _peripheral_tree(at:Vector3,scale_value:float,angle:float,seed:int)->void:
	village._lush_tree(self,at,scale_value*1.16,angle,posmod(seed,4))

func _flower_beds()->void:
	# Individually angled leaves and small real flower bracts over sandstone.
	# All the court's blooms are batched into one static mesh/material, with
	# no sprite billboards or per-flower scene nodes. Placement avoids steps,
	# horse route, crops and production worker approach.
	var st:=SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var material:=StandardMaterial3D.new()
	material.vertex_color_use_as_albedo=true
	material.cull_mode=BaseMaterial3D.CULL_DISABLED
	material.roughness=.78
	st.set_material(material)
	var rng:=RandomNumberGenerator.new()
	rng.seed=2428191
	var pinks:Array[Color]=[Color(.64,.025,.17),Color(.85,.065,.24),Color(.72,.13,.28),Color(.94,.19,.38)]
	var greens:Array[Color]=[Color(.145,.26,.065),Color(.21,.34,.09),Color(.32,.43,.14)]
	var patches:Array[Vector3]=[
			Vector3(-8.45,KEEP_LEVEL+.44,-6.42),Vector3(1.35,KEEP_LEVEL+.44,-6.42),
			Vector3(-8.45,KEEP_LEVEL+.10,-6.08),Vector3(1.35,KEEP_LEVEL+.10,-6.08),
			Vector3(-13.25,COURT_LEVEL+.38,16.9),Vector3(11.86,COURT_LEVEL+.38,16.9),
			Vector3(-7.75,COURT_LEVEL-.20,20.35),Vector3(7.6,COURT_LEVEL-.20,20.35),
			Vector3(-15.46,COURT_LEVEL+.15,19.98),Vector3(15.46,COURT_LEVEL+.15,19.98),
			Vector3(-11.6,COURT_LEVEL+.32,11.2),Vector3(10.8,COURT_LEVEL+.32,11.8),
			Vector3(-5.35,.34,38.9),Vector3(10.75,.34,37.0),Vector3(14.1,.34,27.4)]
	for i in patches.size():
		var at:=patches[i]
		for b in 135:
			var t:=rng.randf_range(0,TAU)
			var radius:=sqrt(rng.randf())
			var p:=at+Vector3(cos(t)*radius*1.1,rng.randf_range(.03,.78)-(.48*radius if i in [2,3,6,7,8,9] else 0),sin(t)*radius*.54)
			var axis:=Vector3(cos(t),rng.randf_range(.20,.63),sin(t)).normalized()
			var width:=Vector3(-axis.z,0,axis.x)*rng.randf_range(.056,.094)
			var tip:=p+axis*rng.randf_range(.12,.23)
			var mid:=p+axis*.095+Vector3.UP*.025
			for v in [p,mid+width,mid-width,tip,mid-width,mid+width]:
				st.set_color(greens[rng.randi_range(0,2)])
				st.add_vertex(v)
			if b%3!=0:
				var bloom:=p+axis*.075+Vector3.UP*.065
				var tone:=pinks[rng.randi_range(0,3)]
				# Three gently veined overlapping bracts on an angled twig.
				for k in 3:
					var ang:=t+float(k)*TAU/3.0
					var d:=Vector3(cos(ang),rng.randf_range(-.2,.7),sin(ang)).normalized()
					var side:=Vector3(-d.z,0,d.x)*.038
					for v in [bloom,bloom+d*.076+side,bloom+d*.113+Vector3.UP*.024,bloom,bloom+d*.113+Vector3.UP*.024,bloom+d*.076-side]:
						st.set_color(tone)
						st.add_vertex(v)
	st.generate_normals()
	var flower:=MeshInstance3D.new()
	flower.name="CascadingBougainvilleaGarden"
	flower.mesh=st.commit()
	add_child(flower)

func _make_gardens()->void:
	# The central raised plaza stays open: moved houses to custom stone
	# geometry in the lower street, with repeating palms/orchards visually
	# matching the planted reference. No local worker or resources.
	village._module(village.NPC_HOME,self,Vector3(-37.0,0,-8.0),Vector3.ONE*.48,PI)
	for side in [-1,1]:
		for z in [-16.2,-12.65,19.0]:
			var x:=float(side)*16.2
			var y:=0.0
			if z>18.5 and side<0:y=0.0
			village._garden_patch(self,Vector3(x,y,z),Vector2(.92,1.12),int(z*7),false)
			_peripheral_tree(Vector3(x,y,z),.64,z*.33,int(z*2+float(side)*5))
		for z in [.85,13.2]:
			village._module(village.CLAY_POT,self,Vector3(side*12.9,COURT_LEVEL,z),Vector3.ONE*.82,z)
	for at in [Vector3(-12.4,KEEP_LEVEL,-15.2),Vector3(16.5,MINE_LEVEL,-25.8),Vector3(27.0,MINE_LEVEL,-27.0)]:
		village._lush_tree(self,at,.83,at.z*.17,2)
	for at in [Vector3(11.9,COURT_LEVEL+.34,5.6),Vector3(10.8,COURT_LEVEL+.32,11.8),Vector3(-11.8,COURT_LEVEL+.30,11.2),Vector3(-10.1,COURT_LEVEL+.34,-5.1),Vector3(-10.6,COURT_LEVEL+.25,14.0),Vector3(9.4,COURT_LEVEL+.25,14.0),Vector3(-13.0,COURT_LEVEL+.31,17.0),Vector3(12.0,COURT_LEVEL+.31,17.0)]:
		village._module(village.REFERENCE_SHRUB,self,at,Vector3.ONE*.68,at.z)
		village._module(village.CLAY_POT,self,at+Vector3(.55,0,.41),Vector3.ONE*.65)
	# Olive/citrus-type mature trees line the lower houses, while the
	# prominent palm grove in front-left repeats shared low-LOD vegetation.
	for at in [Vector3(-14.3,.31,23.7),Vector3(-9.7,.31,23.8),Vector3(-12.2,.31,27.4),Vector3(-14.0,.31,29.0)]:
		village._lush_tree(self,at,.91,at.z*.36,3)
	for at in [Vector3(13.4,.31,28.4),Vector3(-4.3,.29,35.0),Vector3(-11.2,.33,36.2),Vector3(10.7,.33,37.1),Vector3(-13.1,COURT_LEVEL+.31,16.9),Vector3(12.1,COURT_LEVEL+.31,17.1)]:
		village._lush_tree(self,at,.77,at.x*.21,1 if at.x>0 else 0)
		village._module(village.REFERENCE_SHRUB,self,at+Vector3(.5,0,.36),Vector3.ONE*.47)
	for at in [Vector3(-8.7,.04,39.2),Vector3(-5.3,.04,39.2),Vector3(10.0,.04,37.2),Vector3(12.1,.04,27.65)]:
		village._module(village.CLAY_POT,self,at,Vector3.ONE*.84,at.x*.21)
	for at in [Vector3(31.8,WORK_LEVEL+.32,-8.5),Vector3(33.0,WORK_LEVEL+.32,8.3),Vector3(32.1,WORK_LEVEL+.32,25.2)]:
		village._lush_tree(self,at,.70,at.z*.24,1)
		village._module(village.REFERENCE_SHRUB,self,at+Vector3(.53,0,.30),Vector3.ONE*.39,at.z*.2)
	# Owner requested no decorative flowers within the private estate.
	# Retain trees, textured greenery, farms and all structural assets.
	_make_outer_countryside()

func _make_outer_countryside()->void:
	# Established orchard terraces and a modest stone hamlet around the
	# estate approach. Every home is scenery, not a selectable player parcel.
	var roadside:=Node3D.new()
	roadside.name="HistoricalEstateCountryside"
	add_child(roadside)
	var homes=[
		[Vector3(43.5,0,-13.6),.67,-PI*.48],
		[Vector3(46.0,0,-5.0),.76,-PI*.48],
		[Vector3(43.5,0,12.5),.67,-PI*.52],
		[Vector3(-41.0,0,39.0),.72,PI*.52],
		[Vector3(27.8,0,37.7),.68,-PI*.48],
		[Vector3(-18.0,0,30.9),.76,PI],
		[Vector3(18.8,0,32.2),.62,PI],
		[Vector3(-20.3,0,43.2),.56,PI*.5],
		[Vector3(19.7,0,45.5),.72,-PI*.5],
	]
	for i in homes.size():
		var at:Vector3=homes[i][0]
		# Authored home fronts face local -Z; the layout headings above use +Z.
		var home:Node3D=village._module(village.NPC_HOME,roadside,at,Vector3.ONE*float(homes[i][1]),float(homes[i][2])+PI)
		home.name="RoadsideStoneHouse_%02d"%i
		home.set_meta("fixed_house_candidate",true)
		for mesh in home.find_children("*","MeshInstance3D",true,false):
			mesh.lod_bias=.5
		var entry:=Vector3(sin(float(homes[i][2])),0,cos(float(homes[i][2])))
		village._module(village.CLAY_POT,roadside,at+entry*2.6+Vector3(.4,0,.4),Vector3.ONE*.72)
	# Each terrace has aligned fruit/palm plantings and small shrubs. Mature
	# outer crowns use the low-detail shared model, with the near focal
	# orchard retaining detailed foliage.
	var terraces=[
		[Vector3(-25.2,.39,-13.5),7.5,7.5],
		[Vector3(-30.8,.38,26.5),7.0,6.2],
		[Vector3(34.8,.41,-25.4),7.0,7.3],
		[Vector3(35.0,.34,32.8),6.8,6.5],
		[Vector3(-11.3,.36,41.6),7.0,6.2],
		[Vector3(12.2,.41,41.0),7.3,6.7],
		[Vector3(-42.0,.38,-4.0),7.0,7.0],
		[Vector3(42.0,.36,2.0),7.7,7.4],
		[Vector3(28.3,.31,-4.0),8.0,4.2],
		[Vector3(29.6,.30,12.5),8.2,4.2],
		[Vector3(-22.0,.33,-2.6),5.2,5.5],
		[Vector3(14.0,.34,-21.8),4.6,4.0],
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
		for z in [25.4,30.0,36.2,45.0]:
			var p:=Vector3(side*(3.7 if z<35 else 4.4),0,z)
			village._garden_patch(roadside,p,Vector2(1.65,1.55),int(z+side),false)
			village._lush_tree(roadside,p,.76,z*.14,3)
		for p in [Vector3(side*13.7,0,27.5),Vector3(side*13.8,0,36.9),Vector3(side*17.2,0,-22.0)]:
			village._garden_patch(roadside,p,Vector2(1.9,2.05),int(p.x*p.z),false)
			_peripheral_tree(p,.65,p.z*.17,int(p.z))
	# A roadside artisan shelter, out of the walking path and away from the
	# resident/farm interactions inside the walls.
	village._module(village.REFERENCE_STALL,roadside,Vector3(18.8,0,27.5),Vector3.ONE*.77,-PI*.5)
	village._module(village.POTTERY,roadside,Vector3(18.42,0,27.5),Vector3.ONE*.75,-PI*.5)
	village._module(village.REFERENCE_STALL,roadside,Vector3(-19.2,0,27.6),Vector3.ONE*.74,PI*.5)
	village._module(village.DATES,roadside,Vector3(-18.9,0,27.6),Vector3.ONE*.72,PI*.5)

	_make_distant_orchards(roadside)
	_make_estate_meadows(roadside)

func _make_estate_meadows(parent:Node3D)->void:
	# Real foliage in natural pockets outside the original paved court.
	# Centres avoid buildings, productive fields, roads, and terrace steps.
	# Spatially separate batches ensure foliage is culled with distance.
	var rng:=RandomNumberGenerator.new()
	rng.seed=244094
	var patches:Array[Vector4]=[
		Vector4(-24.0,-23.0,6.0,4.0),Vector4(-31.0,-19.0,3.8,4.5),
		Vector4(-34.7,4.0,1.6,6.0),Vector4(-34.0,16.8,2.1,2.5),
		Vector4(-23.0,32.2,2.5,3.6),Vector4(-24.0,42.0,3.2,3.4),
		Vector4(5.0,-25.0,6.0,5.0),Vector4(34.6,-17.2,1.4,3.7),
		Vector4(36.6,4.0,1.2,4.5),Vector4(36.9,19.0,1.7,5.0),
		Vector4(23.4,42.0,2.5,3.0),Vector4(4.8,48.0,2.6,3.7)]
	for k in patches.size():
		var p:=patches[k]
		var mm:=MultiMesh.new()
		mm.transform_format=MultiMesh.TRANSFORM_3D
		mm.mesh=village._frontage_plant_mesh(false)
		mm.instance_count=96
		for i in mm.instance_count:
			var theta:=rng.randf_range(0.0,TAU)
			var radius:=sqrt(rng.randf())
			var at:=Vector3(p.x+cos(theta)*p.z*radius,.018,p.y+sin(theta)*p.w*radius)
			var factor:=rng.randf_range(.65,1.45)
			mm.set_instance_transform(i,Transform3D(Basis(Vector3.UP,theta).scaled(Vector3.ONE*factor),at))
		var batch:=MultiMeshInstance3D.new()
		batch.name="NaturalEstateMeadow_%02d"%k
		batch.multimesh=mm
		batch.visibility_range_end=44.0
		batch.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		parent.add_child(batch)

func _make_distant_orchards(parent:Node3D)->void:
	# Orchard rows with olives, citrus, date palms and slender cypress accents.
	# Four shared species groups, each collecting batched mesh components.
	var grove:=Node3D.new()
	grove.name="DistantCultivatedGroves"
	parent.add_child(grove)
	var rng:=RandomNumberGenerator.new()
	rng.seed=32970
	for kind in 4:
		var placements:Array[Transform3D]=[]
		for center in [Vector2(-40,-40),Vector2(-12,-56),Vector2(25,-42),Vector2(52,-28),Vector2(57,9),Vector2(-45,9)]:
			for i in (2 if kind==2 else 4):
				var x:float=center.x+float(kind-1)*5.5+float(i%2)*3.8+rng.randf_range(-.60,.60)
				var z:float=center.y+float(i/2)*4.7+kind*.85+rng.randf_range(-.65,.65)
				var scale_value:=rng.randf_range(.8,1.12)
				placements.append(Transform3D(Basis(Vector3.UP,rng.randf_range(0,TAU)).scaled(Vector3.ONE*scale_value),Vector3(x,-.035,z)))
		village._orchard_batch(grove,kind,placements,true)

func _make_fountain()->void:
	var basin:=WATER.new()
	add_child(basin)
	basin.name="PrivateFountain"
	basin.position=Vector3(8.2,COURT_LEVEL,-2.70)
	basin.surface_material=basin._water_material()
	# The physical 8-sided fountain rim and pedestal are already in the
	# immutable court geometry. Its exact still-water footprint is supplied
	# here by the same approved animated shader, with the same moving jets.
	var st:=SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var center:=Vector3(0,.575,7.30)
	for i in 8:
		var a:=TAU*float(i)/8.0
		var b:=TAU*float(i+1)/8.0
		var v:=center+1.565*Vector3(cos(a),0,sin(a))
		var w:=center+1.565*Vector3(cos(b),0,sin(b))
		for p in [center,w,v]:
			st.set_normal(Vector3.UP)
			st.set_uv(Vector2((p.x+1.565)/3.13,(p.z-7.3+1.565)/3.13))
			st.add_vertex(p)
	var water_mat:ShaderMaterial=basin.surface_material.duplicate()
	water_mat.set_shader_parameter("circular_basin",true)
	basin._emit_mesh("RipplingFountainBasin",st,water_mat)
	basin._make_fountain()
	# A narrow enclosed irrigation rill inside the farm's stone edges: no
	# river added to the landscape, no gameplay or production change.
	var irrigation:=WATER.new()
	add_child(irrigation)
	irrigation.name="FarmIrrigationWater"
	var points:Array[Vector3]=[Vector3(-28.94,WORK_LEVEL+.255,.10),Vector3(-28.94,WORK_LEVEL+.255,15.9)]
	var widths:Array[float]=[.16,.16]
	irrigation._strip("FarmStoneRill",points,widths,basin.surface_material)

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
	var cosmetic_changed:=lion_local_enabled!=last_lion_local_enabled
	if tier!=loaded_tier or cosmetic_changed:
		var stage_changed:=CASTLE_APPEARANCE.stage_for(tier)!=CASTLE_APPEARANCE.stage_for(loaded_tier) or loaded_tier<0 or cosmetic_changed
		if stage_changed:
			for c in keep_root.get_children():c.free()
			var lion:Node3D=null
			if lion_local_enabled:
				lion=LION_DECORATION.create(keep_root,10.6,village.VILLAGE_YAW)
				if lion!=null:
					var marble:=LION_DECORATION.marble_floor(keep_root)
					if marble==null:
						lion.free()
						lion=null
					else:lion.position.y=LION_DECORATION.MARBLE_TOP
			if lion!=null:
				var local_box:AABB=lion.transform*lion.bounds
				keep_box=local_box
				keep_box.position+=keep_root.position
			elif tier>0:
				var keep_scene:=CASTLE_APPEARANCE.scene_for(tier,true)
				assert(keep_scene!=null)
				var keep:Node3D=village._module(keep_scene,keep_root,Vector3.ZERO,CASTLE_APPEARANCE.local_scale(tier,true),CASTLE_APPEARANCE.local_yaw(tier))
				keep.name="ReceiptCastleAppearance"
				keep.set_meta("appearance_stage",CASTLE_APPEARANCE.stage_for(tier))
				keep.set_meta("appearance_skin",CASTLE_APPEARANCE.FREE_SKIN)
				keep_box=village._model_local_bounds(keep_root)
				keep_box.position+=keep_root.position
			else:
				# Bare foundation remains the confirmed tier-zero default.
				keep_box=AABB(Vector3(-9.6,KEEP_LEVEL-.12,-16.4),Vector3(12,.65,9.2))
			last_lion_local_enabled=lion_local_enabled
		regions["keep"]=keep_box
		for l in labels:
			if l.key=="keep":
				l.node.position.y=maxf(1.5,keep_box.end.y+.5)
		loaded_tier=tier
		if tier==0:apply_production({})
	if farm!=loaded_farm or expanded!=loaded_expanded:
		for c in crop_root.get_children():c.free()
		if expanded:
			# A confirmed extension lays out the second cultivated strip.
			for z in [5.8,9.8]:
				village._box(crop_root,Vector3(-12.30,.095,z),Vector3(1.65,.12,3.7),village.floor_material)
				for dz in [-1.8,1.8]:
					village._box(crop_root,Vector3(-12.30,.19,z+dz),Vector3(1.65,.23,.17),village.wall_material)
		if farm>0:_plant(farm,expanded)
		loaded_farm=farm
		loaded_expanded=expanded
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
			var x:float=-12.65+float(j%2)*.63
			var z:float=4.28+float(j/2)*.76
			mm.set_instance_transform(count*3+j,Transform3D(Basis(Vector3.UP,j*.71),Vector3(x,.23,z)))
	var mesh:=MultiMeshInstance3D.new()
	mesh.name="ServerFarmGrowth"
	mesh.multimesh=mm
	crop_root.add_child(mesh)


func _make_horse_life()->void:
	var horse_script:=load("res://scripts/strategy/estate_horse.gd") as Script
	if horse_script==null:return
	horse_root=horse_script.new()
	horse_root.name="EstateLeadHorse"
	add_child(horse_root)
	horse_root.setup()
	horse_root.enable_ambient_culling()
	horse_handler=village.RESIDENT.new()
	horse_handler.model_path="res://art/character/reference_resident.glb"
	if horse_handler.load_character({"face":"face02","clothing":"robe03"}):
		horse_handler.name="EstateHorseHandler"
		add_child(horse_handler)
		horse_handler.enable_ambient_culling()
		if village.mobile_runtime_budget:resident_batches.install(horse_handler)
		# Cache the actual wrist once; no recursive skeleton/node/name search
		# on every frame of the lead-rope update.
		var skeletons:=horse_handler.find_children("*","Skeleton3D",true,false)
		if not skeletons.is_empty():
			horse_handler_skeleton=skeletons[0] as Skeleton3D
			horse_handler_wrist=horse_handler_skeleton.find_bone("wrist.R")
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
	var leather:=StandardMaterial3D.new()
	leather.albedo_color=Color(.19,.087,.040)
	leather.roughness=.88
	rope.material=leather
	lead_rope.mesh=rope
	add_child(lead_rope)
	# Continuous broad east lane within the court: clear of the tree seat,
	# west pedestrian, side fountain and foreground parapet.
	for i in 65:
		var angle:=TAU*float(i)/64.0
		horse_path.append(Vector3(4.0+1.10*sin(angle),COURT_LEVEL+.12,8.2+2.65*cos(angle)))
		horse_distances.append(0.0 if i==0 else horse_distances[i-1]+horse_path[i].distance_to(horse_path[i-1]))
	_update_horse_life(0.0)

func _horse_path_at(distance:float)->Vector3:
	var total:=horse_distances[-1]
	var d:=fposmod(distance,total)
	# Search the same authored monotonic path table in O(log n) rather than
	# repeatedly scanning every waypoint. Interpolation and speed unchanged.
	var lo:=1
	var hi:=horse_distances.size()-1
	while lo<hi:
		var mid: int=(lo+hi)>>1
		if horse_distances[mid]<d:lo=mid+1
		else:hi=mid
	return horse_path[lo-1].lerp(horse_path[lo],(d-horse_distances[lo-1])/maxf(.001,horse_distances[lo]-horse_distances[lo-1]))

func _update_horse_life(delta:float)->void:
	if not is_instance_valid(horse_root) or horse_path.size()<2:return
	horse_clock+=delta
	horse_progress+=.76*delta
	var h:=_horse_path_at(horse_progress-2.28)
	var hd:=(_horse_path_at(horse_progress-2.13)-h).normalized()
	horse_root.position=h
	horse_root.rotation.y=atan2(hd.x,hd.z)
	horse_root.set_motion(true,.76)
	if is_instance_valid(horse_handler):
		var p:=_horse_path_at(horse_progress)
		var pd:=(_horse_path_at(horse_progress+.15)-p).normalized()
		horse_handler.position=p+Vector3(-pd.z,0,pd.x)*.25
		horse_handler.rotation.y=atan2(pd.x,pd.z)
		horse_handler.set_motion(.76)
		# Both actors continue along the exact route. Skip evaluating the
		# deforming muzzle/wrist and updating the lead only when both
		# conservative ambient envelopes are outside the camera.
		if not horse_root.animation_relevant() and not horse_handler.animation_relevant():
			lead_rope.hide()
			return
		lead_rope.show()
		var a:=horse_root.to_global(horse_root.lead_point())
		var b:=horse_handler.position+Vector3(0,1.0,0)
		if is_instance_valid(horse_handler_skeleton) and horse_handler_wrist>=0:
			b=horse_handler_skeleton.to_global(horse_handler_skeleton.get_bone_global_pose(horse_handler_wrist).origin)
		var d:=b-a
		lead_rope.position=(a+b)*.5
		lead_rope.quaternion=Quaternion(Vector3.UP,d.normalized())
		lead_rope.scale=Vector3(1,d.length(),1)
	else:lead_rope.hide()
