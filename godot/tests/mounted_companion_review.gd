extends SceneTree
## ART REVIEW ONLY. Instantiates the genuine production courtyard with an
## isolated mounted candidate, no authoritative hero state or fake gameplay.
## Must run with a non-headless renderer and inspect screenshots before use.
const MODEL_PATH="res://art/character/mounted_companion_review.glb"
const META_PATH="res://art/character/mounted_companion_review.json"
const HORSE=preload("res://scripts/strategy/estate_horse.gd")
const TACK=preload("res://tests/mounted_tack_review.gd")
class FixtureSession extends VillageSession:
	func restore(_strategy_first:bool=false)->void:pass

var output_dir:=""
var candidate:Node3D
var horse:Node3D
var rider_player:AnimationPlayer
var rider_skeleton:Skeleton3D
var rider_pelvis:=-1
var spine:=-1
var anchor_in_bone:=Vector3.ZERO
var root_rest:=Vector3.ZERO
var rest_basis:=Basis.IDENTITY
var meta:Dictionary={}
var scene:Node3D
var court:Control
var saved:Array[String]=[]
var max_anchor_error:=0.0
var tack:Node3D
var tack_valid:=true
var numeric_tack_samples:=0

func _initialize()->void:call_deferred("_run")

func _fail(message:String)->void:
	push_error("MOUNTED REVIEW FAILED: "+message)
	quit(1)

func _receipt()->Dictionary:
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"Review household","homeTier":2,"farmTier":0,"expanded":false}
	var price:={"gold":10,"wood":10,"stone":10,"marble":0}
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":1,"memberCount":1,"ownSeat":44,"ownRevision":1,"resources":{"gold":500,"wood":400,"stone":400,"marble":80},"plots":plots,"catalog":{"home":[price,price,price,price,price], "farm":[price,price,price],"expand":price}}

func _vec(a:Variant)->Vector3:
	return Vector3(float(a[0]),float(a[1]),float(a[2]))

func _settle()->void:
	for i in 3:await process_frame

func _clip(player:AnimationPlayer,needle:String)->StringName:
	for key in player.get_animation_list():
		if str(key).to_lower().contains(needle.to_lower()):return key
	return &""

func _wrapper_skin_transform(rest:bool)->Transform3D:
	var bone:Transform3D=horse.skeleton.get_bone_global_rest(spine) if rest else horse.skeleton.get_bone_global_pose(spine)
	return horse.global_transform.affine_inverse()*horse.skeleton.global_transform*bone

func _frame(a:StringName,b:StringName,phase:float)->void:
	horse.player.play(a)
	horse.player.seek(phase*horse.player.get_animation(a).length,true)
	horse.player.pause()
	rider_player.play(b)
	rider_player.seek(phase*rider_player.get_animation(b).length,true)
	rider_player.pause()
	await process_frame
	var current:=_wrapper_skin_transform(false)
	var seat:Vector3=current*anchor_in_bone
	var orient:Basis=current.basis.orthonormalized()*rest_basis.inverse()
	candidate.transform=Transform3D(orient,seat-orient*root_rest)
	await process_frame
	# Check the actual imported/deformed rider pelvis, not the algebraic target.
	var pelvis_world:Vector3=rider_skeleton.to_global(rider_skeleton.get_bone_global_pose(rider_pelvis).origin)
	var actual:Vector3=horse.to_local(pelvis_world)
	max_anchor_error=maxf(max_anchor_error,actual.distance_to(seat))
	if not tack.update_pose():tack_valid=false

# All 41 original timestamps per gait, actual imported Godot skeletons.
# Synchronous seek uses forced skeleton evaluation so no 82 expensive renders.
func _audit_tack(a:StringName,b:StringName)->void:
	for i in 41:
		var phase:=float(i)/40.0
		horse.player.play(a)
		horse.player.seek(phase*horse.player.get_animation(a).length,true)
		horse.player.pause()
		horse.skeleton.force_update_all_bone_transforms()
		rider_player.play(b)
		rider_player.seek(phase*rider_player.get_animation(b).length,true)
		rider_player.pause()
		rider_skeleton.force_update_all_bone_transforms()
		var current:=_wrapper_skin_transform(false)
		var seat:Vector3=current*anchor_in_bone
		var orient:Basis=current.basis.orthonormalized()*rest_basis.inverse()
		candidate.transform=Transform3D(orient,seat-orient*root_rest)
		candidate.force_update_transform()
		rider_skeleton.force_update_transform()
		var pelvis_world:Vector3=rider_skeleton.to_global(rider_skeleton.get_bone_global_pose(rider_pelvis).origin)
		max_anchor_error=maxf(max_anchor_error,horse.to_local(pelvis_world).distance_to(seat))
		if not tack.update_pose(false):tack_valid=false
		numeric_tack_samples+=1

func _save(name:String)->bool:
	await RenderingServer.frame_post_draw
	var texture:=root.get_texture()
	if texture==null:return false
	var image:=texture.get_image()
	if image==null or image.is_empty() or image.get_width()<300 or image.get_height()<500:return false
	var path:=output_dir.path_join(name+".png")
	if image.save_png(path)!=OK:return false
	var written:=FileAccess.open(path,FileAccess.READ)
	if written==null:return false
	var bytes:=written.get_length()
	written.close()
	if bytes<10000:return false
	saved.append(path)
	return true

func _run()->void:
	if DisplayServer.get_name()=="headless":
		_fail("real renderer required; headless does not prove visual quality")
		return
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--output-dir="):output_dir=arg.trim_prefix("--output-dir=")
	if output_dir.is_empty() or not output_dir.is_absolute_path():
		_fail("provide absolute --output-dir for screenshots")
		return
	if not FileAccess.file_exists(META_PATH) or not ResourceLoader.exists(MODEL_PATH):
		_fail("generate and import isolated review asset first")
		return
	var read:Variant=JSON.parse_string(FileAccess.get_file_as_string(META_PATH))
	if not read is Dictionary or read.get("review_only")!=true or read.get("visual_approved")!=false or read.get("output_sha256")!=FileAccess.get_sha256(MODEL_PATH):
		_fail("asset/audit identity mismatch")
		return
	meta=read
	if DirAccess.make_dir_recursive_absolute(output_dir)!=OK:
		_fail("could not create screenshot directory")
		return
	root.content_scale_mode=Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect=Window.CONTENT_SCALE_ASPECT_EXPAND
	root.content_scale_size=Vector2i(720,1280)
	root.size=Vector2i(720,1600)
	scene=load("res://scenes/strategy/live_village.tscn").instantiate() as Node3D
	var fake:=FixtureSession.new()
	scene.session=fake
	scene.add_child(fake)
	scene.boot_snapshot=_receipt()
	root.add_child(scene)
	await _settle()
	if not scene.world_ready or not scene.private_view:
		_fail("production scene fixture did not enter castle")
		return
	court=scene.private_court
	var estate:Node3D=court.estate
	# Existing ambient lead horse and handler are hidden ONLY in this review
	# fixture to permit a clear comparison, never changed in production.
	if is_instance_valid(estate.horse_root):estate.horse_root.hide()
	if is_instance_valid(estate.horse_handler):estate.horse_handler.hide()
	horse=HORSE.new()
	estate.add_child(horse)
	horse.setup()
	horse.position=Vector3(4,estate.COURT_LEVEL+.12,8.2)
	horse.rotation.y=0.28
	spine=horse.skeleton.find_bone("Spine")
	if spine<0:
		_fail("actual horse spine absent")
		return
	var packed:=load(MODEL_PATH) as PackedScene
	candidate=packed.instantiate() as Node3D
	horse.add_child(candidate)
	var players:=candidate.find_children("*","AnimationPlayer",true,false)
	var meshes:=candidate.find_children("*","MeshInstance3D",true,false)
	var skeletons:=candidate.find_children("*","Skeleton3D",true,false)
	if players.size()!=1 or skeletons.size()!=1 or meshes.size()<5:
		_fail("candidate is not a genuine articulated skinned rider")
		return
	rider_player=players[0] as AnimationPlayer
	rider_skeleton=skeletons[0] as Skeleton3D
	rider_pelvis=rider_skeleton.find_bone("root")
	if rider_pelvis<0:
		_fail("actual anatomical pelvis bone absent")
		return
	var idle:=_clip(rider_player,"mounted_idle")
	var walk:=_clip(rider_player,"mounted_walk")
	if idle==&"" or walk==&"":
		_fail("mounted animation clips absent")
		return
	var ri:=rider_player.get_animation(idle)
	var rw:=rider_player.get_animation(walk)
	if absf(ri.length-horse.player.get_animation(horse.idle_clip).length)>.08 or absf(rw.length-horse.player.get_animation(horse.walk_clip).length)>.08:
		_fail("mounted cycles and actual horse gait lengths differ")
		return
	var rest:=_wrapper_skin_transform(true)
	anchor_in_bone=rest.affine_inverse()*(_vec(meta.seat_reference_horse_unscaled)*float(meta.horse_scale))
	root_rest=_vec(meta.rider_root_rest)
	rest_basis=rest.basis.orthonormalized()
	tack=TACK.new()
	horse.add_child(tack)
	if not tack.setup(horse,rider_skeleton,candidate):
		_fail("tack bones or actual coat/stirrup surfaces missing")
		return
	# Same approved camera pose and existing zoom bounds; only pan target is
	# selected for this review screenshot much like normal play.
	court.target=Vector2(4,8.2)
	court.estate_camera.size=court.ZOOM_MIN
	court._sync_estate_camera(1.0)
	await _frame(horse.idle_clip,idle,0.0)
	if not await _save("01-real-court-mounted-idle"):
		_fail("idle screenshot missing")
		return
	for i in 5:
		horse.position=Vector3(4+.30*i,estate.COURT_LEVEL+.12,8.2+.16*i)
		court.target=Vector2(horse.position.x,horse.position.z)
		court._sync_estate_camera(1.0)
		await _frame(horse.walk_clip,walk,float(i)/4.0)
		if not await _save("02-mounted-walk-"+str(i)):
			_fail("walk screenshot missing")
			return
	court.estate_camera.size=34.0
	court._sync_estate_camera(1.0)
	if not await _save("03-mounted-distance-approved-camera"):
		_fail("far screenshot missing")
		return
	# A single additional diagnostic close-up, on a separate test-only camera.
	# Approved gameplay camera object, pose, zoom bounds and shadows unchanged.
	var diag:=Camera3D.new()
	root.add_child(diag)
	diag.projection=Camera3D.PROJECTION_ORTHOGONAL
	diag.size=5.7
	diag.far=100.0
	var basis:Basis=court.estate_camera.global_basis
	diag.global_transform=Transform3D(basis,horse.to_global(Vector3(0,1.42,.20))+basis.z*20)
	diag.current=true
	await _frame(horse.idle_clip,idle,0.0)
	if not await _save("04-mounted-tack-diagnostic-only"):
		_fail("diagnostic tack screenshot missing")
		return
	court.estate_camera.current=true
	diag.queue_free()
	_audit_tack(horse.idle_clip,idle)
	_audit_tack(horse.walk_clip,walk)
	var tack_ok:bool=tack_valid and numeric_tack_samples==82 and tack.max_endpoint_error<.002 and tack.min_path_width>.145 and tack.min_rein_length>.5 and tack.max_rein_length<1.45
	var report={"reins":{"pass":tack_ok,"samples":numeric_tack_samples,"max_endpoint_error_m":tack.max_endpoint_error,"min_guide_side_m":tack.min_path_width,"min_length_m":tack.min_rein_length,"max_length_m":tack.max_rein_length,"coat_overrides":tack.coat_overrides,"stirrup_overrides":tack.stirrup_overrides,"coat_source_luma":tack.coat_source_luma,"coat_review_luma":tack.coat_review_luma,"coat_sample_count":tack.coat_sample_count},"review_only":true,"visual_approved":false,"actual_rendered_screenshots":saved,"numeric_clearance_pass":meta.numeric_clearance_pass,"max_attachment_error_m":max_anchor_error,"sha256":meta.output_sha256,"rider_animation_tracks":[ri.get_track_count(),rw.get_track_count()],"actual_scene":true}
	var file:=FileAccess.open(output_dir.path_join("mounted_engine_review.json"),FileAccess.WRITE)
	if file==null:
		_fail("could not save rendered review report")
		return
	file.store_string(JSON.stringify(report,"\t"))
	file.close()
	if not meta.numeric_clearance_pass or max_anchor_error>.002 or not tack_ok:
		_fail("numeric clearance/attachment gate failed; inspect screenshots, do not integrate")
		return
	print("PASS mounted candidate generated real scene frames and attachment; VISUAL APPROVAL STILL REQUIRED")
	quit(0)
