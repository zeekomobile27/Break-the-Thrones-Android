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
var lot_records:Array[Dictionary]=[]
var home_records:Array[Dictionary]=[]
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

# Capture positions/bounds on the main scene thread only. The expensive
# grid, path checks and search then use plain independent value data; no
# live Node, account or renderer state is accessed by the worker.
func capture(host:Node3D,generate_palace:bool=false)->Dictionary:
	world=host
	var rects:Array[Rect2]=[]
	var trees:Array[Vector3]=[]
	var seats:Array[Dictionary]=[]
	var houses:Array[Dictionary]=[]
	for lot in world.lots:
		var p:Vector3=lot.position
		seats.append({"position":p,"tier":int(lot.tier)})
		rects.append(Rect2(Vector2(p.x-6.2,p.z-5.5),Vector2(12.4,11.0)))
	for p:Vector3 in world.relocation_plots:
		rects.append(Rect2(Vector2(p.x-6.2,p.z-5.5),Vector2(12.4,11.0)))
	for home in world.npc_homes:
		var box:=_actual_house_box(home)
		houses.append({"bounds":box,"transform":home.global_transform})
		rects.append(_rect_for_box(box))
	for mark in world.landmarks:
		if mark.kind in ["palace","market"]:
			rects.append(_rect_for_box(mark.node.global_transform*mark.bounds))
	trees.append(Vector3(0,0,37))
	for node in world.root_geometry.find_children("*","Node3D",true,false):
		if str(node.name) in ["SilveryOlive","FruitBearingCitrus","MediterraneanCypress","FullDatePalm"] or node.get_meta("fixed_tree_candidate",false):
			trees.append(node.global_position)
		elif node.has_meta("species_kind") and node.has_meta("authored_tree_placements"):
			if generate_palace and node.get_parent().name=="ValleyGreenWindbreaks":continue
			for t:Transform3D in node.get_meta("authored_tree_placements"):
				trees.append(node.global_transform*t.origin)
	world=null
	var tex:=load("res://art/world/public_valley_road_mask.png") as Texture2D
	var image:Image=tex.get_image() if tex!=null else null
	return {"rects":rects,"trees":trees,"lots":seats,"homes":houses,"road":image}

func setup(host:Node3D,generate_palace:bool=false)->void:
	setup_data(capture(host,generate_palace))

func setup_data(data:Dictionary)->void:
	lot_records.assign(data.lots)
	home_records.assign(data.homes)
	var n:=roundi(LIMIT/STEP)
	grid.region=Rect2i(-n,-n,n*2+1,n*2+1)
	grid.diagonal_mode=AStarGrid2D.DIAGONAL_MODE_NEVER
	grid.default_compute_heuristic=AStarGrid2D.HEURISTIC_MANHATTAN
	grid.default_estimate_heuristic=AStarGrid2D.HEURISTIC_MANHATTAN
	grid.cell_size=Vector2(STEP,STEP)
	grid.update()
	obstacles.clear()
	circles.clear()
	for r:Rect2 in data.rects:_add_rect(r)
	for p:Vector3 in data.trees:_add_tree(p,TREE_CLEAR)

	# Shared authored road texture gives low-cost travel along visible dirt
	# without forcing a route through a tree or through private property.
	road_image=data.road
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

# Four actors form one lateral row on the clear road in front of the compound.
func targets(index:int)->Array[Dictionary]:
	var results:Array[Dictionary]=[]
	if index<0 or index>=home_records.size():return results
	var box:AABB=home_records[index].bounds
	var xf:Transform3D=home_records[index].transform
	var front3:=(-xf.basis.z).normalized()
	var side3:=xf.basis.x.normalized()
	var front:=Vector2(front3.x,front3.z)
	var left:=Vector2(side3.x,side3.z)
	var center:=Vector2(box.get_center().x,box.get_center().z)
	var corners:=PackedVector2Array([Vector2(box.position.x,box.position.z),Vector2(box.end.x,box.end.z),Vector2(box.position.x,box.end.z),Vector2(box.end.x,box.position.z)])
	var front_edge:=-INF
	for c in corners:
		front_edge=maxf(front_edge,(c-center).dot(front))
	# Keep all four aligned on one road-facing line, rather than split into
	# two sides. Try the surveyed street centre first, then nearby clear
	# frontal lines if a tree, parcel or well occupies that position.
	var road_z:=ceilf((center.y+front_edge+1.04+56.0)/14.0)*14.0-56.0
	var first_inset:=((Vector2(center.x,road_z)-center).dot(front))-front_edge
	var insets:Array[float]=[]
	if first_inset>=1.04 and first_inset<=8.0:insets.append(first_inset)
	for v:float in [1.48,1.75,2.10,2.45,2.8,3.2,3.6,4.0,4.5,5.0,5.5,6.0,6.5,7.0,7.5,8.0]:insets.append(v)
	for inset in insets:
		for shift:float in [0.0,-.45,.45,-.9,.9,-1.35,1.35,-1.8,1.8,-2.25,2.25,-2.7,2.7]:
			for spacing:float in [1.80,1.90,2.05]:
				var mid:=center+front*(front_edge+inset)+left*shift
				var ends:=PackedVector2Array()
				for i in 4:ends.append(mid+left*((float(i)-1.5)*spacing))
				var clear:=true
				for p in ends:
					if not point_clear(p):clear=false;break
				if not clear or not segment_clear(ends[0],ends[3]):continue
				var headings:=PackedFloat32Array()
				var roofs:=PackedVector3Array()
				for i in 4:
					var roof:=xf*Vector3(lerpf(-1.35,1.35,float(i)/3.0),2.88,1.65)
					roofs.append(roof)
					var d:=Vector2(roof.x,roof.z)-ends[i]
					headings.append(atan2(d.x,d.y))
				results.append({"ends":ends,"headings":headings,"roofs":roofs,"face":center,"front":front,"left":left,"bounds":box,"home_transform":xf})
				if results.size()>=96:return results
	return results

# Continuous separation on the decorative marching clock, including
# actors already standing at their shooting positions. Reversing that
# exact clock preserves separation on the way home.
func _lengths(path:PackedVector2Array)->PackedFloat32Array:
	var d:=PackedFloat32Array([0.0])
	for i in range(1,path.size()):d.append(d[-1]+path[i-1].distance_to(path[i]))
	return d

func _at(path:PackedVector2Array,dist:PackedFloat32Array,travel:float)->Vector2:
	var v:=clampf(travel,0.0,dist[-1])
	var lo:=0
	var hi:=dist.size()-1
	while hi-lo>1:
		var mid: int=(hi+lo)/2
		if dist[mid]<=v:lo=mid
		else:hi=mid
	return path[lo].lerp(path[hi],clampf((v-dist[lo])/maxf(.00001,dist[hi]-dist[lo]),0,1))

func _pair_clear(paths:Array[PackedVector2Array],lengths:Array[PackedFloat32Array],a:int,b:int,slot_a:int,slot_b:int,spacing:float)->bool:
	var delay_a:=float(slot_a)*spacing
	var delay_b:=float(slot_b)*spacing
	var times:=PackedFloat32Array([delay_b])
	for v in lengths[a]:
		if v+delay_a>=delay_b:times.append(v+delay_a)
	for v in lengths[b]:times.append(v+delay_b)
	times.sort()
	var prev:=_at(paths[a],lengths[a],times[0]-delay_a)-_at(paths[b],lengths[b],times[0]-delay_b)
	for i in range(1,times.size()):
		var next:=_at(paths[a],lengths[a],times[i]-delay_a)-_at(paths[b],lengths[b],times[i]-delay_b)
		var span:=next-prev
		var t:=clampf(-prev.dot(span)/maxf(.00001,span.length_squared()),0,1)
		if (prev+span*t).length_squared()<1.50*1.50:return false
		prev=next
	return true

func _order_paths(paths:Array[PackedVector2Array],spacing:float=2.20)->PackedInt32Array:
	var lengths:Array[PackedFloat32Array]=[]
	for path in paths:lengths.append(_lengths(path))
	# Cache the pair checks by relative departure time; only 72 possible
	# combinations, not a second path search or per-frame computation.
	var good:Dictionary={}
	for a in 4:
		for b in 4:
			if a==b:continue
			for gap in range(1,4):good[Vector3i(a,b,gap)]=_pair_clear(paths,lengths,a,b,0,gap,spacing)
	for a in 4:
		for b in 4:
			if a==b or not good[Vector3i(a,b,1)]:continue
			for c in 4:
				if c==a or c==b or not good[Vector3i(a,c,2)] or not good[Vector3i(b,c,1)]:continue
				var d:=6-a-b-c
				if good[Vector3i(a,d,3)] and good[Vector3i(b,d,2)] and good[Vector3i(c,d,1)]:return PackedInt32Array([a,b,c,d])
	return PackedInt32Array()

func plan(seat:int,index:int)->Dictionary:
	if seat<0 or seat>=lot_records.size():return {}
	var p:Vector3=lot_records[seat].position
	var prefix:=preload("res://scripts/strategy/practice_march.gd").home_gate_prefix(p,int(lot_records[seat].tier))
	var start:=Vector2(p.x,p.z+7.0)
	var route_cache:Dictionary={}
	for target in targets(index):
		var paths:Array[PackedVector2Array]=[]
		for endpoint:Vector2 in target.ends:
			if not route_cache.has(endpoint):route_cache[endpoint]=_search(start,endpoint)
			var route:PackedVector2Array=route_cache[endpoint]
			if route.is_empty():break
			var full:=prefix.duplicate()
			full.append_array(route)
			paths.append(full)
		if paths.size()!=4:continue
		var order:=PackedInt32Array()
		var spacing:=2.20
		for candidate:float in [2.20,3.0,3.8,4.6,5.5]:
			order=_order_paths(paths,candidate)
			if not order.is_empty():
				spacing=candidate
				break
		if order.is_empty():continue
		var ordered:Array[PackedVector2Array]=[]
		var headings:=PackedFloat32Array()
		var roofs:=PackedVector3Array()
		var ends:=PackedVector2Array()
		var sides:=PackedInt32Array()
		for i in order:
			ordered.append(paths[i])
			headings.append(target.headings[i])
			roofs.append(target.roofs[i])
			ends.append(target.ends[i])
			sides.append(1)
		return {"tracks":ordered,"approach":ordered[0],"headings":headings,"roofs":roofs,"ends":ends,"sides":sides,"spacing":spacing,"bounds":target.bounds,"face":target.face,"front":target.front,"left":target.left,"home_transform":target.home_transform,"gate":prefix[0],"road_start_index":prefix.size()}
	return {}

func palace_route(seat:int)->PackedVector2Array:
	if seat<0 or seat>=lot_records.size():return PackedVector2Array()
	var p:Vector3=lot_records[seat].position
	return _search(Vector2(p.x,p.z+7.0),Vector2(0,16.8))


# Pure worker task: plan and rasterize the temporary presentation road.
# Images and all geometry values belong to this request; no SceneTree access.
func prepare_request(data:Dictionary,seat:int,index:int,overlay:Image)->Dictionary:
	setup_data(data)
	var result:=plan(seat,index)
	if result.is_empty():return {}
	return {"plan":result,"road":_paint_road(result.tracks,overlay)}

func _paint_road(paths:Array,image:Image)->Image:
	if image==null or image.is_empty():return null
	if image.is_compressed():image.decompress()
	if image.get_format()!=Image.FORMAT_RGBA8:image.convert(Image.FORMAT_RGBA8)
	var shape:=image.get_size()
	var ppm:=float(shape.x)/200.0
	var radius:=1.42*ppm
	var rendered_segments:Dictionary={}
	for path:PackedVector2Array in paths:
		for segment in range(2,path.size()):
			var key:=Vector4(path[segment-1].x,path[segment-1].y,path[segment].x,path[segment].y)
			if rendered_segments.has(key):continue
			rendered_segments[key]=true
			var a:Vector2=(path[segment-1]+Vector2(100,100))/200.0*Vector2(shape)
			var b:Vector2=(path[segment]+Vector2(100,100))/200.0*Vector2(shape)
			var n:=maxi(1,ceili(a.distance_to(b)/maxf(radius*.3,1.0)))
			for i in range(n+1):
				var p:=a.lerp(b,float(i)/n)
				for y in range(maxi(0,floori(p.y-radius)),mini(shape.y,ceili(p.y+radius)+1)):
					for x in range(maxi(0,floori(p.x-radius)),mini(shape.x,ceili(p.x+radius)+1)):
						var val:=.82*(1.0-smoothstep(radius*.62,radius,Vector2(x,y).distance_to(p)))
						if val<=image.get_pixel(x,y).r:continue
						image.set_pixel(x,y,Color(val,val,val,1.0))
	return image
