extends Node3D
## Lion-only cosmetic discharge. Each immutable shape is shared between the
## four actual moving anchors in one MultiMesh draw. No per-vertex calls,
## surface rebuilds, lights or changes to the approved wolf saber effect.
const SHAPES:=9
const SEGMENTS:=14
const SHAPE_INTERVALS:Array[float]=[.036,.063,.043,.081,.029,.054,.047,.071,.039,.058,.033]
var starts:Array[Node3D]=[]
var ends:Array[Node3D]=[]
var amplitude:=.05
var max_camera_distance:=INF
var mesh:ArrayMesh
var visual:MultiMeshInstance3D
var batch:MultiMesh
static var cached_shapes:Array[ArrayMesh]=[]
var elapsed:=0.0
var next_shape_time:=0.0
var shape_index:=0
var shape_updates:=0
var last_pose_time:=-1.0
var pose_updates:=0

static func _add_ribbons(a:Vector3,b:Vector3,strength:float,thickness:float,verts:PackedVector3Array,colors:PackedColorArray,triangles:PackedInt32Array)->void:
	var direction:Vector3=b-a
	if direction.length_squared()<.00000001:return
	var side:=direction.cross(Vector3.UP).normalized()
	if side.length_squared()<.1:side=direction.cross(Vector3.RIGHT).normalized()
	var other:=side.cross(direction).normalized()
	# A single feathered strip per orientation, white hot core through blue
	# corona to zero alpha. No broad opaque luminous sheet or dynamic lights.
	const OFFSETS:Array[float]=[-1.0,-.19,0.0,.19,1.0]
	const TINTS:Array[Color]=[Color(.04,.28,.98,0.0),Color(.12,.57,1.0,.50),Color(.89,.97,1.0,1.0),Color(.12,.57,1.0,.50),Color(.04,.28,.98,0.0)]
	for axis:Vector3 in [side,other]:
		var first:=verts.size()
		for point:Vector3 in [a,b]:
			for j in OFFSETS.size():
				verts.append(point+axis*(OFFSETS[j]*thickness))
				var tint:=TINTS[j]
				tint.a*=strength
				colors.append(tint)
		for j in range(4):
			triangles.append_array([first+j,first+5+j,first+5+j+1,first+j,first+5+j+1,first+j+1])

static func _template(index:int,material:Material)->ArrayMesh:
	var rng:=RandomNumberGenerator.new()
	rng.seed=93147+index*6181
	var vertices:=PackedVector3Array()
	var colours:=PackedColorArray()
	var indices:=PackedInt32Array()
	var points:=PackedVector3Array([Vector3.ZERO])
	var drift:=Vector2.ZERO
	# A coherent, forked leader has unequal segment lengths and sharp small
	# departures from its broad drift, unlike a slowly sliding uniform sine.
	for i in range(1,SEGMENTS):
		var t:=(float(i)+rng.randf_range(-.24,.24))/float(SEGMENTS)
		var envelope:=sin(PI*t)
		drift=drift.lerp(Vector2(rng.randf_range(-1.0,1.0),rng.randf_range(-1.0,1.0)),.54)
		var jitter:=Vector2(rng.randf_range(-.35,.35),rng.randf_range(-.35,.35))
		var offset:Vector2=(drift+jitter)*envelope
		points.append(Vector3(offset.x,t,offset.y))
	points.append(Vector3.UP)
	for i in range(1,points.size()):
		var main_width:=.19*rng.randf_range(.82,1.14)
		_add_ribbons(points[i-1],points[i],1.0,main_width,vertices,colours,indices)
	# Two short irregular tapering sub-leaders fork, not just straight stubs.
	for branch in [4,9]:
		var origin:=points[branch]
		var angle:=rng.randf_range(0.0,TAU)
		var push:=Vector3(cos(angle),rng.randf_range(.08,.16),sin(angle))
		var mid:=origin+Vector3(push.x*.27,push.y*.55,push.z*.27)
		var tip:=mid+Vector3(push.x*.25+rng.randf_range(-.13,.13),push.y*.55,push.z*.25+rng.randf_range(-.13,.13))
		_add_ribbons(origin,mid,.73,.105,vertices,colours,indices)
		_add_ribbons(mid,tip,.38,.065,vertices,colours,indices)
	var arrays:=[]
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX]=vertices
	arrays[Mesh.ARRAY_COLOR]=colours
	arrays[Mesh.ARRAY_INDEX]=indices
	var result:=ArrayMesh.new()
	result.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,arrays)
	result.surface_set_material(0,material)
	return result

static func _shared_shapes()->Array[ArrayMesh]:
	if not cached_shapes.is_empty():return cached_shapes
	var material:=StandardMaterial3D.new()
	material.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
	material.vertex_color_use_as_albedo=true
	material.cull_mode=BaseMaterial3D.CULL_DISABLED
	material.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA
	for i in SHAPES:cached_shapes.append(_template(i,material))
	return cached_shapes

func _ready()->void:
	var shapes:=_shared_shapes()
	mesh=shapes[0]
	visual=MultiMeshInstance3D.new()
	visual.name="LionRapidElectricFilaments"
	visual.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	batch=MultiMesh.new()
	batch.transform_format=MultiMesh.TRANSFORM_3D
	batch.use_colors=true
	batch.mesh=mesh
	batch.instance_count=4
	batch.visible_instance_count=0
	visual.multimesh=batch
	add_child(visual)

func _flash_intensity(arc:int)->float:
	# Brief local return stroke followed by a faint after-leader. Independent
	# phase offsets keep the entire sculpture from pulsing at once.
	var t:=elapsed*(8.1+float(arc)*.63)+float(arc)*.376
	var cycle:=fposmod(t+.106*sin(t*1.27+arc),1.0)
	var stroke:=exp(-cycle*7.2)
	var restrike:=exp(-pow((cycle-.31)*14.0,2.0))*.59
	return clampf(.24+stroke*.76+restrike,.24,1.0)

func _process(delta:float)->void:
	if not is_visible_in_tree() or get_viewport().disable_3d or not is_instance_valid(visual):return
	elapsed+=delta
	var camera:=get_viewport().get_camera_3d()
	if is_instance_valid(camera) and camera.global_position.distance_squared_to(global_position)>max_camera_distance*max_camera_distance:
		visual.hide()
		return
	if starts.size()!=4 or ends.size()!=4:
		batch.visible_instance_count=0
		return
	visual.show()
	# At most one 4-transform pose update per ~1/30s. Shape switches use
	# immutable resources; never regenerate vertex or index buffers.
	if elapsed-last_pose_time<.030:return
	last_pose_time=elapsed
	pose_updates+=1
	if elapsed>=next_shape_time:
		shape_index=(shape_index+1)%SHAPES
		mesh=cached_shapes[shape_index]
		batch.mesh=mesh
		next_shape_time=elapsed+SHAPE_INTERVALS[shape_updates%SHAPE_INTERVALS.size()]
		shape_updates+=1
	for i in 4:
		if not is_instance_valid(starts[i]) or not is_instance_valid(ends[i]):
			batch.visible_instance_count=0
			return
		var a:=to_local(starts[i].global_position)
		var b:=to_local(ends[i].global_position)
		var axis:=b-a
		var length:=axis.length()
		if length<.0001:
			batch.visible_instance_count=0
			return
		axis/=length
		var x:=axis.cross(Vector3.UP).normalized()
		if x.length_squared()<.1:x=axis.cross(Vector3.RIGHT).normalized()
		x=x.rotated(axis,float(i)*2.39+float(shape_index)*.49)
		var z:=x.cross(axis).normalized()
		var spread:=amplitude*(.83+.13*sin(float(shape_index)*2.3+i))
		# Keep branches confined to the real air gap and crown, and thickness
		# tied to the approved model's scale. The local y endpoints are 0/1.
		batch.set_instance_transform(i,Transform3D(Basis(x*spread,axis*length,z*spread),a))
		batch.set_instance_color(i,Color(1.0,1.0,1.0,_flash_intensity(i)))
	batch.visible_instance_count=4
