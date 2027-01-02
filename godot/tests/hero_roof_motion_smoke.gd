extends "res://tests/route_frontage_smoke.gd"
const PLANNER=preload("res://scripts/strategy/house_practice_route.gd")
const ACTOR=preload("res://scripts/strategy/hero_trial_actor.gd")
var checked:=0
var closest:=INF
func _cell(p:Vector3)->Vector2i:return Vector2i(floori(p.x*4.0),floori(p.z*4.0))
func _map_roof(m:MeshInstance3D,ground:float)->Dictionary:
	var cells:Dictionary={}
	for si in m.mesh.get_surface_count():
		var arr:Array=m.mesh.surface_get_arrays(si)
		var verts:PackedVector3Array=arr[Mesh.ARRAY_VERTEX]
		var inds:PackedInt32Array=arr[Mesh.ARRAY_INDEX]
		var n:=verts.size() if inds.is_empty() else inds.size()
		for i in range(0,n,3):
			var a:Vector3=m.global_transform*verts[i if inds.is_empty() else inds[i]]
			var b:Vector3=m.global_transform*verts[i+1 if inds.is_empty() else inds[i+1]]
			var c:Vector3=m.global_transform*verts[i+2 if inds.is_empty() else inds[i+2]]
			if minf(a.y,minf(b.y,c.y))<ground+1.30:continue
			var det:float=(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x)
			if absf(det)<.000001:continue
			var lo:=_cell(a.min(b).min(c));var hi:=_cell(a.max(b).max(c))
			for x in range(lo.x,hi.x+1):
				for z in range(lo.y,hi.y+1):
					var k:=Vector2i(x,z)
					if not cells.has(k):cells[k]=[]
					cells[k].append([a,b,c,det])
	return cells
func _check_pose(a:Node3D,cells:Dictionary,ground:float,full:bool)->float:
	var clearance:=INF
	for m in a.find_children("*","MeshInstance3D",true,false):
		if m.mesh==null or not m.is_visible_in_tree() or m.name in ["ElectricFilaments","AnimatedFireTongues","LocalDecorativeArrow"]:continue
		var poses:Array[Transform3D]=[]
		if m.skin!=null:
			for j in m.skin.get_bind_count():
				var bind:int=m.skin.get_bind_bone(j)
				if bind<0:bind=a.skeleton.find_bone(m.skin.get_bind_name(j))
				poses.append(a.skeleton.get_bone_global_pose(bind)*m.skin.get_bind_pose(j))
		for si in m.mesh.get_surface_count():
			var arr:Array=m.mesh.surface_get_arrays(si)
			var vs:PackedVector3Array=arr[Mesh.ARRAY_VERTEX]
			var ids:PackedInt32Array=arr[Mesh.ARRAY_BONES] if not poses.is_empty() else PackedInt32Array()
			var ws:PackedFloat32Array=arr[Mesh.ARRAY_WEIGHTS] if not poses.is_empty() else PackedFloat32Array()
			var k:int=ids.size()/maxi(vs.size(),1)
			for vi in range(0,vs.size(),1 if full else 3):
				var p:Vector3=vs[vi] if poses.is_empty() else Vector3.ZERO
				for j in k:
					if ws[vi*k+j]>.000001:p+=(poses[ids[vi*k+j]]*vs[vi])*ws[vi*k+j]
				p=m.global_transform*p
				if p.y<ground+.95:continue
				for tri in cells.get(_cell(p),[]):
					var pa:Vector3=tri[0];var pb:Vector3=tri[1];var pc:Vector3=tri[2]
					var ab:Vector3=pb-pa;var ac:Vector3=pc-pa;var ap:Vector3=p-pa
					var u:float=(ap.x*ac.z-ap.z*ac.x)/float(tri[3])
					var v:float=(ab.x*ap.z-ab.z*ap.x)/float(tri[3])
					if u<-.000001 or v<-.000001 or u+v>1.000001:continue
					var y:float=pa.y+u*ab.y+v*ac.y
					clearance=minf(clearance,y-p.y)
					checked+=1
	return clearance
func _run()->void:
	scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	scene.defer_exterior_build=true
	scene.mobile_runtime_budget=true
	var session:=OfflineSession.new()
	scene.add_child(session);session.verified=true;scene.session=session
	scene.boot_snapshot=_receipt()
	root.add_child(scene);await process_frame;scene._show_village();await process_frame
	assert(scene.exterior_ready and scene.npc_homes.size()==20)
	var planner:=PLANNER.new();planner.setup(scene)
	var scales:Dictionary={}
	var actors:Array[Node3D]=[]
	for slot in 4:
		var a=ACTOR.new();scene.root_geometry.add_child(a);assert(a.configure(slot,true,false,true,true));actors.append(a)
		a.animation_player.callback_mode_process=AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_MANUAL
	for index in 20:
		var home:Node3D=scene.npc_homes[index]
		var s:=roundi(home.global_transform.basis.z.length()*1000)
		if scales.has(s):continue
		scales[s]=true
		var target:Dictionary=planner.targets(index)[0]
		var xf:Transform3D=target.home_transform
		var ground:float=(xf*Vector3(0,.05,0)).y
		var mesh:MeshInstance3D=home.find_child("ReferenceHome1",true,false)
		var cells:=_map_roof(mesh,ground)
		for slot in 4:
			var a:=actors[slot]
			var end:Vector2=target.ends[slot]
			a.global_position=Vector3(end.x,ground,end.y)
			a.rotation.y=float(target.headings[slot])
			a.set_archery_target(target.roofs[slot])
			a.set_motion("strike",1.0)
			var min_gap:=INF
			var frames:=109 if s==870 and slot in [0,2] else 55
			for f in frames:
				a.animation_player.play("trial/strike",0.0)
				a.animation_player.seek(a.animation_player.get_animation("trial/strike").length*float(f)/float(frames-1),true)
				a.animation_player.advance(0.0);a.skeleton.force_update_all_bone_transforms()
				await process_frame
				min_gap=minf(min_gap,_check_pose(a,cells,ground,frames==109))
			closest=minf(closest,min_gap)
			print("HOUSE_ROOF scale=",s," slot=",slot," actual vertical ray margin=",min_gap)
	assert(scales.size()==3)
	assert(checked==0,"Exterior heroes must never overlap real roof geometry")
	assert(closest==INF,"Exterior attack must not cross the roof volume")
	print("PASS HOUSE_ROOF exact projected triangle intersections=",checked," minimum clearance=",closest)
	scene.queue_free();await process_frame;quit()
