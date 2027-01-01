extends Node
## Sparse device-local diagnostics. No server calls, account data or identifiers.
const SAMPLE_PATH := "user://lotv_exit_sample_v1.json"
const HISTORY_PATH := "user://lotv_exit_report_v1.txt"
const STAGES := ["startup", "world_resource_load", "world_instantiate", "world_attach", "village_ready", "exterior_load", "exterior_ready", "exterior_release", "exterior_released", "private_load", "private_ready"]
const ABNORMAL := ["low_memory", "java_crash", "native_crash", "anr", "signaled", "excessive_resource_usage", "initialization_failure", "dependency_died"]
const MAX_BYTES := 8192
var _start_ms := 0
var _stage := "startup"
var _foreground := true
var _previous:Dictionary = {}
var _active := false
var _last_write := -10000
var _bridge:Object
var _wrapper:Object
var _poll:Timer
var _poll_attempts := 0
var _report := ""
var _layer:CanvasLayer
var _button:Button
var _panel:PanelContainer

func _ready()->void:
	process_mode=Node.PROCESS_MODE_ALWAYS
	if OS.get_name()!="Android":
		return
	_active=true
	_start_ms=int(Time.get_unix_time_from_system()*1000.0)
	_previous=_read_previous()
	if FileAccess.file_exists(HISTORY_PATH):
		var previous_file:=FileAccess.open(HISTORY_PATH,FileAccess.READ)
		if previous_file!=null and previous_file.get_length()<=MAX_BYTES:
			_report=previous_file.get_as_text()
	_sample(true)
	var timer:=Timer.new()
	timer.wait_time=10.0
	timer.timeout.connect(func(): _sample())
	add_child(timer)
	timer.start()
	# Start only after a visible frame. Native binder lookup itself runs off-thread.
	await get_tree().process_frame
	await get_tree().create_timer(1.0).timeout
	if not _report.is_empty(): _show_button()
	_begin_android_query()

# A guarded lookup rather than a global autoload identifier keeps existing --script tests valid.
static func stage(owner:Node,name:String)->void:
	if not owner.is_inside_tree(): return
	var diagnostics:=owner.get_tree().root.get_node_or_null("ExitDiagnostics")
	if diagnostics!=null: diagnostics.mark_stage(name)

func mark_stage(stage:String)->void:
	if not _active or not STAGES.has(stage) or stage==_stage:
		return
	_stage=stage
	# Explicit hooks only before/after infrequent scene operations, never per frame.
	# Even a sequence of transitions cannot exceed one write per 500 ms.
	_sample(true)

func _notification(what:int)->void:
	if not _active: return
	if what==NOTIFICATION_APPLICATION_PAUSED:
		_foreground=false
		_sample(true)
	elif what==NOTIFICATION_APPLICATION_RESUMED:
		_foreground=true
		_sample(true)
	elif what==NOTIFICATION_WM_CLOSE_REQUEST:
		_foreground=false
		_sample(true)

func _read_previous()->Dictionary:
	if not FileAccess.file_exists(SAMPLE_PATH): return {}
	var file:=FileAccess.open(SAMPLE_PATH,FileAccess.READ)
	if file==null or file.get_length()>MAX_BYTES: return {}
	var raw:Variant=JSON.parse_string(file.get_as_text())
	return raw if raw is Dictionary else {}

func _sample(explicit:bool=false)->void:
	if not _active or (not _foreground and not explicit): return
	var now:=Time.get_ticks_msec()
	if now-_last_write<500: return
	_last_write=now
	var scene:Node=get_tree().current_scene
	var scene_type:="other"
	if scene!=null:
		match scene.scene_file_path:
			"res://scenes/strategy/boot.tscn": scene_type="boot"
			"res://scenes/strategy/live_village.tscn": scene_type="village"
	var camera:Camera3D=get_viewport().get_camera_3d()
	var private_camera:=false
	if scene!=null and "private_view" in scene and scene.get("private_view")==true and "private_court" in scene:
		var court:Variant=scene.get("private_court")
		if is_instance_valid(court) and "estate_camera" in court and court.get("estate_camera") is Camera3D:
			camera=court.get("estate_camera")
			private_camera=true
	var sample:Dictionary={
		"schema":1,"start_unix_ms":_start_ms,"sample_unix_ms":int(Time.get_unix_time_from_system()*1000.0),
		"stage":_stage,"scene":scene_type,"foreground":_foreground,
		"uptime_s":int(now/1000.0),"fps":int(Engine.get_frames_per_second()),
		"godot_heap_mib":snappedf(float(OS.get_static_memory_usage())/1048576.0,0.1),
		"godot_peak_mib":snappedf(float(OS.get_static_memory_peak_usage())/1048576.0,0.1),
		"render_mem_mib":snappedf(Performance.get_monitor(Performance.RENDER_VIDEO_MEM_USED)/1048576.0,0.1),
		"nodes":int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT)),
		"draw_calls":int(Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME))
	}
	if is_instance_valid(camera):
		sample["camera_fov"]=snappedf(camera.fov,0.1)
		sample["camera_height"]=snappedf(camera.global_position.y,1.0)
		sample["camera_mode"]="private" if private_camera else "outer"
		sample["camera_size"]=snappedf(camera.size,0.1)
		if not private_camera and scene!=null and "distance" in scene:
			var distance:Variant=scene.get("distance")
			if distance is float or distance is int: sample["camera_distance"]=snappedf(float(distance),1.0)
	_write_atomic(SAMPLE_PATH,JSON.stringify(sample))

func _write_atomic(path:String,data:String)->void:
	if data.to_utf8_buffer().size()>MAX_BYTES: return
	var temp:=path+".tmp"
	var file:=FileAccess.open(temp,FileAccess.WRITE)
	if file==null: return
	file.store_string(data)
	file.close()
	DirAccess.rename_absolute(ProjectSettings.globalize_path(temp),ProjectSettings.globalize_path(path))

func _begin_android_query()->void:
	if not Engine.has_singleton("JavaClassWrapper") or not Engine.has_singleton("AndroidRuntime"):
		_finish_query({"status":"bridge_unavailable"}); return
	_wrapper=Engine.get_singleton("JavaClassWrapper")
	_bridge=_wrapper.wrap("com.zeekoltd.lotv.LotvExitInfo")
	if _bridge==null or _wrapper.get_exception()!=null:
		_finish_query({"status":"bridge_unavailable"}); return
	var context:Object=Engine.get_singleton("AndroidRuntime").getApplicationContext()
	if context==null:
		_finish_query({"status":"bridge_unavailable"}); return
	var accepted:Variant=_bridge.begin(context)
	if _wrapper.get_exception()!=null or accepted!=true:
		_finish_query({"status":"bridge_unavailable"}); return
	_poll=Timer.new()
	_poll.wait_time=1.0
	_poll.timeout.connect(_poll_android)
	add_child(_poll)
	_poll.start()

func _poll_android()->void:
	_poll_attempts+=1
	var payload:Variant=_bridge.takeResult()
	if _wrapper.get_exception()!=null or not payload is String:
		_poll.stop(); _finish_query({"status":"bridge_unavailable"}); return
	if not payload.is_empty():
		var parsed:Variant=JSON.parse_string(payload)
		_poll.stop()
		_finish_query(parsed if parsed is Dictionary else {"status":"invalid_result"})
	elif _poll_attempts>=8:
		_poll.stop(); _finish_query({"status":"timed_out"})

static func classify(os_exit:Dictionary,previous:Dictionary,now_ms:int)->String:
	var status:=str(os_exit.get("status","unavailable"))
	if status=="record":
		var exit_ms:=int(os_exit.get("exit_unix_ms",0))
		var start_ms:=int(previous.get("start_unix_ms",0))
		# Reject stale results; do not attribute a package record to a different session.
		if exit_ms<=0 or now_ms<exit_ms or now_ms-exit_ms>172800000:
			return "stale_os_record"
		if start_ms>0 and exit_ms<start_ms:
			return "stale_os_record"
		if ABNORMAL.has(str(os_exit.get("reason",""))):
			var sample_ms:=int(previous.get("sample_unix_ms",0))
			# Temporal proximity only: no process/session ID was stored. Don't attach a scene
			# from an older observation, even if the OS has a genuine abnormal record.
			return "os_abnormal_time_correlated" if start_ms>0 and sample_ms>=start_ms and exit_ms>=sample_ms and exit_ms-sample_ms<=60000 else "os_abnormal_uncorrelated"
		return "os_non_abnormal_or_unknown"
	var sample_ms:=int(previous.get("sample_unix_ms",0))
	if previous.get("foreground",false)==true and sample_ms>0 and now_ms>=sample_ms and now_ms-sample_ms<=172800000:
		return "unclean_marker_only"
	return "unavailable_or_no_record"

static func report_for(outcome:String,os_exit:Dictionary,previous:Dictionary)->String:
	var lines:Array[String]=["LOTV local exit diagnostic v1", "Evidence: "+outcome]
	if outcome.begins_with("os_abnormal"):
		# Whitelisted Android counters only. No descriptions or traces; may be sampled earlier.
		for key in ["android_api","reason","reason_code","exit_status","pss_kib","rss_kib","low_memory_reporting"]:
			lines.append(key+": "+str(os_exit.get(key,"unknown")))
		lines.append("PSS/RSS: last OS sample, not exact crash-time memory; zero can mean unavailable.")
		if os_exit.get("reason","")=="signaled":
			lines.append("Signal alone does not establish low memory or a native crash.")
		elif os_exit.get("reason","")=="java_crash":
			lines.append("Java crash is not by itself proof of out-of-memory.")
		if outcome=="os_abnormal_time_correlated":
			lines.append("Time proximity to sample only. Exact same process not proven; no PID stored.")
		if outcome=="os_abnormal_uncorrelated":
			lines.append("OS record not correlated with previous scene sample (e.g. upgrade).")
	if outcome=="unclean_marker_only":
		lines.append("Previous foreground sample exists, but no verified OS exit reason. Not proof of a crash.")
	if not previous.is_empty() and outcome!="os_abnormal_uncorrelated":
		lines.append("Last local sample (10 s target interval; may be older, not proof of cause):")
		for key in ["stage","scene","foreground","uptime_s","fps","godot_heap_mib","godot_peak_mib","render_mem_mib","nodes","draw_calls","camera_mode","camera_fov","camera_height","camera_size","camera_distance"]:
			if previous.has(key): lines.append(key+": "+str(previous[key]))
	lines.append("No identifiers or login data. No automatic upload. GL render-memory may be unavailable (0).")
	return "\n".join(lines)

func _finish_query(os_exit:Dictionary)->void:
	var outcome:=classify(os_exit,_previous,_start_ms)
	if not outcome.begins_with("os_abnormal") and outcome!="unclean_marker_only":
		return
	# Never replace retained OS evidence with a weaker unavailable/marker-only report.
	if outcome=="unclean_marker_only" and _report.contains("Evidence: os_abnormal"):
		return
	_report=report_for(outcome,os_exit,_previous)
	_write_atomic(HISTORY_PATH,_report)
	_show_button()

func _show_button()->void:
	if is_instance_valid(_button): return
	_layer=CanvasLayer.new()
	_layer.layer=100
	add_child(_layer)
	_button=Button.new()
	_button.text="تقرير التوقف / Exit report"
	_button.add_theme_font_size_override("font_size",16)
	_layer.add_child(_button)
	_button.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT)
	_button.offset_left=-260
	_button.offset_top=-70
	_button.offset_right=-12
	_button.offset_bottom=-26
	_button.pressed.connect(_open_report)

func _open_report()->void:
	if is_instance_valid(_panel): return
	_panel=PanelContainer.new()
	_layer.add_child(_panel)
	_panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_panel.offset_left=16
	_panel.offset_top=24
	_panel.offset_right=-16
	_panel.offset_bottom=-24
	var box:=VBoxContainer.new()
	_panel.add_child(box)
	var text:=TextEdit.new()
	text.editable=false
	text.text=_report
	text.size_flags_vertical=Control.SIZE_EXPAND_FILL
	box.add_child(text)
	var note:=Label.new()
	note.text="محلي فقط • Local only"
	box.add_child(note)
	var copy:=Button.new()
	copy.text="نسخ التقرير / Copy report"
	box.add_child(copy)
	copy.pressed.connect(func(): DisplayServer.clipboard_set(_report); copy.text="تم النسخ / Copied")
	var close:=Button.new()
	close.text="إغلاق / Close"
	box.add_child(close)
	close.pressed.connect(func(): _panel.queue_free(); _panel=null)
	var clear:=Button.new()
	clear.text="حذف التقرير / Clear report"
	box.add_child(clear)
	clear.pressed.connect(func():
		DirAccess.remove_absolute(ProjectSettings.globalize_path(HISTORY_PATH))
		_report=""
		_panel.queue_free()
		_panel=null
		_button.queue_free()
		_button=null)
