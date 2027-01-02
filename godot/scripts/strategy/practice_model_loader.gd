extends Node
## One bounded background model loader for the four approved local heroes.
## No scene-tree instantiation, account state, or server requests in the
## loading worker. Drain canceled requests so closing a panel never blocks.
const ASSETS=preload("res://scripts/strategy/overnight_assets.gd")
const NAME:="LocalPracticeModelLoader"
const WARM_MS:=12000
var loaded:Dictionary={}
var in_flight:Dictionary={}
var failed:Dictionary={}
var wanted:=0
var active_use:=false
var deadline:=0
var next_memory_check:=0

func _ready()->void:
	name=NAME
	process_mode=Node.PROCESS_MODE_ALWAYS
	set_process(false)

static func obtain(owner:Node)->Node:
	var root:=owner.get_tree().root
	var loader:=root.get_node_or_null(NAME)
	if not is_instance_valid(loader):
		loader=load("res://scripts/strategy/practice_model_loader.gd").new()
		root.add_child(loader)
	return loader

func warm_budget()->int:
	if not OS.has_feature("android"):return 0
	var ram:=OS.get_memory_info()
	var physical:=int(ram.get("physical",-1))
	var available:=int(ram.get("available",-1))
	if physical>=3584*1024*1024 and available>=1536*1024*1024:return 4
	if physical>=2048*1024*1024 and available>=768*1024*1024:return 1
	return 0

func can_warm()->bool:return warm_budget()>0

func prefetch()->void:
	if active_use:return
	var budget:=warm_budget()
	if budget==0:return
	wanted=budget
	deadline=Time.get_ticks_msec()+WARM_MS
	set_process(true)
	_pump()

func begin_use()->void:
	active_use=true
	wanted=4
	deadline=0
	failed.clear()
	set_process(true)
	_pump()

func _pump()->void:
	if wanted<=0:return
	# A single idle decode avoids monopolizing a user's camera gesture.
	# At most two simultaneous requests after an explicit local practice tap.
	var limit:=2 if active_use else 1
	for slot in wanted:
		if in_flight.size()>=limit:break
		if loaded.has(slot) or failed.has(slot) or in_flight.has(slot):continue
		var path:String=ASSETS.hero_path(slot)
		if ResourceLoader.load_threaded_request(path,"PackedScene",false)==OK:in_flight[slot]=path
		else:failed[slot]=true

func available(slot:int)->bool:
	return loaded.has(slot) or failed.has(slot)

func take(slot:int)->PackedScene:
	var value:PackedScene=loaded.get(slot)
	# The active actor's model instance will keep its own resources.
	# Retain the lightweight PackedScene reference until the action starts.
	return value

func release()->void:
	active_use=false
	var budget:=warm_budget()
	if budget>0 and not loaded.is_empty():
		for slot:int in loaded.keys():
			if slot>=budget:loaded.erase(slot)
		wanted=0
		deadline=Time.get_ticks_msec()+WARM_MS
	else:
		wanted=0
		deadline=0
		loaded.clear()
	# Outstanding ResourceLoader handles must be drained, never abandoned.
	set_process(not in_flight.is_empty() or deadline>0)

func _notification(what:int)->void:
	if what==NOTIFICATION_APPLICATION_PAUSED and not active_use:
		wanted=0
		deadline=0
		loaded.clear()
		set_process(not in_flight.is_empty())

func _process(_delta:float)->void:
	if not active_use and deadline>0:
		var now:=Time.get_ticks_msec()
		var memory_ok:=true
		if now>=next_memory_check:
			next_memory_check=now+1000
			var budget:=warm_budget()
			memory_ok=budget>0
			if memory_ok:
				for slot:int in loaded.keys():
					if slot>=budget:loaded.erase(slot)
				wanted=mini(wanted,budget)
		if now>=deadline or not memory_ok:
			wanted=0
			deadline=0
			loaded.clear()
	for slot:int in in_flight.keys():
		var path:String=in_flight[slot]
		var state:=ResourceLoader.load_threaded_get_status(path)
		if state==ResourceLoader.THREAD_LOAD_IN_PROGRESS:continue
		if state==ResourceLoader.THREAD_LOAD_LOADED:
			var model:=ResourceLoader.load_threaded_get(path) as PackedScene
			if wanted>0 and model!=null:loaded[slot]=model
			elif model==null:failed[slot]=true
		else:failed[slot]=true
		in_flight.erase(slot)
	_pump()
	if not active_use and in_flight.is_empty() and deadline==0:set_process(false)

func _exit_tree()->void:
	for path in in_flight.values():ResourceLoader.load_threaded_get(path)
	in_flight.clear()
	loaded.clear()
