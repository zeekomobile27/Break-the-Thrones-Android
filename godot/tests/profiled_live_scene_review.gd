extends "res://scripts/strategy/live_entry.gd"
## Test-only timing subclass; all work is delegated to production super methods.
const ProfiledPrivate=preload("res://tests/profiled_private_castle_review.gd")
var profile_enabled:=false
var cpu_samples:Dictionary={}
var _profile_depth:=0
var _profile_process_active:=false
var _profile_direct_usec:=0

func _profile_append(key:String,elapsed:int)->void:
	if not profile_enabled:return
	if not cpu_samples.has(key):cpu_samples[key]=[]
	cpu_samples[key].append(elapsed)

func _profile_enter()->int:
	_profile_depth+=1
	return Time.get_ticks_usec()

func _profile_leave(key:String,started:int)->void:
	var elapsed:=Time.get_ticks_usec()-started
	_profile_depth-=1
	if _profile_process_active and _profile_depth==0:_profile_direct_usec+=elapsed
	_profile_append(key,elapsed)

func _process(delta:float)->void:
	var start:=Time.get_ticks_usec()
	_profile_process_active=true
	_profile_direct_usec=0
	super._process(delta)
	_profile_process_active=false
	var elapsed:=Time.get_ticks_usec()-start
	_profile_append("process_total",elapsed)
	_profile_append("process_residual",maxi(0,elapsed-_profile_direct_usec))

# Same original setup with only the timing subclass substituted for the
# exact production FixedCastle. The courtyard/actors/geometry are untouched.
func _prepare_private()->void:
	if is_instance_valid(private_court):
		return
	private_layer=CanvasLayer.new()
	private_layer.name="PrivateFixedCastleCanvas"
	private_layer.layer=10
	add_child(private_layer)
	private_court=ProfiledPrivate.new()
	private_layer.add_child(private_court)
	private_court.setup(self)
	private_court.production_requested.connect(production_coordinator.open_site)
	private_court.market_requested.connect(_focus_market)
	private_court.hide()
func _sync_camera(blend:float)->void:
	var start:=_profile_enter()
	super._sync_camera(blend)
	_profile_leave("_sync_camera",start)

func _update_gesture()->void:
	var start:=_profile_enter()
	super._update_gesture()
	_profile_leave("_update_gesture",start)

func _update_pan_glide(delta:float)->void:
	var start:=_profile_enter()
	super._update_pan_glide(delta)
	_profile_leave("_update_pan_glide",start)

func _camera_pose(at:Vector3,zoom:float,heading:float,elevation:float)->Transform3D:
	var start:=_profile_enter()
	var result:Transform3D=super._camera_pose(at,zoom,heading,elevation)
	_profile_leave("_camera_pose",start)
	return result

func _terrain_safe_focus(at:Vector3,zoom:float)->Vector3:
	var start:=_profile_enter()
	var result:Vector3=super._terrain_safe_focus(at,zoom)
	_profile_leave("_terrain_safe_focus",start)
	return result

func _update_info()->void:
	var start:=_profile_enter()
	super._update_info()
	_profile_leave("_update_info",start)

func _pick(screen:Vector2)->void:
	var start:=_profile_enter()
	super._pick(screen)
	_profile_leave("_pick",start)

