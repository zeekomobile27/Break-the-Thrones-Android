extends RefCounted
## Explicit built-in portraits; no personal-device file access or uploads.
const IDS=["default","road-companion","royal-warrior","wolf-knight","sun-knight"]
const TEXTURES={
	"default":preload("res://assets/castle/icons/profile.png"),
	"road-companion":preload("res://assets/ui/showroom/roster-road-companion.png"),
	"royal-warrior":preload("res://assets/ui/showroom/roster-royal-warrior.png"),
	"wolf-knight":preload("res://assets/ui/showroom/roster-wolf-knight.png"),
	"sun-knight":preload("res://assets/ui/showroom/roster-sun-knight.png")
}
static func clean(value:Variant)->String:
	return str(value) if value in IDS else "default"
static func texture(value:Variant)->Texture2D:
	return TEXTURES[clean(value)]
