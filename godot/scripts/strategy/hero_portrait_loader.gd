extends Node
## Single in-flight portrait/mask pair. Drain requests even if the window is
## closed or selection changes, but retain no complete textures while idle.
const NAME:="HeroPortraitTextureLoader"
var waiting:Array[WeakRef]=[]
var paths:Array[String]=[]
var in_flight:Dictionary={}
var loaded:Dictionary={}
var loading:=false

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
		var view:Variant=waiting[0].get_ref()
		if not is_instance_valid(view) or not view.is_inside_tree():
			waiting.pop_front()
			continue
		paths.assign(view._portrait_request_paths())
		in_flight.clear()
		loaded.clear()
		for path:String in paths:
			if ResourceLoader.exists(path) and ResourceLoader.load_threaded_request(path,"Texture2D",false)==OK:
				in_flight[path]=true
		loading=true
		set_process(true)
		return
	set_process(false)

func _process(_delta:float)->void:
	if not loading:return
	for path:String in in_flight.keys():
		var state:=ResourceLoader.load_threaded_get_status(path)
		if state==ResourceLoader.THREAD_LOAD_IN_PROGRESS:continue
		if state==ResourceLoader.THREAD_LOAD_LOADED:
			loaded[path]=ResourceLoader.load_threaded_get(path) as Texture2D
		in_flight.erase(path)
	if not in_flight.is_empty():return
	var pair:=paths.duplicate()
	loading=false
	for ref in waiting.duplicate():
		var view:Variant=ref.get_ref()
		if not is_instance_valid(view) or not view.is_inside_tree():
			waiting.erase(ref)
			continue
		if view._portrait_request_paths()!=pair:continue
		waiting.erase(ref)
		view._receive_portrait_textures(loaded.get(pair[0]),loaded.get(pair[1]))
	loaded.clear()
	paths.clear()
	if not loading:_request_next()

func _exit_tree()->void:
	# Tree shutdown only; modal close never blocks waiting for PNG decode.
	for path:String in in_flight:
		ResourceLoader.load_threaded_get(path)
	in_flight.clear()
	loaded.clear()
	waiting.clear()
