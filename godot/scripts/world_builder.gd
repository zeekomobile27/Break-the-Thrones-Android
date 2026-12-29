extends Node3D
## Same spatial layout/revision as backend village allocation and movement validation.
const LANDSCAPE = preload("res://art/world/landscape.glb")
const HOUSE = preload("res://art/world/house.glb")
const DOOR = preload("res://art/world/door.glb")
const STALL = preload("res://art/world/stall.glb")
const MARKET_POTTERY = preload("res://art/world/marketpottery.glb")
const WEATHERED_CLAY_POT = preload("res://art/world/planter_pot_clay.glb")
const HISTORICAL_CERAMIC_POT = preload("res://art/world/ceramic_pot.glb")
const MARKET_DATES = preload("res://art/world/marketdates.glb")
const MARKET_TEXTILES = preload("res://art/world/markettextiles.glb")
const MARKET_GRAINS = preload("res://art/world/marketgrains.glb")
const WELL = preload("res://art/world/well.glb")
const PALM_A = preload("res://art/world/palma.glb")
const PALM_B = preload("res://art/world/palmb.glb")
const PALM_A_LOD = preload("res://art/world/palmalod.glb")
const PALM_B_LOD = preload("res://art/world/palmblod.glb")
const LAYOUT = "res://art/world/layout.json"

var layout: Dictionary = {}
var doors: Dictionary = {}
var geometry: Node3D
var collisions: Node3D

func _ready() -> void:
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(LAYOUT))
	if not parsed is Dictionary:
		push_error("Village layout missing or invalid.")
		return
	layout = parsed
	geometry = Node3D.new()
	geometry.name = "HistoricalArchitecture"
	add_child(geometry)
	collisions = Node3D.new()
	collisions.name = "AuthoritativeLayoutColliders"
	add_child(collisions)
	_module(LANDSCAPE, geometry, "ValleyTerrain", Vector3.ZERO)
	var bounds: Dictionary = layout.bounds
	_collider("Walkable earth", bounds, 0.14, -0.14)
	for h: Dictionary in layout.houses:
		var seat: int = int(h.seat)
		# Source geometry uses the server's numerical X/Z frame.
		var home: Node3D = _module(HOUSE, geometry, "Family_%d" % seat, _position(h), float(h.yaw))
		# Warm local oil-lamp bounce for enclosed room; no shadows or collision/network state.
		var lamp_light := OmniLight3D.new()
		lamp_light.name = "OilLampGlow"
		lamp_light.position = Vector3(.83, 2.24, 2.23)
		lamp_light.light_color = Color(1.0, .70, .40)
		lamp_light.light_energy = 1.25
		lamp_light.omni_range = 4.2
		lamp_light.omni_attenuation = 1.2
		lamp_light.shadow_enabled = false
		lamp_light.distance_fade_enabled = true
		lamp_light.distance_fade_begin = 12.0
		lamp_light.distance_fade_length = 5.0
		home.add_child(lamp_light)
		var leaf: Node3D = _module(DOOR, home, "InteractiveTimberDoor", Vector3(-0.56, 0.19, -2.725))
		var door: Dictionary = layout.doors[seat]
		var closed_shape: CollisionShape3D = _collider("ClosedDoor_%d" % seat, door.rect, 2.30, 0.10)
		var open_shape: CollisionShape3D = _collider("OpenDoor_%d" % seat, door.openRect, 2.30, 0.10)
		open_shape.disabled = true
		doors[seat] = {"leaf": leaf, "closed": closed_shape, "open": open_shape, "opened": false, "point": _position(door.point)}
		_collider("InteriorFloor_%d" % seat, _rect(h.x, h.z, 5.5, 4.95), 0.23)
		var courtyard_z: float = float(h.z) + (-4.55 if float(h.yaw) == 0.0 else 4.55)
		_collider("CourtyardFloor_%d" % seat, _rect(h.x, courtyard_z, 5.9, 3.78), 0.13)
		_collider("Roof_%d" % seat, _rect(h.x, h.z, 6.0, 5.4), 0.30, 2.93)
	for i: int in range(layout.blocked.size()):
		var r: Dictionary = layout.blocked[i]
		var w: float = float(r.xMax) - float(r.xMin)
		var d: float = float(r.zMax) - float(r.zMin)
		var height: float = 2.7 if w < 0.7 and d < 0.7 else (1.05 if w > 2.0 and d > 1.2 else 3.0)
		_collider("WorldObstacle_%d" % i, r, height)
	_collider("WestBoundary", _rect(float(bounds.xMin) - 0.3, 0, 0.6, 50), 5)
	_collider("EastBoundary", _rect(float(bounds.xMax) + 0.3, 0, 0.6, 50), 5)
	_collider("SouthBoundary", _rect(0, float(bounds.zMin) - 0.3, 50, 0.6), 5)
	_collider("NorthBoundary", _rect(0, float(bounds.zMax) + 0.3, 50, 0.6), 5)
	# Four distinct period-appropriate market inventories. All new wares sit above
	# the existing blocked table rectangles; authoritative market coordinates remain unchanged.
	var market_wares: Array[PackedScene] = [MARKET_DATES, MARKET_POTTERY, MARKET_TEXTILES, MARKET_GRAINS]
	for i: int in range(layout.market.size()):
		var stall: Node3D = _module(STALL, geometry, "MarketStall_%d" % i, _position(layout.market[i]))
		_module(market_wares[i % market_wares.size()], stall, "HistoricalWares", Vector3.ZERO)
		if i % market_wares.size() == 1:
			# Photo-textured sculpted wares remain entirely on the same blocked countertop.
			var clay_pot := _module(WEATHERED_CLAY_POT, stall, "WeatheredClayPot", Vector3(-.82, 1.0, -.22), -21.0)
			clay_pot.scale = Vector3.ONE * 1.45
			var ceramic_pot := _module(HISTORICAL_CERAMIC_POT, stall, "HistoricalCeramicPot", Vector3(.16, 1.0, -.25), 32.0)
			ceramic_pot.scale = Vector3.ONE * .63
	_module(WELL, geometry, "StoneVillageWell", _position(layout.well))
	for i: int in range(layout.palms.size()):
		var palm: Node3D = _module(PALM_A if i % 2 == 0 else PALM_B, geometry, "DatePalm_%d" % i, _position(layout.palms[i]), float((i * 127) % 360))
		# Local variation in canopy only; exact authoritative trunk footprint is preserved.
		palm.scale.y = 0.94 + float(i % 4) * 0.045
	# Background oasis only outside the playable rectangle. No new walkable obstructions or colliders.
	# Static low-detail grove models: no visible gameplay LOD transitions, no runtime shadows.
	var distant_grove: Array[Vector3] = [
		Vector3(-27.8, 0, -12.6), Vector3(-28.4, 0, -6.4), Vector3(-30.0, 0.2, 1.2),
		Vector3(-28.7, 0, 9.5), Vector3(-26.7, 0, 15.2), Vector3(-12.1, 0, 25.4),
		Vector3(-5.8, 0, 27.5), Vector3(2.9, 0, 28.2), Vector3(12.7, 0, 26.3),
		Vector3(26.6, 0, -13.2), Vector3(28.2, 0, 7.5)]
	for i: int in range(distant_grove.size()):
		var palm: Node3D = _module(PALM_B_LOD if i % 2 == 0 else PALM_A_LOD, geometry, "DistantDateGrove_%d" % i, distant_grove[i], float((i * 93 + 41) % 360))
		palm.scale = Vector3.ONE * (0.83 + float(i % 4) * 0.09)
		_set_distant_render_budget(palm)

func _set_distant_render_budget(node: Node) -> void:
	if node is GeometryInstance3D:
		var visual: GeometryInstance3D = node
		visual.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		visual.visibility_range_end = 68.0
	for child: Node in node.get_children():
		_set_distant_render_budget(child)

func _module(packed: PackedScene, parent: Node3D, label: String, p: Vector3, yaw: float = 0.0) -> Node3D:
	var instance: Node3D = packed.instantiate() as Node3D
	instance.name = label
	parent.add_child(instance)
	instance.position = p
	instance.rotation_degrees.y = yaw
	return instance

func _rect(x: float, z: float, w: float, d: float) -> Dictionary:
	return {"xMin": x - w * 0.5, "xMax": x + w * 0.5, "zMin": z - d * 0.5, "zMax": z + d * 0.5}

func _position(p: Dictionary) -> Vector3:
	return Vector3(float(p.x), 0.0, float(p.z))

func _collider(label: String, r: Dictionary, height: float, base_y: float = 0.0) -> CollisionShape3D:
	var body := StaticBody3D.new()
	body.name = label
	body.collision_layer = 1
	body.collision_mask = 0
	collisions.add_child(body)
	body.position = Vector3((float(r.xMin) + float(r.xMax)) / 2.0, base_y + height / 2.0, (float(r.zMin) + float(r.zMax)) / 2.0)
	var shape := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(float(r.xMax) - float(r.xMin), height, float(r.zMax) - float(r.zMin))
	shape.shape = box
	body.add_child(shape)
	return shape

func get_spawn(seat: int) -> Vector3:
	if seat < 0 or seat >= layout.get("spawns", []).size():
		return Vector3.ZERO
	return _position(layout.spawns[seat])

func nearest_door(position_world: Vector3, max_distance: float = 2.0) -> int:
	var nearest: int = -1
	var closest: float = max_distance
	for seat: int in doors:
		var p: Vector3 = doors[seat].point
		var d: float = Vector2(p.x, p.z).distance_to(Vector2(position_world.x, position_world.z))
		if d <= closest:
			closest = d
			nearest = seat
	return nearest

func get_merchant_position() -> Vector3:
	return _position(layout.merchant)

func set_door(seat: int, opened: bool) -> void:
	set_door_open(seat, opened)

func set_door_open(seat: int, opened: bool) -> void:
	if not doors.has(seat):
		return
	var record: Dictionary = doors[seat]
	if bool(record.opened) == opened:
		return
	record.opened = opened
	var leaf: Node3D = record.leaf
	var closed_shape: CollisionShape3D = record.closed
	var opened_shape: CollisionShape3D = record.open
	closed_shape.set_deferred("disabled", opened)
	opened_shape.set_deferred("disabled", not opened)
	if record.has("tween"):
		var prior: Tween = record.tween
		if prior.is_valid():
			prior.kill()
	var tween := create_tween()
	record.tween = tween
	tween.tween_property(leaf, "rotation_degrees:y", -90.0 if opened else 0.0, 0.40).set_trans(Tween.TRANS_SINE)
