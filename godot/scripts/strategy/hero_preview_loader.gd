extends Node
## One persistent serial, on-demand loader for all four model paths.
## Only the currently selected model is requested; a previous in-flight
## token drains without allocating another hero viewport. This avoids four
## concurrent texture imports on rapid roster taps. Idle loader keeps no
## model, mesh or rendering resource.
const MODEL="res://art/character/road_companion_idle.glb"
const NAME="CompanionPreviewLoader"
var waiting:Array[WeakRef]=[]
var loading:=false
var active_path:=""

func _ready()->void:
	name=NAME
	process_mode=Node.PROCESS_MODE_ALWAYS
	set_process(false)

func watch(view:Control)->void:
	for ref in waiting:
		if ref.get_ref()==view:return
	waiting.append(weakref(view))
	if not loading:_request_next()

func unwatch(view:Control)->void:
	for i in range(waiting.size()-1,-1,-1):
		if waiting[i].get_ref()==view or waiting[i].get_ref()==null:waiting.remove_at(i)

func _request_next()->void:
	while not waiting.is_empty():
		var ref:=waiting[0]
		var view:Variant=ref.get_ref()
		if not is_instance_valid(view) or not view.is_inside_tree():
			waiting.pop_front()
			continue
		var path:=str(view.model_path)
		var code:=ResourceLoader.load_threaded_request(path,"PackedScene",false)
		if code!=OK:
			waiting.pop_front()
			view._receive_loaded_model(null)
			continue
		active_path=path
		loading=true
		set_process(true)
		return
	set_process(false)

func _process(_delta:float)->void:
	if not loading:return
	var state:=ResourceLoader.load_threaded_get_status(active_path)
	if state==ResourceLoader.THREAD_LOAD_IN_PROGRESS:return
	# Only this loader owns the matching threaded token. Consume a completed
	# token even if the requested preview closed or another hero is selected.
	var path:=active_path
	var packed:=ResourceLoader.load_threaded_get(path) as PackedScene if state==ResourceLoader.THREAD_LOAD_LOADED else null
	loading=false
	active_path=""
	for ref in waiting.duplicate():
		var view:Variant=ref.get_ref()
		if not is_instance_valid(view) or not view.is_inside_tree():
			waiting.erase(ref)
			continue
		if view.model_path!=path:continue
		waiting.erase(ref)
		view._receive_loaded_model(packed)
	if not loading:_request_next()

func _exit_tree()->void:
	# Actual tree shutdown only. Ordinary modal close never blocks on parsing.
	if loading:
		ResourceLoader.load_threaded_get(active_path)
		loading=false
	active_path=""
	waiting.clear()
