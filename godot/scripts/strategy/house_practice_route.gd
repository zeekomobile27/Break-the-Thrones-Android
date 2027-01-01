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

func setup(host:Node3D)->void:
	world=host
	var n:=roundi(LIMIT/STEP)
	grid.region=Rect2i(-n,-n,n*2+1,n*2+1)
	grid.diagonal_mode=AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
	grid.default_compute_heuristic=AStarGrid2D.HEURISTIC_OCTILE
	grid.default_estimate_heuristic=AStarGrid2D.HEURISTIC_OCTILE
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
			for t:Transform3D in node.get_meta("authored_tree_placements"):
				_add_tree(node.global_transform*t.origin,TREE_CLEAR)
	# Shared authored road texture gives low-cost travel along visible dirt
	# without forcing a route through a tree or through private property.
	var tex:=load("res://art/world/palace_practice_road_mask.png") as Texture2D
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
				grid.set_point_weight_scale(id,1.0+2.3*(1.0-dirt))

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
	# Keep road turns; remove short grid zigzags only after checking every
	# sample against the exact obstacle set.
	var path:=PackedVector2Array([raw[0]])
	var i:=0
	while i<raw.size()-1:
		var j:=mini(i+16,raw.size()-1)
		while j>i+1 and not segment_clear(raw[i],raw[j]):j-=1
		if not segment_clear(raw[i],raw[j]):return PackedVector2Array()
		path.append(raw[j])
		i=j
	return _round_turns(path)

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

func targets(index:int)->Array[Dictionary]:
	var results:Array[Dictionary]=[]
	if index<0 or index>=world.npc_homes.size():return results
	var box:=_actual_house_box(world.npc_homes[index])
	var center:=Vector2(box.get_center().x,box.get_center().z)
	# Four abreast, all facing a measured side of the actual dwelling.
	# Prefer front, but choose the easiest safe wall if its garden blocks it.
	for direction:Vector2 in [Vector2(0,1),Vector2(1,0),Vector2(-1,0),Vector2(0,-1)]:
		var tangent:=Vector2(-direction.y,direction.x)
		var face:=center+direction*(box.size.x*.5 if absf(direction.x)>.5 else box.size.z*.5)
		for setback:float in [1.18,1.45,1.70]:
			var line:=face+direction*setback
			var staging:=line+direction*3.9
			if not point_clear(staging):continue
			var ends:=PackedVector2Array()
			var good:=true
			for offset:float in [-2.025,2.025,-.675,.675]:
				var p:=line+tangent*offset
				if not point_clear(p) or not segment_clear(staging,p):
					good=false
					break
				ends.append(p)
			if good:
				results.append({"stage":staging,"ends":ends,"heading":atan2(-direction.x,-direction.y),"face":face,"bounds":box})
	return results

func plan(seat:int,index:int)->Dictionary:
	if seat<0 or seat>=world.lots.size():return {}
	var p:Vector3=world.lots[seat].position
	# Start just outside the actual arch (rear of longest measured hero
	# envelope clear by +5.4); +7.0 is the verified road departure strip.
	var gate:=Vector2(p.x,p.z+5.4)
	var start:=Vector2(p.x,p.z+7.0)
	var candidates:=targets(index)
	candidates.sort_custom(func(a,b):return start.distance_squared_to(a.stage)<start.distance_squared_to(b.stage))
	for target in candidates:
		var route:=_search(start,target.stage)
		if route.is_empty():continue
		route.insert(0,gate)
		var paths:Array[PackedVector2Array]=[]
		for end in target.ends:
			var t:=route.duplicate()
			t.append(end)
			paths.append(t)
		return {"tracks":paths,"heading":target.heading,"bounds":target.bounds,"face":target.face,"gate":gate}
	return {}
