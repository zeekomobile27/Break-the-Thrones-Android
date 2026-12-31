extends SceneTree
## Virtual game-art motion proof, not live/server action. All path
## waypoints originate from the separately tested synthetic road survey.
const WALK="res://art/character/mounted_companion_walk_review.glb"
const SPEED:=1.4933695
const CYCLE:=.8666666
const TURN_SECONDS:=.95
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
	var duration:=distance/SPEED if distance>0 else TURN_SECONDS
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
func _sample(t:float)->Dictionary:
	for s in segments:
		if t<=s.end+.00001:
			var f:=clampf((t-s.begin)/(s.end-s.begin),0,1)
			var y0:=_yaw(s.h0)
			var y1:=_yaw(s.h1)
			var angle:=lerp_angle(y0,y1,smoothstep(0.,1.,f)) if s.turn else y0
			return {"p":s.a.lerp(s.b,f),"yaw":angle,"turn":s.turn,"distance":lerpf(s.walk_begin,s.walk_end,f),"t":t}
	var last:Dictionary=segments.back()
	return {"p":last.b,"yaw":_yaw(last.h1),"turn":false,"distance":traveled,"t":t}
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
		if not seg.turn:assert(absf(seg.a.distance_to(seg.b)/(seg.end-seg.begin)-SPEED)<.001)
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
var foot_data:Array=[]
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

func _foot_local(phase:float,n:String)->Vector3:
	var i:=clampf(phase,0.,1.)*float(foot_data.size()-1)
	var k:=floori(i)
	var a:Dictionary=foot_data[k].feet[n]
	var b:Dictionary=foot_data[mini(k+1,foot_data.size()-1)].feet[n]
	return Vector3(a.x,a.y,a.z).lerp(Vector3(b.x,b.y,b.z),i-float(k))

func _support(state:Dictionary)->Dictionary:
	var v:=Basis(Vector3.UP,state.yaw)
	var origin:=Vector3(state.p.x,0,state.p.y)-v*MOUNT_CENTER
	var phase:=fmod(state.t,CYCLE)/CYCLE
	var offsets:Array[float]=[]
	var sole_y:Array[float]=[]
	for n in FOOT_NAMES:
		var f:=origin+v*_foot_local(phase,n)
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
	foot_data=JSON.parse_string(FileAccess.get_file_as_string(OS.get_environment("LOTV_HOOF_CONTACT_REPORT"))).samples
	assert(foot_data.size()==65 and doc.paths.size()==1)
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
	ap.play("MountedWalk")
	# Exact diagnostic frames along real geometry, outward/turn/market/return.
	var times:Array[float]=[0.,.6,1.4,2.3,2.8,3.15,4.1,8.3,elapsed_total*.5,elapsed_total-4.1,elapsed_total-1.4,elapsed_total]
	for i in times.size():
		var k:=clampi(roundi(times[i]*60),0,frames)
		var st:Dictionary=states[k]
		actor.rotation.y=st.yaw
		actor.position=Vector3(st.p.x,grounded[k],st.p.y)-Basis(Vector3.UP,st.yaw)*MOUNT_CENTER
		ap.seek(samples[k].phase*ap.get_animation("MountedWalk").length,true)
		await _photo("motion_%02d.png"%i,actor,st.yaw)
	var result={"review_only":true,"seat":85,"ground_triangles":floor_total,"actual_ground_rays":query_total,"ground_hits":query_hits,"sample_frames":frames+1,"duration_seconds":elapsed_total,"walk_distance":traveled,"min_support_clearance":min_clear,"max_support_clearance":max_support_gap,"max_root_y_delta_60hz":max_dy,"network_requests":session.attempted_network,"caveat":"Sole geometry and vertical motion proven in fixture; pivot hoof placement remains visual review, no server or live motion."}
	var out:=OS.get_environment("LOTV_WORLD_MOTION_REPORT")
	if not out.is_empty():FileAccess.open(out,FileAccess.WRITE).store_string(JSON.stringify(result,"  "))
	print("WORLD_MOTION ",JSON.stringify(result))
	assert(session.attempted_network==0)
	actor.free()
	scene.free()
	await process_frame
	print("PASS actual world mounted timeline and floor support, no live movement")
	quit()
