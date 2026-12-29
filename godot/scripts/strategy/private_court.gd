extends Node3D
## The private courtyard is purely a detailed scene of the authoritative land
## receipt. Its geometry and ambient inhabitants never create resources or
## override server ownership. The same five keep meshes also appear on the map.
const WATER=preload("res://scripts/strategy/royal_water.gd")
var court_residents:Array[Dictionary]=[]
const PRIVATE_KEEP_LEVELS=[preload("res://art/world/referenceprivatekeep1.glb"),preload("res://art/world/referenceprivatekeep2.glb"),preload("res://art/world/referenceprivatekeep3.glb"),preload("res://art/world/referenceprivatekeep4.glb"),preload("res://art/world/referenceprivatekeep5.glb")]
const COURT=preload("res://art/world/referenceprivatecourt.glb")
var village: Node3D
var regions: Dictionary={}
var labels:Array[Dictionary]=[]
var keep_root: Node3D
var crop_root: Node3D
var loaded_tier:=-1
var loaded_farm:=-1
var loaded_expanded:=false
var water:MeshInstance3D
var keep_box:=AABB(Vector3(-4,0,-14),Vector3(8,9,8))

func setup(host:Node3D) -> void:
	village=host
	name="PrivateCastleCourtyard"
	var terrain:Node3D=village._module(village.STRATEGY_TERRAIN,self,Vector3.ZERO)
	village._disable_terrain_shadow_cast(terrain)
	village._apply_landscape_material(terrain)
	village._module(COURT,self,Vector3.ZERO)
	# Garden/orchard is landscape decoration only. Low crop models are built
	# separately and exclusively follow the farm tier acknowledged by server.
	for x in [-10.5,-5.3]:
		for z in [-10.6,-5.9]:
			village._module(village.REFERENCE_TREE,self,Vector3(x,0,z),Vector3.ONE*.65,(x+z)*.18)
			village._module(village.REFERENCE_SHRUB,self,Vector3(x+1.0,0,z+1),Vector3.ONE*.43,z*.2)
	for x in [-11.2,11.1]:
		for z in [-12.5,12.6]:
			village._module(village.PALM_LOD,self,Vector3(x,0,z),Vector3.ONE*.8,z*.24)
	for at in [Vector3(-5.8,0,-2.5),Vector3(5.9,0,-2.9),Vector3(7.0,0,10)]:
		village._module(village.CLAY_POT,self,at,Vector3.ONE*1.15)
	village._module(village.WELL,self,Vector3(4.15,0,1.2),Vector3.ONE*.8)
	village._module(village.DATES,self,Vector3(-8.2,0,-2.4),Vector3.ONE*.82)
	village._module(village.GRAINS,self,Vector3(8.2,0,8.4),Vector3.ONE*.85)
	_make_river()
	_make_gardens()
	_make_fountain()

	keep_root=Node3D.new()
	keep_root.name="ReceiptCastleKeep"
	keep_root.position=Vector3(0,.26,-9.7)
	add_child(keep_root)
	crop_root=Node3D.new()
	crop_root.name="ReceiptFarmCrops"
	add_child(crop_root)
	regions={
		"keep":keep_box,
		"farm":AABB(Vector3(-11.2,0,1.4),Vector3(6.6,.9,11.7)),
		"orchard":AABB(Vector3(-12.5,0,-12.8),Vector3(9.7,4.7,10.1)),
		"mine":AABB(Vector3(5.15,0,-12.25),Vector3(6.5,3.3,7.5)),
		"fountain":AABB(Vector3(-1.9,0,5.4),Vector3(3.8,2.2,3.8)),
		"gate":AABB(Vector3(-3.4,0,14.4),Vector3(6.8,4.7,1.5)),
	}
	_add_label("farm","المزارع","Farms",Vector3(-8.1,1.35,9.5))
	_add_label("orchard","البستان","Orchard",Vector3(-8.0,3.8,-6.0))
	_add_label("mine","منجم الذهب","Gold mine",Vector3(8.15,3.0,-7.1))
	_add_label("keep","القلعة","Castle",Vector3(0,3.35,-9.7))
	# Ambient workers are not purchased heroes or real players.
	var routes: Array=[[Vector3(-3.7,0,13),Vector3(-3.7,0,3),Vector3(-3.7,0,-2),Vector3(-6,0,-2)], [Vector3(4.1,0,11.0),Vector3(4.1,0,1.4),Vector3(8,0,1.4)], [Vector3(2.8,0,12.8),Vector3(2.8,0,4.0),Vector3(2.8,0,-1)], [Vector3(5,0,9),Vector3(5,0,3),Vector3(9.2,0,3)]]
	for i in routes.size():
		var person:Node3D=village.RESIDENT.new()
		person.model_path="res://art/character/reference_resident.glb"
		if person.load_character({"face":"face%02d"%(i%3+1),"clothing":"robe%02d"%(i%3+1)}):
			add_child(person)
			person.position=routes[i][0]
			court_residents.append({"node":person,"route":routes[i],"target":1,"speed":.66+float(i)*.08})
		else:
			person.free()
	village._filter_materials(self)

func _process(delta:float)->void:
	if not is_visible_in_tree():return
	for r in court_residents:
		var person:Node3D=r.node
		var destination:Vector3=r.route[r.target]
		var d:=destination-person.position
		var speed:float=r.speed
		if d.length()<.08:
			r.target=(int(r.target)+1)%r.route.size()
		else:
			person.rotation.y=lerp_angle(person.rotation.y,atan2(d.x,d.z),1.0-exp(-6.0*delta))
			person.position+=d.normalized()*minf(speed*delta,d.length())
			person.set_motion(speed)

func _make_gardens()->void:
	# Levelled terraces, richly planted edges, storage pavilion cargo and
	# reused high-detail foliage models rather than camera-facing images.
	for side in [-1,1]:
		for z in [-18.0,-13.5,-9.0,-4.0,1.5,7.0,13.0,18.5]:
			var x:=float(side)*14.3
			village._garden_patch(self,Vector3(x,0,z),Vector2(2.0,2.1),int(z*7))
			village._module(village.REFERENCE_TREE,self,Vector3(x,0,z),Vector3.ONE*.72,z*.33)
			for n in 2:
				village._module(village.REFERENCE_SHRUB,self,Vector3(x+side*.8*n,0,z+1.2),Vector3.ONE*.48,n*z)
		for z in [-1.7,2.4,12.6]:
			var p:=Vector3(side*2.1,0,z)
			village._module(village.CLAY_POT,self,p,Vector3.ONE*.82,z)
		for x in [7.1,9.3,10.7]:
			village._module(village.PALM_LOD,self,Vector3(x*side,0,-16.3),Vector3.ONE*.9,x)
	# A compact arbor and artisan stalls complete the east courtyard.
	for at in [Vector3(8.9,0,3.2),Vector3(9.4,0,10.3)]:
		village._module(village.REFERENCE_STALL,self,at,Vector3.ONE*.7,PI*.5)
	village._module(village.POTTERY,self,Vector3(8.6,0,2.9),Vector3.ONE*.68)
	village._module(village.CLOTH,self,Vector3(9.3,0,10.1),Vector3.ONE*.7)
	for x in [-10.0,-6.7,6.7,10.0]:
		village._module(village.REFERENCE_SHRUB,self,Vector3(x,0,14.2),Vector3.ONE*.55)
	# Marble fountain enclosure, columns and true water geometry.
func _make_fountain()->void:
	var basin:=WATER.new()
	add_child(basin)
	basin.name="PrivateFountain"
	basin.surface_material=basin._water_material()
	basin._make_basin()
	basin._make_fountain()
	var mat:=StandardMaterial3D.new()
	mat.albedo_color=Color(.76,.68,.53)
	mat.roughness=.55
	for j in 32:
		var a:=TAU*j/32.0
		var edge:MeshInstance3D=village._box(basin,Vector3(cos(a)*1.68,.30,7.30+sin(a)*1.68),Vector3(.38,.55,.36),village.wall_material)
		edge.rotation.y=-a
		var cap:MeshInstance3D=village._box(basin,Vector3(cos(a)*1.68,.62,7.30+sin(a)*1.68),Vector3(.46,.14,.40),mat)
		cap.rotation.y=-a
	var shaft:=MeshInstance3D.new()
	var mesh:=CylinderMesh.new()
	mesh.top_radius=.13
	mesh.bottom_radius=.27
	mesh.height=1.26
	mesh.material=mat
	shaft.mesh=mesh
	basin.add_child(shaft)
	shaft.position=Vector3(0,.93,7.30)

func _add_label(key:String,ar:String,en:String,at:Vector3) -> void:
	var l:=Label3D.new()
	l.name="Label_"+key
	l.font=village.FONT
	l.font_size=46
	l.pixel_size=.011
	l.outline_size=9
	l.modulate=Color(1,.93,.74)
	l.outline_modulate=Color(.19,.10,.047)
	l.billboard=BaseMaterial3D.BILLBOARD_ENABLED
	l.no_depth_test=false
	l.hide()
	add_child(l)
	l.position=at
	labels.append({"key":key,"ar":ar,"en":en,"node":l})

func language_changed(lang:String) -> void:
	for d in labels:
		d.node.text=d.ar if lang=="ar" else d.en

func apply_receipt(tier:int,farm:int,expanded:bool) -> void:
	if tier!=loaded_tier:
		for c in keep_root.get_children():c.free()
		if tier>0:
			var keep:Node3D=village._module(PRIVATE_KEEP_LEVELS[tier-1],keep_root,Vector3.ZERO,Vector3.ONE)
			keep_box=village._model_local_bounds(keep_root)
			keep_box.position+=keep_root.position
		else:
			# Level zero is a visible bare stone foundation, not a completed
			# castle claiming an upgrade that the server has not granted.
			keep_box=AABB(Vector3(-5.0,0,-14.2),Vector3(10,1,9.0))
		regions["keep"]=keep_box
		for l in labels:
			if l.key=="keep":
				l.node.position.y=maxf(1.5,keep_box.end.y+.5)
		loaded_tier=tier
	if farm!=loaded_farm or expanded!=loaded_expanded:
		for c in crop_root.get_children():c.free()
		if expanded:
			# A confirmed extension lays out the second cultivated strip.
			for z in [5.8,9.8]:
				village._box(crop_root,Vector3(-4.02,.095,z),Vector3(1.65,.12,3.7),village.floor_material)
				for dz in [-1.8,1.8]:
					village._box(crop_root,Vector3(-4.02,.19,z+dz),Vector3(1.65,.23,.17),village.wall_material)
		if farm>0:_plant(farm,expanded)
		loaded_farm=farm
		loaded_expanded=expanded
	village._filter_materials(self)

func _plant(tier:int,expanded:bool) -> void:
	# Efficient real 3D leaves (single shared mesh over the three irrigated
	# beds); only the confirmed farm tier determines the number/height.
	var m:=StandardMaterial3D.new()
	m.albedo_color=Color(.23,.43,.10)
	m.roughness=.92
	m.cull_mode=BaseMaterial3D.CULL_DISABLED
	var st:=SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.set_material(m)
	for i in 7:
		var a:=TAU*i/7.0
		var d:=Vector3(cos(a),0,sin(a))
		var cross:=Vector3(-d.z,0,d.x)*.055
		var mid:=d*.16+Vector3(0,.27,0)
		var tip:=d*.28+Vector3(0,.42,0)
		for pt in [Vector3.ZERO,mid-cross,mid+cross,mid-cross,tip,mid+cross]:
			st.add_vertex(pt)
	st.generate_normals()
	var mm:=MultiMesh.new()
	mm.transform_format=MultiMesh.TRANSFORM_3D
	mm.mesh=st.commit()
	var count:=tier*12+15
	mm.instance_count=count*3+(18 if expanded else 0)
	for bed in range(3):
		for i in count:
			var x:float=-10.1+float(i%3)*2.05
			var z:float=2.05+bed*4.0+float(i/3)*2.22/float((count+2)/3)
			var s:=.73+float(tier)*.16
			var basis:=Basis(Vector3.UP,i*.71).scaled(Vector3.ONE*s)
			mm.set_instance_transform(bed*count+i,Transform3D(basis,Vector3(x,.24,z)))
	if expanded:
		for j in 18:
			var x:float=-4.38+float(j%2)*.63
			var z:float=4.28+float(j/2)*.76
			mm.set_instance_transform(count*3+j,Transform3D(Basis(Vector3.UP,j*.71),Vector3(x,.23,z)))
	var mesh:=MultiMeshInstance3D.new()
	mesh.name="ServerFarmGrowth"
	mesh.multimesh=mm
	crop_root.add_child(mesh)

func _river_x(z:float)->float:
	return -17.9+1.15*sin(z*.16)+.65*sin(z*.34)

func _make_river()->void:
	# Continuous meandering 3D surface with animated world-space flow.
	var st:=SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var shader:=Shader.new()
	shader.code="""
shader_type spatial;
render_mode cull_disabled;
varying vec3 world_pos;
void vertex() { world_pos=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz; }
void fragment(){
	vec2 p=world_pos.xz;
	float wave=sin(p.y*5.2-TIME*4.1+sin(p.x*2.2+TIME*.4)*1.7);
	float wave2=sin(p.y*10.0-TIME*5.8+p.x*4.0);
	float ripple=pow(max(0.0,wave*.68+wave2*.32),6.0);
	float flow=sin(p.y*.93-TIME*1.4+sin(p.x*1.6))*0.5+0.5;
	ALBEDO=mix(vec3(.025,.22,.33),vec3(.045,.40,.54),flow)+ripple*vec3(.26,.29,.30);
	ROUGHNESS=.26;
	SPECULAR=.7;
	METALLIC=.16;
}
"""
	var material:=ShaderMaterial.new()
	material.shader=shader
	st.set_material(material)
	for i in 72:
		var z:float=-49.0+i*1.38
		var nz:=z+1.38
		var x:=_river_x(z)
		var nx:=_river_x(nz)
		var w:=2.0+.28*cos(z*.15)
		var nw:=2.0+.28*cos(nz*.15)
		for p in [Vector3(x-w,.105,z),Vector3(nx-nw,.105,nz),Vector3(x+w,.105,z),Vector3(x+w,.105,z),Vector3(nx-nw,.105,nz),Vector3(nx+nw,.105,nz)]:
			st.set_normal(Vector3.UP)
			st.add_vertex(p)
		# Rustic irregular banks of stone, one simple mesh per visible segment.
		if i%3==0:
			for sign_v in [-1,1]:
				village._garden_patch(self,Vector3(x+sign_v*(w+.65),0,z),Vector2(.95,2.3),i)
	water=MeshInstance3D.new()
	water.name="FlowingRiver"
	water.mesh=st.commit()
	add_child(water)
	water.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var bridge_z:=10.4
	var bx:=_river_x(bridge_z)
	for i in 8:
		village._box(self,Vector3(bx-2.8+i*.8,.30,bridge_z),Vector3(.83,.40,2.15),village.wall_material)
	for s in [-1,1]:
		village._box(self,Vector3(bx,.61,bridge_z+s*.98),Vector3(6.25,.27,.20),village.wall_material)
