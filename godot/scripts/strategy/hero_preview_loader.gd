extends Node
## One short-lived asynchronous loader for the mounted preview. It drains
## the engine's resource token even when the player closes the window
## before loading completes, without retaining any model or renderer.
const MODEL="res://art/character/mounted_companion_idle_review.glb"
const NAME="CompanionPreviewLoader"
var waiting:Array[WeakRef]=[]
var loading:=false

func _ready()->void:
	name=NAME
	process_mode=Node.PROCESS_MODE_ALWAYS
	set_process(false)

func watch(view:Control)->void:
	for ref in waiting:
		if ref.get_ref()==view:return
	waiting.append(weakref(view))
	if loading:return
	var code:=ResourceLoader.load_threaded_request(MODEL,"PackedScene",true)
	if code!=OK:
		waiting.clear()
		view._receive_loaded_model(null)
		queue_free()
		return
	loading=true
	set_process(true)

func unwatch(view:Control)->void:
	for i in range(waiting.size()-1,-1,-1):
		if waiting[i].get_ref()==view or waiting[i].get_ref()==null:waiting.remove_at(i)

func _process(_delta:float)->void:
	if not loading:return
	var state:=ResourceLoader.load_threaded_get_status(MODEL)
	if state==ResourceLoader.THREAD_LOAD_IN_PROGRESS:return
	# Only the loader owns the matching threaded request token.
	var packed:=ResourceLoader.load_threaded_get(MODEL) as PackedScene if state==ResourceLoader.THREAD_LOAD_LOADED else null
	loading=false
	set_process(false)
	var views:=waiting.duplicate()
	waiting.clear()
	for ref in views:
		var view:Variant=ref.get_ref()
		if is_instance_valid(view) and view.is_inside_tree():view._receive_loaded_model(packed)
	queue_free()

func _exit_tree()->void:
	# During actual tree shutdown only, consume an outstanding token. Normal
	# window close is non-blocking and never waits for threaded loading.
	if loading:
		ResourceLoader.load_threaded_get(MODEL)
		loading=false
	waiting.clear()
