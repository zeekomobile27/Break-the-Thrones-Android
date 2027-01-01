extends Node3D
## Bounded, purely decorative blue electric filaments; no physics, gameplay,
## collision, scene illumination or full-screen flashes. One dynamic surface.
## Endpoints follow actual moving model anchors without moving the host.
var starts:Array[Node3D]=[]
var ends:Array[Node3D]=[]
var amplitude:=.05
var width:=.006
# Only the wolf saber uses a short bounded sheath around the blade axis.
# Classic gap/crown lightning remains exactly as before.
var blade_sheath:=false
var mesh:=ImmediateMesh.new()
var visual:MeshInstance3D
var material:StandardMaterial3D
var elapsed:=0.0
var last_update:=0.0
var camera_gated:=false
var max_camera_distance:=INF

func _ready()->void:
	visual=MeshInstance3D.new()
	visual.name="ElectricFilaments"
	visual.mesh=mesh
	visual.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	material=StandardMaterial3D.new()
	material.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
	material.vertex_color_use_as_albedo=true
	material.cull_mode=BaseMaterial3D.CULL_DISABLED
	material.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA
	add_child(visual)

func _ribbon(a:Vector3,b:Vector3,thickness:float,color:Color)->void:
	var direction:=b-a
	if direction.length_squared()<.000001:return
	# Two fixed perpendicular ribbons maintain visibility when viewed from
	# any permitted portrait/isometric angle; never face a gameplay target.
	var side:=direction.cross(Vector3.UP).normalized()
	if side.length_squared()<.1:side=direction.cross(Vector3.RIGHT).normalized()
	var second:=side.cross(direction).normalized()
	for axis in [side,second]:
		var offset:Vector3=axis*thickness
		for p in [a-offset,b-offset,b+offset,a-offset,b+offset,a+offset]:
			mesh.surface_set_color(color)
			mesh.surface_add_vertex(p)

func _trace(a:Vector3,b:Vector3,branch:int)->void:
	var direction:=b-a
	var normal:=direction.cross(Vector3.UP).normalized()
	if normal.length_squared()<.1:normal=direction.cross(Vector3.RIGHT).normalized()
	var other:=direction.normalized().cross(normal)
	var prev:=a
	var phase:=elapsed*4.2+2.38*branch
	for i in range(1,13):
		var t:=float(i)/12.0
		var envelope:=sin(PI*t)
		var next:=a.lerp(b,t)+envelope*amplitude*(normal*sin(i*3.12+phase)+other*cos(i*4.17-phase*.8))
		var glow:=Color(.08,.43,1.0,.35+.10*sin(phase+i*.11))
		_ribbon(prev,next,width*2.6,glow)
		_ribbon(prev,next,width,Color(.72,.92,1.0,.93))
		if i in [4,8]:
			var tip:=next+normal*amplitude*.82*cos(phase+i)+other*amplitude*.58
			_ribbon(next,tip,width*.60,Color(.34,.68,1.0,.65))
		prev=next

func _blade_trace(a:Vector3,b:Vector3,branch:int)->void:
	var direction:=b-a
	var normal:=direction.cross(Vector3.UP).normalized()
	if normal.length_squared()<.1:normal=direction.cross(Vector3.RIGHT).normalized()
	var other:=direction.normalized().cross(normal)
	# The actual rigid anchors span only the sword blade. An outside helix
	# keeps the visible electric current out of the steel rather than buried
	# in its centre. Endpoints remain bounded even during the authored walk.
	var phase:=elapsed*4.0+float(branch)*PI
	var prev:=a
	for i in range(1,21):
		var t:=float(i)/20.0
		var taper:=smoothstep(0.0,.10,t)*(1.0-smoothstep(.86,1.0,t))
		var angle:=t*TAU*2.25+phase+sin(i*2.7)*.30
		var radius:=amplitude*taper*(.80+.20*sin(i*4.19+phase))
		var radial:=normal*cos(angle)+other*sin(angle)
		var next:=a.lerp(b,t)+radial*radius
		_ribbon(prev,next,width*2.4,Color(.035,.33,1.0,.60))
		_ribbon(prev,next,width,Color(.42,.82,1.0,.96))
		if i in [5,10,15]:
			var tip:=a.lerp(b,t+.035)+radial*amplitude*1.17+other*amplitude*.15
			_ribbon(next,tip,width*.48,Color(.12,.54,1.0,.85))
		prev=next

func _process(delta:float)->void:
	if not is_visible_in_tree() or get_viewport().disable_3d or not is_instance_valid(visual):return
	elapsed+=delta
	if elapsed-last_update<.055:return
	last_update=elapsed
	if camera_gated:
		var camera:=get_viewport().get_camera_3d()
		if is_instance_valid(camera) and camera.global_position.distance_to(global_position)>max_camera_distance:
			visual.hide()
			return
	visual.show()
	mesh.clear_surfaces()
	if starts.is_empty() or starts.size()!=ends.size():return
	var points:Array[Vector3]=[]
	for i in starts.size():
		if not is_instance_valid(starts[i]) or not is_instance_valid(ends[i]):continue
		var a:=to_local(starts[i].global_position)
		var b:=to_local(ends[i].global_position)
		if a.distance_squared_to(b)>.00001:points.append_array([a,b])
	if points.is_empty():return
	mesh.surface_begin(Mesh.PRIMITIVE_TRIANGLES,material)
	for i in range(0,points.size(),2):
		if blade_sheath:
			for branch in 2:_blade_trace(points[i],points[i+1],branch)
		else:_trace(points[i],points[i+1],i)
	mesh.surface_end()
