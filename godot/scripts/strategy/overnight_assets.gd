extends RefCounted
## Fixed local preview catalogue. No entitlement, transaction, server state,
## dynamic paths, or external loading. The first hero remains server-managed.
const HERO_PATHS=[
	"res://art/character/road_companion_idle.glb",
	"res://art/overnight/female_warrior.glb",
	"res://art/overnight/wolf_warrior.glb",
	"res://art/overnight/white_knight.glb"
]
# Actual GLTF authored front directions, verified per art export. The
# prior approved road companion faces -Z (confirmed native 266 frames
# showed the back at yaw 0); new model contract is +Z unless verified
# otherwise. Rotate the model pivot, never the hall/camera/light.
const HERO_AUTHORED_FRONT=[Vector3.FORWARD,Vector3.BACK,Vector3.BACK,Vector3.BACK]
const HERO_INITIAL_YAW=[PI,0.0,0.0,0.0]
const AR=["رفيق الدرب","الفارسة الملكية","فارس الذئب","فارس الشمس"]
const EN=["Road companion","Royal warrior","Wolf knight","Sun knight"]
const LION_BASE="res://art/overnight/lion_base.glb"
const LION_PALACE="res://art/overnight/lion_palace.glb"

static func hero_path(slot:int)->String:
	return HERO_PATHS[slot] if slot>=0 and slot<HERO_PATHS.size() else ""

static func hero_yaw_for(path:String)->float:
	var slot:=HERO_PATHS.find(path)
	return HERO_INITIAL_YAW[slot] if slot>=0 else 0.0

static func hero_authored_front(path:String)->Vector3:
	var slot:=HERO_PATHS.find(path)
	return HERO_AUTHORED_FRONT[slot] if slot>=0 else Vector3.BACK

static func hero_name(slot:int,language:String)->String:
	return (AR if language=="ar" else EN)[slot]

static func lion_available()->bool:
	return ResourceLoader.exists(LION_BASE) and ResourceLoader.exists(LION_PALACE)

static func mesh_bounds(node:Node3D)->AABB:
	var found:=false
	var result:=AABB()
	var inverse:=node.global_transform.affine_inverse()
	var meshes:=node.find_children("*","MeshInstance3D",true,false)
	if node is MeshInstance3D:meshes.push_front(node)
	for child in meshes:
		var m:=child as MeshInstance3D
		if m.mesh==null:continue
		var b:AABB=(inverse*m.global_transform)*m.get_aabb()
		result=result.merge(b) if found else b
		found=true
	return result
