extends RefCounted
## Appearance-only catalog. The receipt's homeTier is authoritative.
## No purchase state, prices, grants, or client-generated levels live here.
## Each skin is a complete set of four matched architectural stages at two
## detail budgets; new skins can be added later without changing thresholds.
const FREE_SKIN:="valley_original"
const STAGE_UNBUILT:=0
const STAGE_HOUSE:=1
const STAGE_GROUND:=2
const STAGE_SECOND:=3
const STAGE_FULL:=4
# On-demand map scene cache keeps each active architectural asset parsed
# once for all 100 lots; private models still load lazily when needed.
static var _map_scenes:Dictionary={}
const SKINS={
	FREE_SKIN:{
		"map":[
			"",
			"res://art/world/referencehome1.glb",
			"res://art/world/referenceprivatekeep1.glb",
			"res://art/world/referenceprivatekeep2.glb",
			"res://art/world/referenceprivatekeep5.glb",
		],
		"estate":[
			"",
			"res://art/world/referencehome1.glb",
			"res://art/world/referenceestatekeep1.glb",
			"res://art/world/referenceestatekeep2.glb",
			"res://art/world/referenceestatekeep5.glb",
		],
	}
}

static func stage_for(home_tier:int)->int:
	if home_tier<=0:return STAGE_UNBUILT
	if home_tier==1:return STAGE_HOUSE
	if home_tier<5:return STAGE_GROUND
	if home_tier<10:return STAGE_SECOND
	return STAGE_FULL

static func skin_id(requested:String=FREE_SKIN)->String:
	# Unknown or unavailable cosmetic IDs never load an arbitrary path.
	return requested if SKINS.has(requested) else FREE_SKIN

static func scene_path(home_tier:int,estate:bool,skin:String=FREE_SKIN)->String:
	var stage:=stage_for(home_tier)
	return SKINS[skin_id(skin)]["estate" if estate else "map"][stage]

static func scene_for(home_tier:int,estate:bool,skin:String=FREE_SKIN)->PackedScene:
	var path:=scene_path(home_tier,estate,skin)
	if path.is_empty():return null
	if not estate and _map_scenes.has(path):return _map_scenes[path]
	var asset:=load(path) as PackedScene
	if not estate and asset!=null:_map_scenes[path]=asset
	return asset

static func release_map_cache()->void:
	_map_scenes.clear()

static func local_scale(home_tier:int,estate:bool)->Vector3:
	if estate:return Vector3.ONE
	# Level one is the genuine NPC resident home, not a shrunken castle.
	# Other stages preserve approved compact map keep scaling.
	return Vector3.ONE*(.90 if stage_for(home_tier)==STAGE_HOUSE else .62)

static func local_yaw(home_tier:int)->float:
	# NPC home's authored front is -Z; all approved keeps face +Z.
	return PI if stage_for(home_tier)==STAGE_HOUSE else 0.0
