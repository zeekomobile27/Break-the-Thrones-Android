extends RefCounted
## Review-only orthogonal survey of actual exterior lanes. No runtime movement.
## Grid nodes are clearance disks (inflated another half-step); a cardinal
## segment between two available nodes cannot step through a blocked rectangle.
const STEP:=.25
const MIN_AT:=Vector2(-94.0,-88.0)
const COLS:=753
const ROWS:=705
const COUNT:=COLS*ROWS
const WALK_RADIUS:=.30
const MOUNT_REVIEW_RADIUS:=.65
const DIRECTIONS:Array[Vector2i]=[Vector2i(1,0),Vector2i(-1,0),Vector2i(0,1),Vector2i(0,-1)]
var open:=PackedByteArray()
var radius:=WALK_RADIUS

func at(id:int)->Vector2:
	return MIN_AT+Vector2(id%COLS,id/COLS)*STEP

func point_id(p:Vector2)->int:
	var lattice:=Vector2i(roundi((p.x-MIN_AT.x)/STEP),roundi((p.y-MIN_AT.y)/STEP))
	if lattice.x<0 or lattice.x>=COLS or lattice.y<0 or lattice.y>=ROWS:return -1
	return lattice.y*COLS+lattice.x

func open_id(id:int)->bool:
	return id>=0 and id<COUNT and open[id]!=0

func lane(p:Vector2)->bool:
	# Existing inter-parcel physical lanes (not private or reserve sites).
	# Near the public plazas the row gap may be natural soil rather than
	# full-width paving; no newly invented road to outer resident sites.
	var x:=absf(p.x)
	var z:=absf(p.y)
	var row_gap:=absf(fposmod(p.y+7.,14.)-7.)<=1.25
	var column_gap:=absf(fposmod(x-14.75+6.75,13.5)-6.75)<=.50
	if x<=82.75 and z<=70.0 and row_gap:return true
	if x>=14.25 and x<=82.75 and z<=70.5 and column_gap:return true
	# Actual marble royal public plaza and actual stone market pavement.
	if Rect2(-14.85,-35.0,29.7,60.).has_point(p):return true
	if Rect2(-9.7,26.0,19.4,25.5).has_point(p):return true
	# The existing winding, visibly worn central dirt avenue.
	if z<=73.0 and absf(p.x-1.7*sin(p.y*.045)-.55*sin(p.y*.16))<=1.6:return true
	return false

func configure(obstacles:Array[Rect2],clearance:float)->void:
	radius=clearance
	open.resize(COUNT)
	for id in COUNT:open[id]=1 if lane(at(id)) else 0
	var padding:=clearance+STEP*.5+.001
	for bounds in obstacles:
		var blocked:=bounds.grow(padding)
		var lo:=Vector2i(floori((blocked.position.x-MIN_AT.x)/STEP),floori((blocked.position.y-MIN_AT.y)/STEP))
		var hi:=Vector2i(ceili((blocked.end.x-MIN_AT.x)/STEP),ceili((blocked.end.y-MIN_AT.y)/STEP))
		# Snap outward conservatively; never round a collision inward.
		for row in range(maxi(0,lo.y),mini(ROWS-1,hi.y)+1):
			for col in range(maxi(0,lo.x),mini(COLS-1,hi.x)+1):
				open[row*COLS+col]=0

func tree(goal:int)->PackedInt32Array:
	# One reverse breadth-first tree per real destination, rather than
	# 100 repeated A* searches. -1 means unreachable. No teleport fallback.
	var next:=PackedInt32Array()
	next.resize(COUNT)
	next.fill(-1)
	if not open_id(goal):return next
	var queue:=PackedInt32Array([goal])
	next[goal]=goal
	var cursor:=0
	while cursor<queue.size():
		var id:=queue[cursor]
		cursor+=1
		var cell:=Vector2i(id%COLS,id/COLS)
		for direction in DIRECTIONS:
			var near:=cell+direction
			if near.x<0 or near.x>=COLS or near.y<0 or near.y>=ROWS:continue
			var n:=near.y*COLS+near.x
			if not open_id(n) or next[n]!=-1:continue
			next[n]=id
			queue.append(n)
	return next

func path(source:int,goal:int,next:PackedInt32Array)->PackedVector2Array:
	var result:=PackedVector2Array()
	if not open_id(source) or not open_id(goal) or next.size()!=COUNT or next[source]<0:return result
	var id:=source
	while result.size()<COUNT:
		if not open_id(id):return PackedVector2Array()
		result.append(at(id))
		if id==goal:return result
		var n:=next[id]
		if not open_id(n) or abs(n%COLS-id%COLS)+abs(n/COLS-id/COLS)!=1:return PackedVector2Array()
		id=n
	return PackedVector2Array()
