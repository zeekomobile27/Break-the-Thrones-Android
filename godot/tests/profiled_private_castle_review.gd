extends "res://scripts/strategy/fixed_castle.gd"
## Test-only timing subclass; all work is delegated to production super methods.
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
func _sync_estate_camera(blend:float=1.0)->void:
	var start:=_profile_enter()
	super._sync_estate_camera(blend)
	_profile_leave("_sync_estate_camera",start)

func _update_pinch()->void:
	var start:=_profile_enter()
	super._update_pinch()
	_profile_leave("_update_pinch",start)

func _update_glide(delta:float)->void:
	var start:=_profile_enter()
	super._update_glide(delta)
	_profile_leave("_update_glide",start)

func _refresh_arc()->void:
	var start:=_profile_enter()
	super._refresh_arc()
	_profile_leave("_refresh_arc",start)

func _draw()->void:
	var start:=_profile_enter()
	super._draw()
	_profile_leave("_draw",start)

func _pin(key:String,caption:String)->void:
	var start:=_profile_enter()
	super._pin(key,caption)
	_profile_leave("_pin",start)

func _font_line(text:String,at:Vector2,w:float,fs:int,color:Color=LIGHT)->void:
	var start:=_profile_enter()
	super._font_line(text,at,w,fs,color)
	_profile_leave("_font_line",start)

func _layout()->void:
	var start:=_profile_enter()
	super._layout()
	_profile_leave("_layout",start)

