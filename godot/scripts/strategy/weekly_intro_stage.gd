extends Node
## Optional weekly Salem scenes. Reuses the actual ambient resident and
## estate geometry; no second renderer, new avatar, world route or game state.
## Only the approved private camera's ordinary target and zoom are changed,
## temporarily, and restored exactly. Delegates the separate optional market scene.
const MARKET_STAGE=preload("res://scripts/strategy/market_story_stage.gd")
var market_stage:Node
var court:Control
var estate:Node3D
var actor:Node3D
var player:AnimationPlayer
var active:=false
var line:=-1
var saved:Dictionary={}
var walk_end:=Vector3.ZERO
var stage_seconds:=0.0

func setup(host:Control)->void:
	court=host
	market_stage=MARKET_STAGE.new()
	add_child(market_stage)
	market_stage.setup(host)
	set_process(false)

func available(beat:String="return")->bool:
	if beat=="market-request":return is_instance_valid(market_stage) and market_stage.available(beat)
	if beat not in ["return","first-home"]:return false
	if not is_instance_valid(court) or not court.is_visible_in_tree() or not is_instance_valid(court.estate) or not is_instance_valid(court.estate_camera):return false
	if not court.estate_camera.current:return false
	# Do not stage the inherited-home scene while the actual court is unbuilt.
	if beat=="first-home" and court.estate.loaded_tier<1:return false
	for r:Dictionary in court.estate.court_residents:
		if r.get("role")=="walk" and is_instance_valid(r.get("node")) and is_instance_valid(r.node._animation) and not r.node._idle.is_empty() and not r.node._walk.is_empty() and r.node._animation.has_animation(r.node._idle) and r.node._animation.has_animation(r.node._walk):
			return true
	return false

func start(beat:String="return")->bool:
	if active:return false
	if not available(beat):return false
	if beat=="market-request":
		active=market_stage.start(beat)
		set_process(active)
		return active
	estate=court.estate
	for r:Dictionary in estate.court_residents:
		if r.get("role")=="walk" and is_instance_valid(r.get("node")) and is_instance_valid(r.node._animation):
			actor=r.node
			break
	if not is_instance_valid(actor):return false
	player=actor._animation
	if not is_instance_valid(player) or not estate.is_visible_in_tree() or is_instance_valid(estate.story_staged_resident):return false
	# Save both displayed and requested camera values, original actor pose,
	# ambient relevance and genuine animation position/speed.
	saved={"target":court.target,"view_target":court.view_target,"zoom":court.estate_camera.size,"view_zoom":court.view_zoom,
		"transform":court.estate_camera.transform,"actor_transform":actor.transform,"motion":actor._motion_state,
		"target_speed":actor._target_animation_speed,"animation":player.current_animation,
		"animation_position":player.current_animation_position,"speed_scale":player.speed_scale,
		"playing":player.is_playing(),"relevance":actor._ambient_relevant,
		"hud_visibility":{},"hud_mode":court.story_presentation_mode}
	for key in court.buttons:
		var button:Button=court.buttons[key]
		if is_instance_valid(button):
			saved.hud_visibility[key]=button.visible
			button.hide()
	court.story_presentation_mode=true
	court.queue_redraw()
	court.reset_input()
	estate.story_staged_resident=actor
	active=true
	line=-1
	stage_seconds=0.0
	var ground:float=estate.COURT_LEVEL+.12
	# Staging on the same open inner path by the village gate, on authored
	# courtyard floor. No collision with wells, horse route or seated actors.
	walk_end=Vector3(-1.25,ground,14.15)
	# First scene welcomes the owner through the gate. In the following
	# inherited-home conversation Salem is already waiting at the same
	# proven-safe spot, rather than repeating the arrival walk.
	actor.position=Vector3(-2.5,ground,15.5) if beat=="return" else walk_end
	var direction:=walk_end-actor.position
	if direction.length()>.025:actor.rotation.y=atan2(direction.x,direction.z)
	actor._set_ambient_relevance(true)
	actor.set_motion(.65 if beat=="return" else 0.0)
	# Position the gate and returning resident above the bottom subtitles,
	# using ordinary approved pan/zoom only. No altered lens/heading.
	court.target=Vector2(-4.8,19.8).clamp(-court.PAN_LIMIT,court.PAN_LIMIT)
	court.estate_camera.size=clampf(13.0,court.ZOOM_MIN,court.ZOOM_MAX)
	court._sync_estate_camera(1.0)
	set_process(true)
	return true

func present(index:int,speaker:String="")->void:
	if is_instance_valid(market_stage) and market_stage.active:
		market_stage.present(index,speaker)
		return
	if not active or not is_instance_valid(actor):return
	if index==line:return
	line=index
	if index>0:
		# Dialogue beats hold on the actual actor; natural body rotation
		# is eased by _process and existing authentic idle clip continues.
		actor.set_motion(0.0)

func _process(delta:float)->void:
	if not active:return
	if is_instance_valid(market_stage) and market_stage.active:return
	if not is_instance_valid(actor):
		active=false
		set_process(false)
		return
	if not is_instance_valid(court) or not court.is_visible_in_tree() or not is_instance_valid(actor) or not is_instance_valid(estate) or not estate.is_visible_in_tree():
		stop()
		return
	stage_seconds+=delta
	var d:=walk_end-actor.position
	if line<=0 and d.length()>.025:
		var dir:=d.normalized()
		actor.rotation.y=lerp_angle(actor.rotation.y,atan2(dir.x,dir.z),1.0-exp(-7.0*delta))
		actor.position+=dir*minf(.65*delta,d.length())
		actor.set_motion(.65)
	else:
		var facing:=estate.to_local(court.estate_camera.global_position)-actor.position
		actor.rotation.y=lerp_angle(actor.rotation.y,atan2(facing.x,facing.z),1.0-exp(-5.0*delta))
		actor.set_motion(0.0)

func stop()->void:
	if is_instance_valid(market_stage) and market_stage.active:
		market_stage.stop()
		active=false
		set_process(false)
		return
	if not active:return
	active=false
	set_process(false)
	if is_instance_valid(estate) and estate.story_staged_resident==actor:estate.story_staged_resident=null
	if is_instance_valid(actor) and not saved.is_empty():
		actor.transform=saved.actor_transform
		actor._motion_state=saved.motion
		actor._target_animation_speed=saved.target_speed
		if is_instance_valid(player) and not str(saved.animation).is_empty() and player.has_animation(saved.animation):
			player.play(saved.animation)
			player.seek(float(saved.animation_position),true)
			player.speed_scale=float(saved.speed_scale)
			if not saved.playing:player.pause()
		actor._set_ambient_relevance(bool(saved.relevance))
	if is_instance_valid(court) and is_instance_valid(court.estate_camera) and not saved.is_empty():
		court.reset_input()
		court.target=saved.target
		court.view_target=saved.view_target
		court.estate_camera.size=float(saved.zoom)
		court.view_zoom=float(saved.view_zoom)
		court.estate_camera.transform=saved.transform
		court.story_presentation_mode=bool(saved.hud_mode)
		for key in saved.hud_visibility:
			if court.buttons.has(key) and is_instance_valid(court.buttons[key]):court.buttons[key].visible=bool(saved.hud_visibility[key])
		if court.has_method("queue_redraw"):court.queue_redraw()
	actor=null
	player=null
	estate=null
	saved={}
	line=-1

func _exit_tree()->void:stop()
