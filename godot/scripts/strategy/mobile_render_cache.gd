extends Resource
## Build-generated immutable data, never an account cache. The mobile
## renderer must not read GPU vertex/index buffers during entry or a
## receipt refresh. Headless build writes this once after final import.
const PATH="res://art/world/mobile_render_cache.res"
@export var schema:=1
@export var mesh_lods:Dictionary={}
@export var terrain_heights:Dictionary={}
@export var wardrobe_meshes:Dictionary={}

static func key(mesh:Mesh)->String:
	if mesh.resource_path.is_empty():return ""
	return mesh.resource_path.get_slice("::",0)+"|"+mesh.resource_name

static func topology(mesh:Mesh)->Array:
	var result:Array=[]
	for i in mesh.get_surface_count():
		if mesh is ArrayMesh:
			result.append([mesh.surface_get_array_len(i),mesh.surface_get_array_index_len(i)])
		elif mesh is PrimitiveMesh:
			var arrays:Array=mesh.get_mesh_arrays()
			var index:PackedInt32Array=arrays[Mesh.ARRAY_INDEX] if arrays[Mesh.ARRAY_INDEX]!=null else PackedInt32Array()
			result.append([(arrays[Mesh.ARRAY_VERTEX] as PackedVector3Array).size(),index.size()])
		else:
			return []
	return result

static func plain_description(mesh:Mesh)->Dictionary:
	var surfaces:Array[Dictionary]=[]
	var topology_rows:=topology(mesh)
	for shape in topology_rows:
		surfaces.append({"original":int((shape[1] if shape[1]>0 else shape[0])/3),"levels":[]})
	var thresholds:Array[float]=[]
	return {"thresholds":thresholds,"surfaces":surfaces,"topology":topology_rows}

# Only the build generator (or editor/headless fallback) calls this method.
# It is explicitly not used by the actual Android runtime.
static func describe_for_build(mesh:Mesh)->Dictionary:
	var result:=plain_description(mesh)
	var thresholds:Array[float]=result.thresholds
	for i in mesh.get_surface_count():
		var data:=RenderingServer.mesh_get_surface(mesh.get_rid(),i)
		var index_stride:=int(float(data.get("index_data",PackedByteArray()).size())/float(maxi(1,int(data.get("index_count",0)))))
		var levels:Array[Dictionary]=[]
		if index_stride in [2,4]:
			for level in data.get("lods",[]):
				var edge:float=level.edge_length
				if edge<=0.0:continue
				if edge not in thresholds:thresholds.append(edge)
				levels.append({"edge":edge,"triangles":int(level.index_data.size()/index_stride/3)})
		result.surfaces[i]["levels"]=levels
	thresholds.sort()
	return result

func lookup(mesh:Mesh)->Dictionary:
	var id:=key(mesh)
	if not mesh_lods.has(id):return {}
	var prepared:Dictionary=mesh_lods[id]
	if prepared.topology!=topology(mesh):return {}
	return prepared
