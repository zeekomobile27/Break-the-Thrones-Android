extends RefCounted
## Pure local rehearsal helpers. No receipts, economy or networking.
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
