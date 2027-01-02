extends RefCounted
## Private, purely visual route solver. It works with the actual world layout,
## not receipt guesses. Clearance includes the measured .881m four-hero
## horizontal envelope plus .10m margin and the half-cell sampling tolerance.
const STEP:=.5
const LIMIT:=98.0
const CLEAR:=.985
const GRID_PAD:=.26
const TREE_CLEAR:=2.10
var world:Node3D
var grid:=AStarGrid2D.new()
var obstacles:Array[Rect2]=[]
var circles:Array[Vector3]=[]
var road_image:Image

# Keep the shoulder-height windup in the open courtyard, beyond the
# front awning. The party still faces the same door from the same row.
const STRIKE_LINE_FROM_FACADE:=2.21

func _to_id(p:Vector2)->Vector2i:
	return Vector2i(roundi(p.x/STEP),roundi(p.y/STEP))

func _position(id:Vector2i)->Vector2:
	return Vector2(float(id.x)*STEP,float(id.y)*STEP)

func _rect_for_box(bounds:AABB)->Rect2:
	return Rect2(Vector2(bounds.position.x,bounds.position.z),Vector2(bounds.size.x,bounds.size.z))

func _add_rect(rect:Rect2)->void:
	var r:=rect.grow(CLEAR)
	obstacles.append(r)
	var padded:=r.grow(GRID_PAD)
	var lo:=Vector2i(ceili(padded.position.x/STEP),ceili(padded.position.y/STEP))
	var hi:=Vector2i(floori(padded.end.x/STEP),floori(padded.end.y/STEP))
	var region:=Rect2i(lo,hi-lo+Vector2i.ONE).intersection(grid.region)
	if region.has_area():grid.fill_solid_region(region,true)

func _add_tree(p:Vector3,radius:float)->void:
	var center:=Vector2(p.x,p.z)
	circles.append(Vector3(center.x,center.y,radius))
	var padded:=radius+GRID_PAD
	var lo:=Vector2i(ceili((center.x-padded)/STEP),ceili((center.y-padded)/STEP))
	var hi:=Vector2i(floori((center.x+padded)/STEP),floori((center.y+padded)/STEP))
	for x in range(lo.x,hi.x+1):
		for z in range(lo.y,hi.y+1):
			var id:=Vector2i(x,z)
			if grid.is_in_boundsv(id) and _position(id).distance_squared_to(center)<=padded*padded:
				grid.set_point_solid(id,true)

func _actual_house_box(home:Node3D)->AABB:
	# The imported root mesh (or its original direct geometry children)
	# provides the actual building envelope, before added yard foliage.
	var box:=AABB()
	var found:=false
	for m in home.find_children("*","MeshInstance3D",true,false):
		var mesh:=m as MeshInstance3D
		var child:Node=mesh
		var valid:=true
		while child!=home and child!=null:
			if str(child.name) in ["SilveryOlive","FruitBearingCitrus","MediterraneanCypress","FullDatePalm"] or child.get_meta("fixed_tree_candidate",false):
				valid=false;break
			child=child.get_parent()
		if not valid or mesh.mesh==null:continue
		# Original home asset is the first imported mesh; props have separate
		# scene roots. Building bounds already measured by village.gd before
		# decoration was attached.
		var original:AABB=world.npc_home_bounds
		if original.size.length()>0.0:
			return home.global_transform*original
		var b:=mesh.global_transform*mesh.get_aabb()
		box=box.merge(b) if found else b
		found=true
	return box

func setup(host:Node3D,generate_palace:bool=false)->void:
	world=host
	var n:=roundi(LIMIT/STEP)
	grid.region=Rect2i(-n,-n,n*2+1,n*2+1)
	grid.diagonal_mode=AStarGrid2D.DIAGONAL_MODE_NEVER
	grid.default_compute_heuristic=AStarGrid2D.HEURISTIC_MANHATTAN
	grid.default_estimate_heuristic=AStarGrid2D.HEURISTIC_MANHATTAN
	grid.cell_size=Vector2(STEP,STEP)
	grid.update()
	obstacles.clear()
	circles.clear()
	# Every parcel and reserve stays outside the demo path, even vacant.
	# Plot geometry, including expansion, lies inside the 12.4 x 11m parcel.
	for lot in world.lots:
		var p:Vector3=lot.position
		_add_rect(Rect2(Vector2(p.x-6.2,p.z-5.5),Vector2(12.4,11.0)))
	for p:Vector3 in world.relocation_plots:
		_add_rect(Rect2(Vector2(p.x-6.2,p.z-5.5),Vector2(12.4,11.0)))
	for home in world.npc_homes:
		_add_rect(_rect_for_box(_actual_house_box(home)))
	# The palace, stone market stalls and well are never crossed.
	for mark in world.landmarks:
		if mark.kind in ["palace","market"]:
			_add_rect(_rect_for_box(mark.node.global_transform*mark.bounds))
	_add_tree(Vector3(0,0,37),2.1)
	# Logical tree roots survive renderer batching. Batched orchard species
	# retain the exact authored transforms in metadata; reserve their trunks.
	for node in world.root_geometry.find_children("*","Node3D",true,false):
		if str(node.name) in ["SilveryOlive","FruitBearingCitrus","MediterraneanCypress","FullDatePalm"] or node.get_meta("fixed_tree_candidate",false):
			_add_tree(node.global_position,TREE_CLEAR)
		elif node.has_meta("species_kind") and node.has_meta("authored_tree_placements"):
			# During generation these decorative windbreaks are placed from
			# the final route network, never the stale path they used to block.
			if generate_palace and node.get_parent().name=="ValleyGreenWindbreaks":continue
			for t:Transform3D in node.get_meta("authored_tree_placements"):
				_add_tree(node.global_transform*t.origin,TREE_CLEAR)
	# Shared authored road texture gives low-cost travel along visible dirt
	# without forcing a route through a tree or through private property.
	var tex:=load("res://art/world/public_valley_road_mask.png") as Texture2D
	if tex!=null:
		road_image=tex.get_image()
		if road_image!=null and road_image.is_compressed():road_image.decompress()
	if road_image!=null and not road_image.is_empty():
		var size:=road_image.get_size()
		for z in range(-n,n+1):
			for x in range(-n,n+1):
				var id:=Vector2i(x,z)
				if grid.is_point_solid(id):continue
				var p:=_position(id)
				var uv:Vector2=(p+Vector2(100,100))/200.0
				var px:=Vector2i(clampi(int(uv.x*size.x),0,size.x-1),clampi(int(uv.y*size.y),0,size.y-1))
				var dirt:=road_image.get_pixelv(px).r
				# Prefer the mathematical centre of the surveyed straight
				# roads rather than the edge of a painted/blurred dirt mask.
				# A former obstruction cannot permanently bias a route.
				var row_z:=clampf(roundf((p.y+56.0)/14.0)*14.0-56.0,-56.0,70.0)
				var centre:=absf(p.y-row_z)
				if absf(p.x)<14.0:centre=4.0
				centre=minf(centre,absf(absf(p.x)-93.0))
				if p.y<-56.5 or p.y>70.5:centre=4.0
				grid.set_point_weight_scale(id,1.0+2.8*clampf(centre/1.5,0.0,1.0)+.25*(1.0-dirt))

func point_clear(p:Vector2)->bool:
	if absf(p.x)>LIMIT or absf(p.y)>LIMIT:return false
	for r in obstacles:
		if r.has_point(p):return false
	for c in circles:
		if p.distance_squared_to(Vector2(c.x,c.y))<c.z*c.z:return false
	return true

func segment_clear(a:Vector2,b:Vector2)->bool:
	# Sample every .15m with a conservative grid margin. This also ensures
	# smoothed paths cannot cut a building or turn into a tree.
	var samples:=maxi(1,ceili(a.distance_to(b)/.15))
	for i in range(samples+1):
		if not point_clear(a.lerp(b,float(i)/samples)):return false
	return true

func _nearest_grid(p:Vector2)->Vector2i:
	var start:=_to_id(p)
	for radius in range(0,5):
		var best:=Vector2i(999,999)
		var gap:=INF
		for x in range(-radius,radius+1):
			for z in range(-radius,radius+1):
				var id:=start+Vector2i(x,z)
				if not grid.is_in_boundsv(id) or grid.is_point_solid(id):continue
				var at:=_position(id)
				var d:=at.distance_squared_to(p)
				if d<gap and segment_clear(p,at):
					best=id;gap=d
		if best!=Vector2i(999,999):return best
	return Vector2i(999,999)

func _search(start:Vector2,goal:Vector2)->PackedVector2Array:
	var a:=_nearest_grid(start)
	var b:=_nearest_grid(goal)
	if a.x==999 or b.x==999:return PackedVector2Array()
	var ids:=grid.get_id_path(a,b)
	if ids.is_empty():return PackedVector2Array()
	var raw:=PackedVector2Array([start])
	for id in ids:
		var p:=_position(id)
		if raw[-1].distance_to(p)>.02:raw.append(p)
	if raw[-1].distance_to(goal)>.02:raw.append(goal)
	# Collapse entire straight road runs. The old 8m shortcuts (and
	# diagonal A* edges) followed individual edge pixels, causing needless
	# little bends. Keep only actual junctions, and round real corners.
	var path:=PackedVector2Array([raw[0]])
	for i in range(1,raw.size()-1):
		var before:Vector2=raw[i]-raw[i-1]
		var after:Vector2=raw[i+1]-raw[i]
		if absf(before.normalized().cross(after.normalized()))>.0001 or before.dot(after)<0:
			path.append(raw[i])
	path.append(raw[-1])
	for i in range(1,path.size()):
		if not segment_clear(path[i-1],path[i]):return PackedVector2Array()
	# A cardinal grid still produces tiny stair steps when a genuine
	# diagonal approach is needed in unpaved junction space. Retain long
	# authored centreline runs, then replace all intermediate short steps
	# by the farthest clear sight line before the next actual road.
	var clean:=PackedVector2Array([path[0]])
	var k:=0
	while k<path.size()-1:
		if _centerline_run(path[k],path[k+1]):
			clean.append(path[k+1])
			k+=1
			continue
		var stop:=k+1
		while stop<path.size()-1 and not _centerline_run(path[stop],path[stop+1]):stop+=1
		var j:=stop
		while j>k+1 and not segment_clear(path[k],path[j]):j-=1
		clean.append(path[j])
		k=j
	return _round_turns(clean)

func _centerline_run(a:Vector2,b:Vector2)->bool:
	if a.distance_to(b)<4.0:return false
	if absf(a.y-b.y)<.01 and absf(a.y-(roundf((a.y+56.0)/14.0)*14.0-56.0))<.01 and absf(a.x)>13.9 and absf(b.x)>13.9 and a.x*b.x>0.0:return true
	if absf(a.x-b.x)<.01 and absf(absf(a.x)-93.0)<.01:return true
	return false

func _round_turns(path:PackedVector2Array)->PackedVector2Array:
	if path.size()<3:return path
	var smooth:=PackedVector2Array([path[0]])
	for i in range(1,path.size()-1):
		var p:=path[i]
		var previous:=path[i-1]
		var next:=path[i+1]
		var r:=minf(.86,minf(previous.distance_to(p),next.distance_to(p))*.28)
		if r<.06:
			smooth.append(p)
			continue
		var entry:=p.move_toward(previous,r)
		var exit:=p.move_toward(next,r)
		var arc:=PackedVector2Array([entry])
		var clear:=segment_clear(smooth[-1],entry)
		for j in range(1,6):
			var t:=float(j)/5.0
			var curve:=entry.lerp(p,t).lerp(p.lerp(exit,t),t)
			if not segment_clear(arc[-1],curve):clear=false;break
			arc.append(curve)
		if clear:smooth.append_array(arc)
		else:smooth.append(p)
	smooth.append(path[-1])
	return smooth

# Authored ReferenceHome1 has an actual open front yard (local -Z):
# yard gate at z=-4.2, facade wall z=-.46, door center x=-.984,
# recessed timber leaf behind its arch. The live home transform is the
# sole source of orientation and scale. No alternate wall is a target.
func targets(index:int)->Array[Dictionary]:
	var results:Array[Dictionary]=[]
	if index<0 or index>=world.npc_homes.size():return results
	var home:Node3D=world.npc_homes[index]
	var box:=_actual_house_box(home)
	var xf:=home.global_transform
	var direction3:=(-xf.basis.z).normalized()
	var direction:=Vector2(direction3.x,direction3.z)
	var tangent3:=xf.basis.x.normalized()
	var tangent:=Vector2(tangent3.x,tangent3.z)
	var gate3:Vector3=xf*Vector3(0,0,-4.2)
	var gate:=Vector2(gate3.x,gate3.z)
	var scale_by:=xf.basis.z.length()
	var face3:Vector3=xf*Vector3(0,0,-.66)
	var face:=Vector2(face3.x,face3.z)
	var door3:Vector3=xf*Vector3(-.984,0,-.66)
	var door:=Vector2(door3.x,door3.z)
	var staging:=gate+direction*1.55
	if not point_clear(staging):return results
	var line:=face+direction*STRIKE_LINE_FROM_FACADE-tangent*.09
	# Formation is centered on the actual front facade. First the two
	# outer companions, then the inner slots; this avoids crossing a
	# stopped hero and keeps the measured 1.35m strike separation.
	var ends:=PackedVector2Array()
	var gate_passes:=PackedVector2Array()
	var internal:Array[PackedVector2Array]=[]
	var offsets:Array[float]=[-2.025,2.025,-.675,.675]
	# Measured actual run bounds are asymmetric around a rig origin.
	# Center their bodies in the narrowest .70035m half-aperture,
	# offsetting only 0–.115m; no hero scale or geometry is changed.
	var gate_shifts:Array[float]=[.02,-.115,.012,-.06]
	for slot in 4:
		var offset:=offsets[slot]
		var shift:=tangent*gate_shifts[slot]
		var actual_gate:=gate+shift
		gate_passes.append(actual_gate)
		var endpoint:=line+tangent*offset
		# The broader sword/carried cape of slot 1 must be well clear
		# of the low pillars before turning into the open right side.
		var slot_entrance:=gate-direction*((1.35 if slot==1 else (.80 if slot==2 else .91))*scale_by)
		var wing:=slot_entrance+tangent*(offset-.09)
		# Enter single-file through the real gate, then fan out once inside.
		# The two short rounded bends are within the authored open yard.
		var turn:=slot_entrance+shift
		var entry:=turn.move_toward(actual_gate,.15)
		var exit:=turn.move_toward(wing,.24)
		var lane:=PackedVector2Array([staging,actual_gate+direction*.95,actual_gate,entry])
		for i in range(1,6):
			var u:=float(i)/5.0
			lane.append(entry.lerp(turn,u).lerp(turn.lerp(exit,u),u))
		var near:=wing.move_toward(exit,.23)
		var forward:=wing.move_toward(endpoint,.23)
		lane.append(near)
		for i in range(1,6):
			var u:=float(i)/5.0
			lane.append(near.lerp(wing,u).lerp(wing.lerp(forward,u),u))
		lane.append(endpoint)
		ends.append(endpoint)
		internal.append(lane)
	results.append({"stage":staging,"ends":ends,"internal":internal,"heading":atan2(-direction.x,-direction.y),"face":face,"door":door,"front":direction,"gate_entry":gate,"gate_passes":gate_passes,"bounds":box,"home_transform":xf})
	return results

func plan(seat:int,index:int)->Dictionary:
	if seat<0 or seat>=world.lots.size():return {}
	var p:Vector3=world.lots[seat].position
	# Start inside the real exterior courtyard so the actors physically
	# cross both the yard entrance and the exterior arch.
	var prefix:=preload("res://scripts/strategy/practice_march.gd").home_gate_prefix(p,int(world.lots[seat].tier))
	var gate:=prefix[0]
	var start:=Vector2(p.x,p.z+7.0)
	var candidates:=targets(index)
	for target in candidates:
		var route:=_search(start,target.stage)
		if route.is_empty():continue
		var full:=prefix.duplicate()
		for point in route:full.append(point)
		route=full
		var paths:Array[PackedVector2Array]=[]
		for lane:PackedVector2Array in target.internal:
			var t:=route.duplicate()
			for j in range(1,lane.size()):t.append(lane[j])
			paths.append(t)
		return {"tracks":paths,"approach":route,"heading":target.heading,"bounds":target.bounds,"face":target.face,"door":target.door,"front":target.front,"gate_entry":target.gate_entry,"gate_passes":target.gate_passes,"home_transform":target.home_transform,"gate":gate,"road_start_index":prefix.size()}
	return {}

func palace_route(seat:int)->PackedVector2Array:
	if seat<0 or seat>=world.lots.size():return PackedVector2Array()
	var p:Vector3=world.lots[seat].position
	return _search(Vector2(p.x,p.z+7.0),Vector2(0,16.8))
