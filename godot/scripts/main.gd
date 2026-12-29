extends Node3D

const AvatarVisual = preload("res://scripts/avatar_visual.gd")
const Session = preload("res://scripts/net/village_session.gd")
const UI = preload("res://scripts/village_ui.gd")
const WORLD = preload("res://scenes/world.tscn")
# Stable portrait framing: horizontal FOV, whole body comfortably below center.
const CAMERA_DEFAULT_DISTANCE := 3.65
const CAMERA_DEFAULT_PITCH := 0.17
const CAMERA_PIVOT_HEIGHT := 1.45
const JOYSTICK_RADIUS := 76.0
var world: Node3D
var session: VillageSession
var ui: ValleyUI
var camera: Camera3D
var avatar: CharacterBody3D
var avatar_visual: ValleyAvatarVisual
var membership: Dictionary = {}
var peers: Dictionary = {}
var npcs: Array[Dictionary] = []
var doors: Array = [false,false,false,false]
var correction := Vector3.ZERO
var correction_pending := false
var player_label: Label3D
var home_labels: Array[Label3D] = []
var camera_yaw := 0.0
var camera_pitch := CAMERA_DEFAULT_PITCH
var camera_distance := CAMERA_DEFAULT_DISTANCE
var actual_camera_distance := CAMERA_DEFAULT_DISTANCE
var camera_pivot := Vector3.ZERO
var movement := Vector2.ZERO
var joystick_origin := Vector2.ZERO
var joystick_position := Vector2.ZERO
var move_touch := -1
var look_touch := -1
var zoom_touch := -1
var touch_positions: Dictionary = {}
var previous_pinch := 0.0
var preview: ValleyAvatarVisual
var mouse_look := false
var game_active := false
var own_seat := -1
var nearest_door := -1
var near_merchant := false
var presence := 1
var sound: AudioStreamPlayer
var _last_yaw := 0.0
var _last_status := ""
var _quality_mode := 1 # 0 = battery, 1 = balanced, 2 = high
var _server_correction_distance := 0.0
var _ground_y := 0.0
var _joystick: Control
var _outfit_reconnecting := false

class JoystickView extends Control:
	var active := false
	var origin := Vector2.ZERO
	var knob := Vector2.ZERO
	var rest_center := Vector2.ZERO
	func _draw() -> void:
		var center = origin if active else rest_center
		var handle = knob if active else center
		draw_circle(center, 71.0, Color(0.18,0.11,0.06,0.48))
		draw_arc(center, 69.0, 0, TAU, 64, Color(0.83,0.62,0.31,0.86), 3.0,true)
		draw_circle(handle, 27.0, Color(0.56,0.38,0.16,0.72))
		draw_arc(handle, 26.0, 0, TAU, 32, Color(0.95,0.77,0.49), 2.0,true)
		for n in range(4):
			var direction = Vector2.from_angle(n * PI/2.0)
			draw_line(center + direction*57, center + direction*66, Color(0.9,0.72,0.45),2.0,true)

func _ready() -> void:
	Engine.max_fps = 60
	get_viewport().scaling_3d_scale = 0.85
	world = WORLD.instantiate()
	add_child(world)
	camera = Camera3D.new()
	camera.keep_aspect = Camera3D.KEEP_WIDTH
	camera.fov = 47.0
	camera.near = 0.09
	camera.far = 190.0
	add_child(camera)
	camera.position = Vector3(-7,2.2,-7)
	camera.look_at(Vector3(-3,1.55,6))
	camera.make_current()
	session = Session.new()
	session.status_changed.connect(on_status)
	session.failure.connect(on_failure)
	session.account_ready.connect(on_account)
	session.membership_ready.connect(on_membership)
	session.joined.connect(on_joined)
	session.snapshot_received.connect(on_snapshot)
	session.interaction_result.connect(on_interaction_result)
	session.signed_out.connect(on_signed_out)
	session.outfit_result.connect(on_outfit_result)
	add_child(session)
	ui = UI.new()
	add_child(ui)
	ui.setup(self)
	_joystick = JoystickView.new()
	ui.add_child(_joystick)
	_joystick.layout_direction = Control.LAYOUT_DIRECTION_LTR
	_joystick.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_joystick.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_joystick.hide()
	sound = AudioStreamPlayer.new()
	sound.stream = load("res://assets/audio/ValleyAmbience.ogg")
	sound.volume_db = -13
	sound.finished.connect(func():
		if game_active:
			sound.play())
	add_child(sound)
	_setup_residents()
	_setup_house_labels()
	session.restore()

func _new_visual(appearance: Dictionary = {}) -> ValleyAvatarVisual:
	var visual := AvatarVisual.new()
	if not visual.load_character(appearance):
		visual.free()
		push_error("Production character asset is missing.")
		return null
	return visual

func _new_nameplate(parent: Node3D, text: String, height: float = 2.05) -> Label3D:
	var plate := Label3D.new()
	plate.text = text
	plate.font = load("res://assets/ui/LOTV-UI.ttf")
	plate.font_size = 38
	plate.pixel_size = 0.006
	plate.modulate = Color(1.0,0.89,0.68)
	plate.outline_size = 7
	plate.outline_modulate = Color(0.14,0.08,0.035)
	plate.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	plate.no_depth_test = false
	parent.add_child(plate)
	plate.position.y = height
	return plate

func _setup_house_labels() -> void:
	for i in range(4):
		var origin := Node3D.new()
		add_child(origin)
		origin.position = world.doors[i].point
		home_labels.append(_new_nameplate(origin, "", 2.7))
		home_labels[i].hide()

func _setup_residents() -> void:
	var routes = [[Vector3(-5.5,0,1.43)],[Vector3(0,0,-4),Vector3(3,0,-4),Vector3(3,0,1)], [Vector3(-3,0,-1),Vector3(-3,0,5),Vector3(0,0,5)]]
	for i in range(routes.size()):
		var visual := _new_visual({"face":"face%02d" % (i+1),"hair":"hair%02d" % (i+1),"clothing":"robe%02d" % (i+1)})
		if not visual:
			return
		add_child(visual)
		visual.position = routes[i][0]
		var label = _new_nameplate(visual, "")
		npcs.append({"visual":visual,"route":routes[i],"index":0,"stop":2.0,"label":label,"merchant":i == 0})
		label.hide()

func _update_residents(delta: float) -> void:
	for resident in npcs:
		var v: ValleyAvatarVisual = resident.visual
		if resident.route.size() < 2:
			v.set_motion(0)
			continue
		if resident.stop > 0.0:
			resident.stop -= delta
			v.set_motion(0)
			continue
		var target: Vector3 = resident.route[resident.index]
		var direction: Vector3 = target - v.position
		direction.y = 0
		if direction.length() < 0.10:
			resident.index = (resident.index + 1) % resident.route.size()
			resident.stop = 2.2
			v.set_motion(0)
		else:
			v.position += direction.normalized()*minf(delta*0.9,direction.length())
			v.rotation.y = lerp_angle(v.rotation.y,atan2(direction.x,direction.z),1.0-exp(-8.0*delta))
			v.set_motion(0.9)

func on_login(email: String, password: String, create: bool) -> void:
	if email.strip_edges().is_empty() or password.is_empty():
		ui.set_status(ui.t("أدخل البريد وكلمة المرور","Enter your email and password"))
		return
	session.sign_in(email,password,create)

func on_reset(email: String) -> void:
	if email.strip_edges().is_empty():
		ui.set_status(ui.t("أدخل بريدك الإلكتروني أولًا","Enter your email first"))
		return
	session.reset_password(email)

func on_verify() -> void:
	session.verify_email()

func on_resend() -> void:
	session.resend_verification()

func on_account(_email: String, verified: bool) -> void:
	if verified:
		ui.show_reconnect()
		session.enter_village()
	else:
		ui.show_verification()

func on_preview(face: int, hair: int, robe: int) -> void:
	if is_instance_valid(preview):
		preview.queue_free()
	preview = _new_visual({"face":"face%02d" % (face+1),"hair":"hair%02d" % (hair+1),"clothing":"robe%02d" % (robe+1)})
	if not preview:
		return
	add_child(preview)
	preview.position = Vector3(-6,0,-5)
	preview.rotation.y = PI
	camera.position = Vector3(-6,1.35,-8.25)
	# Portrait composition places the complete character above the customization sheet.
	camera.look_at(Vector3(-6,0.08,-5))

func on_create(player_name: String, family_name: String, face: int, hair: int, robe: int, crest: int, language: String) -> void:
	if player_name.strip_edges().is_empty() or family_name.strip_edges().is_empty():
		ui.set_status(ui.t("اكتب اسم الشخصية والعائلة","Enter character and family names"))
		return
	var crests := ["palm","moon","spring","mountain"]
	var choice := {"playerName": player_name.strip_edges(), "familyName":family_name.strip_edges(),
		"face":"face%02d" % (face+1),"hair":"hair%02d" % (hair+1),"clothing":"robe%02d" % (robe+1),
		"crest":crests[clampi(crest,0,3)],"language":language}
	session.enter_village(choice)

func on_membership(data: Dictionary) -> void:
	if data.get("needsCreation",false):
		ui.show_creation()
	else:
		membership = data.duplicate(true)
		own_seat = int(membership.get("ownSeat",-1))
		ui.show_reconnect()

func on_joined(data: Dictionary, position: Vector3) -> void:
	if is_instance_valid(preview):
		preview.queue_free()
		preview = null
	membership = data.duplicate(true)
	own_seat = int(membership.get("ownSeat",-1))
	if own_seat < 0 or own_seat > 3:
		on_failure("INVALID_MEMBERSHIP")
		return
	if not is_instance_valid(avatar):
		avatar = CharacterBody3D.new()
		avatar.collision_layer = 2
		avatar.collision_mask = 1
		avatar.floor_snap_length = 0.32
		add_child(avatar)
		var collider := CollisionShape3D.new()
		var capsule := CapsuleShape3D.new()
		capsule.radius = 0.30
		capsule.height = 1.78
		collider.shape = capsule
		collider.position.y = 0.89
		avatar.add_child(collider)
		avatar_visual = _new_visual(membership)
		if not avatar_visual:
			on_failure("CHARACTER_UNAVAILABLE")
			return
		avatar.add_child(avatar_visual)
		player_label = _new_nameplate(avatar, str(membership.get("playerName","")))
		player_label.hide()
	else:
		avatar_visual.apply_appearance(membership)
	avatar.position = position + Vector3(0,0.16,0)
	avatar.velocity = Vector3.ZERO
	correction_pending = false
	# Face into the village from the house spawn; aiming diagonally toward its
	# center avoids placing the camera directly inside the home's front wall.
	var towards_center := Vector2(-avatar.position.x,-avatar.position.z)
	camera_yaw = atan2(towards_center.x,towards_center.y) if towards_center.length_squared() > 0.01 else (PI if own_seat < 2 else 0.0)
	avatar.rotation.y = camera_yaw
	actual_camera_distance = camera_distance
	camera_pivot = avatar.position + Vector3(0,CAMERA_PIVOT_HEIGHT,0)
	game_active = true
	ui.set_status("")
	ui.show_world()
	if _outfit_reconnecting:
		ui.notice(ui.t("تم حفظ الطقم","Outfit saved"))
		_outfit_reconnecting = false
	_joystick.show()
	sound.play()
	refresh_hud()
	_update_camera(1.0)

func on_snapshot(players: Array, next_doors: Array, _ack: int) -> void:
	if not game_active or not is_instance_valid(avatar):
		return
	doors = next_doors
	for i in range(mini(4,doors.size())):
		world.set_door_open(i,bool(doors[i]))
	presence = players.size()
	var current_seats: Array[int] = []
	for raw in players:
		var p: Dictionary = raw
		var seat = int(p.get("seat",-1))
		var target = Vector3(float(p.get("x",0)),0,float(p.get("z",0)))
		var yaw = deg_to_rad(float(p.get("yaw",0)))
		if seat == own_seat:
			correction = target
			correction_pending = true
			continue
		current_seats.append(seat)
		if not peers.has(seat):
			var visual := _new_visual(p.get("appearance",{}))
			if not visual:
				continue
			add_child(visual)
			visual.position = target
			visual.rotation.y = yaw
			var label = _new_nameplate(visual,str(p.get("playerName","")))
			peers[seat] = {"visual":visual,"target":target,"yaw":yaw,"label":label,"appearance":p.get("appearance",{}).duplicate(true)}
		else:
			var next_appearance: Dictionary = p.get("appearance",{})
			if peers[seat].get("appearance",{}) != next_appearance:
				peers[seat].visual.apply_appearance(next_appearance)
				peers[seat].appearance = next_appearance.duplicate(true)
			peers[seat].target = target
			peers[seat].yaw = yaw
	for seat in peers.keys():
		if seat not in current_seats:
			peers[seat].visual.queue_free()
			peers.erase(seat)
	refresh_hud()

func refresh_hud() -> void:
	if not is_instance_valid(ui) or ui.state != "world":
		return
	var vn = membership.get("villageName",{})
	var village_name = str(vn.get(ui.language,ui.t("وادي العائلات","Valley village")))
	ui.update_hud(village_name,str(membership.get("familyName","")),presence)
	for i in range(home_labels.size()):
		var occupants = membership.get("occupants",[])
		var occupant = occupants[i] if i < occupants.size() else null
		var family = str(occupant.get("familyName","")) if occupant is Dictionary else ""
		home_labels[i].text = ui.t("منزل غير مأهول","Unoccupied home") if family.is_empty() else ui.t("عائلة ","Family ")+family
		home_labels[i].show()
	for resident in npcs:
		resident.label.text = ui.t("تاجر القرية","Village merchant") if resident.merchant else ui.t("من أهل القرية","Village resident")
		resident.label.show()

# Input is in screen coordinates (+x right, +y forward/up). The camera's actual
# view basis is the only reliable source for right/forward at every orbit angle.
# This same direction is used by the local character AND authoritative room input.
static func camera_relative_direction(input_vector: Vector2, view_basis: Basis) -> Vector3:
	var right := view_basis.x
	var forward := -view_basis.z
	right.y = 0.0
	forward.y = 0.0
	right = right.normalized()
	forward = forward.normalized()
	return (right*input_vector.x + forward*input_vector.y).limit_length(1.0)

func _physics_process(delta: float) -> void:
	_update_residents(delta)
	_update_peers(delta)
	if not game_active or not session.is_joined or not is_instance_valid(avatar):
		return
	var input_vector := movement if ui.state == "world" else Vector2.ZERO
	var keyboard := Vector2(float(Input.is_physical_key_pressed(KEY_D))-float(Input.is_physical_key_pressed(KEY_A)),float(Input.is_physical_key_pressed(KEY_W))-float(Input.is_physical_key_pressed(KEY_S)))
	if ui.state == "world" and keyboard.length_squared() > 0:
		input_vector = keyboard.limit_length(1.0)
	var sprint = ui.state == "world" and (ui.sprinting() or Input.is_physical_key_pressed(KEY_SHIFT))
	var direction = camera_relative_direction(input_vector,camera.global_transform.basis)
	var speed = 3.4 if sprint else 1.65
	var desired = direction*speed
	avatar.velocity.x = move_toward(avatar.velocity.x,desired.x,delta*11.0)
	avatar.velocity.z = move_toward(avatar.velocity.z,desired.z,delta*11.0)
	avatar.velocity.y = -0.8 if avatar.is_on_floor() else maxf(avatar.velocity.y - 19.6*delta,-12)
	if correction_pending:
		var diff = correction - avatar.position
		diff.y = 0
		if diff.length_squared() > 2.25:
			avatar.position.x = correction.x
			avatar.position.z = correction.z
		elif diff.length_squared() > 0.04:
			var adjust = diff.limit_length(2.4*delta)
			avatar.velocity.x += adjust.x/maxf(delta,0.001)
			avatar.velocity.z += adjust.z/maxf(delta,0.001)
		correction_pending = false
	if direction.length_squared() > 0.0001:
		avatar.rotation.y = lerp_angle(avatar.rotation.y,atan2(direction.x,direction.z),1.0-exp(-12*delta))
	var previous_position := avatar.position
	avatar.move_and_slide()
	var displacement := avatar.position - previous_position
	avatar_visual.set_motion(clampf(Vector2(displacement.x,displacement.z).length()/maxf(delta,0.001),0.0,3.4))
	session.send_input(Vector2(direction.x,direction.z),sprint)
	_update_interactions()

func _update_peers(delta: float) -> void:
	for peer in peers.values():
		var v: ValleyAvatarVisual = peer.visual
		var previous = v.position
		v.position = v.position.lerp(peer.target,1.0-exp(-12.0*delta))
		v.rotation.y = lerp_angle(v.rotation.y,float(peer.yaw),1.0-exp(-13.0*delta))
		v.set_motion(minf(3.4,(v.position-previous).length()/maxf(delta,0.001)))

func _update_interactions() -> void:
	var candidate = world.nearest_door(avatar.position,1.9)
	nearest_door = candidate if candidate == own_seat else -1
	var merchant_position: Vector3 = world.get_merchant_position()
	near_merchant = Vector2(avatar.position.x,avatar.position.z).distance_to(Vector2(merchant_position.x,merchant_position.z)) < 2.0
	if nearest_door >= 0:
		ui.set_action(ui.t("إغلاق الباب","Close door") if doors[nearest_door] else ui.t("فتح الباب","Open door"),true)
	else:
		ui.set_action(ui.t("تحدث إلى التاجر","Speak to merchant"),near_merchant,true)

func on_interact() -> void:
	if not game_active or not session.is_joined:
		return
	if nearest_door >= 0:
		session.interact("door",nearest_door)
	elif near_merchant:
		session.interact("merchant",-1)

func on_interaction_result(code: String, ok: bool) -> void:
	if ok and code == "merchant-greeting":
		ui.notice(ui.t("أهلًا بك في سوق الوادي. تجارتنا تبدأ قريبًا.","Welcome to the valley market. Trade will open in a later stage."))
	elif not ok:
		ui.notice(ui.t("الباب محجوب","Door obstructed") if code == "door-obstructed" else ui.t("تعذر التفاعل","Interaction unavailable"))

func _process(delta: float) -> void:
	if game_active and is_instance_valid(avatar):
		_update_camera(delta)
	if is_instance_valid(_joystick):
		_joystick.active = move_touch >= 0
		_joystick.rest_center = ui.joystick_center()
		_joystick.origin = joystick_origin
		_joystick.knob = joystick_position
		_joystick.queue_redraw()

func _update_camera(delta: float) -> void:
	var target_pivot = avatar.position + Vector3(0,CAMERA_PIVOT_HEIGHT,0)
	camera_pivot = camera_pivot.lerp(target_pivot,1.0-exp(-22.0*delta))
	var back = Vector3(0,sin(camera_pitch),-cos(camera_pitch)).rotated(Vector3.UP,camera_yaw)
	var safe = camera_distance
	var query = PhysicsRayQueryParameters3D.create(camera_pivot,camera_pivot+back*camera_distance,1)
	var hit = get_world_3d().direct_space_state.intersect_ray(query)
	if not hit.is_empty():
		safe = maxf(0.20,camera_pivot.distance_to(hit.position)-0.20)
	actual_camera_distance = safe if actual_camera_distance > safe else lerpf(actual_camera_distance,safe,1.0-exp(-9.0*delta))
	camera.position = camera_pivot + back*actual_camera_distance
	# In very tight corners only, avoid rendering the inside of the player's head.
	if is_instance_valid(avatar_visual):
		avatar_visual.visible = actual_camera_distance > 0.62
	camera.look_at(camera_pivot + Vector3(0.0,-0.12,0))

func _input(event: InputEvent) -> void:
	if not game_active or ui.state != "world":
		return
	if event is InputEventScreenTouch:
		if event.pressed:
			# Physical lower-left movement never mirrors with Arabic text. All
			# other free world space can orbit the camera; GUI owns its own touches.
			if ui.blocks_world_touch(event.position):
				return
			if ui.is_joystick_touch(event.position) and move_touch == -1:
				move_touch = event.index
				joystick_origin = ui.joystick_center()
				joystick_position = joystick_origin
			elif not ui.is_joystick_touch(event.position):
				touch_positions[event.index] = event.position
				if look_touch == -1:
					look_touch = event.index
				elif zoom_touch == -1:
					zoom_touch = event.index
					previous_pinch = Vector2(touch_positions[look_touch]).distance_to(event.position)
		elif not event.pressed:
			if event.index == move_touch:
				move_touch = -1
				movement = Vector2.ZERO
			if event.index == look_touch:
				look_touch = zoom_touch
				zoom_touch = -1
			elif event.index == zoom_touch:
				zoom_touch = -1
			touch_positions.erase(event.index)
			previous_pinch = 0.0
	elif event is InputEventScreenDrag:
		if event.index == move_touch:
			var diff = (event.position-joystick_origin).limit_length(JOYSTICK_RADIUS)
			joystick_position = joystick_origin + diff
			movement = Vector2(diff.x,-diff.y)/JOYSTICK_RADIUS
			if movement.length() < 0.12:
				movement = Vector2.ZERO
		elif event.index == look_touch or event.index == zoom_touch:
			touch_positions[event.index] = event.position
			if look_touch >= 0 and zoom_touch >= 0:
				var distance = Vector2(touch_positions[look_touch]).distance_to(Vector2(touch_positions[zoom_touch]))
				if previous_pinch > 0.0:
					camera_distance = clampf(camera_distance - (distance-previous_pinch)*0.012,1.8,5.3)
				previous_pinch = distance
			elif event.index == look_touch:
				camera_yaw -= event.relative.x*0.0042
				camera_pitch = clampf(camera_pitch + event.relative.y*0.0036,-0.22,0.62)
	elif event is InputEventMouseButton:
		if event.button_index == MOUSE_BUTTON_RIGHT:
			mouse_look = event.pressed
		elif event.pressed and event.button_index == MOUSE_BUTTON_WHEEL_UP:
			camera_distance = maxf(1.8,camera_distance-0.25)
		elif event.pressed and event.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			camera_distance = minf(5.3,camera_distance+0.25)
	elif event is InputEventMouseMotion and mouse_look:
		camera_yaw -= event.relative.x*0.0042
		camera_pitch = clampf(camera_pitch+event.relative.y*0.0036,-0.22,0.62)
	elif event is InputEventKey and event.pressed and event.physical_keycode == KEY_E:
		on_interact()

func on_center() -> void:
	if is_instance_valid(avatar):
		camera_yaw = avatar.rotation.y
		camera_pitch = CAMERA_DEFAULT_PITCH
		camera_distance = CAMERA_DEFAULT_DISTANCE

static func outfit_index(data: Dictionary) -> int:
	for index in range(3):
		var suffix := "%02d" % (index+1)
		if data.get("hair") == "hair"+suffix and data.get("clothing") == "robe"+suffix:
			return index
	return -1

func _outfit_appearance(index: int) -> Dictionary:
	var suffix := "%02d" % (clampi(index,0,2)+1)
	return {"face":str(membership.get("face","face01")), "hair":"hair"+suffix,"clothing":"robe"+suffix}

func make_outfit_preview(index: int) -> ValleyAvatarVisual:
	return _new_visual(_outfit_appearance(index))

func update_outfit_preview(visual: ValleyAvatarVisual, index: int) -> void:
	if is_instance_valid(visual):
		visual.apply_appearance(_outfit_appearance(index))

func on_open_wardrobe() -> void:
	if not game_active or not session.is_joined or ui.state != "world":
		ui.notice(ui.t("اتصل بالقرية أولاً","Join the valley first"))
		return
	movement = Vector2.ZERO
	move_touch = -1
	look_touch = -1
	zoom_touch = -1
	touch_positions.clear()
	previous_pinch = 0.0
	mouse_look = false
	session.send_input(Vector2.ZERO,false)
	_joystick.hide()
	ui.set_status("")
	ui.show_wardrobe(outfit_index(membership))

func on_close_wardrobe() -> void:
	if ui.state != "wardrobe" or ui._wardrobe_busy:
		return
	ui.set_status("")
	ui.show_world()
	if game_active and session.is_joined:
		_joystick.show()

func on_apply_outfit(index: int) -> void:
	if ui.state != "wardrobe" or ui._wardrobe_busy or not game_active or not session.is_joined or index not in range(3):
		return
	if index == outfit_index(membership):
		on_close_wardrobe()
		return
	ui.wardrobe_saving(true)
	session.change_outfit("outfit%02d" % (index+1))

func on_outfit_result(ok: bool, code: String) -> void:
	if ok:
		_outfit_reconnecting = true
		membership = session.membership.duplicate(true)
		return
	if ui.state == "wardrobe":
		var message = ui.t("تعذر تأكيد حفظ الطقم. حاول مجدداً.","Could not confirm outfit saving. Try again.")
		if code == "OUTFIT_NOT_CONFIRMED":
			message = ui.t("السيرفر لا يدعم حفظ الأطقم بعد. لم يُؤكد التغيير.","The server did not confirm wardrobe support.")
		ui.wardrobe_saving(false,message)

func on_quality() -> void:
	_quality_mode = (_quality_mode + 1) % 3
	match _quality_mode:
		0:
			Engine.max_fps = 30
			get_viewport().scaling_3d_scale = 0.70
			ui.notice(ui.t("توفير البطارية · 30 إطارًا مستهدفًا","Battery saver · 30 fps target"))
		1:
			Engine.max_fps = 60
			get_viewport().scaling_3d_scale = 0.85
			ui.notice(ui.t("جودة متوازنة · 60 إطارًا مستهدفًا","Balanced quality · 60 fps target"))
		2:
			Engine.max_fps = 60
			get_viewport().scaling_3d_scale = 1.0
			ui.notice(ui.t("جودة عالية · 60 إطارًا مستهدفًا","High quality · 60 fps target"))

func on_retry() -> void:
	if membership.is_empty():
		session.restore()
	else:
		session.enter_village()

func on_logout() -> void:
	session.sign_out()

func on_signed_out() -> void:
	_outfit_reconnecting = false
	game_active = false
	membership.clear()
	movement = Vector2.ZERO
	move_touch = -1
	look_touch = -1
	zoom_touch = -1
	touch_positions.clear()
	_joystick.hide()
	if is_instance_valid(preview):
		preview.queue_free()
		preview = null
	sound.stop()
	if is_instance_valid(avatar):
		avatar.queue_free()
		avatar = null
	for p in peers.values():
		p.visual.queue_free()
	peers.clear()
	for label in home_labels:
		label.hide()
	for resident in npcs:
		resident.label.hide()
	ui.set_status("")
	ui.show_login()

func on_status(code: String) -> void:
	_last_status = code
	match code:
		"LOGIN_REQUIRED":
			ui.show_login()
		"AUTHENTICATING":
			ui.set_status(ui.t("جاري تسجيل الدخول…","Signing in…"))
		"CONNECTING","RECONNECTING":
			game_active = false
			_joystick.hide()
			movement = Vector2.ZERO
			move_touch = -1
			look_touch = -1
			zoom_touch = -1
			touch_positions.clear()
			for peer in peers.values():
				peer.visual.queue_free()
			peers.clear()
			ui.set_status(ui.t("جاري الاتصال بالسيرفر…","Connecting to the server…"))
			ui.show_reconnect()
		"VERIFICATION_SENT":
			ui.set_status(ui.t("أُرسلت رسالة التأكيد","Verification sent"))
		"PASSWORD_RESET_SENT":
			ui.set_status(ui.t("أُرسل طلب استعادة الحساب","Password reset requested"))
		"SESSION_NOT_PERSISTED":
			ui.notice(ui.t("تعذر حفظ الجلسة الآمنة","Secure session could not be saved"))
		_: pass

func on_failure(code: String) -> void:
	var message = ui.t("تعذر إكمال الطلب. حاول مجددًا.","Request unavailable. Try again.")
	match code:
		"CONFIG_REQUIRED": message = ui.t("إعداد الاتصال بالسيرفر غير موجود في هذه النسخة.","Server settings are missing from this build.")
		"EMAIL_EXISTS": message = ui.t("هذا البريد مسجل بالفعل","Email is already registered")
		"INVALID_LOGIN_CREDENTIALS","INVALID_PASSWORD","INVALID_EMAIL": message = ui.t("البريد أو كلمة المرور غير صحيحة","Invalid email or password")
		"WEAK_PASSWORD": message = ui.t("اختر كلمة مرور أقوى","Choose a stronger password")
		"OPERATION_NOT_ALLOWED": message = ui.t("تسجيل الدخول غير مفعل في Firebase","Sign-in provider is disabled")
		"CHARACTER_UNAVAILABLE": message = ui.t("تعذر تحميل الشخصية","Character could not load")
		"NETWORK_ERROR": message = ui.t("تحقق من اتصال الإنترنت","Check your Internet connection")
	ui.notice(message)

func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_PAUSED and is_instance_valid(session):
		movement = Vector2.ZERO
		move_touch = -1
		look_touch = -1
		zoom_touch = -1
		touch_positions.clear()
		previous_pinch = 0.0
		session.send_input(Vector2.ZERO,false)
