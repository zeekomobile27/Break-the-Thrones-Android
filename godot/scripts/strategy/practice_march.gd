extends RefCounted
## Pure local rehearsal helpers. No receipts, economy or networking.
# The genuine outer arch is centred at z=4.21. A whole hero starts and
# finishes well inside its rear face, rather than materializing on the road.
const HOME_INTERIOR_Z:=2.25
const HOME_OUTER_Z:=5.40

static func home_interior_z(tier:int)->float:
	# Taller keep has a projecting front plinth; keep the whole runner
	# clear of it while crossing completely behind the exterior tunnel.
	return HOME_INTERIOR_Z if tier==1 else 2.55

static func home_support(z:float,tier:int)->float:
	# Courtyard paving is above the road; agree with the surveyed portal
	# supports at 3.8, 3.9 and 4.0m. No teleport or model scaling.
	var inside:=.125 if tier==1 else .08
	if z<=3.1:return inside
	if z<=3.8:return lerpf(inside,.05977,(z-3.1)/.7)
	if z<=3.9:return lerpf(.05977,.03454,(z-3.8)/.1)
	if z<=4.0:return lerpf(.03454,-.035,(z-3.9)/.1)
	return -.035

static func home_gate_prefix(origin:Vector3,tier:int)->PackedVector2Array:
	var pts:=PackedVector2Array()
	for z in [home_interior_z(tier),3.1,3.8,3.9,4.0,HOME_OUTER_Z]:
		pts.append(Vector2(origin.x,origin.z+z))
	return pts

# Reverse the already surveyed paths and *outbound clock*, not just
# their points. At return distance P, every moving actor occupies the
# same point it did at outbound distance T-P; the last arrival leaves
# first, preserving every established merge/gate separation.
static func reverse_tracks(source:Array[Dictionary],spacing:float,total:float)->Dictionary:
	var reversed:Array[Dictionary]=[]
	var delays:Array[float]=[]
	for i in source.size():
		var old:Dictionary=source[i]
		var points:PackedVector3Array=old.pts.duplicate()
		points.reverse()
		var dist:=PackedFloat32Array([0.0])
		for j in range(1,points.size()):
			dist.append(dist[-1]+Vector2(points[j].x-points[j-1].x,points[j].z-points[j-1].z).length())
		var row:Dictionary={"pts":points,"dist":dist,"length":dist[-1]}
		if old.has("states"):
			var states:Array=old.states.duplicate()
			states.reverse()
			row.states=states
		reversed.append(row)
		delays.append(maxf(0.0,total-(float(old.length)+i*spacing)))
	return {"tracks":reversed,"delays":delays,"total":total}

static func boost_speed(base:float,percent:int,clearance:float)->float:
	# Full selected rate on the open road. Only the actual constricted
	# target entrance/yard retains base speed; no artificial taper at
	# each sampled/polyline waypoint.
	return base*(1.0+float(percent)/100.0*smoothstep(.3,3.2,clearance))

static func eta(seconds:float)->String:
	var t:=maxi(0,ceili(seconds))
	return "%02d:%02d"%[t/60,t%60]

static func estimate(remaining:float,base:float,percent:int,current:float,acceleration:float,narrow_remaining:float)->float:
	var selected:=base*(1.0+float(percent)/100.0)
	var narrow:=clampf(narrow_remaining,0.0,remaining)
	# The displayed countdown is explicitly approximate; dynamic blocked
	# routes are shown separately. The selection changes ETA immediately,
	# while the measured speed ramps smoothly during actual travel.
	return (remaining-narrow)/selected+narrow/base+pow(maxf(0.0,selected-current),2.0)/(2.0*maxf(.1,acceleration)*selected)
