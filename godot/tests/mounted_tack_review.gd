extends Node3D
## REVIEW ONLY: true animated leather reins between actual horse head and the
## imported anatomical hand bones. No change to the shared horse scene, lighting
## or approved camera. One small generated mesh with 2 material surfaces.
const STEPS:=16
const SIDES:=6
const RADIUS:=0.009
var horse:Node3D
var rider:Skeleton3D
var head:Skeleton3D
var head_bone:=-1
var fingers:Array[Vector2i]=[]
var rest_head:Transform3D
var leather:StandardMaterial3D
var bronze:StandardMaterial3D
var model:MeshInstance3D
var mesh:ImmediateMesh
var max_endpoint_error:=0.0
var min_path_width:=10.0
var min_rein_length:=10.0
var max_rein_length:=0.0
var samples:=0
var valid:=false
var coat_overrides:=0
var stirrup_overrides:=0
var coat_source_luma:=0.0
var coat_review_luma:=0.0
var coat_sample_count:=0

func setup(horse_node:Node3D, rider_skeleton:Skeleton3D, rider_root:Node3D)->bool:
	horse=horse_node
	rider=rider_skeleton
	head=horse.skeleton
	head_bone=head.find_bone("Head")
	if head_bone<0:return false
	rest_head=head.get_bone_global_rest(head_bone)
	for suffix in ["L","R"]:
		var a:=rider.find_bone("finger3-2."+suffix)
		var b:=rider.find_bone("finger1-3."+suffix)
		if a<0 or b<0:return false
		fingers.append(Vector2i(a,b))
	leather=StandardMaterial3D.new()
	leather.albedo_color=Color(.29,.15,.075)
	leather.roughness=.78
	bronze=StandardMaterial3D.new()
	bronze.albedo_color=Color(.67,.43,.21)
	bronze.metallic=.57
	bronze.roughness=.42
	mesh=ImmediateMesh.new()
	model=MeshInstance3D.new()
	model.mesh=mesh
	add_child(model)
	# Per-instance material; preserve original texture/normal map and all
	# other coats. This historical bay needs an actual visible warm tone.
	for node in horse.model.find_children("*","MeshInstance3D",true,false):
		var mi:=node as MeshInstance3D
		if mi.mesh==null:continue
		for i in mi.mesh.get_surface_count():
			var src:=mi.mesh.surface_get_material(i) as StandardMaterial3D
			if src!=null and src.resource_name.to_lower()=="coat":
				var coat:=src.duplicate() as StandardMaterial3D
				if src.albedo_texture==null:
					push_error("REVIEW COAT: actual coat albedo missing")
					return false
				var texture:=_lift_bay_coat(src.albedo_texture)
				if texture==null:
					push_error("REVIEW COAT: tonal derivative generation failed")
					return false
				coat.albedo_texture=texture
				coat.albedo_color=Color(1,.92,.82,1)
				mi.set_surface_override_material(i,coat)
				coat_overrides+=1
	for node in rider_root.find_children("Mounted_stirrup_?","MeshInstance3D",true,false):
		var mi:=node as MeshInstance3D
		mi.material_override=bronze
		stirrup_overrides+=1
	if coat_overrides<1 or stirrup_overrides!=2:return false
	valid=true
	return true

# The previously reviewed bay coat was still a black silhouette. A simple
# multiplier cannot lift near-zero source texels. Build an instance-only
# monotone tonal derivative with preserved texture variation and light socks;
# the original imported texture/material remain shared and unchanged.
func _lift_bay_coat(source:Texture2D)->ImageTexture:
	# Godot's imported GPU-compressed copy is not a reliable CPU source.
	# The GLTF importer extracted this exact pinned horse's fur JPG; load
	# its raw original bytes only for this review and retain the imported
	# PBR normal texture untouched.
	var raw_path:="res://art/character/estate_horse_fur.jpg"
	if not FileAccess.file_exists(raw_path):
		push_error("REVIEW COAT: original extracted fur JPG missing")
		return null
	var img:=Image.load_from_file(raw_path)
	if img==null or img.is_empty():
		push_error("REVIEW COAT: original extracted fur JPG invalid")
		return null
	print("REVIEW COAT: actual material albedo=",source.resource_path," source=",raw_path," size=",img.get_size()," format=",img.get_format())
	if img.is_compressed() and img.decompress()!=OK:
		push_error("REVIEW COAT: source decompression failed")
		return null
	img.convert(Image.FORMAT_RGBA8)
	img.clear_mipmaps()
	var step:=maxi(1,int(img.get_width()/64.0))
	var old_sum:=0.0
	var new_sum:=0.0
	for y in img.get_height():
		for x in img.get_width():
			var c:=img.get_pixel(x,y)
			var adjusted:=Color(.04+.95*pow(c.r,.62),.04+.95*pow(c.g,.62),.04+.95*pow(c.b,.62),c.a)
			img.set_pixel(x,y,adjusted)
			if x%step==0 and y%step==0 and c.a>.95:
				old_sum+=.2126*c.r+.7152*c.g+.0722*c.b
				new_sum+=.2126*adjusted.r+.7152*adjusted.g+.0722*adjusted.b
				coat_sample_count+=1
	if coat_sample_count<100:
		push_error("REVIEW COAT: insufficient opaque samples "+str(coat_sample_count))
		return null
	coat_source_luma=old_sum/coat_sample_count
	coat_review_luma=new_sum/coat_sample_count
	print("REVIEW COAT: source luma=",coat_source_luma," derived luma=",coat_review_luma," samples=",coat_sample_count)
	if coat_review_luma<=coat_source_luma+.025:
		push_error("REVIEW COAT: insufficient monotonic tone lift")
		return null
	if img.generate_mipmaps()!=OK:
		push_error("REVIEW COAT: mipmap generation failed")
		return null
	return ImageTexture.create_from_image(img)

func _head_point(p:Vector3)->Vector3:
	var rest_local:=head.to_local(horse.to_global(p*float(horse.HORSE_SCALE)))
	var local:=rest_head.affine_inverse()*rest_local
	return horse.to_local(head.to_global(head.get_bone_global_pose(head_bone)*local))

func _grip(i:int)->Vector3:
	var pair:=fingers[i]
	var a:=rider.get_bone_global_pose(pair.x).origin
	var b:=rider.get_bone_global_pose(pair.y).origin
	return horse.to_local(rider.to_global((a+b)*.5))

func _emit(p:Vector3,n:Vector3)->void:
	mesh.surface_set_normal(n)
	mesh.surface_add_vertex(p)

func _tube(path:PackedVector3Array,radius:float)->void:
	var rings:Array[PackedVector3Array]=[]
	var normals:Array[PackedVector3Array]=[]
	for i in path.size():
		var tangent:Vector3=(path[mini(i+1,path.size()-1)]-path[maxi(i-1,0)]).normalized()
		var reference:=Vector3.UP if absf(tangent.dot(Vector3.UP))<.92 else Vector3.RIGHT
		var u:=tangent.cross(reference).normalized()
		var v:=tangent.cross(u).normalized()
		var ring:=PackedVector3Array()
		var normal:=PackedVector3Array()
		for j in SIDES:
			var n:=u*cos(TAU*j/SIDES)+v*sin(TAU*j/SIDES)
			ring.append(path[i]+n*radius)
			normal.append(n)
		rings.append(ring)
		normals.append(normal)
	for i in path.size()-1:
		for j in SIDES:
			var k:=(j+1)%SIDES
			_emit(rings[i][j],normals[i][j])
			_emit(rings[i+1][j],normals[i+1][j])
			_emit(rings[i][k],normals[i][k])
			_emit(rings[i][k],normals[i][k])
			_emit(rings[i+1][j],normals[i+1][j])
			_emit(rings[i+1][k],normals[i+1][k])

func _bezier(a:Vector3,b:Vector3,c:Vector3,d:Vector3)->PackedVector3Array:
	var points:=PackedVector3Array()
	for j in STEPS+1:
		var t:=float(j)/STEPS
		var p:=a.lerp(b,t).lerp(b.lerp(c,t),t).lerp(b.lerp(c,t).lerp(c.lerp(d,t),t),t)
		points.append(p)
	return points

func update_pose(build_mesh:bool=true)->bool:
	if not valid:return false
	var mouths:Array[Vector3]=[]
	var paths:Array[PackedVector3Array]=[]
	var cheek_straps:Array[PackedVector3Array]=[]
	for i in 2:
		var side:=1.0 if i==0 else -1.0
		# Mouth derived from authored jaw side, cheek and head geometry.
		var mouth:=_head_point(Vector3(.082*side,1.70,1.46))
		var grip:=_grip(i)
		# Bilateral routing beside the neck; gentle slack and no arbitrary
		# disconnected floating prop. All points are horse-wrapper local.
		var guide1:=Vector3(.31*side,grip.y+.015,grip.z+.18)
		var guide2:=Vector3(.27*side,mouth.y+.19,mouth.z-.20)
		var path:=_bezier(grip,guide1,guide2,mouth)
		mouths.append(mouth)
		paths.append(path)
		var length:=0.0
		for j in path.size():
			if not path[j].is_finite():return false
			if j>0:length+=path[j].distance_to(path[j-1])
			if j>=4 and j<=11:min_path_width=minf(min_path_width,absf(path[j].x))
		min_rein_length=minf(min_rein_length,length)
		max_rein_length=maxf(max_rein_length,length)
		max_endpoint_error=maxf(max_endpoint_error,maxf(path[0].distance_to(_grip(i)),path[-1].distance_to(_head_point(Vector3(.082*side,1.70,1.46)))))
		var cheek:=_head_point(Vector3(.145*side,1.98,1.24))
		var poll:=_head_point(Vector3(.094*side,2.16,1.13))
		cheek_straps.append(PackedVector3Array([mouth,cheek,poll]))
		if length<.50 or length>1.45:return false
	# Brow strap anchored on actual head, meeting both cheek pieces.
	var brow:=PackedVector3Array([_head_point(Vector3(.145,1.98,1.24)),_head_point(Vector3(.092,2.126,1.26)),_head_point(Vector3(0,2.17,1.27)),_head_point(Vector3(-.092,2.126,1.26)),_head_point(Vector3(-.145,1.98,1.24))])
	if build_mesh:
		mesh.clear_surfaces()
		mesh.surface_begin(Mesh.PRIMITIVE_TRIANGLES,leather)
		for p in paths:_tube(p,RADIUS)
		for p in cheek_straps:_tube(p,RADIUS)
		_tube(brow,RADIUS)
		mesh.surface_end()
		mesh.surface_begin(Mesh.PRIMITIVE_TRIANGLES,bronze)
		for i in 2:
			var loop:=PackedVector3Array()
			var center:=mouths[i]
			for j in 13:
				var theta:=TAU*j/12.0
				loop.append(center+Vector3(0,.025*cos(theta),.025*sin(theta)))
			_tube(loop,.0045)
		mesh.surface_end()
	samples+=1
	return true
