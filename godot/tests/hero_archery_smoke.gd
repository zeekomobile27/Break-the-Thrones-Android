extends SceneTree
## Real imported heroes in the production archery mode. No server or
## actual gameplay damage. Samples every phase and checks the simulated
## visual shot, hand attachment, grounded pose and immutable clip cache.
const ACTOR=preload("res://scripts/strategy/hero_trial_actor.gd")
var visual_dir:=""
var camera:Camera3D
func _initialize()->void:call_deferred("_run")

func _setup_visual()->void:
	visual_dir=OS.get_environment("LOTV_ARCHERY_VISUAL_DIR")
	if visual_dir.is_empty() or DisplayServer.get_name()=="headless":return
	DirAccess.make_dir_recursive_absolute(visual_dir)
	var world:=WorldEnvironment.new()
	var env:=Environment.new()
	env.background_mode=Environment.BG_COLOR
	env.background_color=Color("#242f39")
	env.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color=Color("#e9d1a9")
	env.ambient_light_energy=.64
	world.environment=env
	root.add_child(world)
	camera=Camera3D.new()
	root.add_child(camera)
	camera.position=Vector3(2.4,1.64,3.2)
	camera.look_at(Vector3(0,.98,0),Vector3.UP)
	camera.fov=36.0
	camera.current=true
	var key:=DirectionalLight3D.new()
	root.add_child(key)
	key.rotation_degrees=Vector3(-38,-35,0)
	key.light_energy=.85
	var fill:=DirectionalLight3D.new()
	root.add_child(fill)
	fill.rotation_degrees=Vector3(-23,130,0)
	fill.light_energy=.35
	var floor:=MeshInstance3D.new()
	var ground:=PlaneMesh.new()
	ground.size=Vector2(20,20)
	var surface:=StandardMaterial3D.new()
	surface.albedo_color=Color("#403d38")
	surface.roughness=1.0
	ground.material=surface
	floor.mesh=ground
	root.add_child(floor)

func _capture(slot:int,label:String)->void:
	if not is_instance_valid(camera):return
	await process_frame
	await RenderingServer.frame_post_draw
	var image:=root.get_texture().get_image()
	assert(image!=null and not image.is_empty())
	assert(image.save_png(visual_dir.path_join("hero-%d-%s.png"%[slot,label]))==OK)


func _pose(actor:Node3D,motion:String,t:float)->void:
	var player:AnimationPlayer=actor.animation_player
	player.seek(t,true)
	player.advance(0.0)
	actor.skeleton.force_update_all_bone_transforms()
	actor._sync_archery()

# Check actual visible vertex bounds, including skinned capes and the
# carried bow, against the same 1.6095 m standing gate aperture.
func _gate_margin(actor:Node3D,house:bool=false)->float:
	var margin:=INF
	for m in actor.find_children("*","MeshInstance3D",true,false):
		if m.mesh==null or not m.is_visible_in_tree():continue
		var xf:Transform3D=actor.global_transform.affine_inverse()*m.global_transform
		var poses:Array[Transform3D]=[]
		if m.skin!=null:
			for i in m.skin.get_bind_count():
				var j:int=m.skin.get_bind_bone(i)
				if j<0:j=actor.skeleton.find_bone(m.skin.get_bind_name(i))
				poses.append(actor.skeleton.get_bone_global_pose(j)*m.skin.get_bind_pose(i))
		for surface in m.mesh.get_surface_count():
			var arr:Array=m.mesh.surface_get_arrays(surface)
			var vs:PackedVector3Array=arr[Mesh.ARRAY_VERTEX]
			var inds:PackedInt32Array=arr[Mesh.ARRAY_BONES] if not poses.is_empty() else PackedInt32Array()
			var weights:PackedFloat32Array=arr[Mesh.ARRAY_WEIGHTS] if not poses.is_empty() else PackedFloat32Array()
			var k:int=inds.size()/maxi(vs.size(),1)
			for vi in range(0,vs.size(),5 if not poses.is_empty() else 1):
				var p:Vector3=vs[vi]
				if not poses.is_empty():
					p=Vector3.ZERO
					for q in k:
						var w:=weights[vi*k+q]
						if w>.000001:p+=(poses[inds[vi*k+q]]*vs[vi])*w
				p=xf*p
				var half_width:=.70035 if house else .80475
				var shift:float=[.02,-.115,.012,-.06][actor.slot] if house else 0.0
				if p.y>2.02:
					half_width*=sqrt(maxf(0.0,1.0-pow((p.y-2.02)/.45,2.0))) if p.y<2.47 else 0.0
				margin=minf(margin,half_width-absf(p.x+shift))
	return margin

func _run()->void:
	_setup_visual()
	for slot in 4:
		var actor:Node3D=ACTOR.new()
		root.add_child(actor)
		assert(actor.configure(slot,true,true,true),"Cannot load hero "+str(slot))
		actor.set_process(false)
		actor.animation_player.callback_mode_process=AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_MANUAL
		assert(actor.bow_mode and is_instance_valid(actor.archery))
		assert(actor.bow_side=="L" and actor._draw_side()=="R")
		var hidden:=0
		for m in actor.model.find_children("*","MeshInstance3D",true,false):
			if m.has_meta("archery_hidden_old_equipment"):
				assert(not m.visible)
				hidden+=1
			var label:=str(m.name).to_lower()
			if "sword" in label or "sun shield" in label:assert(not m.visible)
		assert(hidden>0 or slot==0)
		print("ARCHERY_EQUIPMENT slot=",slot," replaced original pieces=",hidden)
		assert(actor.archery.arrow.visible==false)
		if is_instance_valid(camera):
			var side:=signf(actor.to_local(actor.skeleton.to_global(actor._pos("upperarm."+actor.bow_side))).x)
			camera.position=Vector3(side*2.45,1.70,3.15)
			camera.look_at(Vector3(0,.98,.13),Vector3.UP)
		# The real equipment sequence begins on the back; the bow moves
		# to the hand once, not on each repeating arrow motion.
		actor._sync_archery()
		assert(actor.archery.equipped_weight==0.0 and actor.archery.quiver.visible)
		actor.set_motion("equip",1.0)
		actor.animation_player.play("trial/equip",0)
		var equip_reach:=INF
		var equip_length:float=actor.animation_player.current_animation_length
		assert(equip_length<.60)
		var prior_weight:=-1.0
		for n in 16:
			_pose(actor,"equip",float(n)*equip_length/16.0)
			assert(actor.archery.equipped_weight>=prior_weight)
			prior_weight=actor.archery.equipped_weight
			if n in [5,6,7]:
				var palm:Vector3=actor.skeleton.to_global(actor._grip_center(actor.bow_side))
				equip_reach=minf(equip_reach,palm.distance_to(actor.archery.grip.global_position))
			assert(not actor.archery.arrow.visible)
		assert(prior_weight>.99 and equip_reach<.21,"Hero never reached the bow")
		var before_transfer:Vector3=actor.archery.grip.global_position
		actor.animation_player.advance(.10)
		assert(actor.active_motion=="strike","Equip clip must trigger archery")
		print("ARCHERY_EQUIP slot=",slot," hand-to-bow reach=",equip_reach)
		actor.animation_player.play("trial/strike",0)
		actor.set_archery_target(Vector3(0,1.24,2.25))
		_pose(actor,"strike",0.0)
		assert(before_transfer.distance_to(actor.archery.grip.global_position)<.07,"Bow jumped between equip and draw")
		var feet:Array[Vector3]=[]
		var hand_error:=0.0
		var foot_error:=0.0
		var arrow_count:=0
		var flight_count:=0
		var draw_span:=0.0
		var previous_hand:Vector3
		var last_arrow_z:=-INF
		var min_aim_distance:=INF
		var max_tip_height:=-INF
		for n in 109:
			var t:=float(n)*2.25/108.0
			_pose(actor,"strike",t)
			if n==24:await _capture(slot,"raise")
			elif n==51:await _capture(slot,"draw")
			elif n==66:await _capture(slot,"release")
			var holder:Vector3=actor.skeleton.to_global(actor._grip_center(actor.bow_side))
			var drawer:Vector3=actor.skeleton.to_global(actor._grip_center(actor._draw_side()))
			hand_error=maxf(hand_error,holder.distance_to(actor.archery.grip.global_position))
			max_tip_height=maxf(max_tip_height,actor.archery.upper_tip.global_position.y)
			assert(holder.is_finite() and drawer.is_finite())
			if n==0:
				feet=[actor._pos("foot.L"),actor._pos("foot.R")]
				previous_hand=drawer
			for j in 2:
				var label:String=["L","R"][j]
				foot_error=maxf(foot_error,actor._pos("foot."+label).distance_to(feet[j])*actor.rig_scale)
			if t>.42 and t<1.16:
				assert(actor.archery.arrow.visible and actor.archery.string_bottom.visible)
				for segment in [actor.archery.string_top,actor.archery.string_bottom]:
					assert(segment.to_global(Vector3.UP*.5).distance_to(drawer)<.008)
				arrow_count+=1
				draw_span=maxf(draw_span,drawer.distance_to(previous_hand))
				min_aim_distance=minf(min_aim_distance,holder.distance_to(drawer))
				assert(actor.archery.arrow.global_position.distance_to(drawer)<.008)
				if t>.95:assert(actor.archery.arrow.global_transform.basis.z.dot(Vector3.BACK)>.93,"Drawn arrow must face the scene, not sideways")
			elif t>1.20 and t<1.59:
				assert(actor.archery.arrow.visible)
				var z:float=actor.archery.arrow.global_position.z
				assert(z>last_arrow_z-.001,"Arrow reverses")
				last_arrow_z=z
				flight_count+=1
			elif t>1.65:
				assert(not actor.archery.arrow.visible)
		assert(hand_error<.001 and foot_error<.001)
		assert(arrow_count>20 and flight_count>10 and draw_span>.11)
		assert(actor.archery.shot_count==1)
		assert(not actor.archery.string_bottom.visible)
		var straight:MeshInstance3D=actor.archery.string_top
		assert(straight.to_global(Vector3.UP*.5).distance_to(actor.archery.upper_tip.global_position)<.001)
		assert(straight.to_global(Vector3.DOWN*.5).distance_to(actor.archery.lower_tip.global_position)<.001)
		assert(max_tip_height<2.15)
		print("ARCHERY slot=",slot," hand error=",hand_error," feet error=",foot_error," draw span=",draw_span," minimum hand separation=",min_aim_distance," shot=",actor.archery.shot_count," max bow height=",max_tip_height)
		# Enforce stowing before the run; no weapon or loose arrow in hand.
		_pose(actor,"strike",2.08)
		assert(not actor.finish_strike_when_grounded() and actor.active_motion=="stow")
		actor.animation_player.play("trial/stow",0)
		var previous_weight:=1.0
		for n in 16:
			_pose(actor,"stow",float(n)*.66/16.0)
			assert(actor.archery.equipped_weight<=previous_weight+.0001)
			previous_weight=actor.archery.equipped_weight
			assert(not actor.archery.arrow.visible)
		assert(previous_weight<.01)
		actor.animation_player.advance(.10)
		assert(actor.active_motion=="idle" and actor.finish_strike_when_grounded())
		# Running retains both hands free and the back-mounted equipment.
		actor.set_motion("run",2.4)
		actor.animation_player.play("trial/run",0)
		var first:Vector3=actor._pos("wrist."+actor.bow_side)
		var pump:=0.0
		var width:=0.0
		var gate_margin:=INF
		var house_margin:=INF
		for n in 33:
			_pose(actor,"run",float(n)*.64/32.0)
			pump=maxf(pump,actor._pos("wrist."+actor.bow_side).distance_to(first)*actor.rig_scale)
			width=maxf(width,maxf(absf(actor.archery.upper_tip.global_position.x),absf(actor.archery.lower_tip.global_position.x)))
			assert(not actor.archery.arrow.visible and actor.archery.equipped_weight==0.0)
			var back:Transform3D=actor._archery_back_poses()[0]
			assert(actor.archery.bow.global_position.distance_to(back.origin)<.001)
			var chest:Vector3=actor.skeleton.to_global(actor._pos("chest"))
			assert((actor.archery.bow.global_position-chest).dot(Vector3.BACK)<-.15)
			assert(actor.archery.hanger.size()==2)
			for i in 2:
				var strap:MeshInstance3D=actor.archery.hanger[i]
				assert(strap.visible)
				var attachment:=strap.global_transform.origin+strap.global_transform.basis.y*.5
				var bow_attachment:Vector3=actor.archery.bow.to_global(actor.archery._bow_point(.47 if i==0 else -.10))
				assert(attachment.distance_to(bow_attachment)<.001,"Sling must touch bow in every carried pose")
			if n%4==0:
				gate_margin=minf(gate_margin,_gate_margin(actor))
				house_margin=minf(house_margin,_gate_margin(actor,true))
		assert(width<.70 and pump>.09,"carried bow gate clearance or arm motion")
		print("ARCHERY_RUN slot=",slot," bow tip width=",width," arm movement=",pump," actual sampled gate margin=",gate_margin," house clearance=",house_margin)
		assert(gate_margin>0.0 and house_margin>0.0,"Visible body or bow exceeds the existing gate")
		_pose(actor,"run",.22)
		if is_instance_valid(camera):
			camera.position=Vector3(2.45,1.72,-3.10)
			camera.look_at(Vector3(0,.98,0),Vector3.UP)
		await _capture(slot,"carry")
		actor.free()
	print("PASS four original heroes with grounded visual archery, attached bows, draw and release, projectile lifecycle, and carried-bow clearance")
	quit()
