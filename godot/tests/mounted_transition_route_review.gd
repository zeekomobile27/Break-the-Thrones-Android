extends SceneTree
## Virtual game-art motion proof, not live/server action. All path
## waypoints originate from the separately tested synthetic road survey.
const WALK="res://art/character/mounted_six_plus_review.glb"
const SPEED:=1.4933695
const CYCLE:=.8666666
const TURN_SECONDS:=3.5
const PHASE_START:=.890625
const TRANSITION_DURATION:=1.0
const TRANSITION_DIST:=SPEED*.5
const MOUNT_CENTER:=Vector3(.000431806,0,.210191667)
var segments:Array[Dictionary]=[]
var elapsed_total:=0.0
var traveled:=0.0
var folder:=""
func _initialize()->void:call_deferred("_run")
func _yaw(heading:int)->float:return [PI*.5,0.,-PI*.5,PI][heading]
func _segment(a:Vector2,b:Vector2,from_h:int,to_h:int)->void:
	var distance:=a.distance_to(b)
	if distance<=.0001 and from_h==to_h:return
	assert(distance<=.0001 or from_h==to_h)
	if distance>0:
		var expected:Vector2=[Vector2.RIGHT,Vector2.DOWN,Vector2.LEFT,Vector2.UP][from_h]
		assert((b-a).normalized().is_equal_approx(expected),"route segment heading mismatch")
	else:assert((to_h-from_h+4)%4 in [1,3],"non-cardinal virtual turn")
	if not segments.is_empty():assert(segments.back().b.is_equal_approx(a) and segments.back().h1==from_h,"discontinuous virtual route")
	var duration:=2.*TRANSITION_DURATION+_walk_duration(distance) if distance>0 else TURN_SECONDS
	if distance>0:assert(distance>2.*TRANSITION_DIST,"short segment needs dedicated clip")
	segments.append({"a":a,"b":b,"h0":from_h,"h1":to_h,"begin":elapsed_total,"end":elapsed_total+duration,"walk_begin":traveled,"walk_end":traveled+distance,"turn":distance<=.0001})
	elapsed_total+=duration
	traveled+=distance
func _path(rows:Array)->void:
	assert(rows.size()>1)
	for i in range(1,rows.size()):
		var a:Dictionary=rows[i-1]
		var b:Dictionary=rows[i]
		var q:=Vector2(a.x,a.z)
		var p:=Vector2(b.x,b.z)
		_segment(q,p,int(a.h),int(a.h))
		_segment(p,p,int(a.h),int(b.h))
func _stop_clip(distance:float)->String:
	if is_equal_approx(distance,3.45):return "MountedStop_Review_P4024"
	if is_equal_approx(distance,15.25):return "MountedStop_Review_P6000"
	if is_equal_approx(distance,4.5):return "MountedStop_Review_P2137"
	assert(false,"route segment has no verified phase-specific stop")
	return ""
func _stop_phase(distance:float)->float:
	if is_equal_approx(distance,3.45):return .40240808555820884
	if is_equal_approx(distance,4.5):return .2136865767378766
	if is_equal_approx(distance,15.25):return .6
	assert(false,"unverified stop phase")
	return 0.
func _walk_duration(distance:float)->float:
	var natural_cycles:float=(distance-2.*TRANSITION_DIST)/(SPEED*CYCLE)
	var delta:=fposmod(_stop_phase(distance)-PHASE_START,1.)
	var cycles:=roundf(natural_cycles-delta)+delta
	assert(cycles>0.)
	return cycles*CYCLE
func _sample(t:float)->Dictionary:
	for s in segments:
		if t<=s.end+.00001:
			var local:=clampf(t-s.begin,0.,s.end-s.begin)
			var f:=clampf(local/(s.end-s.begin),0.,1.)
			var y0:=_yaw(s.h0)
			var y1:=_yaw(s.h1)
			if s.turn:
				var stage:=minf(3.,floorf(f*4.))
				var part:=clampf(f*4.-stage,0.,1.)
				var angle:=lerp_angle(y0,y1,(stage+smoothstep(0.,1.,part))/4.)
				return {"p":s.a,"yaw":angle,"clip":"MountedPivotLeft_Review" if wrapf(y1-y0,-PI,PI)>0. else "MountedPivotRight_Review","phase":f,"distance":s.walk_begin,"t":t}
			var distance:float=s.a.distance_to(s.b)
			var walk_duration:float=_walk_duration(distance)
			var clip:="MountedWalk"
			var phase:=0.
			var travelled:=0.
			if local<TRANSITION_DURATION:
				clip="MountedStart_Review"
				phase=local/TRANSITION_DURATION
				travelled=TRANSITION_DIST*phase*phase
			elif local<TRANSITION_DURATION+walk_duration:
				var moving:=local-TRANSITION_DURATION
				phase=fmod(PHASE_START+moving/CYCLE,1.)
				var correction:=distance-2.*TRANSITION_DIST-SPEED*walk_duration
				travelled=TRANSITION_DIST+moving*SPEED+correction*smoothstep(0.,1.,moving/walk_duration)
			else:
				clip=_stop_clip(distance)
				phase=clampf((local-TRANSITION_DURATION-walk_duration)/TRANSITION_DURATION,0.,1.)
				travelled=distance-TRANSITION_DIST+TRANSITION_DIST*(2.*phase-phase*phase)
			return {"p":s.a.lerp(s.b,travelled/distance),"yaw":y0,"clip":clip,"phase":phase,"distance":s.walk_begin+travelled,"t":t}
	var last:Dictionary=segments.back()
	return {"p":last.b,"yaw":_yaw(last.h1),"clip":"MountedIdle","phase":0.,"distance":traveled,"t":t}
func _make_route(route:Dictionary)->Vector2:
	segments.clear()
	elapsed_total=0.0
	traveled=0.0
	var start:Dictionary=route.waypoints[0]
	var pos:=Vector2(start.x,start.z)
	var gate:=pos-Vector2(0,3.45)
	# Actual R3 gate study verified centered virtual envelope from z3.2 to6.8.
	_segment(gate,pos,1,1)
	_segment(pos,pos,1,int(start.h))
	_path(route.waypoints)
	var goal:Dictionary=route.waypoints.back()
	var target:=Vector2(goal.x,goal.z)
	var h:=int(goal.h)
	_segment(target,target,h,(h+1)%4)
	_segment(target,target,(h+1)%4,(h+2)%4)
	# Reverse every physical segment and heading; still travels forwards.
	var reverse:Array[Dictionary]=[]
	var forward:Array=route.waypoints
	for index in range(forward.size()-1,-1,-1):
		var node:Dictionary=forward[index]
		var old_h:int=int(forward[index-1].h) if index>0 else int(start.h)
		if index==forward.size()-1:
			reverse.append({"x":node.x,"z":node.z,"h":(int(node.h)+2)%4})
		else:
			reverse.append({"x":node.x,"z":node.z,"h":(old_h+2)%4})
	_path(reverse)
	_segment(pos,pos,(int(start.h)+2)%4,3)
	_segment(pos,gate,3,3)
	assert(segments[0].a.is_equal_approx(gate) and segments.back().b.is_equal_approx(gate))
	for seg in segments:
		if not seg.turn:assert(not _stop_clip(seg.a.distance_to(seg.b)).is_empty())
	return gate

const TIERS:Array[int]=[1,2,5,10]
class OfflineSession extends VillageSession:
	var attempted_network:=0
	func _ready()->void:pass
	func _process(_delta:float)->void:pass
	func restore(_strategy_first:bool=false)->void:
		attempted_network+=1
	func strategy_request(_action:Dictionary)->void:
		attempted_network+=1
	func _post(_url:String,_body:String,_headers_value:PackedStringArray)->Dictionary:
		attempted_network+=1
		return {"ok":false,"error":"ROUTE_REVIEW_NETWORK_BLOCKED"}

var scene:Node3D
func _receipt()->Dictionary:
	var plots:Array=[]
	var prices:Array=[]
	for i in 100:
		var expanded:=true
		plots.append({"seat":i,"name":"ROUTE_FIXTURE_%03d"%i,"homeTier":TIERS[i%4],
			"farmTier":1+i%3 if expanded else 0,"expanded":expanded})
	var cost:={"gold":10,"wood":20,"stone":30,"marble":0}
	for i in 10:prices.append(cost.duplicate())
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001",
		"villageName":{"ar":"LOCAL ROUTE REVIEW","en":"LOCAL ROUTE REVIEW"},
		"revision":1,"memberCount":100,"ownSeat":44,"ownRevision":1,
		"resources":{"gold":500,"wood":400,"stone":400,"marble":80},
		"catalog":{"home":prices,"farm":[cost,cost,cost],"expand":cost},
		"plots":plots,"receipt":null}



# Review-only mathematical floor/animation sampler. It asks actual imported
# triangles under the avatar, never the terrain texture or a dummy plane.
const FOOT_NAMES=["Front_Hoof_L","Front_Hoof_R","Hind_Hoof_L","Hind_Hoof_R"]
const SUPPORT_PAD:=.006
const VERTICAL_RATE:=.45
var foot_data:Dictionary={}
var floor_bins:Dictionary={}
var floor_total:=0
var query_total:=0
var query_hits:=0

func _collect_ground(area:Rect2)->void:
	for n in scene.root_geometry.find_children("*","MeshInstance3D",true,false):
		var mesh:=n as MeshInstance3D
		if mesh.mesh==null:continue
		var box:AABB=mesh.global_transform*mesh.get_aabb()
		if box.position.y>.4 or box.end.y<-.15:continue
		if not Rect2(Vector2(box.position.x,box.position.z),Vector2(box.size.x,box.size.z)).intersects(area):continue
		var faces:=mesh.mesh.get_faces()
		for i in range(0,faces.size(),3):
			var a:=mesh.global_transform*faces[i]
			var b:=mesh.global_transform*faces[i+1]
			var c:=mesh.global_transform*faces[i+2]
			if minf(a.y,minf(b.y,c.y))>.38 or maxf(a.y,maxf(b.y,c.y))<-.15:continue
			var v:Vector3=(b-a).cross(c-a)
			if absf(v.y)<.0000001:continue
			var lo:=Vector2(minf(a.x,minf(b.x,c.x)),minf(a.z,minf(b.z,c.z)))
			var hi:=Vector2(maxf(a.x,maxf(b.x,c.x)),maxf(a.z,maxf(b.z,c.z)))
			if not Rect2(lo,hi-lo).intersects(area):continue
			lo=lo.max(area.position)
			hi=hi.min(area.end)
			var tri:=PackedVector3Array([a,b,c])
			floor_total+=1
			for ix in range(floori(lo.x),floori(hi.x)+1):
				for iz in range(floori(lo.y),floori(hi.y)+1):
					var key:=Vector2i(ix,iz)
					if not floor_bins.has(key):floor_bins[key]=[]
					floor_bins[key].append(tri)

func _floor(x:float,z:float)->float:
	query_total+=1
	var key:=Vector2i(floori(x),floori(z))
	var result:=-INF
	for tri in floor_bins.get(key,[]):
		var hit:Variant=Geometry3D.segment_intersects_triangle(Vector3(x,.38,z),Vector3(x,-.15,z),tri[0],tri[1],tri[2])
		if hit is Vector3:result=maxf(result,hit.y)
	assert(is_finite(result),"No imported floor triangle under sampled sole")
	query_hits+=1
	return result

func _foot_local(clip:String,phase:float,n:String)->Vector3:
	assert(foot_data.has(clip))
	var rows:Array=foot_data[clip].samples
	var i:=clampf(phase,0.,1.)*float(rows.size()-1)
	var k:=floori(i)
	var a:Dictionary=rows[k].feet[n]
	var b:Dictionary=rows[mini(k+1,rows.size()-1)].feet[n]
	return Vector3(a.x,a.y,a.z).lerp(Vector3(b.x,b.y,b.z),i-float(k))

func _support(state:Dictionary)->Dictionary:
	var v:=Basis(Vector3.UP,state.yaw)
	var origin:=Vector3(state.p.x,0,state.p.y)-v*MOUNT_CENTER
	var phase:float=state.phase
	var offsets:Array[float]=[]
	var sole_y:Array[float]=[]
	for n in FOOT_NAMES:
		var f:=origin+v*_foot_local(state.clip,phase,n)
		var ground:=_floor(f.x,f.z)
		offsets.append(ground-f.y+SUPPORT_PAD)
		sole_y.append(f.y)
	return {"root":offsets.max(),"offsets":offsets,"local_sole_heights":sole_y,"phase":phase}

func _photo(name:String,actor:Node3D,angle:float)->void:
	if folder.is_empty() or DisplayServer.get_name()=="headless":return
	# Approved basis/zoom, camera follows only for this offline proof.
	scene.focus=Vector3(actor.position.x,0,actor.position.z)
	scene.desired_focus=scene.focus
	scene.distance=13.
	scene.desired_distance=13.
	scene._sync_camera(1.)
	assert(is_equal_approx(scene.yaw,scene.VILLAGE_YAW) and is_equal_approx(scene.pitch,scene.VILLAGE_PITCH))
	for i in 2:await process_frame
	await RenderingServer.frame_post_draw
	var pic:=root.get_texture().get_image()
	assert(pic.get_size()==Vector2i(720,1600))
	assert(pic.save_png(folder.path_join(name))==OK)

func _run()->void:
	_review_import_uids("res://art/character","mounted_six_plus_review")
	root.size=Vector2i(720,1600)
	folder=OS.get_environment("LOTV_VISUAL_REVIEW_DIR")
	if not folder.is_empty():DirAccess.make_dir_recursive_absolute(folder)
	await process_frame
	scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	var session:=OfflineSession.new()
	scene.add_child(session)
	session.verified=true
	scene.session=session
	scene.boot_snapshot=_receipt()
	root.add_child(scene)
	await process_frame
	scene._show_village()
	await process_frame
	assert(scene.world_ready and scene.snapshot.memberCount==100 and session.attempted_network==0)
	scene.render_quality_mode="high"
	scene._apply_mobile_render_budget(true)
	scene.process_mode=Node.PROCESS_MODE_DISABLED
	var doc:Dictionary=JSON.parse_string(FileAccess.get_file_as_string(OS.get_environment("LOTV_ROUTE_NETWORK_REPORT")))
	foot_data=JSON.parse_string(FileAccess.get_file_as_string(OS.get_environment("LOTV_HOOF_CONTACT_REPORT"))).clips
	assert(foot_data.size()>=9 and doc.paths.size()==1)
	var route:Dictionary={}
	for p in doc.paths:
		if p.seat==85 and p.zone==0:route=p;break
	assert(not route.is_empty())
	var gate:=_make_route(route)
	var lot:Dictionary=scene.lots[85]
	assert(lot.tier>=2 and gate.is_equal_approx(Vector2(lot.position.x,lot.position.z+3.3)))
	var area:=Rect2(gate,Vector2.ZERO)
	for s in segments:
		area=area.expand(s.a).expand(s.b)
	_collect_ground(area.grow(2.))
	assert(floor_total>0)
	var frames:=ceili(elapsed_total*60)
	var needs:Array[float]=[]
	var samples:Array[Dictionary]=[]
	var states:Array[Dictionary]=[]
	for i in range(frames+1):
		var state:=_sample(minf(elapsed_total,i/60.))
		var support:=_support(state)
		needs.append(support.root)
		samples.append(support)
		states.append(state)
	# Minimal Lipschitz upper envelope: anticipate small step before contact,
	# then ease down at a bounded vertical speed, never clip a sampled sole.
	var grounded: Array[float]=needs.duplicate()
	for i in range(1,grounded.size()):
		grounded[i]=maxf(grounded[i],grounded[i-1]-VERTICAL_RATE/60.)
	for i in range(grounded.size()-2,-1,-1):
		grounded[i]=maxf(grounded[i],grounded[i+1]-VERTICAL_RATE/60.)
	var min_clear:=INF
	var max_support_gap:=0.
	var max_dy:=0.
	for i in grounded.size():
		var clearance:float=grounded[i]-needs[i]+SUPPORT_PAD
		min_clear=minf(min_clear,clearance)
		max_support_gap=maxf(max_support_gap,clearance)
		if i>0:max_dy=maxf(max_dy,absf(grounded[i]-grounded[i-1]))
	assert(min_clear>=.005 and max_dy<=VERTICAL_RATE/60.+.00001 and max_support_gap<.18)
	# Quantify route displacement from the same measured animated sole
	# samples, including actual clip boundaries. Near-ground threshold is
	# a visual proxy for contact, not physics or handset FPS.
	var planted_by_clip:Dictionary={}
	var max_root_step:=0.
	for i in range(1,states.size()):
		var previous:Dictionary=states[i-1]
		var current:Dictionary=states[i]
		max_root_step=maxf(max_root_step,previous.p.distance_to(current.p))
		for n in FOOT_NAMES:
			var a:=_foot_local(previous.clip,previous.phase,n)
			var b:=_foot_local(current.clip,current.phase,n)
			if maxf(a.y,b.y)>.012 or absf(a.y-b.y)*60.>.10:continue
			var v0:=Basis(Vector3.UP,previous.yaw)
			var v1:=Basis(Vector3.UP,current.yaw)
			var p0:Vector3=Vector3(previous.p.x,0,previous.p.y)+v0*(a-MOUNT_CENTER)
			var p1:Vector3=Vector3(current.p.x,0,current.p.y)+v1*(b-MOUNT_CENTER)
			var key:String=current.clip
			if not planted_by_clip.has(key):planted_by_clip[key]=[]
			planted_by_clip[key].append(Vector2(p1.x-p0.x,p1.z-p0.z).length()*60.)
	assert(max_root_step<(SPEED+.03)/60.+.00001)
	var planted_summary:Dictionary={}
	for key in planted_by_clip:
		var list:Array=planted_by_clip[key]
		list.sort()
		if not list.is_empty():planted_summary[key]={"count":list.size(),"median":list[int(list.size()/2)],"p90":list[int((list.size()-1)*.9)]}
	var actor:Node3D=load(WALK).instantiate()
	scene.root_geometry.add_child(actor)
	for node in actor.find_children("*","MeshInstance3D",true,false):
		var mesh:=node as MeshInstance3D
		if mesh.mesh==null or not str(mesh.name).contains("Bay_Horse"):continue
		for surface in mesh.mesh.get_surface_count():
			var raw:=mesh.mesh.surface_get_material(surface) as StandardMaterial3D
			if raw==null or not str(raw.resource_name) in ["Coat","Hair"]:continue
			var mat:=raw.duplicate() as StandardMaterial3D
			mat.albedo_color=Color("#79472f") if raw.resource_name=="Coat" else Color("#292524")
			mesh.set_surface_override_material(surface,mat)
	var ap:AnimationPlayer
	for child in actor.find_children("*","AnimationPlayer",true,false):ap=child;break
	assert(is_instance_valid(ap) and ap.has_animation("MountedWalk"))
	ap.play("MountedStart_Review")
	# Exercise the actual imported Godot animation playback at every 60Hz
	# timeline sample in headless mode, not merely the file names.
	var max_pose_step:=0.
	var engine_frames:=0
	if DisplayServer.get_name()=="headless":
		var horse:Skeleton3D
		for n in actor.find_children("*","Skeleton3D",true,false):
			if (n as Skeleton3D).find_bone("Front_Hoof_L")>=0:horse=n;break
		assert(is_instance_valid(horse))
		var last_pose:Dictionary={}
		for k in states.size():
			var st:Dictionary=states[k]
			if ap.current_animation!=st.clip:ap.play(st.clip)
			var info:Dictionary=foot_data[st.clip]
			ap.seek(lerpf(info.start,info.end,st.phase),true)
			ap.advance(0.)
			horse.force_update_all_bone_transforms()
			for n in FOOT_NAMES:
				var point:Vector3=horse.get_bone_global_pose(horse.find_bone(n)).origin
				if last_pose.has(n):max_pose_step=maxf(max_pose_step,point.distance_to(last_pose[n]))
				last_pose[n]=point
			engine_frames+=1
		assert(engine_frames==states.size() and max_pose_step<.18,"unrealistic actual skeleton jump")
	# Exact diagnostic frames along real geometry, outward/turn/market/return.
	var times:Array[float]=[0.,.5,1.1,2.5,3.25,4.5,6.3,8.3,elapsed_total*.5,elapsed_total-4.1,elapsed_total-.5,elapsed_total]
	for i in times.size():
		var k:=clampi(roundi(times[i]*60),0,frames)
		var st:Dictionary=states[k]
		actor.rotation.y=st.yaw
		actor.position=Vector3(st.p.x,grounded[k],st.p.y)-Basis(Vector3.UP,st.yaw)*MOUNT_CENTER
		if ap.current_animation!=st.clip:ap.play(st.clip)
		var info:Dictionary=foot_data[st.clip]
		ap.seek(lerpf(info.start,info.end,st.phase),true)
		ap.advance(0.)
		await _photo("motion_%02d.png"%i,actor,st.yaw)
	var max_speed_correction:=0.
	for row in segments:
		if not row.turn:
			var d:float=row.a.distance_to(row.b)
			var td:=_walk_duration(d)
			max_speed_correction=maxf(max_speed_correction,absf(d-2.*TRANSITION_DIST-SPEED*td)*1.5/td)
	assert(max_speed_correction<.03)
	var result={"review_only":true,"max_walk_speed_correction":max_speed_correction,"max_virtual_root_step":max_root_step,"actual_engine_frames":engine_frames,"max_actual_hoof_bone_step":max_pose_step,"planted_horizontal_slip":planted_summary,"seat":85,"ground_triangles":floor_total,"actual_ground_rays":query_total,"ground_hits":query_hits,"sample_frames":frames+1,"duration_seconds":elapsed_total,"walk_distance":traveled,"min_support_clearance":min_clear,"max_support_clearance":max_support_gap,"max_root_y_delta_60hz":max_dy,"network_requests":session.attempted_network,"caveat":"Phase-matched actual virtual start/walk/stop/pivot fixture, no server or live movement. Other lengths not enabled."}
	var out:=OS.get_environment("LOTV_WORLD_MOTION_REPORT")
	if not out.is_empty():FileAccess.open(out,FileAccess.WRITE).store_string(JSON.stringify(result,"  "))
	print("WORLD_MOTION ",JSON.stringify(result))
	assert(session.attempted_network==0)
	ap.stop()
	ap.clear_caches()
	for lib in ap.get_animation_library_list():ap.remove_animation_library(lib)
	for child in actor.find_children("*","MeshInstance3D",true,false):
		var mesh:=child as MeshInstance3D
		mesh.skeleton=NodePath("")
		mesh.skin=null
		mesh.material_override=null
		if mesh.mesh!=null:
			for surface in mesh.mesh.get_surface_count():mesh.set_surface_override_material(surface,null)
		mesh.mesh=null
	for child in actor.find_children("*","Skeleton3D",true,false):(child as Skeleton3D).clear_bones()
	actor.free()
	scene.free()
	await process_frame
	print("PASS actual phase-matched mounted route fixture, no live movement")
	quit()

# External audit packs add only new review assets to exact exported data.
# Register their generated import UIDs, leaving original resources intact.
func _review_import_uids(directory:String,prefix:String="")->void:
	var dir:=DirAccess.open(directory)
	assert(dir!=null)
	for child in dir.get_directories():
		if child!=".godot" and prefix.is_empty():_review_import_uids(directory.path_join(child))
	for file in dir.get_files():
		if not file.ends_with(".import") or not file.begins_with(prefix):continue
		var cfg:=ConfigFile.new()
		assert(cfg.load(directory.path_join(file))==OK)
		var uid:String=cfg.get_value("remap","uid","")
		if uid.is_empty():continue
		var number:=ResourceUID.text_to_id(uid)
		var path:=directory.path_join(file.trim_suffix(".import"))
		if not ResourceUID.has_id(number):ResourceUID.add_id(number,path)
		else:assert(ResourceUID.get_id_path(number)==path)
