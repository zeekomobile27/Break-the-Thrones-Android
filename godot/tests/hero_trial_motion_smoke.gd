extends SceneTree
## Exact imported-asset local trial review. No server, network or account.
## Samples deformed skinned positions (actual bind matrices and skin weights)
## in all motions, sole contact, sword grip, route arch and lineup clearance.
const ACTOR=preload("res://scripts/strategy/hero_trial_actor.gd")
var actors:Array[Node3D]=[]
var folder:=""

func _initialize()->void:call_deferred("_run")

func _mesh_pose(m:MeshInstance3D,sk:Skeleton3D)->Array[Transform3D]:
	var result:Array[Transform3D]=[]
	if m.skin==null:return result
	for j in m.skin.get_bind_count():
		var bind:=m.skin.get_bind_bone(j)
		if bind<0:bind=sk.find_bone(m.skin.get_bind_name(j))
		assert(bind>=0)
		result.append(sk.get_bone_global_pose(bind)*m.skin.get_bind_pose(j))
	return result

func _vertex(arr:Array,vi:int,poses:Array[Transform3D])->Vector3:
	var vs:PackedVector3Array=arr[Mesh.ARRAY_VERTEX]
	if poses.is_empty():return vs[vi]
	var inds:PackedInt32Array=arr[Mesh.ARRAY_BONES]
	var ws:PackedFloat32Array=arr[Mesh.ARRAY_WEIGHTS]
	var k:int=inds.size()/maxi(vs.size(),1)
	assert(k>=4)
	var p:=Vector3.ZERO
	for q in k:
		var w:=ws[vi*k+q]
		if w>.000001:p+=(poses[inds[vi*k+q]]*vs[vi])*w
	return p

func _range(a:Node3D,state:String,full:=false)->Dictionary:
	var box:=AABB();var first:=true;var arch_margin:=100.0;var gate_margin:=100.0;var sampled:=0;var radial:=0.0
	for m in a.find_children("*","MeshInstance3D",true,false):
		if m.mesh==null or m.name in ["ElectricFilaments","AnimatedFireTongues"]:continue
		var xf:Transform3D=a.global_transform.affine_inverse()*m.global_transform
		var poses:=_mesh_pose(m,a.skeleton)
		for s in m.mesh.get_surface_count():
			var arr:Array=m.mesh.surface_get_arrays(s)
			var vs:PackedVector3Array=arr[Mesh.ARRAY_VERTEX]
			for vi in range(0,vs.size(),1 if full else 5):
				var p:Vector3=xf*_vertex(arr,vi,poses)
				assert(p.is_finite())
				if first:box=AABB(p,Vector3.ZERO);first=false
				else:box=box.expand(p)
				sampled+=1
				radial=maxf(radial,Vector2(p.x,p.z).length())
				if state=="run":
					# New level-one standing gate keeps the 1.6095m aperture
					# width; jamb 2.02m, .45m arched rise. Every point of the
					# sword/cape/boots must fit the actual cross-section.
					var gate_x:=.80475
					if p.y>2.02:
						gate_x*=sqrt(maxf(0.0,1.0-pow((p.y-2.02)/.45,2.0))) if p.y<2.47 else -1.0
					gate_margin=minf(gate_margin,gate_x-absf(p.x))
				if state=="duck":
					# Actual scaled tier-one aperture: 1.6095 wide with
					# 1.12 jamb, .52 arched rise. No cosmetic envelope cheat.
					var allowed:=.80475
					if p.y>1.12:
						allowed*=sqrt(maxf(0.0,1.0-pow((p.y-1.12)/.52,2.0))) if p.y<1.64 else -1.0
					arch_margin=minf(arch_margin,allowed-absf(p.x))
	assert(sampled>8000)
	return {"bounds":box,"arch_margin":arch_margin,"gate_margin":gate_margin,"n":sampled,"radial":radial}

func _grip_proof(a:Node3D)->int:
	var h:MeshInstance3D=a.model.find_child("Reconstructed hand R",true,false)
	if h==null:return 0
	var xf:Transform3D=a.weapon.global_transform.affine_inverse()*h.global_transform
	var poses:=_mesh_pose(h,a.skeleton)
	var count:=0
	for s in h.mesh.get_surface_count():
		var arr:=h.mesh.surface_get_arrays(s)
		var vs:PackedVector3Array=arr[Mesh.ARRAY_VERTEX]
		for i in vs.size():
			var p:Vector3=xf*_vertex(arr,i,poses)
			if absf(p.y)<.077 and Vector2(p.x,p.z).length()<.034:count+=1
	return count

func _authored_marker_error(a:Node3D)->float:
	if a.authored_blade_mesh==null:return 0.0
	var m:MeshInstance3D=a.authored_blade_mesh
	var arr:=m.mesh.surface_get_arrays(a.authored_blade_surface)
	var p:=m.global_transform*_vertex(arr,a.authored_blade_vertex,_mesh_pose(m,a.skeleton))
	return p.distance_to(a.blade_tip.global_position)

func _pose(a:Node3D,state:String,phase:float)->void:
	var player:AnimationPlayer=a.animation_player
	var key:String="trial/"+str(state)
	player.play(key,0)
	player.seek(player.get_animation(key).length*phase,true)
	player.advance(0)
	a.skeleton.force_update_all_bone_transforms()

# Cheap bone-only sampling complements the existing weighted-vertex
# proof: during planted support the world-space foot must stay nearly
# stationary when the actor translates at the documented nominal speed.
func _running_stride_proof(a:Node3D)->void:
	var player:AnimationPlayer=a.animation_player
	var period:=player.get_animation("trial/run").length
	var nominal:=float(a.SPORTS.run)
	var slip:=0.0
	var knee:=180.0
	var hip_step:=0.0
	var last_y:=0.0
	var ankle_peak:=0.0
	var seam:=0.0
	var initial:Array[Vector3]=[]
	var arm_min:=INF
	var arm_max:=-INF
	var lean_min:=INF
	var lean_max:=-INF
	var forward_tip:=INF
	var forward_axis:=INF
	var minimum_blade_elevation:=INF
	var maximum_blade_elevation:=-INF
	var blade_length_error:=0.0
	var blade_length:=0.0
	var anchor_error:=0.0
	var wrist_distance:=0.0
	var initial_wrist_distance:=0.0
	for n in 121:
		var p:=float(n)/120.0
		_pose(a,"run",p)
		await process_frame
		var blade_vec:Vector3=a.to_local(a.blade_tip.global_position)-a.to_local(a.blade_start.global_position)
		forward_tip=minf(forward_tip,a.to_local(a.blade_tip.global_position).z)
		forward_axis=minf(forward_axis,blade_vec.normalized().z)
		var elevation:=rad_to_deg(asin(clampf(blade_vec.normalized().y,-1.0,1.0)))
		minimum_blade_elevation=minf(minimum_blade_elevation,elevation)
		maximum_blade_elevation=maxf(maximum_blade_elevation,elevation)
		if n==0:blade_length=blade_vec.length()
		blade_length_error=maxf(blade_length_error,absf(blade_vec.length()-blade_length))
		wrist_distance=a.skeleton.to_global(a._pos("wrist."+a.sword_side)).distance_to(a.blade_start.global_position)
		if n==0:initial_wrist_distance=wrist_distance
		anchor_error=maxf(anchor_error,absf(wrist_distance-initial_wrist_distance))
		var torso:Vector3=(a._pos("chest")-a._pos("pelvis")).normalized()
		var lean:=rad_to_deg(atan2(torso.dot(a.forward),torso.y))
		lean_min=minf(lean_min,lean)
		lean_max=maxf(lean_max,lean)
		var y:float=a._pos("pelvis").y*a.rig_scale
		if n>0:hip_step=maxf(hip_step,absf(y-last_y))
		last_y=y
		for j in 2:
			var side:String=["L","R"][j]
			var u:=fposmod(p+float(j)*.5,1.0)
			var foot:Vector3=a._pos("foot."+side)
			var forward_foot:float=foot.dot(a.forward)*a.rig_scale
			if n==0:initial.append(foot)
			if n==120:seam=maxf(seam,foot.distance_to(initial[j])*a.rig_scale)
			if u>=.04 and u<=.40 and n>0:
				_pose(a,"run",p-1.0/120.0)
				var prior:float=a._pos("foot."+side).dot(a.forward)*a.rig_scale
				slip=maxf(slip,absf((forward_foot-prior)+nominal*period/120.0))
				_pose(a,"run",p)
			if absf(u-.20)<.005:
				var h:Vector3=a._pos("thigh."+side)
				var k:Vector3=a._pos("shin."+side)
				knee=minf(knee,rad_to_deg((h-k).angle_to(foot-k)))
			if u>.44 and u<.96:ankle_peak=maxf(ankle_peak,(foot.y-a.feet[j].y)*a.rig_scale)
		var other:String="L" if a.sword_side=="R" else "R"
		var wrist:float=(a._pos("wrist."+other)-a._pos("upperarm."+other)).dot(a.forward)*a.rig_scale
		arm_min=minf(arm_min,wrist)
		arm_max=maxf(arm_max,wrist)
	assert(slip<.006,"Running foot slides during planted stance")
	assert(knee>115.0,"Runner remains in the old deep crouch")
	assert(hip_step<.025,"Running pelvis jumps between samples")
	assert(seam<.005,"Running cycle foot pose jumps at the loop seam")
	assert(ankle_peak>.26,"Running heel fails to recover in swing")
	assert(arm_max-arm_min>(.12 if a.slot==3 else .29),"Running arms remain rigid")
	assert(lean_min>6.0 and lean_max<20.0,"Runner must lean subtly forward, not stand rigid or fold over")
	print("RUN_WEAPON slot=",a.slot," minimum point-forward=",forward_tip," minimum forward axis=",forward_axis," elevation change=",maximum_blade_elevation-minimum_blade_elevation," blade length error=",blade_length_error," grip error=",anchor_error)
	assert(forward_tip>.25 and forward_axis>.30,"Running sword points behind the character or floats behind the arm")
	assert(maximum_blade_elevation-minimum_blade_elevation>15.0,"Running sword remains rigid through the arm swing")
	assert(blade_length_error<.003 and anchor_error<.003,"Running blade detached from the hand or changed length")
	# Neither boost level may cap cadence early or restart the gait phase.
	a.set_motion("run",nominal)
	_pose(a,"run",.31)
	var phase_time:=player.current_animation_position
	for multiplier in [1.25,1.50,1.0]:
		a.set_motion("run",nominal*multiplier)
		assert(is_equal_approx(player.speed_scale,multiplier))
		assert(absf(player.current_animation_position-phase_time)<.0001)
	print("RUN_LEAN slot=",a.slot," min=",lean_min," max=",lean_max," boost phase continuity verified")
	print("RUN_STRIDE slot=",a.slot," planted step slip=",slip," midstance knee=",knee," maximum hip step=",hip_step," swing height=",ankle_peak," arm pump=",arm_max-arm_min," loop seam=",seam)

# Actual attached/skinned blade must accelerate through a compact
# power stroke while the stance remains planted instead of gliding.
func _strike_power_proof(a:Node3D)->void:
	var duration:float=a.animation_player.get_animation("trial/strike").length
	assert(duration<=1.16 and duration>=1.05)
	var previous:=Vector3.ZERO
	var peak:=0.0
	var simultaneous_lift:=0.0
	var feet:Array[Vector3]=[]
	var planted_error:=0.0
	var keys:=["pelvis","spine","chest"]
	var first_pose:Array[Quaternion]=[]
	var joint_motion:Array[float]=[0.0,0.0,0.0]
	var limb_step:=0.0
	var previous_joint:Array[Quaternion]=[]
	var torso_min:=INF
	var torso_max:=-INF
	var blade_len:=0.0
	var blade_error:=0.0
	for n in 97:
		var phase:=float(n)/96.0
		_pose(a,"strike",phase)
		await process_frame
		var tip:Vector3=a.blade_tip.global_position
		var length:float=tip.distance_to(a.blade_start.global_position)
		if n==0:blade_len=length
		blade_error=maxf(blade_error,absf(length-blade_len))
		var axis:Vector3=(a._pos("chest")-a._pos("pelvis")).normalized()
		var flex:=rad_to_deg(atan2(axis.dot(a.forward),axis.y))
		torso_min=minf(torso_min,flex);torso_max=maxf(torso_max,flex)
		for i in keys.size():
			var q:Quaternion=a.skeleton.get_bone_pose_rotation(a.bone[keys[i]])
			if n==0:first_pose.append(q);previous_joint.append(q)
			else:
				joint_motion[i]=maxf(joint_motion[i],rad_to_deg(first_pose[i].angle_to(q)))
				limb_step=maxf(limb_step,rad_to_deg(previous_joint[i].angle_to(q)))
				previous_joint[i]=q
		if n>0:
			var v:Vector3=(tip-previous)*96.0/duration
			peak=maxf(peak,v.length())
		var lower_foot:=INF
		for j in 2:
			var ankle:Vector3=a._pos("foot."+["L","R"][j])
			if n==0:feet.append(ankle)
			lower_foot=minf(lower_foot,(ankle.y-feet[j].y)*a.rig_scale)
			planted_error=maxf(planted_error,feet[j].distance_to(ankle)*a.rig_scale)
		simultaneous_lift=maxf(simultaneous_lift,lower_foot)
		previous=tip
	print("STRIKE_ARTICULATION slot=",a.slot," pelvis/spine/chest local excursion=",joint_motion," torso flex range=",torso_max-torso_min," largest frame angle=",limb_step," grip length error=",blade_error)
	print("GROUNDED_STRIKE slot=",a.slot," simultaneous lift=",simultaneous_lift," peak speed=",peak," stance drift=",planted_error)
	assert(peak>3.5 and peak<29.0,"Missing a controlled, fast sword cut")
	assert(simultaneous_lift<.018,"Both feet rose during a grounded strike")
	assert(planted_error<.026,"Feet slide away from the stance during the strike")
	assert(joint_motion[0]>10.0 and joint_motion[1]>9.0 and joint_motion[2]>8.0 and torso_max-torso_min>14.0,"Strike body remains rigid instead of loading hips and spine")
	assert(limb_step<8.0 and blade_error<.003,"Strike torso snaps or the blade loses grip")

# Test the actual AnimationPlayer cross-fade used by the route. A
# requested phase offset must not immediately reposition the torso or
# detach the blade, even when entering or exiting a grounded strike.
func _motion_blend_proof(a:Node3D)->void:
	var player:AnimationPlayer=a.animation_player
	for pair in [["run","strike"],["strike","idle"],["idle","run"]]:
		a.set_motion(pair[0],2.4)
		player.advance(.20)
		player.seek(player.current_animation_length*(.72 if pair[0]=="strike" else .34),true)
		player.advance(0.0)
		a.skeleton.force_update_all_bone_transforms()
		await process_frame
		var pelvis:Vector3=a._pos("pelvis")
		var wrist:Vector3=a._pos("wrist."+a.sword_side)
		var tip:Vector3=a.blade_tip.global_position
		a.set_motion(pair[1],2.4)
		player.advance(0.0)
		a.skeleton.force_update_all_bone_transforms()
		await process_frame
		assert(pelvis.distance_to(a._pos("pelvis"))*a.rig_scale<.001)
		assert(wrist.distance_to(a._pos("wrist."+a.sword_side))*a.rig_scale<.001)
		assert(tip.distance_to(a.blade_tip.global_position)<.001)
		var step:=0.0
		for sample in 12:
			tip=a.blade_tip.global_position
			player.advance(.01)
			a.skeleton.force_update_all_bone_transforms()
			await process_frame
			step=maxf(step,tip.distance_to(a.blade_tip.global_position))
		assert(step<.30,"Blade snaps during the actual cross-fade: %s to %s, %.3f m"%[pair[0],pair[1],step])
		print("MOTION_BLEND slot=",a.slot," states=",pair," immediate zero snap; 10ms peak tip movement=",step)

func _run()->void:
	folder=OS.get_environment("LOTV_HERO_MOTION_VISUAL_DIR")
	var world:=Node3D.new()
	root.add_child(world)
	var lines:Array[AABB]=[]
	var total:=0
	var render_only:=OS.get_environment("LOTV_HERO_MOTION_RENDER_ONLY")=="1"
	for slot in 4:
		var a=ACTOR.new()
		world.add_child(a)
		a.position.x=-2.025+slot*1.35
		assert(a.configure(slot))
		assert(a.configured and a.skeleton.get_bone_count()>=67)
		assert(a.model.find_children("*","MeshInstance3D",true,false).size()>=5)
		assert(a.blade_tip!=null and a.blade_start!=null)
		a.animation_player.callback_mode_process=AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_MANUAL
		actors.append(a)
		if render_only:continue
		var min_grip:=1000000
		var marker_max:=0.0
		for state in ["idle","walk","run","duck","strike"]:
			var key:String="trial/"+str(state)
			var clip:Animation=a.animation_player.get_animation(key)
			assert(clip!=null and clip.length>.6 and clip.loop_mode==Animation.LOOP_LINEAR)
			var overall:=AABB();var tip_extent:=AABB();var arch_margin:=100.0
			var min_y:=100.0;var stance_error:=0.0;var radial:=0.0
			for sample in 14:
				var phase:=float(sample)/14.0
				_pose(a,state,phase)
				await process_frame
				var check:=_range(a,state)
				var b:AABB=check.bounds
				var tip:Vector3=a.to_local(a.blade_tip.global_position)
				if sample==0:overall=b;tip_extent=AABB(tip,Vector3.ZERO)
				else:overall=overall.merge(b);tip_extent=tip_extent.expand(tip)
				arch_margin=minf(arch_margin,float(check.arch_margin))
				min_y=minf(min_y,b.position.y)
				total+=int(check.n)
				radial=maxf(radial,float(check.radial))
				if slot==0:min_grip=mini(min_grip,_grip_proof(a))
				if slot in [1,3]:marker_max=maxf(marker_max,_authored_marker_error(a))
				if state in ["walk","run","duck"]:
					var stance:=.64 if state=="duck" else (.43 if state=="run" else .60)
					var sole:=0.0
					if slot==2:sole=.046 if state=="duck" else (.019 if state=="run" else .015)
					for j in 2:
						var u:=fposmod(phase+float(j)*.5,1.0)
						if u<stance-.006:
							var foot:Vector3=a.skeleton.get_bone_global_pose(a.bone["foot."+["L","R"][j]]).origin
							var y_error:=absf((foot.y-a.feet[j].y)*a.rig_scale-sole)
							stance_error=maxf(stance_error,y_error)
			assert(min_y>-.025,"Actual deformed mesh penetrates support plane too far")
			assert(stance_error<.035,"Authored stance foot exceeded vertical contact tolerance")
			if state=="duck":assert(arch_margin>.08)
			if state=="run":
				assert(radial<.979,"Running carry exceeds measured universal road radius: "+str(radial))
				await _running_stride_proof(a)
				# Every vertex, every baked run key and its midpoint. This
				# checks the complete skinned cape and weapon, not just bones.
				var gate_margin:=INF
				var gate_radius:=0.0
				var gate_count:=0
				for keyframe in 63:
					_pose(a,"run",float(keyframe)/62.0)
					await process_frame
					var gate:=_range(a,"run",true)
					gate_margin=minf(gate_margin,float(gate.gate_margin))
					gate_radius=maxf(gate_radius,float(gate.radial))
					gate_count+=int(gate.n)
				assert(gate_margin>.015,"Actual running geometry clips the standing gate")
				assert(gate_radius<.979,"Actual running geometry exceeds certified road turn radius")
				print("RUN_GATE slot=",slot," full weighted vertices=",gate_count," minimum standing gate clearance=",gate_margin," radial=",gate_radius)
			if state=="strike":
				assert(maxf(tip_extent.size.y,tip_extent.size.x)>.34,"Sword stays still during the cut")
				assert(tip_extent.end.z>.65 and tip_extent.end.z<1.55,"Strike misses the engagement envelope")
				lines.append(overall)
				await _strike_power_proof(a)
			print("HERO_MOTION ",slot," ",state," actual sampled bounds=",overall," stance_yerr=",stance_error," arch_margin=",arch_margin," radial=",radial," tip=",tip_extent)
		if slot==0:assert(min_grip>=20,"Magic sword not gripped by actual hand surface")
		if slot in [1,3]:assert(marker_max<.055,"Measured marker disconnected from real sword")
		print("HERO_ANCHOR ",slot," grip surface samples=",min_grip if slot==0 else -1," actual authored sword marker max error=",marker_max)
		await _motion_blend_proof(a)
		# Ground callback corrects a stance foot by .10m on a synthetic stair;
		# real route geometry supplies absolute world Y in the integrated game.
		a.set_motion("walk",1.25)
		_pose(a,"walk",.05)
		var stance_name:="foot.L"
		var before:Vector3=a.skeleton.get_bone_global_pose(a.bone[stance_name]).origin
		a.set_ground_sampler(func(_foot:Vector3)->float:return a.global_position.y+.10)
		a.set_process(false)
		a._process(0.0)
		var after:Vector3=a.skeleton.get_bone_global_pose(a.bone[stance_name]).origin
		var rise:float=(after.y-before.y)*a.rig_scale
		assert(rise>.075 and rise<.125,"Stair support doesn't follow the actual ankle joint")
		a.set_ground_sampler(Callable())
		a.set_process(false)
		a.animation_player.callback_mode_process=AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_MANUAL
		print("HERO_SUPPORT ",slot," actual stance foot rise=",rise)
	if render_only:
		assert(not folder.is_empty() and DisplayServer.get_name()!="headless")
		await _native_review(world)
		world.queue_free()
		await process_frame
		print("PASS HERO_MOTION_NATIVE reviewed run and grounded strike phase frames")
		quit()
		return
	# House rehearsal sends the two outer lanes through the gate first.
	# Verify both the palace order and the different actual yard order.
	for order in [[0,1,2,3],[0,2,3,1]]:
		for i in 3:
			var clearance:=1.35+lines[order[i+1]].position.x-lines[order[i]].end.x
			print("HERO_LINE order=",order," pair=",i," clearance=",clearance)
			assert(clearance>.055,"Adjacent strike envelopes overlap")
	print("PASS all four exact imported heroes, five skeletal clips, authored sword anchors, stance and gate proofs; weighted vertices sampled=",total)
	if not folder.is_empty() and DisplayServer.get_name()!="headless":await _native_review(world)
	world.queue_free()
	await process_frame
	quit()

func _native_review(world:Node3D)->void:
	# Genuine engine images for integration review only. This isolated test
	# has no ownership state, live map changes or UI. The integrated route
	# test separately captures the actual palace/castle gameplay.
	var env:=WorldEnvironment.new()
	env.environment=Environment.new()
	env.environment.background_mode=Environment.BG_COLOR
	env.environment.background_color=Color("#44373d")
	env.environment.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR
	env.environment.ambient_light_color=Color("#d5c2b0")
	env.environment.ambient_light_energy=.48
	world.add_child(env)
	var light:=DirectionalLight3D.new();light.rotation_degrees=Vector3(-52,-30,0);light.light_color=Color("#ffe0b0");light.light_energy=1.05;light.shadow_enabled=true
	world.add_child(light)
	var fill:=DirectionalLight3D.new();fill.rotation_degrees=Vector3(-30,130,0);fill.light_color=Color("#a5b7df");fill.light_energy=.28;world.add_child(fill)
	var mat:=StandardMaterial3D.new();mat.albedo_color=Color("#5d5052");mat.roughness=.86
	var plane:=MeshInstance3D.new();var m:=PlaneMesh.new();m.size=Vector2(15,15);m.material=mat;plane.mesh=m;world.add_child(plane)
	var camera:=Camera3D.new()
	camera.projection=Camera3D.PROJECTION_ORTHOGONAL
	camera.keep_aspect=Camera3D.KEEP_WIDTH
	camera.size=6.8
	world.add_child(camera)
	camera.position=Vector3(3.8,3.2,9.5)
	camera.look_at(Vector3(0,1.0,0))
	camera.make_current()
	DirAccess.make_dir_recursive_absolute(folder)
	var render_loop_before:=RenderingServer.render_loop_enabled
	RenderingServer.render_loop_enabled=false
	for info in [["run",.00],["run",.12],["run",.36],["run",.58],["run",.81],["duck",.15],["strike",.16],["strike",.27],["strike",.39],["strike",.48],["strike",.54],["strike",.67],["strike",.76],["strike",.90]]:
		var state:String=info[0]
		var phase:float=info[1]
		for a in actors:
			_pose(a,state,fposmod(phase+float(a.slot)*.035,1.0))
		await process_frame
		RenderingServer.force_draw(false)
		RenderingServer.force_sync()
		var file:=folder.path_join("hero-line-%s-%02d.png"%[state,roundi(phase*100)])
		assert(root.get_texture().get_image().save_png(file)==OK)
	RenderingServer.render_loop_enabled=render_loop_before
